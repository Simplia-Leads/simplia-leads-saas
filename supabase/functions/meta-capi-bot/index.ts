// Envío de conversiones de citas/reuniones desde n8n. La autenticación interna y
// la configuración se resuelven aquí: n8n nunca envía el token de Meta ni decide
// si una conversación corresponde a un anuncio de WhatsApp.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { buildCapiPayload, cleanText, normalizeChannel } from "../_shared/meta-capi-payload.ts";
import { normalizeAccessToken, sendPayloadToMeta } from "../_shared/meta-capi-transport.ts";
import { metaCapiErrorDetail } from "../_shared/meta-capi-errors.ts";
import { getMetaAccessToken } from "../_shared/meta-secrets.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

type UnknownRecord = Record<string, any>;
const asObject = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const response = (body: UnknownRecord, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8" },
});
const uuid = (value: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanText(value));
const numericConversation = (value: unknown) => /^\d+$/.test(cleanText(value));

serve(async (req) => {
    if (req.method !== "POST") return response({ ok: false, error: "Método no permitido." }, 405);
    const url = Deno.env.get("SUPABASE_URL");
    const key = supabaseServiceKey();
    if (!url || !key) return response({ ok: false, error: "Servicio no configurado." }, 500);
    const db = createClient<Database>(url, key, { auth: { persistSession: false } });

    // Misma credencial interna que qualification-runtime-api. Se obtiene de Vault
    // por RPC service_role y nunca se incorpora al JSON del workflow.
    // El RPC y las columnas de estado son de migraciones recientes; el snapshot
    // generado de Database todavía no los incluye.
    const { data: expected, error: secretError } = await (db as any).rpc("get_qualification_runtime_secret");
    if (secretError || !expected || req.headers.get("x-bot-runtime-secret") !== expected) {
        return response({ ok: false, error: "No autorizado." }, 401);
    }

    try {
        const body = asObject(await req.json());
        const organizationId = cleanText(body.organizationId);
        const conversationId = cleanText(body.conversationId);
        if (!uuid(organizationId) || !numericConversation(conversationId)) {
            return response({ ok: false, error: "Identidad de conversación inválida." }, 400);
        }

        const [{ data: allowed, error: allowedError }, { data: tier, error: tierError }, accountResult, configResult] = await Promise.all([
            db.rpc("can_run_organization_automation", { p_organization_id: organizationId }),
            db.rpc("organization_plan_tier", { p_organization_id: organizationId }),
            db.from("organization_chatwoot_accounts").select("chatwoot_account_id,chatwoot_base_url")
                .eq("organization_id", organizationId).maybeSingle(),
            db.schema("cw").from("meta_capi_configs").select("*")
                .eq("organization_id", organizationId).maybeSingle(),
        ]);
        if (allowedError || tierError || accountResult.error || configResult.error) throw new Error("No se pudo leer la configuración del negocio.");
        if (!accountResult.data || allowed !== true || tier === "trial") {
            return response({ ok: true, sent: false, skipped: true, reason: "El negocio no tiene el envío comercial habilitado." });
        }
        const accountId = Number(accountResult.data.chatwoot_account_id);
        if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new Error("Cuenta de conversación inválida.");
        const config = asObject(configResult.data);
        if (!configResult.data || config.enabled !== true || !cleanText(config.dataset_id)) {
            return response({ ok: true, sent: false, skipped: true, reason: "Meta CAPI no está activo para este negocio." });
        }
        const accessToken = normalizeAccessToken(await getMetaAccessToken(db, organizationId, "meta_capi_access_token", config.access_token));
        if (!accessToken) return response({ ok: true, sent: false, skipped: true, reason: "Falta el token de Meta CAPI." });

        const numericId = Number(conversationId);
        const [conversationResult, referralResult] = await Promise.all([
            db.schema("cw").from("conversations_current_v2")
                .select("external_lead_id,nombre_completo,celular,correo,ciudad,canal,channel_type,contact_source_id")
                .eq("organization_id", organizationId).eq("chatwoot_conversation_id", numericId).maybeSingle(),
            db.schema("cw").from("messages_v2").select("content_attributes")
                .eq("organization_id", organizationId).eq("chatwoot_conversation_id", numericId)
                .not("content_attributes->referral->>ctwa_clid", "is", null)
                .order("created_at_chatwoot", { ascending: true }).limit(1).maybeSingle(),
        ]);
        if (conversationResult.error || referralResult.error) throw new Error("No se pudo consultar el contexto de la conversación.");
        const conversation = asObject(conversationResult.data);
        const storedReferral = asObject(asObject(asObject(referralResult.data).content_attributes).referral);
        const incomingReferral = asObject(body.referral);
        let referral = cleanText(storedReferral.ctwa_clid) ? storedReferral : incomingReferral;
        // La réplica de mensajes puede ir detrás del chat en vivo. En WhatsApp
        // consultamos Chatwoot antes de concluir que no hubo clic de anuncio.
        const prospectiveChannel = normalizeChannel(body.channel || asObject(conversationResult.data).canal || asObject(conversationResult.data).channel_type, "");
        if (body.dryRun !== true && prospectiveChannel === "whatsapp" && cleanText(config.messaging_dataset_id) && !cleanText(referral.ctwa_clid)) {
            const { data: chatwootToken, error: tokenError } = await db.rpc("get_organization_secret", {
                p_organization_id: organizationId, p_secret_key: "chatwoot_api_token",
            });
            if (tokenError || !chatwootToken) throw new Error("No se pudo consultar el origen de la conversación en Chatwoot.");
            const base = cleanText(accountResult.data.chatwoot_base_url || "https://app.chatwoot.com").replace(/\/+$/, "");
            const chatwootUrl = `${base}/api/v1/accounts/${accountId}/conversations/${numericId}/messages`;
            const messagesResponse = await fetch(chatwootUrl, { headers: { api_access_token: chatwootToken } });
            if (!messagesResponse.ok) throw new Error("No se pudo verificar el origen de WhatsApp en Chatwoot.");
            const messagesBody: unknown = await messagesResponse.json();
            const messages = Array.isArray(messagesBody) ? messagesBody :
                Array.isArray(asObject(messagesBody).payload) ? asObject(messagesBody).payload : [];
            const found = messages.map((message: unknown) => asObject(asObject(asObject(message).content_attributes).referral))
                .find((candidate: UnknownRecord) => cleanText(candidate.ctwa_clid));
            if (found) referral = found;
        }
        const lead = asObject(body.lead);
        const publicConfig = {
            eventName: cleanText(config.event_name),
            source: cleanText(config.source) || "chatwoot",
            systemName: cleanText(config.system_name) || "Simplia Leads",
            appointmentStatus: cleanText(config.appointment_status) || "scheduled",
            actionSource: cleanText(config.action_source) || "website",
            defaultChannel: cleanText(config.default_channel) || "whatsapp",
            eventSourceUrl: cleanText(config.event_source_url),
            whatsappBusinessAccountId: cleanText(config.whatsapp_business_account_id),
            pageId: cleanText(config.page_id),
            messagingDatasetId: cleanText(config.messaging_dataset_id),
            // Messenger e Instagram tienen su propio conjunto de datos, colgado de la pagina de
            // Facebook y de la cuenta de Instagram.
            messengerDatasetId: cleanText(config.messenger_dataset_id),
            instagramAccountId: cleanText(config.instagram_account_id),
            instagramDatasetId: cleanText(config.instagram_dataset_id),
            originSystem: "crm_saas",
        };
        const built = await buildCapiPayload({
            kind: "appointment", config: publicConfig,
            lead: {
                conversationId,
                meetingId: cleanText(body.meetingId) || conversationId,
                identityKey: conversation.external_lead_id,
                fullName: cleanText(lead.fullName) || conversation.nombre_completo,
                email: cleanText(lead.email) || conversation.correo,
                phone: cleanText(lead.phone) || conversation.celular,
                city: conversation.ciudad,
                channel: normalizeChannel(body.channel || conversation.canal || conversation.channel_type, publicConfig.defaultChannel),
                // PSID en Messenger, IGSID en Instagram: lo que Chatwoot guarda como
                // contact_inbox.source_id y Meta pide para atribuir esos dos canales.
                channelUserId: body.channelUserId ?? body.channel_user_id ?? conversation.contact_source_id,
            },
            appointment: { date: body.appointmentDate, time: body.appointmentTime },
            attribution: {
                ctwaClid: referral.ctwa_clid,
                adSourceId: referral.source_id,
                adSourceUrl: referral.source_url,
                adHeadline: referral.headline,
            },
            occurredAt: body.occurredAt,
        });
        // Diagnóstico autenticado sin Graph ni escritura. Permite verificar con
        // datos ficticios las dos rutas antes de una campaña real.
        if (body.dryRun === true) return response({
            ok: true, dryRun: true, shouldSend: built.shouldSend,
            destination: built.datasetId || "principal",
            eventName: built.eventName,
            actionSource: asObject(Array.isArray(built.payload?.data) ? built.payload.data[0] : {}).action_source || "",
            reason: built.reason,
        });
        const log = async (status: "success" | "error" | "skipped", errorMessage = "", metaResponse: UnknownRecord = {}) => {
            const { error } = await db.schema("cw").from("meta_capi_events").insert({
                account_id: accountId, organization_id: organizationId, event_kind: "appointment",
                conversation_id: conversationId, meeting_id: built.meetingId,
                event_name: built.eventName, event_id: built.eventId,
                status, test_mode: false, request_payload: built.payload || {},
                response_payload: metaResponse, error_message: errorMessage || null,
                sent_at: status === "skipped" ? null : new Date().toISOString(),
            });
            if (error) console.error("No se pudo registrar el evento Meta CAPI:", error.message);
        };
        if (!built.shouldSend || !built.payload) {
            await log("skipped", built.reason);
            return response({ ok: true, sent: false, skipped: true, reason: built.reason });
        }
        const { data: prior, error: priorError } = await db.schema("cw").from("meta_capi_events")
            .select("id").eq("organization_id", organizationId).eq("event_id", built.eventId)
            .eq("status", "success").limit(1).maybeSingle();
        if (priorError) throw priorError;
        if (prior) return response({ ok: true, sent: false, skipped: true, reason: "La conversión ya fue enviada.", eventId: built.eventId });

        try {
            const metaResponse = await sendPayloadToMeta({ ...config, access_token: accessToken }, built.payload, built.datasetId);
            await log("success", "", metaResponse);
            const { error: stateError } = await db.schema("cw").from("conversations_current_v2")
                .update({ meta_capi_appt_status: "sent", meta_capi_appt_sent_at: new Date().toISOString(), meta_capi_appt_event_id: built.eventId } as any)
                .eq("organization_id", organizationId).eq("chatwoot_conversation_id", numericId);
            if (stateError) console.error("No se pudo marcar la conversión Meta CAPI:", stateError.message);
            return response({ ok: true, sent: true, skipped: false, eventId: built.eventId, eventsReceived: metaResponse.events_received });
        } catch (error) {
            const message = error instanceof Error ? error.message : "Meta rechazó el evento.";
            // El cuerpo saneado de Meta se guarda en la fila: sin el, un rechazo de mensajeria deja
            // solo nuestro texto traducido y el motivo real se pierde (incidente del 2026-12-14).
            const detail = metaCapiErrorDetail(error);
            await log("error", message, detail?.body || {});
            return response({ ok: false, sent: false, error: message }, 502);
        }
    } catch (error) {
        console.error("meta-capi-bot falló:", error instanceof Error ? error.name : "unknown");
        return response({ ok: false, error: "No se pudo procesar el evento Meta CAPI." }, 500);
    }
});
