// Envía las campañas puntuales. Lo dispara pg_cron cada 5 min (`campaign-dispatch-worker`,
// residuo 4 mod 5). Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md
//
// Postgres decide (`claim_campaign_recipients`: tanda debida, campaña enviando,
// plan pagado, ventana todavía abierta, plantilla aprobada, número no excluido) y
// este worker solo envía:
// - ventana abierta → texto por la API de Chatwoot, en la conversación del lead;
// - plantilla       → Graph API con el token del negocio, y una nota privada en
//                     Chatwoot si el número ya tiene conversación, para que el
//                     asesor vea qué se le mandó.
//
// A lo sumo una vez: un destinatario reclamado que no se confirma en 15 min queda
// `failed`, nunca se reintenta a ciegas. Solo los errores transitorios (429/5xx)
// vuelven a la cola, como máximo 3 intentos.
//
// Además, en cada corrida: refresca el estado de las plantillas en revisión,
// cruza respuestas (`reconcile_campaign_replies`) y cierra campañas terminadas.
//
// Las campañas por correo van en un segundo bucle EN PARALELO (email-dispatch.ts,
// docs/campaigns/CAMPANAS_POR_CORREO.md): salen del Gmail o Microsoft 365 del
// negocio, a su ritmo y con su cupo diario, sin competir con WhatsApp.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import {
    buildTemplateSendComponents,
    extractTemplateVariableKeys,
    normalizeTemplateStatus,
    parseMetaTemplate,
    renderTemplateText,
} from "../_shared/whatsapp-template.ts";
import {
    type CampaignVariableMapping,
    findMissingRecipientValues,
    renderWindowMessage,
    resolveRecipientVariables,
} from "../_shared/campaign-model.ts";
import {
    getMessageTemplate,
    loadWhatsappCloudCredentials,
    sendTemplateMessage,
    type WhatsappCloudCredentials,
    WhatsappCloudError,
} from "../_shared/whatsapp-cloud.ts";
import { toJson } from "../_shared/db-typing.ts";
import { type EmailTotals, runEmailCampaigns } from "./email-dispatch.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { routeCampaignAdvisorReplies } from "../_shared/campaign-advisor-routing.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type ClaimedRecipient = Database["public"]["Functions"]["claim_campaign_recipients"]["Returns"][number];

const JOB_NAME = "campaign-dispatch-worker";
const EXPECTED_INTERVAL_MINUTES = 5;
const RUN_BUDGET_MS = 110_000;
const CLAIM_BATCH = 100;
const CONCURRENCY = 8;
const CHATWOOT_TIMEOUT_MS = 15_000;
const TEMPLATE_REFRESH_LIMIT = 30;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const cleanText = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

const jsonResponse = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface ChatwootAccess {
    baseUrl: string;
    accountId: number;
    apiToken: string;
}

class ChatwootSendError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

const createCaches = (supabase: SupabaseClient) => {
    const chatwoot = new Map<string, Promise<ChatwootAccess | null>>();
    const whatsapp = new Map<string, Promise<WhatsappCloudCredentials | null>>();

    const loadChatwoot = async (organizationId: string): Promise<ChatwootAccess | null> => {
        const { data: mapping } = await supabase.from("organization_chatwoot_accounts")
            .select("chatwoot_account_id, chatwoot_base_url").eq("organization_id", organizationId).maybeSingle();
        const accountId = Number(mapping?.chatwoot_account_id);
        if (!Number.isFinite(accountId) || accountId <= 0) return null;
        const { data: token } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });
        const apiToken = cleanText(token);
        if (!apiToken) return null;
        return {
            baseUrl: resolveOrganizationChatwootBaseUrl(mapping?.chatwoot_base_url, Deno.env.get("CHATWOOT_BASE_URL")),
            accountId: Math.trunc(accountId),
            apiToken,
        };
    };

    return {
        chatwoot: (organizationId: string): Promise<ChatwootAccess | null> => {
            let entry = chatwoot.get(organizationId);
            if (!entry) {
                entry = loadChatwoot(organizationId);
                chatwoot.set(organizationId, entry);
            }
            return entry;
        },
        whatsapp: (organizationId: string): Promise<WhatsappCloudCredentials | null> => {
            let entry = whatsapp.get(organizationId);
            if (!entry) {
                entry = loadWhatsappCloudCredentials(supabase, organizationId);
                whatsapp.set(organizationId, entry);
            }
            return entry;
        },
    };
};

type Caches = ReturnType<typeof createCaches>;

const postChatwootMessage = async (
    access: ChatwootAccess,
    conversationId: number,
    content: string,
    isPrivate: boolean,
): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHATWOOT_TIMEOUT_MS);
    try {
        const response = await fetch(
            `${access.baseUrl}/api/v1/accounts/${access.accountId}/conversations/${conversationId}/messages`,
            {
                method: "POST",
                headers: { "Content-Type": "application/json", api_access_token: access.apiToken },
                body: JSON.stringify({ content, message_type: "outgoing", private: isPrivate }),
                signal: controller.signal,
            },
        );
        const text = await response.text();
        if (!response.ok) throw new ChatwootSendError(response.status, `Chatwoot respondió ${response.status}: ${text.slice(0, 300)}`);
        try {
            return cleanText(asRecord(JSON.parse(text)).id);
        } catch {
            return "";
        }
    } catch (error) {
        if (error instanceof ChatwootSendError) throw error;
        throw new ChatwootSendError(503, error instanceof DOMException ? "Chatwoot no respondió a tiempo." : errorMessage(error));
    } finally {
        clearTimeout(timer);
    }
};

type Release = {
    status: "sent" | "failed" | "skipped" | "retry";
    skipReason?: string;
    providerMessageId?: string;
    renderedText?: string;
    error?: string;
};

const release = async (supabase: SupabaseClient, recipientId: string, outcome: Release) => {
    const { error } = await supabase.rpc("release_campaign_recipient", {
        p_recipient_id: recipientId,
        p_status: outcome.status,
        p_skip_reason: outcome.skipReason,
        p_provider_message_id: outcome.providerMessageId,
        p_rendered_text: outcome.renderedText,
        p_error: outcome.error,
    });
    if (error) console.error(JOB_NAME, "release_campaign_recipient", recipientId, error.message);
};

/** Conversación más reciente de un número en Chatwoot, para dejar la nota privada. */
const findConversationForPhone = async (supabase: SupabaseClient, organizationId: string, phoneE164: string) => {
    const digits = phoneE164.replace(/\D/g, "");
    const { data: contacts } = await supabase.schema("cw").from("contacts_current_v2")
        .select("chatwoot_contact_id, phone_number").eq("organization_id", organizationId)
        .ilike("phone_number", `%${digits.slice(-9)}`).limit(10);
    const contactIds = (contacts ?? [])
        .filter((contact) => cleanText(contact.phone_number).replace(/\D/g, "") === digits)
        .map((contact) => contact.chatwoot_contact_id);
    if (contactIds.length === 0) return null;
    const { data: conversation } = await supabase.schema("cw").from("conversations_current_v2")
        .select("chatwoot_conversation_id").eq("organization_id", organizationId).in("chatwoot_contact_id", contactIds)
        .gt("chatwoot_conversation_id", 0).order("last_activity_at_chatwoot", { ascending: false, nullsFirst: false })
        .limit(1).maybeSingle();
    return conversation?.chatwoot_conversation_id ?? null;
};

const sendWindowMessage = async (caches: Caches, recipient: ClaimedRecipient): Promise<Release> => {
    const access = await caches.chatwoot(recipient.organization_id);
    if (!access) return { status: "retry", error: "El negocio no tiene Chatwoot conectado." };
    if (!recipient.chatwoot_conversation_id) return { status: "skipped", skipReason: "conversation_missing" };
    const text = renderWindowMessage(recipient.message_text, recipient.display_name);
    try {
        const id = await postChatwootMessage(access, recipient.chatwoot_conversation_id, text, false);
        return { status: "sent", providerMessageId: id || undefined, renderedText: text };
    } catch (error) {
        const status = error instanceof ChatwootSendError ? error.status : 500;
        if (status === 404) return { status: "skipped", skipReason: "conversation_missing" };
        if (status === 429 || status >= 500) return { status: "retry", error: errorMessage(error) };
        return { status: "failed", error: errorMessage(error) };
    }
};

const sendTemplate = async (supabase: SupabaseClient, caches: Caches, recipient: ClaimedRecipient): Promise<Release> => {
    const credentials = await caches.whatsapp(recipient.organization_id);
    if (!credentials) return { status: "failed", error: "El negocio no tiene WhatsApp Cloud configurado." };
    if (!recipient.phone_e164) return { status: "failed", error: "Sin número de WhatsApp." };
    if (!recipient.template_name) return { status: "skipped", skipReason: "template_not_approved" };

    // source_data: columnas del Excel, o `__lead` (datos de Chatwoot congelados al lanzar; public.campaign_lead_fields).
    const sourceData = asRecord(recipient.source_data);
    const leadFields = Object.fromEntries(Object.entries(asRecord(sourceData.__lead)).map(([key, value]) => [key, cleanText(value)]));
    const values = resolveRecipientVariables(asRecord(recipient.variable_mapping) as CampaignVariableMapping, {
        name: recipient.display_name,
        columns: Object.fromEntries(
            Object.entries(sourceData).filter(([key]) => key !== "__lead").map(([key, value]) => [key, cleanText(value)]),
        ),
        leadFields,
    });
    const draft = { headerText: recipient.template_header ?? "", bodyText: recipient.template_body ?? "" };
    // Un dato vacío sin respaldo («no enviarle») no sale: Meta rechaza el parámetro vacío y un «-» se ve roto.
    const missing = findMissingRecipientValues(
        [...new Set([...extractTemplateVariableKeys(draft.headerText), ...extractTemplateVariableKeys(draft.bodyText)])],
        values,
    );
    if (missing.length > 0) return { status: "skipped", skipReason: "missing_variable" };
    const rendered = [draft.headerText ? renderTemplateText(draft.headerText, values) : "", renderTemplateText(draft.bodyText, values)]
        .filter(Boolean).join("\n\n");

    let messageId: string;
    try {
        messageId = await sendTemplateMessage(credentials.phoneNumberId, credentials.accessToken, {
            to: recipient.phone_e164,
            templateName: recipient.template_name,
            language: recipient.template_language || "es",
            components: buildTemplateSendComponents(draft, values),
        });
    } catch (error) {
        if (error instanceof WhatsappCloudError) {
            return error.retryable ? { status: "retry", error: error.userMessage } : { status: "failed", error: error.userMessage };
        }
        return { status: "retry", error: errorMessage(error) };
    }

    // Nota privada para el asesor: el mensaje salió por fuera de Chatwoot y no se ve en el chat.
    try {
        const conversationId = recipient.chatwoot_conversation_id
            ?? await findConversationForPhone(supabase, recipient.organization_id, recipient.phone_e164);
        const access = conversationId ? await caches.chatwoot(recipient.organization_id) : null;
        if (conversationId && access) {
            await postChatwootMessage(
                access,
                conversationId,
                `📣 Campaña enviada por WhatsApp (plantilla «${recipient.template_name}»):\n\n${rendered}`,
                true,
            );
        }
    } catch (error) {
        console.warn(JOB_NAME, "nota privada", recipient.recipient_id, errorMessage(error));
    }
    return { status: "sent", providerMessageId: messageId, renderedText: rendered };
};

const processRecipient = async (supabase: SupabaseClient, caches: Caches, recipient: ClaimedRecipient) => {
    let outcome: Release;
    try {
        outcome = recipient.kind === "template"
            ? await sendTemplate(supabase, caches, recipient)
            : await sendWindowMessage(caches, recipient);
    } catch (error) {
        outcome = { status: "retry", error: errorMessage(error) };
    }
    await release(supabase, recipient.recipient_id, outcome);
    return outcome.status;
};

const runPool = async <T>(items: T[], worker: (item: T) => Promise<unknown>) => {
    let index = 0;
    const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
        while (index < items.length) {
            const item = items[index];
            index += 1;
            await worker(item);
        }
    });
    await Promise.all(runners);
};

/** Refresca las plantillas en revisión; Meta no avisa por webhook a esta app. */
const refreshPendingTemplates = async (supabase: SupabaseClient, caches: Caches) => {
    const staleBefore = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: rows } = await supabase.from("whatsapp_templates")
        .select("id, organization_id, meta_template_id, last_synced_at")
        .in("status", ["PENDING", "IN_APPEAL"]).is("deleted_at", null).not("meta_template_id", "is", null)
        .or(`last_synced_at.is.null,last_synced_at.lt.${staleBefore}`)
        .order("last_synced_at", { ascending: true, nullsFirst: true }).limit(TEMPLATE_REFRESH_LIMIT);
    let refreshed = 0;
    for (const row of rows ?? []) {
        const credentials = await caches.whatsapp(row.organization_id);
        if (!credentials || !row.meta_template_id) continue;
        try {
            const raw = await getMessageTemplate(row.meta_template_id, credentials.accessToken);
            const parsed = parseMetaTemplate(raw);
            await supabase.from("whatsapp_templates").update({
                status: normalizeTemplateStatus(raw.status),
                category: cleanText(raw.category).toUpperCase() || null,
                rejected_reason: cleanText(raw.rejected_reason) || null,
                quality_score: cleanText(asRecord(raw.quality_score).score) || null,
                variables: toJson(parsed.variables),
                last_synced_at: new Date().toISOString(),
            }).eq("id", row.id);
            refreshed += 1;
        } catch (error) {
            // Se reintenta en la próxima corrida; marcar la hora evita reintentarla en bucle.
            await supabase.from("whatsapp_templates").update({ last_synced_at: new Date().toISOString() }).eq("id", row.id);
            console.warn(JOB_NAME, "refresco de plantilla", row.id, errorMessage(error));
        }
    }
    return refreshed;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = supabaseServiceKey();
    if (!(await verifyServiceCaller(req)).trusted) {
        return jsonResponse({ ok: false, error: "Solo el cron puede ejecutar el envío de campañas." }, 401);
    }
    const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const startedAt = Date.now();
    const totals = { claimed: 0, sent: 0, failed: 0, skipped: 0, retry: 0, templatesRefreshed: 0, replies: 0, completed: 0, advisorAssigned: 0 };

    let email: EmailTotals | null = null;
    try {
        const caches = createCaches(supabase);
        const whatsappLoop = async () => {
            while (Date.now() - startedAt < RUN_BUDGET_MS) {
                const { data: claimed, error } = await supabase.rpc("claim_campaign_recipients", { p_limit: CLAIM_BATCH });
                if (error) throw new Error(`claim_campaign_recipients: ${error.message}`);
                const recipients = claimed ?? [];
                if (recipients.length === 0) break;
                totals.claimed += recipients.length;
                await runPool(recipients, async (recipient) => {
                    const status = await processRecipient(supabase, caches, recipient);
                    totals[status] += 1;
                });
                if (recipients.length < CLAIM_BATCH) break;
            }
        };
        // Correo y WhatsApp en paralelo: un buzón lento no le quita tiempo a WhatsApp.
        const [, emailTotals] = await Promise.all([whatsappLoop(), runEmailCampaigns(supabase, startedAt + RUN_BUDGET_MS)]);
        email = emailTotals;

        totals.templatesRefreshed = await refreshPendingTemplates(supabase, caches);

        const { data: replies, error: replyError } = await supabase.rpc("reconcile_campaign_replies", { p_limit: 2000 });
        if (replyError) throw new Error(`reconcile_campaign_replies: ${replyError.message}`);
        totals.replies = replies ?? 0;

        // Campaña de asesor: las respuestas recién cruzadas pasan a «Leads por atender» de ese asesor. Mejor
        // esfuerzo: un fallo aquí nunca frena el envío ni el cierre de campañas (la fila vuelve a la cola).
        try {
            const routing = await routeCampaignAdvisorReplies(supabase, { deadlineMs: startedAt + RUN_BUDGET_MS });
            totals.advisorAssigned = routing.assigned;
        } catch (routingError) {
            console.error(JOB_NAME, "campaign-advisor-routing:", errorMessage(routingError));
        }

        const { data: completed, error: completeError } = await supabase.rpc("complete_finished_campaigns");
        if (completeError) throw new Error(`complete_finished_campaigns: ${completeError.message}`);
        totals.completed = completed ?? 0;

        await recordCronHeartbeat(supabase, JOB_NAME, EXPECTED_INTERVAL_MINUTES, true, null, { ...totals, email });
        return jsonResponse({ ok: true, ...totals, email, durationMs: Date.now() - startedAt });
    } catch (error) {
        console.error(JOB_NAME, errorMessage(error));
        await recordCronHeartbeat(supabase, JOB_NAME, EXPECTED_INTERVAL_MINUTES, false, errorMessage(error), { ...totals, email });
        return jsonResponse({ ok: false, error: errorMessage(error), ...totals, email }, 500);
    }
});
