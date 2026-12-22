import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { advanceQualifyingTurn, positionForQuestion, promisedHandoff, type QualifyingDecision, type QualifyingRuntimeState, type QualifyingTurn } from "../_shared/qualifying-runtime.ts";
import { isSilentTestConversation } from "../_shared/silent-test-conversation.ts";
import { isOffHoursNoticeEnabledForConversation } from "../_shared/channel-bot.ts";
import { afterBookingRouteChange, asksForPerson, canResumeBooking, fieldFillerKind, interpretQualifyingMessage, planAfterBooking, planHandoffReentry, planRouteChange, planVisitorTurn, type AskQualifierModel } from "../_shared/qualification-turn-policy.ts";
import { classifyVisitorMessage, extractHeldValues, withoutHeldValues } from "../_shared/visitor-message.ts";
import { chatModelParams, resolveBotModel } from "../_shared/bot-model.ts";
import { accountFailureNoticeDetail, businessOwnedOpenAiFailure } from "../_shared/openai-account-failure.ts";
import type { QualifyingCaptureVariable, QualifyingTree } from "../_shared/qualifying-tree.ts";
import { signLeadFileLink } from "../_shared/lead-file-token.ts";
import { applyBotLabels } from "../_shared/bot-labels.ts";
import { parseLabelIntent } from "../_shared/label-policy.ts";
import {
    asksForDayAndTime, branchHoursProblem, computeFreeSlots, isSameBranch, outsideBranchHoursReply, renderAvailabilityWindow,
    type FreeDay, type WeeklyHours,
} from "../_shared/agenda-slots.ts";
import { booksNamedBranch, planBranchOffer, planBranchQuestion, presentQuestion, withoutBranchOffer } from "../_shared/branch-questions.ts";
import { appointmentHasPassed, stampExit } from "../_shared/qualification-case.ts";
import {
    acceptsHumanHandoff, classifyGlobalConversationIntent, extractPersonName, isComplaint, looksLikeInformationRequest,
    classifyFirstMessage, looksLikeConfusion, parsePersonNameParts, standsAloneAsDoubt, titleCaseName,
    wantsToBook, wantsToDeclineField, normalizePhone, withoutChannelCommand,
} from "../_shared/qualification-intent.ts";

// The deterministic matcher runs first, so most turns never reach the classifier.
import { QUALIFICATION_CLASSIFIER_SYSTEM } from "../_shared/qualification-classifier.ts";
import { hasLeadFieldCondition, leadFieldApplies, leadFieldConditionMatches, leadFieldIsRequired, type LeadFieldExitRef } from "../_shared/lead-field-conditions.ts";
import { acceptsContactOffer, contactOfferSettings, DEFAULT_CONTACT_OFFER_TEXT } from "../_shared/contact-offer.ts";
import { addressFormOfConfig, applyAddressForm, DEFAULT_ADDRESS_FORM, type AddressForm } from "../_shared/address-form.ts";
import { LOPD_NOTIFIED_KEY, lopdNoticeDue } from "../_shared/lopd-notice.ts";
import {
    AFTER_CAPTURE_LEAD, LEAD_EXTRACTION_SYSTEM, LEAD_FIELD_LABEL_MAX, LEAD_FIELD_VALUE_MAX, buildLeadExtractionUserContent,
    extractDeterministicLeadValues, groupedLeadFieldLabel, groupedLeadFieldsQuestion, leadChunkHeading, leadFieldTurnMessageId,
    leadMessageChunks, parseLeadExtraction, phoneCandidates, splitsLeadRequest,
    type GroupableLeadField,
} from "../_shared/lead-field-grouping.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

// Solo lo llama n8n con x-bot-runtime-secret. La regla «Marcar SQL» se quitó el 2026-12-08 (SQL v2).
const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "content-type": "application/json; charset=utf-8" },
});

/**
 * Los campos de la respuesta que redacta el MOTOR, y que por eso pasan al trato del negocio
 * (`_shared/address-form.ts`). `question`, `options` y `field.label` quedan fuera a propósito: son las
 * palabras del negocio, no las nuestras, y traducirlas sería reescribir su configuración.
 */
const ENGINE_TEXT_KEYS = ["prompt", "notice", "error", "text", "message"] as const;

/** Un solo embudo de salida: todo lo que el motor le dice al cliente sale en el trato del negocio. */
const withAddressForm = (body: unknown, form: AddressForm): unknown => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return body;
    const next: Record<string, unknown> = { ...(body as Record<string, unknown>), addressForm: form };
    if (form === DEFAULT_ADDRESS_FORM) return next;
    for (const key of ENGINE_TEXT_KEYS) {
        if (typeof next[key] === "string") next[key] = applyAddressForm(next[key] as string, form);
    }
    // El texto de la oferta de contacto solo se traduce si es el nuestro: el que escribió el negocio no.
    if (next.offerContact === DEFAULT_CONTACT_OFFER_TEXT) next.offerContact = applyAddressForm(next.offerContact, form);
    return next;
};

const text = (value: unknown, max = 500): string => String(value ?? "").trim().slice(0, max);
/** How many days ahead a customer can book (2026-10-28). It used to be the first six open days. */
const AVAILABILITY_WINDOW_DAYS = 30;
const uuid = (value: unknown): string | null => {
    const candidate = text(value, 36);
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(candidate)
        ? candidate : null;
};

type RequestRow = {
    id: string;
    organization_id: string;
    project_id: string;
    conversation_id: string;
    prompt_version_id: string;
    tree_snapshot: QualifyingTree;
    lead_fields_snapshot: Array<Record<string, unknown>>;
    state: QualifyingRuntimeState | null;
    status: string;
    revision: number;
    objective: "appointments" | "meetings";
    early_capture_started: boolean;
    early_skipped_fields: string[];
    skipped_fields: string[];
};

type LeadField = Record<string, unknown> & { fieldKey?: string; customKey?: string;
    label?: string; valueType?: string; choiceOptions?: string[]; required?: boolean;
    enabled?: boolean; captureTiming?: string; blocksEarlyFlow?: boolean;
    conditionCaptureVariable?: QualifyingCaptureVariable | null; conditionValues?: string[];
    conditionExitRefs?: LeadFieldExitRef[] };
const leadFieldKey = (field: LeadField) => field.fieldKey === "custom" ? field.customKey : field.fieldKey;
const fieldLabel = (field: LeadField) => text(field.label || ({
    full_name: "nombre completo", email: "correo electrónico", phone: "teléfono",
    identification: "identificación", city: "ciudad", age: "edad",
} as Record<string, string>)[leadFieldKey(field) || ""] || leadFieldKey(field), LEAD_FIELD_LABEL_MAX);
const fieldQuestion = (field: LeadField) => field.valueType === "file"
    ? `Para continuar, suba ${fieldLabel(field)} mediante el enlace privado que le enviaré.`
    : leadFieldKey(field) === "full_name" ? "Para atenderle mejor, ¿me comparte su nombre y apellido?"
    : leadFieldKey(field) === "phone" ? "¿A qué número le podemos contactar?"
    : leadFieldKey(field) === "email" ? "¿A qué correo le enviamos la información y la invitación?"
    : leadFieldKey(field) === "city" ? "¿En qué ciudad se encuentra?"
    : leadFieldKey(field) === "national_id" ? "¿Cuál es su número de identificación?"
    : field.valueType === "choice"
    ? `¿Cuál es ${fieldLabel(field)}? Opciones: ${(field.choiceOptions || []).join(", ")}.`
    : field.valueType === "date"
    ? `¿Cuál es ${fieldLabel(field)}? Indica la fecha en formato AAAA-MM-DD.`
    : `¿Cuál es ${fieldLabel(field)}?`;
const validateLeadValue = (field: LeadField, value: string, country: string | null = null): string | null => {
    const key = leadFieldKey(field);
    if (!value || value.length > 500) return "Necesito una respuesta para este dato.";
    // Any provider (Gmail, Outlook, Hotmail, Yahoo, corporate, educational): only the shape is checked.
    if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())) {
        return "Ese correo no parece válido. ¿Me lo comparte completo, por ejemplo nombre@gmail.com?";
    }
    if (key === "phone" && !normalizePhone(value, country)) {
        return country === "EC"
            ? "Ese número no parece válido. ¿Me lo comparte con sus 10 dígitos, por ejemplo 0991234567?"
            : "Ese número no parece válido. ¿Me lo comparte con el código de su país, por ejemplo +34 612 345 678?";
    }
    // Identification of any length (5-20 letters/digits): never one fixed country format.
    if (key === "national_id" && !/^[A-Za-z0-9-]{5,20}$/.test(value.replace(/[\s.]/g, ""))) {
        return "Esa identificación no parece válida. ¿Me la comparte sin espacios ni puntos?";
    }
    // A city always has letters: a bare number is never stored as one.
    if (key === "city" && !/\p{L}/u.test(value)) return "¿Me indica el nombre de su ciudad?";
    if (field.valueType === "number" && !Number.isFinite(Number(value))) return "Necesito un número válido.";
    if (field.valueType === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Usa el formato AAAA-MM-DD.";
    if (field.valueType === "choice" && !(field.choiceOptions || []).includes(value)) return "Elige una de las opciones indicadas.";
    if (field.valueType === "file") return "Este dato requiere el enlace privado.";
    if (key === "full_name" && !extractPersonName(value).name) {
        return extractPersonName(value).singleName
            ? "Gracias. ¿Me comparte también su apellido?"
            : "¿Me comparte su nombre y apellido, por favor?";
    }
    if (value.length < 2 || /^\d$/.test(value)) return "Necesito el dato completo.";
    return null;
};

/** The real model behind the turn policy. Any failure means "the model could not answer". */
const askQualifierModel = (resolveApiKey: () => Promise<string | null>, model: string): AskQualifierModel => async (input) => {
    const apiKey = await resolveApiKey();
    if (!apiKey) return null;
    try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
            body: JSON.stringify({
                ...chatModelParams(model, 0),
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: QUALIFICATION_CLASSIFIER_SYSTEM },
                    { role: "user", content: JSON.stringify(input) },
                ],
            }),
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return null;
        const payload = await response.json();
        const raw = String(payload?.choices?.[0]?.message?.content || "").trim()
            .replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
    } catch {
        return null;
    }
};

/**
 * Datos del lead pedidos juntos (2026-10-26): correo y teléfono sin modelo; el
 * resto en UNA llamada al modelo del bot con la clave del bot del negocio, solo si
 * quedan datos de texto por resolver. Sin clave o con error, devuelve lo que
 * se pudo leer sin modelo: el motor vuelve a pedir lo obligatorio que falte.
 */
const extractLeadValues = async (
    resolveApiKey: () => Promise<string | null>,
    fields: GroupableLeadField[],
    message: string,
    model: string,
    country: string | null,
): Promise<Record<string, string>> => {
    // A phone that does not validate is left to the model, never taken as given (conversation 19).
    const values = extractDeterministicLeadValues(fields, message, (candidate) => Boolean(normalizePhone(candidate, country)));
    const rest = fields.filter((field) => !values[field.key]);
    if (!rest.length) return values;
    const apiKey = await resolveApiKey();
    if (!apiKey) return values;
    try {
        const response = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
            body: JSON.stringify({
                ...chatModelParams(model, 0),
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: LEAD_EXTRACTION_SYSTEM },
                    { role: "user", content: buildLeadExtractionUserContent(rest, message) },
                ],
            }),
            signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) return values;
        const payload = await response.json();
        return { ...parseLeadExtraction(String(payload?.choices?.[0]?.message?.content || ""), rest.map((field) => field.key)), ...values };
    } catch {
        return values;
    }
};

const handle = async (req: Request, context: { botModel: string | null }): Promise<Response> => {
    // Trato del negocio: viaja en la instantánea publicada, igual que el resto de la configuración del
    // motor. Hasta leerla —y en todo lo que no es una conversación— vale el de siempre, «usted».
    let addressForm: AddressForm = DEFAULT_ADDRESS_FORM;
    const json = (body: unknown, status = 200) => jsonResponse(withAddressForm(body, addressForm), status);
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
    const url = Deno.env.get("SUPABASE_URL") || "";
    const key = supabaseServiceKey();
    if (!url || !key) return json({ error: "Runtime no configurado." }, 503);
    const db = createClient(url, key, { auth: { persistSession: false } });
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json({ error: "JSON inválido." }, 400); }
    const { data: secret, error: secretError } = await db.rpc("get_qualification_runtime_secret");
    if (secretError || !secret || req.headers.get("x-bot-runtime-secret") !== secret) {
        return json({ error: "No autorizado." }, 401);
    }

    try {
        const action = text(body?.action, 40);
        const organizationId = uuid(body?.organizationId);
        const projectId = uuid(body?.projectId);
        const conversationId = text(body?.conversationId, 100);
        if (!organizationId || !projectId || !conversationId) return json({ error: "Identidad de conversación inválida." }, 400);
        // El calendario del negocio falló al crear el evento (2026-10-28): n8n guardó la reserva igual y deja
        // aquí el motivo para el aviso persistente de la app. Va antes de la etapa del motor: también aplica a
        // un negocio sin versión publicada. Se borra al reconectar (los dos callbacks de OAuth) o desconectar.
        if (action === "record_calendar_failure") {
            const provider = text(body?.provider, 20) === "microsoft" ? "microsoft" : "google";
            const integration = provider === "microsoft" ? "microsoft_graph_oauth" : "google_calendar_oauth";
            const { data: row, error: rowError } = await db.from("integration_project_ids").select("id, metadata")
                .eq("organization_id", organizationId).eq("integration", integration)
                .order("updated_at", { ascending: false }).limit(1).maybeSingle();
            if (rowError) throw rowError;
            if (!row) return json({ ok: true, recorded: false });
            const previous = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
            const { error: updateError } = await db.from("integration_project_ids").update({
                metadata: { ...previous, calendar_failure: { at: new Date().toISOString(), provider, message: text(body?.message, 300), conversationId } },
            }).eq("id", row.id);
            if (updateError) throw updateError;
            return json({ ok: true, recorded: true });
        }
        // Una sola etiqueta por conversación (2026-12-08): n8n dice QUÉ pasó en el turno (`intent`) y aquí se
        // decide la etiqueta con las etiquetas y `en_historial` vivos (_shared/label-policy.ts). Antes de la etapa
        // del motor: un negocio sin versión publicada también etiqueta.
        if (action === "apply_bot_labels") {
            const intent = parseLabelIntent(body?.intent);
            if (!intent) return json({ error: "Intención de etiqueta inválida." }, 400);
            return json({ ok: true, ...(await applyBotLabels(db, organizationId, conversationId, intent)) });
        }
        // El asistente no pudo responder con normalidad (2026-11-05): de aquí salen el aviso en la app y el motivo en
        // «Leads para atender». Va antes de la etapa del motor: también aplica a un negocio sin versión publicada.
        if (action === "record_assistant_incident") {
            const kind = text(body?.kind, 20);
            if (!["model_failed", "audio_failed", "out_of_hours"].includes(kind)) return json({ error: "Tipo inválido." }, 400);
            // Prueba silenciosa (2026-12-10): el negocio no ve el aviso en su app ni recibe correo. El cliente de prueba
            // recibe lo mismo que uno real y Simplia sigue enterándose, así que la respuesta a n8n es la de siempre.
            if (await isSilentTestConversation(db, organizationId, conversationId)) {
                return json({ ok: true, notify: true, accountFailure: null, alertSimplia: true, silentTest: true });
            }
            // Un solo aviso de horario por conversación, aunque escriba varios mensajes seguidos.
            if (kind === "out_of_hours") {
                // Decisión P-3 (2026-12-08): queda en el Listado con `fuera_de_horario` para que alguien lo tome;
                // la reemplaza la etiqueta del asistente cuando vuelve a responder. Idempotente; nunca bloquea el aviso.
                try {
                    await applyBotLabels(db, organizationId, conversationId, { kind: "out_of_hours" });
                } catch (labelError) {
                    console.warn("fuera_de_horario", labelError instanceof Error ? labelError.message : labelError);
                }
                // Interruptor del canal (2026-12-15): con «aviso fuera de horario» apagado el cliente no recibe nada.
                // La etiqueta `fuera_de_horario` de arriba se queda: el negocio sigue viendo quién escribió.
                if (!(await isOffHoursNoticeEnabledForConversation(db, organizationId, conversationId))) {
                    return json({ ok: true, notify: false, channelNotice: "off" });
                }
                const { data: recent, error: recentError } = await db.from("assistant_incidents").select("id")
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId).eq("kind", kind)
                    .gte("created_at", new Date(Date.now() - 12 * 3_600_000).toISOString()).limit(1);
                if (recentError) throw recentError;
                if (recent?.length) return json({ ok: true, notify: false });
            }
            // El mensaje de OpenAI puede traer parte de la clave.
            const detail = text(body?.detail, 300).replace(/sk-[A-Za-z0-9_*.-]+/g, "[clave]");
            const { error: insertError } = await db.from("assistant_incidents").insert({
                organization_id: organizationId, conversation_id: conversationId, kind, detail,
            });
            if (insertError) throw insertError;
            const { error: pruneError } = await db.from("assistant_incidents").delete()
                .eq("organization_id", organizationId).lt("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
            if (pruneError) console.warn("assistant_incidents prune", pruneError.message);
            // Sin saldo o clave inválida en la cuenta de OpenAI DEL NEGOCIO (2026-12-02): lo arregla el negocio, no
            // Simplia. n8n no lanza el error (no llega la alerta a Simplia) y el negocio lo sabe por el aviso urgente
            // de la app y por el correo de abajo, que dice la causa. Con la clave de Simplia (prueba, QA o sin
            // registro) sí es nuestra y alerta como siempre. Si leer quién puso la clave falla, también alerta.
            let accountFailure: ReturnType<typeof businessOwnedOpenAiFailure> = null;
            if (kind === "model_failed" || kind === "audio_failed") {
                const { data: keyState, error: keyStateError } = await db.from("organization_openai_bot_key_state")
                    .select("key_source").eq("organization_id", organizationId).maybeSingle();
                if (keyStateError) console.warn("openai key state", keyStateError.message);
                accountFailure = businessOwnedOpenAiFailure({
                    fromOpenAi: body?.source === "openai", detail, keySource: keyState?.key_source ?? null,
                });
            }
            // «Le responderemos por este mismo chat» (2026-11-30): el cliente quedó esperando y alguien tiene que
            // contestarle, así que también se avisa al asesor y al negocio. Lo envía el cron del despachador en
            // menos de 2 minutos, con límite (uno por conversación cada 12 h, 10 por negocio y hora). Si encolar
            // falla, el incidente igual queda registrado: el aviso en la app no depende del correo.
            if (kind === "model_failed") {
                const { error: noticeError } = await db.rpc("enqueue_lead_team_notice", {
                    p_organization_id: organizationId, p_conversation_id: conversationId, p_kind: "model_failed",
                    p_project_id: projectId, p_product_hint: text(body?.productHint, 200) || null,
                    p_detail: accountFailure ? accountFailureNoticeDetail(accountFailure) : null,
                });
                if (noticeError) console.warn("lead_team_notices enqueue", noticeError.message);
            }
            return json({ ok: true, notify: true, accountFailure, alertSimplia: accountFailure === null });
        }
        // Avisos al equipo que no son una derivación del motor (2026-11-30): el asistente prometió una persona
        // sin motor (`handoff_no_engine`) o no pudo guardar una reserva (`booking_failed`). Antes de la etapa
        // del motor a propósito: el primero existe justamente cuando el motor está apagado.
        if (action === "notify_team") {
            const kind = text(body?.kind, 30);
            if (!["handoff_no_engine", "booking_failed"].includes(kind)) return json({ error: "Tipo inválido." }, 400);
            const { data: queued, error: queueError } = await db.rpc("enqueue_lead_team_notice", {
                p_organization_id: organizationId, p_conversation_id: conversationId, p_kind: kind,
                p_project_id: projectId, p_product_hint: text(body?.productHint, 200) || null,
                p_detail: text(body?.detail, 300).replace(/sk-[A-Za-z0-9_*.-]+/g, "[clave]") || null,
            });
            if (queueError) throw queueError;
            const result = (queued ?? {}) as { queued?: boolean; id?: string; reason?: string };
            return json({ ok: true, queued: result.queued === true, teamNoticeId: result.id ?? null, reason: result.reason ?? null });
        }
        const { data: rollout, error: rolloutError } = await db.from("qualification_runtime_rollouts")
            .select("stage,handoff_team_id,bot_model").eq("organization_id", organizationId).maybeSingle();
        if (rolloutError) throw rolloutError;
        // One business can override the model (QA of a new one); otherwise the global setting decides.
        const { data: modelSetting, error: modelSettingError } = await db.from("billing_settings")
            .select("value").eq("key", "bot_model").maybeSingle();
        if (modelSettingError) throw modelSettingError;
        const botModel = resolveBotModel(rollout?.bot_model, modelSetting?.value);
        context.botModel = botModel;
        // Since 2026-10-14 the engine is on for every business: no row means enforce.
        // An explicit "off"/"observe" row still wins (rollback switch).
        const stage = !rollout ? "enforce"
            : rollout.stage === "observe" || rollout.stage === "enforce" ? rollout.stage : "off";
        const handoffTeamId = Number.isSafeInteger(Number(rollout?.handoff_team_id))
            && Number(rollout?.handoff_team_id) > 0 ? Number(rollout?.handoff_team_id) : null;
        if (stage === "off") return json({ stage, action: "disabled", bookingAllowed: null });

        // El modelo escribió «una persona se pondrá en contacto» (PLANTILLA_CLIENTE_TIENE_DUDAS) sin que ninguna
        // regla del motor derivara (2026-11-30). Al cliente ya se le prometió: se registra como derivación real
        // para que el aviso llegue al asesor y al negocio. Motivo `model_promised`, que NO es «pidió una persona»
        // y por tanto no cobra (handoffAskedForPerson, HANDOFF_SQL_2026_10_19). Sin modelo, sin costo.
        if (action === "record_promised_handoff") {
            if (stage !== "enforce") return json({ stage, action: "disabled", notifyHuman: false });
            const promiseId = `${text(body?.messageId, 200) || "sin-id"}#model_promised`;
            for (let retry = 0; retry < 3; retry += 1) {
                const { data: open, error: openError } = await db.from("qualification_requests").select("*")
                    .eq("organization_id", organizationId).eq("project_id", projectId)
                    .eq("conversation_id", conversationId).is("closed_at", null).maybeSingle();
                if (openError) throw openError;
                if (!open) {
                    // Sin solicitud abierta (después de reservar, por ejemplo) no hay derivación que registrar, pero
                    // la promesa sigue en pie: se avisa por la bandeja de avisos al equipo.
                    const { data: queued, error: queueError } = await db.rpc("enqueue_lead_team_notice", {
                        p_organization_id: organizationId, p_conversation_id: conversationId,
                        p_kind: "handoff_no_engine", p_project_id: projectId,
                        p_product_hint: text(body?.productHint, 200) || null,
                    });
                    if (queueError) throw queueError;
                    const result = (queued ?? {}) as { queued?: boolean; id?: string };
                    return json({ stage, action: "team_notice", notifyHuman: false,
                        teamNoticeId: result.queued ? result.id ?? null : null });
                }
                const request = open as RequestRow;
                // Ya derivada, reservada o descartada: el aviso que corresponde ya salió, o no aplica.
                if (["handoff", "reserved", "disqualified"].includes(request.status)) {
                    return json({ stage, action: "already", status: request.status, requestId: request.id, notifyHuman: false });
                }
                const decision = promisedHandoff(request.tree_snapshot, request.state);
                const { data: committed, error: commitError } = await db.rpc("commit_qualification_turn", {
                    p_request_id: request.id,
                    p_message_id: promiseId,
                    p_expected_revision: request.revision,
                    p_state: decision.state,
                    p_action: decision.action,
                    p_selected_option_keys: [],
                    p_response_value: null,
                });
                if (commitError) throw commitError;
                if (committed?.status === "conflict") continue;
                if (committed?.status === "duplicate") {
                    return json({ stage, action: "duplicate", requestId: request.id, notifyHuman: false });
                }
                if (committed?.status !== "ok") return json({ stage, action: committed?.status ?? "error", notifyHuman: false });
                return json({ stage, action: "handoff", status: "handoff", requestId: request.id,
                    handoffReason: "model_promised", notifyHuman: true, bookingAllowed: false });
            }
            return json({ stage, action: "conflict", notifyHuman: false }, 409);
        }

        const getRequest = async (requestId: string): Promise<RequestRow | null> => {
            const { data, error } = await db.from("qualification_requests").select("*")
                .eq("id", requestId).eq("organization_id", organizationId)
                .eq("project_id", projectId).eq("conversation_id", conversationId)
                .maybeSingle();
            if (error) throw error;
            return data as RequestRow | null;
        };
        const resolveBotKey = async (): Promise<string | null> => {
            const { data, error } = await db.rpc("get_organization_secret", {
                p_organization_id: organizationId, p_secret_key: "openai_api_key_bot",
            });
            return error ? null : typeof data === "string" ? data : null;
        };
        const leadFieldProgress = async (request: RequestRow) => {
            const { data, error } = await db.from("lead_request_values")
                .select("field_key").eq("request_id", request.id);
            if (error) throw error;
            const received = new Set((data || []).map((row: { field_key: string }) => row.field_key));
            const fields = (request.lead_fields_snapshot || []) as LeadField[];
            // «Datos generales para pasar al equipo» (2026-11-19): antes de derivar solo se piden los que eligió el
            // negocio (general_scope); correo y ciudad se fuerzan solo para la invitación, que ahí no existe.
            const toTeam = request.state?.handoffAfterData === true;
            const enabled = fields.filter((field) => field.enabled === true
                && leadFieldApplies(field, request.state?.captures, request.state?.path, toTeam, request.state?.handoffFieldKeys))
                // Hacia el equipo, correo y ciudad de una reunión se piden una vez y no traban a nadie.
                .map((field) => ({ ...field, required: leadFieldIsRequired(field, request.objective, toTeam) }));
            const required = enabled.filter((field) => field.required === true);
            if (request.objective === "meetings" && !toTeam) {
                for (const key of ["email", "city"]) {
                    if (!required.some((field) => leadFieldKey(field) === key)) {
                        const field = enabled.find((item) => leadFieldKey(item) === key);
                        if (field) required.push(field);
                        else required.push({ fieldKey: key, enabled: true, required: true, valueType: "text" });
                    }
                }
            }
            // 2026-10-28: aquí había una regla «al menos un medio de contacto» que PROMOVÍA el primer campo de
            // contacto opcional a obligatorio cuando no había correo ni teléfono. Un dato opcional ya no
            // bloquea: se pide una vez en el mensaje agrupado y, si no lo dan, se omite (QA en vivo, Coriesgos:
            // el teléfono «opcional» se exigía y se repetía el recordatorio sin salida).
            const skipped = new Set(request.skipped_fields || []);
            const requiredKeys = new Set(required.map((field) => leadFieldKey(field)));
            const ordered = [...enabled, ...required.filter((field) => !enabled.includes(field))];
            const pending = ordered
                // Lo que se omitió hacia el equipo vuelve a pedirse si ahora va a una reunión, que sí lo necesita.
                .filter((field) => !received.has(leadFieldKey(field) || "")
                    && (requiredKeys.has(leadFieldKey(field)) || !skipped.has(leadFieldKey(field) || "")))
                .map((field) => requiredKeys.has(leadFieldKey(field)) ? { ...field, required: true } : field);
            // «Pedir los datos en varios mensajes»: se muestra la primera tanda pendiente (leadMessageChunks);
            // `pending` sigue trayendo todo para leer lo que el cliente adelante. Los archivos no entran en las
            // tandas: van con su enlace cuando ya no queda nada más.
            const chunks = splitsLeadRequest(request.tree_snapshot?.config)
                ? leadMessageChunks(pending.filter((field) => field.valueType !== "file"), true, (field) => hasLeadFieldCondition(field))
                : [];
            const shown = chunks.length ? chunks[0] : pending;
            return { received, pending, shown, nextField: shown[0] || null };
        };
        const earlyFieldProgress = async (request: RequestRow) => {
            const { data, error } = await db.from("lead_request_values")
                .select("field_key").eq("request_id", request.id);
            if (error) throw error;
            const received = new Set((data || []).map((row: { field_key: string }) => row.field_key));
            const skipped = new Set(request.early_skipped_fields || []);
            const fields = (request.lead_fields_snapshot || []) as LeadField[];
            return fields.find((field) => field.enabled === true
                && leadFieldApplies(field, request.state?.captures, request.state?.path, request.state?.handoffAfterData === true, request.state?.handoffFieldKeys)
                && field.captureTiming === "conversation_start"
                && !received.has(leadFieldKey(field) || "")
                && !skipped.has(leadFieldKey(field) || "")) || null;
        };
        const presentField = async (request: RequestRow, field: LeadField) => {
            const payload: Record<string, unknown> = {
                key: leadFieldKey(field), label: fieldLabel(field),
                valueType: field.valueType || "text", question: fieldQuestion(field),
            };
            if (field.valueType === "file") {
                const linkSecret = Deno.env.get("LEAD_FILE_LINK_SECRET") || "";
                if (!linkSecret) throw new Error("Private file link is not configured.");
                const token = await signLeadFileLink({
                    requestId: request.id, organizationId, fieldKey: leadFieldKey(field) || "",
                    expiresAt: Date.now() + 20 * 60_000,
                }, linkSecret);
                payload.question = `${fieldQuestion(field)}\n${url}/functions/v1/lead-file-upload-api?token=${encodeURIComponent(token)}`;
            }
            return payload;
        };
        // --- 2026-10-15 audit: name in pieces, LOPD once, country-aware validation ---
        type PartialName = { first: string | null; last: string | null };
        const readPartialName = async (requestId: string): Promise<PartialName> => {
            const { data } = await db.from("lead_request_values").select("field_value")
                .eq("request_id", requestId).eq("field_key", "full_name_partial").maybeSingle();
            const value = (data?.field_value || {}) as Record<string, unknown>;
            return { first: typeof value.first === "string" ? value.first : null,
                last: typeof value.last === "string" ? value.last : null };
        };
        const savePartialName = async (request: RequestRow, parts: PartialName, messageId: string) => {
            const { error } = await db.from("lead_request_values").upsert({
                request_id: request.id, field_key: "full_name_partial", field_value: parts,
                source_message_id: messageId, source: "chat", prompt_version_id: request.prompt_version_id,
            }, { onConflict: "request_id,field_key" });
            if (error) throw error;
        };
        const clearPartialName = async (requestId: string) => {
            await db.from("lead_request_values").delete().eq("request_id", requestId).eq("field_key", "full_name_partial");
        };
        /**
         * Name in pieces, wherever the name is asked (at the start or before booking):
         * "jaime" is kept and only the surname is asked; "cevallos" (or "cevallos es mi
         * apellido") completes it. Never asks for "nombre y apellido" again.
         */
        const resolveNameTurn = async (request: RequestRow, message: string, messageId: string) => {
            const parts = parsePersonNameParts(message);
            if (parts.full) return { value: parts.full, prompt: null };
            const partial = await readPartialName(request.id);
            if (parts.first && partial.last) return { value: `${parts.first} ${partial.last}`, prompt: null };
            if (parts.last && partial.first) return { value: `${partial.first} ${parts.last}`, prompt: null };
            if (parts.first && partial.first) return { value: `${partial.first} ${parts.first}`, prompt: null };
            if (!parts.first && !parts.last) return { value: null, prompt: null };
            await savePartialName(request, { first: parts.first, last: parts.last }, messageId);
            return { value: null, prompt: parts.first
                ? `Gracias, ${parts.first}. Ahora solo me falta su apellido. ¿Me lo comparte?`
                : `Gracias. Ahora solo me falta su nombre. ¿Me lo comparte?` };
        };
        /** True exactly once per lead: the LOPD notice is sent, then never again. */
        const claimLopdNotice = async (request: RequestRow, messageId: string): Promise<boolean> => {
            const { data } = await db.from("lead_request_values").select("field_key")
                .eq("request_id", request.id).eq("field_key", LOPD_NOTIFIED_KEY).maybeSingle();
            if (data) return false;
            const { error } = await db.from("lead_request_values").insert({
                request_id: request.id, field_key: LOPD_NOTIFIED_KEY, field_value: new Date().toISOString(),
                source_message_id: messageId, source: "chat", prompt_version_id: request.prompt_version_id,
            });
            return !error;
        };
        /** «Ofrecer contacto con un asesor sin agendar»: true una sola vez por solicitud, como el aviso LOPD. */
        const claimContactOffer = async (request: RequestRow, messageId: string): Promise<boolean> => {
            const { data } = await db.from("lead_request_values").select("field_key")
                .eq("request_id", request.id).eq("field_key", "_contact_offered").maybeSingle();
            if (data) return false;
            const { error } = await db.from("lead_request_values").insert({
                request_id: request.id, field_key: "_contact_offered", field_value: new Date().toISOString(),
                source_message_id: messageId, source: "chat", prompt_version_id: request.prompt_version_id,
            });
            return !error;
        };
        const lopdAlreadyNotified = async (requestId: string): Promise<boolean> => {
            const { data } = await db.from("lead_request_values").select("field_key")
                .eq("request_id", requestId).eq("field_key", LOPD_NOTIFIED_KEY).maybeSingle();
            return Boolean(data);
        };
        /**
         * El aviso sale con el PRIMER dato que el lead comparte (2026-12-15), en la respuesta que pide el siguiente
         * (`ask_field`, que n8n pega desde `PLANTILLA_LOPDP`). Una sola vez por lead: la marca la reserva.
         * Si todo llegó junto, `presentLeadStep` pasa a `ready_to_book` y el aviso lo pega n8n con `lopdPending`.
         */
        const claimLopdWithFirstData = async (request: RequestRow, messageId: string): Promise<boolean> => {
            const { data, error } = await db.from("lead_request_values").select("field_key").eq("request_id", request.id);
            if (error) throw error;
            const keys = (data || []).map((row: { field_key: string }) => row.field_key);
            if (!lopdNoticeDue({ alreadyNotified: keys.includes(LOPD_NOTIFIED_KEY), fieldKeys: keys })) return false;
            return await claimLopdNotice(request, messageId);
        };
        let businessCountryCache: string | null | undefined;
        const resolveBusinessCountry = async (): Promise<string | null> => {
            if (businessCountryCache !== undefined) return businessCountryCache;
            let country: string | null = null;
            try {
                const { data: profile } = await db.from("organization_billing_profiles").select("tax_id_country")
                    .eq("organization_id", organizationId).maybeSingle();
                country = text(profile?.tax_id_country, 2).toUpperCase() || null;
                if (!country) {
                    const { data: agenda } = await db.schema("bre").from("agenda_configs").select("timezone")
                        .eq("project_id", projectId).maybeSingle();
                    if (/^(?:America\/Guayaquil|Pacific\/Galapagos)$/.test(String(agenda?.timezone || ""))) country = "EC";
                }
            } catch (_) {
                country = null;
            }
            businessCountryCache = country;
            return country;
        };
        /** Friendly reason when the visitor refuses a required field (never the same robotic reminder). */
        const requiredFieldExplanation = (field: LeadField) => leadFieldKey(field) === "full_name"
            ? "Entiendo. Le pido su nombre y apellido solo para saber cómo dirigirme a usted y que nuestro asesor sepa con quién conversa. ¿Me lo comparte? Mientras tanto, si tiene alguna duda, con gusto le respondo."
            : `Entiendo. Necesito su ${fieldLabel(field).toLowerCase()} para poder coordinar su atención con el asesor; solo lo usamos para eso. ¿Me lo comparte? Si tiene alguna duda mientras tanto, con gusto le respondo.`;
        /** Does the message look like an attempt to give this field at all? */
        const looksLikeFieldAttempt = (field: LeadField, message: string) => {
            const key = leadFieldKey(field);
            if (key === "phone") return message.replace(/\D/g, "").length >= 6;
            if (key === "email") return /@/.test(message) || /\b(?:gmail|hotmail|outlook|yahoo|icloud|live)\b/i.test(message);
            if (key === "full_name") {
                const parts = parsePersonNameParts(message);
                return Boolean(parts.full || parts.first || parts.last);
            }
            if (key === "national_id") return /[A-Za-z0-9]{5,}/.test(message.replace(/[\s.-]/g, ""));
            if (field.valueType === "number") return /\d/.test(message);
            const folded = message.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
            return !/[?¿]/.test(message) && message.trim().split(/\s+/).length <= 6
                && !looksLikeInformationRequest(message) && !looksLikeConfusion(message)
                && !/\b(?:nunca|no me (?:dijiste|dijo|dijeron)|por que|ya te|ya le|ya les|no se|no entiendo)\b/.test(folded);
        };
        const normalizeLeadValue = (field: LeadField, value: string, country: string | null) => {
            const key = leadFieldKey(field);
            if (key === "phone") return normalizePhone(value, country) || value.trim();
            if (key === "email") return value.trim().toLowerCase();
            if (key === "full_name") return titleCaseName(value);
            if (key === "national_id") return value.replace(/[\s.]/g, "").toUpperCase();
            return value.trim();
        };

        /**
         * Contact details given before being asked: «Soy Ana Pérez, 099…, quiero cotizar» used to be asked
         * for all of them again. Only for fields this business collects, and only if they are valid.
         */
        const holdLeadValues = async (request: RequestRow, message: string, messageId: string) => {
            const country = /\d[\d\s().-]{5,}\d/.test(message) ? await resolveBusinessCountry() : null;
            const held = extractHeldValues(message, country);
            if (!held.email && !held.phone && !held.fullName && !held.firstName) return;
            const fields = (request.lead_fields_snapshot || []) as LeadField[];
            const collected = (key: string): LeadField | null => fields.find((field) => field.enabled === true && leadFieldKey(field) === key)
                || (key === "email" && request.objective === "meetings" ? { fieldKey: "email", enabled: true, required: true, valueType: "text" } : null);
            const rows = [];
            for (const [key, value] of [["email", held.email], ["phone", held.phone], ["full_name", held.fullName]] as const) {
                const field = value ? collected(key) : null;
                if (!field || !value || validateLeadValue(field, value, country)) continue;
                rows.push({ request_id: request.id, field_key: key, field_value: normalizeLeadValue(field, value, country),
                    source_message_id: messageId, source: "chat", prompt_version_id: request.prompt_version_id });
            }
            if (rows.length) {
                const { error } = await db.from("lead_request_values").upsert(rows, { onConflict: "request_id,field_key" });
                if (error) throw error;
            }
            if (held.firstName && !held.fullName && collected("full_name")) {
                await savePartialName(request, { first: held.firstName, last: null }, messageId);
            }
        };

        /** Los datos que se piden juntos: todos menos archivos (necesitan enlace propio). */
        const groupableFields = (fields: LeadField[]): GroupableLeadField[] => fields
            .filter((field) => field.valueType !== "file")
            .map((field) => ({ key: leadFieldKey(field) || "", label: fieldLabel(field),
                valueType: String(field.valueType || "text"), required: field.required === true }));
        /**
         * Pregunta del siguiente paso de datos. Con dos o más pendientes se piden
         * TODOS en un solo mensaje y sin decir cuáles son opcionales (2026-10-26);
         * `field` sigue siendo el primero para no romper a n8n, y `fields` trae la lista.
         */
        const presentLeadFields = async (request: RequestRow, pending: LeadField[], lead?: string, asList = false) => {
            const field = await presentField(request, pending[0]);
            const group = groupableFields(pending);
            if (group.length < (asList ? 1 : 2) || pending[0].valueType === "file") return { field, fields: group };
            const labels = group.map((item) => groupedLeadFieldLabel(item.key, item.label));
            return { field: { ...field, question: groupedLeadFieldsQuestion(labels, lead) },
                fields: group.map((item) => ({ ...item, label: groupedLeadFieldLabel(item.key, item.label) })) };
        };
        /**
         * Lo que se pide ahora. Con «varios mensajes», el encabezado de cada tanda lo decide el código
         * (leadChunkHeading): «aún necesito» si repite algo de la que se mostró, «Ahora…» si es nueva.
         */
        const presentCurrentLeadMessage = async (
            request: RequestRow, progress: Awaited<ReturnType<typeof leadFieldProgress>>,
            lead?: string, previousShownKeys?: string[],
        ) => {
            if (!splitsLeadRequest(request.tree_snapshot?.config) || !progress.shown.length) {
                return presentLeadFields(request, progress.shown, lead);
            }
            const keys = progress.shown.map((field) => leadFieldKey(field) || "");
            const heading = leadChunkHeading({
                afterCapture: lead === AFTER_CAPTURE_LEAD,
                overlapsPrevious: (previousShownKeys ?? []).some((key) => keys.includes(key)),
                routeOnly: progress.shown.every((field) => hasLeadFieldCondition(field)),
                product: request.state?.captures?.producto_interes,
            });
            // «Ahora…» y «Para su…» van en lista aunque quede un solo dato; «aún necesito» como siempre.
            return presentLeadFields(request, progress.shown, heading ?? lead, heading !== undefined && heading !== AFTER_CAPTURE_LEAD);
        };
        /**
         * «Pedir datos antes de pasar al equipo» (2026-11-18): con los datos completos, la solicitud pasa al
         * equipo como la opción configurada (`configured_option`), sin horarios ni cobro de SQL. El aviso lo
         * encola el disparador de `qualification_turns` (queue_qualification_handoff).
         */
        const handoffAfterData = async (request: RequestRow, duplicate: boolean, turnMessageId?: string) => {
            const state: QualifyingRuntimeState = {
                ...(request.state as QualifyingRuntimeState),
                status: "handoff", nodeKey: null, attempts: 0, pendingOptionKeys: [],
            };
            let committedNow = false;
            if (turnMessageId && !duplicate) {
                const { data: committed, error } = await db.rpc("commit_qualification_turn", {
                    p_request_id: request.id,
                    // Its own id: the data turn already used the message id.
                    p_message_id: `${turnMessageId}#handoff_after_data`,
                    p_expected_revision: request.revision,
                    p_state: state,
                    p_action: "handoff",
                    p_selected_option_keys: [],
                    p_response_value: null,
                });
                if (error) throw error;
                committedNow = committed?.status === "ok";
            }
            // El aviso de protección de datos viaja con la derivación (2026-12-15): quien dio todos sus datos en un solo
            // mensaje no pasó por ninguna pregunta que lo llevara. Una vez por lead: un reintento no lo repite, y si ya
            // salió con un dato anterior tampoco (n8n lo pega con `lopdPending`, `QUALIFICATION_DIRECT_REPLY`).
            const lopdPending = committedNow && Boolean(turnMessageId) && await claimLopdWithFirstData(request, turnMessageId as string);
            return {
                stage, handoffTeamId, requestId: request.id, promptVersionId: request.prompt_version_id,
                action: "handoff", status: "handoff", duplicate: !committedNow, notifyHuman: committedNow,
                lopdPending: lopdPending ? true : undefined,
                // «Sin respuesta clara» que pide datos conserva su motivo (no_match); una opción, configured_option.
                handoffReason: request.state?.handoffReason === "no_match" ? "no_match" : "configured_option", handoffAfterData: true, noted: false,
                question: null, selectedOptionKeys: [], captures: state.captures || {},
                bookingAvailable: canResumeBooking(request.tree_snapshot, state), bookingAllowed: false,
            };
        };
        /**
         * `offerMessageId`: solo las llamadas cuya respuesta llega tal cual al cliente lo pasan, para que la
         * oferta de contacto (una vez por solicitud) no se gaste en un paso que no se muestra. También es el
         * mensaje con el que se registra la derivación de «Pedir datos antes de pasar al equipo».
         */
        const presentLeadStep = async (
            request: RequestRow, duplicate = false, lead?: string, previousShownKeys?: string[], offerMessageId?: string,
        ) => {
            const progress = await leadFieldProgress(request);
            const { nextField } = progress;
            const offer = contactOfferSettings(request.tree_snapshot?.config);
            // Quien ya va a pasar al equipo no recibe la oferta de contacto: es lo que va a pasar.
            const toTeam = request.state?.handoffAfterData === true;
            const offerNow = async (moment: "data" | "booking") => offer.enabled && offer.moment === moment && !toTeam
                && Boolean(offerMessageId) && !duplicate && await claimContactOffer(request, offerMessageId as string);
            if (nextField) return {
                stage, requestId: request.id, status: request.status,
                action: "ask_field", duplicate, bookingAllowed: false,
                // Solo las respuestas que llegan tal cual al cliente reservan el aviso (como la oferta de contacto).
                lopd: Boolean(offerMessageId) && !duplicate && await claimLopdWithFirstData(request, offerMessageId as string) ? true : undefined,
                objective: request.objective, product: request.state?.captures?.producto_interes || null,
                ...(await presentCurrentLeadMessage(request, progress, lead, previousShownKeys)),
                offerContact: await offerNow("data") ? offer.text : undefined,
                // n8n etiqueta `tiene_dudas` y no `interesado` (PIPELINE_STAGE_MATCHER, HANDOFF_AFTER_DATA_2026_11_18).
                handoffAfterData: toTeam || undefined,
            };
            if (toTeam) return await handoffAfterData(request, duplicate, offerMessageId);
            const { data, error } = await db.rpc("authorize_qualification_booking", { p_request_id: request.id });
            if (error) throw error;
            // Lead data already captured by the engine goes to the model, so the booking
            // conversation never asks again for the city, email or phone (2026-10-14).
            const { data: values, error: valuesError } = await db.from("lead_request_values")
                .select("field_key,field_value").eq("request_id", request.id);
            if (valuesError) throw valuesError;
            const names: Record<string, string> = { full_name: "nombre", phone: "teléfono", email: "correo",
                city: "ciudad", national_id: "identificación", age: "edad" };
            const knownFields = Object.fromEntries((values || [])
                .filter((row: { field_key: string }) => !row.field_key.startsWith("_") && row.field_key !== "full_name_partial")
                .map((row: { field_key: string; field_value: string }) =>
                    [names[row.field_key] || row.field_key, text(row.field_value, LEAD_FIELD_VALUE_MAX)]));
            // What the visitor chose in the filter questions, so the confirmation never repeats an
            // earlier product from the chat history (2026-11-05).
            const chosenProduct = text(request.state?.captures?.producto_interes, 200);
            if (chosenProduct) knownFields["producto de interés"] = chosenProduct;
            // Real free slots computed in code: the model only offers and accepts these.
            // En citas manda la sede que eligió en las preguntas: su horario y las reservas de esa sede.
            const branch = request.objective === "appointments" ? request.state?.location ?? null : null;
            if (branch) knownFields["sede elegida"] = branch.name;
            let durationMinutes = 30;
            let freeSlots: { timezone: string; days: FreeDay[];
                window?: { days: number; intervalMinutes: number; list: FreeDay[]; text: string } } | null = null;
            try {
                const { data: agenda } = await db.schema("bre").from("agenda_configs")
                    .select("timezone,start_interval_minutes,duration_minutes,capacity_per_slot,weekly_hours")
                    .eq("project_id", projectId).maybeSingle();
                if (agenda?.weekly_hours || (agenda && branch)) {
                    const since = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
                    const { data: booked } = await db.from("scheduled_appointments")
                        .select("appointment_date,appointment_time,agency").eq("bre_project_id", projectId)
                        .in("status", ["scheduled", "pending_payment"]).gte("appointment_date", since);
                    durationMinutes = Number(agenda.duration_minutes) || 30;
                    const timezone = text(agenda.timezone, 60) || "America/Guayaquil";
                    const intervalMinutes = Number(agenda.start_interval_minutes) || 30;
                    const slotOptions = {
                        timezone, intervalMinutes,
                        durationMinutes,
                        capacity: Number(agenda.capacity_per_slot) || 1,
                        weeklyHours: (branch?.weeklyHours ?? agenda.weekly_hours) as WeeklyHours,
                        booked: (booked || []).filter((row) => !branch || isSameBranch(row.agency, branch.name)).map((row) => ({
                            date: String(row.appointment_date || ""), time: String(row.appointment_time || "") })),
                        now: new Date(),
                    };
                    // The short list (first days, every start) is what the model OFFERS. The window is the
                    // compact view of the next 30 days it ACCEPTS from (2026-10-28): before, only the first
                    // six open days existed for it, so "el jueves 12" was refused with the day empty.
                    const windowDays = computeFreeSlots({ ...slotOptions, horizonDays: AVAILABILITY_WINDOW_DAYS, maxDays: AVAILABILITY_WINDOW_DAYS });
                    freeSlots = { timezone, days: computeFreeSlots(slotOptions),
                        // `list` feeds the code that resolves the day and hour the customer asked for;
                        // `text` is the compact view the model reads for anything code cannot resolve.
                        window: { days: AVAILABILITY_WINDOW_DAYS, intervalMinutes, list: windowDays,
                            text: renderAvailabilityWindow(windowDays, intervalMinutes) } };
                }
            } catch (slotError) {
                console.warn("free slots unavailable", slotError instanceof Error ? slotError.message : slotError);
            }
            // n8n la agrega en código a la respuesta del modelo (CONTACT_OFFER_2026_11_18 en BOT_PARSE_RESPONSE).
            const offerContact = data?.allowed === true && await offerNow("booking") ? offer.text : undefined;
            return { stage, requestId: request.id, status: request.status, offerContact,
                action: "ready_to_book", duplicate, bookingAllowed: data?.allowed === true,
                missingFields: data?.missingFields || [], knownFields, freeSlots,
                // n8n la usa en la confirmación y no deja guardar fuera de su horario (SEDE_Y_HORARIO_2026_12_21).
                ...(branch ? { location: branch, durationMinutes } : {}),
                objective: request.objective, product: request.state?.captures?.producto_interes || null,
                // LOPD not sent at the start (no early identification): n8n sends it once, right
                // before the booking confirmation.
                lopdPending: !(await lopdAlreadyNotified(request.id)) };
        };

        /** Las citas de esta conversación que siguen en pie, para saber si la última ya pasó. */
        const bookingHasPassed = async (): Promise<boolean> => {
            const { data, error } = await db.from("scheduled_appointments")
                .select("appointment_date,appointment_time,business_timezone,status")
                .eq("bre_project_id", projectId).eq("conversation_id", conversationId).neq("status", "cancelled")
                .order("appointment_date", { ascending: false }).limit(20);
            if (error) throw error;
            return appointmentHasPassed(data || []);
        };
        /** La sede de la última cita, para que mover su hora también respete el horario de esa sede. */
        const bookedBranch = async (state: QualifyingRuntimeState | null | undefined) => {
            const branch = state?.location;
            if (!branch) return {};
            const { data } = await db.schema("bre").from("agenda_configs").select("duration_minutes").eq("project_id", projectId).maybeSingle();
            return { location: branch, durationMinutes: Number(data?.duration_minutes) || 30 };
        };
        /**
         * El equipo ya resolvió ese caso: el lead salió de «Leads por atender» después de la respuesta que lo llevó ahí.
         * Si lo devolvió una persona (`returned_by`), sigue abierto. Misma regla que `qualification_sql_case_open`.
         */
        const caseResolvedByTeam = async (request: RequestRow): Promise<boolean> => {
            const since = request.state?.exit?.at;
            if (!since) return false;
            const { data, error } = await db.from("lead_history_entries").select("returned_at,returned_by,exit_label,event_date")
                .eq("organization_id", organizationId).eq("conversation_id", conversationId).gt("closed_at", since)
                // «Cambió de producto» no resuelve el caso: el lead sigue en manos del equipo (migración 20261221150000).
                .neq("origin", "product_change")
                .order("closed_at", { ascending: false }).limit(1).maybeSingle();
            if (error) throw error;
            if (!data || (data.returned_at && data.returned_by)) return false;
            // Una persona le agendó una cita que todavía no llega.
            return !(data.exit_label === "cita_agendada_humano" && data.event_date
                && String(data.event_date) >= new Date(Date.now() - 12 * 3_600_000).toISOString().slice(0, 10));
        };

        if (action === "advance") {
            const messageId = text(body?.messageId, 200);
            const rawMessage = text(body?.message, 2000);
            // «/start» + lo que el cliente escribió después llegan juntos: el mensaje es lo de después.
            const fullMessage = withoutChannelCommand(rawMessage) || rawMessage;
            // What they want is read without their contact details: a name, a phone and an email took the
            // room of «quiero cotizar» and nothing got chosen. The data step reads the whole message.
            const message = withoutHeldValues(fullMessage) || fullMessage;
            const turnIntent = text(body?.intent, 20);
            if (!messageId || !message || (turnIntent && !["advance", "information", "answer", "cancel", "human_request"].includes(turnIntent))) {
                return json({ error: "Turno inválido." }, 400);
            }
            let turn: QualifyingTurn | null = turnIntent ? {
                text: message,
                intent: turnIntent as QualifyingTurn["intent"],
                selectedOptionKeys: Array.isArray(body?.selectedOptionKeys)
                    ? body.selectedOptionKeys.map((key: unknown) => text(key, 40)).slice(0, 8) : undefined,
                interpretedFreeText: typeof body?.interpretedFreeText === "string"
                    ? text(body.interpretedFreeText, 500) : undefined,
            } : null;
            const globalIntent = classifyGlobalConversationIntent(message);
            const visitorKind = classifyVisitorMessage(message);
            const { data: priorOffer, error: offerError } = await db.from("qualification_handoff_offers")
                .select("message_id,offered_at").eq("organization_id", organizationId)
                .eq("conversation_id", conversationId).maybeSingle();
            if (offerError) throw offerError;
            const offerRecent = priorOffer && Date.now() - new Date(priorOffer.offered_at).getTime() < 30 * 60_000;
            if (globalIntent === "human_request" || (offerRecent && acceptsHumanHandoff(message))) {
                turn = { text: message, intent: "human_request" };
                if (priorOffer) await db.from("qualification_handoff_offers").delete()
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId);
            }
            let doubtOnActiveQuestion = false;
            if (globalIntent === "human_doubt") {
                // Already handed off: explain instead of offering a second handoff.
                const { data: openRequest, error: openRequestError } = await db.from("qualification_requests")
                    .select("id,status,state").eq("organization_id", organizationId).eq("project_id", projectId)
                    .eq("conversation_id", conversationId).is("closed_at", null).maybeSingle();
                if (openRequestError) throw openRequestError;
                // "No entiendo" in front of a filter question means the question needs
                // explaining (2026-10-15), not that the visitor wants a person. "Tengo dudas" or
                // "esto no sirve" do offer one: they used to count as a failed answer (2026-11-05).
                doubtOnActiveQuestion = openRequest?.status === "active"
                    && Boolean((openRequest.state as Record<string, unknown> | null)?.nodeKey)
                    && (looksLikeConfusion(message) || !standsAloneAsDoubt(message));
            }
            if (globalIntent === "human_doubt" && !doubtOnActiveQuestion) {
                const { data: openRequest, error: openRequestError } = await db.from("qualification_requests")
                    .select("id,status").eq("organization_id", organizationId).eq("project_id", projectId)
                    .eq("conversation_id", conversationId).is("closed_at", null).maybeSingle();
                if (openRequestError) throw openRequestError;
                if (openRequest?.status === "handoff") {
                    return json({ stage, requestId: openRequest.id, status: "handoff",
                        action: "answer_catalog", bookingAllowed: false });
                }
                if (!priorOffer || priorOffer.message_id !== messageId) {
                    const { error } = await db.from("qualification_handoff_offers").upsert({
                        organization_id: organizationId, conversation_id: conversationId,
                        message_id: messageId, offered_at: new Date().toISOString(),
                    });
                    if (error) throw error;
                }
                return json({ stage, action: "offer_handoff", bookingAllowed: false,
                    reason: isComplaint(message) ? "complaint" : "doubt",
                    duplicate: priorOffer?.message_id === messageId });
            }
            if (offerRecent && (/^(no|no gracias|no quiero|mejor no|ahora no|prefiero seguir|sigamos)$/i.test(message.trim())
                || visitorKind === "declines_person")) {
                await db.from("qualification_handoff_offers").delete()
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId);
                const { data: pending } = await db.from("qualification_requests").select("state,tree_snapshot")
                    .eq("organization_id", organizationId).eq("project_id", projectId)
                    .eq("conversation_id", conversationId).is("closed_at", null).maybeSingle();
                const question = pending?.tree_snapshot?.questions?.find((item: { nodeKey: string }) =>
                    item.nodeKey === pending?.state?.nodeKey);
                return json({ stage, action: "offer_declined", bookingAllowed: false,
                    question: question ? { text: question.question, options: presentQuestion(question).options } : null });
            }
            // The offer stood for the message right after it: a «sí» later on answers something else
            // and used to hand the visitor off for the next 30 minutes (2026-11-05).
            if (priorOffer && priorOffer.message_id !== messageId) {
                await db.from("qualification_handoff_offers").delete()
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId);
            }
            // After a confirmed booking the request is closed ('reserved'). Follow-ups
            // (cancel, reschedule, questions, thanks) belong to the regular assistant,
            // exactly as before the engine existed; only a new booking or a request for
            // a person opens a new request, and it inherits the data already given.
            let carryFromRequestId: string | null = null;
            // Another option of the tree after booking: the new request starts on that route.
            let afterBookingPlan: ReturnType<typeof afterBookingRouteChange> = null;
            {
                const { data: openNow, error: openNowError } = await db.from("qualification_requests")
                    .select("id").eq("organization_id", organizationId).eq("project_id", projectId)
                    .eq("conversation_id", conversationId).is("closed_at", null).maybeSingle();
                if (openNowError) throw openNowError;
                if (!openNow && body?.newRequest !== true) {
                    const { data: lastBooked, error: lastBookedError } = await db.from("qualification_requests")
                        .select("id,status,state,tree_snapshot").eq("organization_id", organizationId).eq("project_id", projectId)
                        .eq("conversation_id", conversationId).not("closed_at", "is", null)
                        .order("closed_at", { ascending: false }).limit(1).maybeSingle();
                    if (lastBookedError) throw lastBookedError;
                    if (lastBooked?.status === "reserved") {
                        const bookingPassed = await bookingHasPassed();
                        const after = planAfterBooking({ tree: lastBooked.tree_snapshot as unknown as QualifyingTree,
                            state: lastBooked.state as unknown as QualifyingRuntimeState | null, message, bookingPassed });
                        if (turn?.intent !== "human_request" && after === "stay") {
                            return json({ stage: "off", action: "disabled", reason: "booked", bookingAllowed: null,
                                ...(await bookedBranch(lastBooked.state as unknown as QualifyingRuntimeState | null)) });
                        }
                        carryFromRequestId = lastBooked.id;
                        if (turn?.intent !== "human_request") {
                            afterBookingPlan = afterBookingRouteChange({ tree: lastBooked.tree_snapshot as unknown as QualifyingTree,
                                state: lastBooked.state as unknown as QualifyingRuntimeState | null, message, bookingPassed });
                        }
                    }
                }
            }
            // A changed answer leaves data that only applied to the abandoned route: it must not be
            // repeated in the confirmation or count as already given (2026-11-05).
            const forgetAbandonedRouteValues = async (request: RequestRow) => {
                const stale = ((request.lead_fields_snapshot || []) as LeadField[])
                    .filter((field) => !leadFieldConditionMatches(field, request.state?.captures, request.state?.path))
                    .map((field) => leadFieldKey(field) || "").filter(Boolean);
                if (!stale.length) return;
                const { error } = await db.from("lead_request_values").delete().eq("request_id", request.id)
                    .in("field_key", [...stale, ...stale.map((key) => `_invalid_${key}`)]);
                if (error) throw error;
            };
            // Null means another message won the race: the caller retries from the fresh request.
            const commitDecision = async (request: RequestRow, decision: QualifyingDecision,
                decisionTurn: QualifyingTurn, routeChangedTo?: string): Promise<Response | null> => {
                const { data: committed, error: commitError } = await db.rpc("commit_qualification_turn", {
                    p_request_id: request.id,
                    p_message_id: messageId,
                    p_expected_revision: request.revision,
                    p_state: stampExit(decision.state, messageId),
                    p_action: decision.action,
                    p_selected_option_keys: decision.selectedOptionKeys,
                    p_response_value: decision.action === "ask" || decision.action === "answer_catalog" ? null : message,
                });
                if (commitError) throw commitError;
                if (committed?.status === "conflict") return null;
                if (committed?.status === "duplicate") {
                    const latest = committed.request as RequestRow;
                    if (latest.status === "qualified" || latest.status === "bypass") {
                        return json(await presentLeadStep(latest, true));
                    }
                    const active = latest.tree_snapshot.questions.find((item) =>
                        item.nodeKey === latest.state?.nodeKey);
                    return json({ stage,
                        requestId: latest.id,
                        handoffTeamId,
                        action: latest.status === "active" && active ? "ask" : latest.status,
                        duplicate: true,
                        status: latest.status, nodeKey: latest.state?.nodeKey ?? null,
                        bookingAllowed: false,
                        question: active ? presentQuestion(active) : null,
                    });
                }
                if (committed?.status !== "ok") return json({ stage, action: "handoff", bookingAllowed: false, handoffTeamId }, 409);
                if (routeChangedTo) await forgetAbandonedRouteValues(committed.request as RequestRow);
                if (decision.action === "qualified" || decision.action === "bypass") {
                    // First data request after the filter questions carries a transition
                    // ("para coordinar su reunión necesito unos datos"), live QA 2026-10-15.
                    return json({ ...(await presentLeadStep(committed.request as RequestRow, false, undefined, undefined, messageId)),
                        transition: !routeChangedTo, routeChangedTo });
                }
                return json({ stage,
                    handoffTeamId,
                    requestId: request.id, promptVersionId: (committed.request as Record<string, unknown>).prompt_version_id,
                    action: decision.action, status: decision.state?.status || "active",
                    notifyHuman: decision.action === "handoff" && request.status !== "handoff",
                    noted: decision.noted === true,
                    routeChangedTo,
                    // Why it was handed off: only an explicit request for a person counts as SQL
                    // (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md, PLANTILLA_CLIENTE_TIENE_DUDAS).
                    handoffReason: decision.action === "handoff"
                        ? (decisionTurn.intent === "human_request" ? "human_request"
                            : (decision.selectedOptionKeys || []).length ? "configured_option" : "no_match")
                        : undefined,
                    question: decision.question ? presentQuestion(decision.question) : null,
                    selectedOptionKeys: decision.selectedOptionKeys,
                    captures: decision.state?.captures || {},
                    messageKind: decision.messageKind,
                    bookingAvailable: decision.action === "handoff" ? canResumeBooking(request.tree_snapshot, decision.state) : undefined,
                    bookingAllowed: false,
                });
            };
            let newRequest = body?.newRequest === true;
            for (let retry = 0; retry < 5; retry += 1) {
                const { data: opened, error: openError } = await db.rpc("open_qualification_request", {
                    p_organization_id: organizationId,
                    p_project_id: projectId,
                    p_conversation_id: conversationId,
                    p_new_request: newRequest,
                });
                newRequest = false;
                if (carryFromRequestId && opened?.status === "ok" && opened.request?.id
                    && opened.request.id !== carryFromRequestId) {
                    // Same visitor, same conversation: name, phone, email and city carry over. What only
                    // applied to that route (a plate, some ages) belongs to that booking, not to this one.
                    const { data: previous, error: previousError } = await db.from("lead_request_values")
                        .select("field_key,field_value,source_message_id,source")
                        .eq("request_id", carryFromRequestId);
                    if (previousError) throw previousError;
                    const { data: bookedRequest, error: bookedRequestError } = await db.from("qualification_requests")
                        .select("lead_fields_snapshot").eq("id", carryFromRequestId).maybeSingle();
                    if (bookedRequestError) throw bookedRequestError;
                    const routeBound = new Set(((bookedRequest?.lead_fields_snapshot || []) as unknown as LeadField[])
                        .filter((field) => !leadFieldConditionMatches(field, {}, []))
                        .map((field) => leadFieldKey(field) || ""));
                    const general = (previous || []).filter((row) => !routeBound.has(row.field_key)
                        && row.field_key !== "full_name_partial" && !row.field_key.startsWith("_invalid_"));
                    if (general.length) {
                        const { error: carryError } = await db.from("lead_request_values").upsert(
                            general.map((row) => ({
                                request_id: opened.request.id, field_key: row.field_key, field_value: row.field_value,
                                source_message_id: row.source_message_id, source: row.source,
                                prompt_version_id: opened.request.prompt_version_id,
                            })),
                            { onConflict: "request_id,field_key", ignoreDuplicates: true });
                        if (carryError) throw carryError;
                    }
                    carryFromRequestId = null;
                }
                if (openError) throw openError;
                if (opened?.status === "handoff_configuration") {
                    // No published version with a tree snapshot yet: the business keeps the
                    // regular assistant (never a handoff message) until it publishes one.
                    return json({ stage: "off", action: "disabled", reason: "no_published_snapshot", bookingAllowed: null });
                }
                const request = opened?.request as RequestRow | undefined;
                if (!request) throw new Error("No se pudo abrir la solicitud.");
                addressForm = addressFormOfConfig(request.tree_snapshot?.config);
                // «Busco un seguro vehicular» after booking the medical one: the new request takes that route
                // and asks its data, without asking the first question again (PRODESEG, conversation 19).
                if (afterBookingPlan && request.state === null && request.status === "active") {
                    const plan = afterBookingPlan;
                    afterBookingPlan = null;
                    const committed = await commitDecision(request, plan.decision, plan.turn, plan.label);
                    if (committed) return committed;
                    continue;
                }
                // «¿Desea agendar su cita en esta sede?» stands for the message right after it.
                const branchOffer = turn ? null : planBranchOffer(request.tree_snapshot, request.state, message);
                request.state = withoutBranchOffer(request.state);
                if (branchOffer?.kind === "accept") {
                    const committed = await commitDecision(request, branchOffer.decision, branchOffer.turn);
                    if (committed) return committed;
                    continue;
                }
                if (branchOffer) {
                    const declined: QualifyingTurn = { text: message, intent: "answer", notAnAnswer: "declines_person" };
                    const committed = await commitDecision(request, { action: "clarify", state: branchOffer.state,
                        question: branchOffer.question, selectedOptionKeys: [], messageKind: "declines_person" }, declined);
                    if (committed) return committed;
                    continue;
                }
                // «Persona» answers a question that offers «Persona natural».
                if (turn?.intent === "human_request" && globalIntent === "human_request"
                    && !asksForPerson({ tree: request.tree_snapshot, state: request.state, message })) turn = null;
                // «Ofrecer contacto con un asesor sin agendar» (opción del negocio): mientras se piden los datos o
                // se elige la hora, «solo envíeme la cotización» o «que me contacten» es pedir una persona.
                if (turn?.intent !== "human_request" && (request.status === "qualified" || request.status === "bypass")
                    && request.state?.handoffAfterData !== true
                    && contactOfferSettings(request.tree_snapshot?.config).enabled && acceptsContactOffer(message)) {
                    turn = { text: message, intent: "human_request" };
                }
                // What the visitor gives before being asked is kept, so it is not asked again (2026-11-05).
                // In the data step it is read there, and in front of an open question it is the answer.
                const openQuestion = request.tree_snapshot.questions.find((item) => item.nodeKey === request.state?.nodeKey)?.answerKind === "free_text";
                if (request.status !== "qualified" && request.status !== "bypass" && !openQuestion) {
                    await holdLeadValues(request, fullMessage, messageId);
                }
                // Not interested, leaving it for later or moving a booking: answered the same way at
                // every stage (docs/qualification/MAPA_DE_LA_CONVERSACION.md, 2026-11-05).
                if (!turn && (visitorKind === "no_interest" || visitorKind === "postpone" || visitorKind === "manage_booking")) {
                    const awaiting = request.status === "active"
                        ? (request.state?.nodeKey ? "question" : request.early_capture_started ? "field" : "none")
                        : request.status === "qualified" || request.status === "bypass"
                            ? ((await leadFieldProgress(request)).nextField ? "field" : "booking")
                            : "none";
                    const plan = planVisitorTurn({ tree: request.tree_snapshot, state: request.state, message, awaiting });
                    if (plan?.kind === "manage_booking") {
                        const { data: bookings, error: bookingsError } = await db.from("scheduled_appointments").select("id")
                            .eq("bre_project_id", projectId).eq("conversation_id", conversationId)
                            .in("status", ["scheduled", "pending_payment"]).limit(1);
                        if (bookingsError) throw bookingsError;
                        if (bookings?.length) {
                            const { data: lastBooked, error: lastBookedError } = await db.from("qualification_requests")
                                .select("state").eq("organization_id", organizationId).eq("project_id", projectId)
                                .eq("conversation_id", conversationId).eq("status", "reserved")
                                .order("closed_at", { ascending: false }).limit(1).maybeSingle();
                            if (lastBookedError) throw lastBookedError;
                            return json({ stage: "off", action: "disabled", reason: "manage_booking", bookingAllowed: null,
                                ...(await bookedBranch(lastBooked?.state as unknown as QualifyingRuntimeState | null)) });
                        }
                        // Still choosing a time: changing it is part of that conversation.
                        if (awaiting !== "booking") {
                            const pendingField = awaiting === "field" && (request.status === "qualified" || request.status === "bypass")
                                ? await presentLeadStep(request) : null;
                            const active = request.tree_snapshot.questions.find((item) => item.nodeKey === request.state?.nodeKey);
                            return json({ stage, ...pendingField, requestId: request.id, status: request.status,
                                action: "no_booking_to_manage", objective: request.objective, bookingAllowed: false,
                                question: active ? presentQuestion(active) : null });
                        }
                    } else if (plan) {
                        // Nothing moves and nothing is lost: if they come back, it continues where it was.
                        // A request without state (bypass) has nothing to record: a null state would reopen it.
                        let duplicate = false;
                        if (request.state || request.status === "active") {
                            const { data: committed, error: commitError } = await db.rpc("commit_qualification_turn", {
                                p_request_id: request.id, p_message_id: messageId, p_expected_revision: request.revision,
                                p_state: request.state, p_action: plan.kind, p_selected_option_keys: [], p_response_value: message,
                            });
                            if (commitError) throw commitError;
                            if (committed?.status === "conflict") continue;
                            duplicate = committed?.status === "duplicate";
                        }
                        const { data: nameRow } = await db.from("lead_request_values").select("field_value")
                            .eq("request_id", request.id).eq("field_key", "full_name").maybeSingle();
                        return json({ stage, requestId: request.id, status: request.status, action: plan.kind,
                            objective: request.objective, bookingAllowed: false, duplicate,
                            leadName: text(nameRow?.field_value, 80).split(/\s+/)[0] || null });
                    }
                }
                // Rejected by an option is not the end either: the reply invites them to look at another.
                const rejected = request.status === "disqualified" && turn?.intent !== "human_request";
                if (request.status === "handoff" || rejected) {
                    const { data: handled, error: handledError } = await db.from("qualification_turns")
                        .select("id").eq("request_id", request.id)
                        .eq("inbound_message_id", messageId).maybeSingle();
                    if (handledError) throw handledError;
                    // A handoff is undone when the visitor still wants to book, says a person was not
                    // wanted, or names an option of the route. It resumes at the deepest question that
                    // can still reach booking, never at one whose options all hand off (2026-11-04,
                    // PRODESEG, conversation 8; turn policy: _shared/qualification-turn-policy.ts).
                    if (!handled) {
                        const { data: lastHandoff, error: lastHandoffError } = await db.from("qualification_turns")
                            .select("node_key_before").eq("request_id", request.id).eq("action", "handoff")
                            .order("created_at", { ascending: false }).limit(1).maybeSingle();
                        if (lastHandoffError) throw lastHandoffError;
                        const plan = planHandoffReentry({ tree: request.tree_snapshot, state: request.state, message,
                            stuckNodeKey: lastHandoff?.node_key_before ?? null });
                        // The team already closed that case and they are back for something else: a new request, from the
                        // first question, with the data they had already given (owner's decision, 2026-12-21).
                        if (plan.kind !== "stay" && await caseResolvedByTeam(request)) {
                            carryFromRequestId = request.id;
                            newRequest = true;
                            turn = null;
                            continue;
                        }
                        // Nobody was told about a rejected lead, so it cannot be promised that someone will coordinate.
                        if (plan.kind === "unreachable" && !rejected) {
                            return json({ stage, requestId: request.id, status: "handoff",
                                action: "booking_unreachable", objective: request.objective, bookingAllowed: false });
                        }
                        // Named while waiting for a person: not asked again if they resume.
                        if (plan.kind === "stay" && plan.state) {
                            const { data: kept, error: keptError } = await db.rpc("commit_qualification_turn", {
                                p_request_id: request.id, p_message_id: messageId, p_expected_revision: request.revision,
                                p_state: plan.state, p_action: "answer_catalog", p_selected_option_keys: [], p_response_value: message,
                            });
                            if (keptError) throw keptError;
                            if (kept?.status === "conflict") { turn = null; continue; }
                        }
                        if (plan.kind === "reopen" && plan.decision) {
                            const response = await commitDecision(request, plan.decision, plan.turn);
                            if (!response) { turn = null; continue; }
                            return response;
                        }
                        if (plan.kind === "reopen") {
                            const { data: committed, error: resumeError } = await db.rpc("commit_qualification_turn", {
                                p_request_id: request.id, p_message_id: messageId, p_expected_revision: request.revision,
                                p_state: plan.state, p_action: "resume", p_selected_option_keys: [], p_response_value: null,
                            });
                            if (resumeError) throw resumeError;
                            if (committed?.status === "conflict") { turn = null; continue; }
                            const active = request.tree_snapshot.questions.find((item) => item.nodeKey === plan.state.nodeKey);
                            const question = active ? presentQuestion(active) : null;
                            return json({ stage, requestId: request.id, status: "active", bookingAllowed: false,
                                action: plan.reason === "declined_human" && looksLikeInformationRequest(message) ? "answer_catalog" : "offer_declined",
                                reason: plan.reason, question });
                        }
                    }
                    // Handed off is not muted: until a person turns on "Seguimiento manual"
                    // the assistant keeps answering normally (booking stays blocked by
                    // authorize_booking). Only a repeated request for a person gets the
                    // short "ya avisé" reply.
                    return json({ stage, requestId: request.id, status: request.status,
                        action: globalIntent === "human_request" ? "handoff_pending" : "answer_catalog",
                        handoffReason: globalIntent === "human_request" ? "human_request" : undefined,
                        bookingAvailable: !rejected && canResumeBooking(request.tree_snapshot, request.state),
                        duplicate: Boolean(handled), bookingAllowed: false });
                }
                const [{ data: priorField, error: priorFieldError }, { data: priorTurn, error: priorTurnError }] =
                    await Promise.all([
                        db.from("qualification_field_turns").select("field_key")
                            .eq("request_id", request.id).eq("inbound_message_id", messageId).maybeSingle(),
                        db.from("qualification_turns").select("action")
                            .eq("request_id", request.id).eq("inbound_message_id", messageId).maybeSingle(),
                    ]);
                if (priorFieldError) throw priorFieldError;
                if (priorTurnError) throw priorTurnError;
                if (priorField || (priorTurn && priorTurn.action === "ask_field")) {
                    if (request.status === "qualified" || request.status === "bypass") {
                        return json(await presentLeadStep(request, true));
                    }
                    const nextEarly = await earlyFieldProgress(request);
                    if (nextEarly) return json({ stage, requestId: request.id,
                        action: "ask_field", duplicate: true, bookingAllowed: false,
                        field: await presentField(request, nextEarly),
                    });
                    if (request.state?.nodeKey) {
                        const active = request.tree_snapshot.questions.find((item) =>
                            item.nodeKey === request.state?.nodeKey);
                        if (active) return json({ stage, requestId: request.id,
                            action: "ask", duplicate: true, bookingAllowed: false,
                            question: presentQuestion(active),
                        });
                    }
                }
                // The visitor did not understand the pending filter question ("¿qué es esto?",
                // "no entiendo"): explain it and show the options again. Never a failed
                // attempt and never "Otro" (live QA 2026-10-15, conversations 61 and 63).
                if (!turn && request.status === "active" && request.state?.nodeKey && looksLikeConfusion(message)) {
                    const active = request.tree_snapshot.questions.find((item) => item.nodeKey === request.state?.nodeKey);
                    if (active) return json({ stage, requestId: request.id, action: "explain_question",
                        status: "active", bookingAllowed: false, objective: request.objective,
                        question: presentQuestion(active) });
                }
                // Asking for a person wins at every stage. The name and data branches below read it as
                // a failed attempt, so the model promised someone would reply and nobody was told
                // (2026-11-05, Prodeseg Test, conversation 97).
                if (turn?.intent === "human_request") {
                    const response = await commitDecision(request,
                        advanceQualifyingTurn(request.tree_snapshot, request.state, turn), turn);
                    if (!response) continue;
                    return response;
                }
                // Same for someone who finished the questions, never booked and whose case the team already closed.
                if (!turn && request.status === "qualified" && wantsToBook(message) && await caseResolvedByTeam(request)) {
                    carryFromRequestId = request.id;
                    newRequest = true;
                    continue;
                }
                // The visitor changed their mind about something already answered: the route follows
                // them, before the message is read as a lead field or as an answer to this question.
                const routeChange = planRouteChange({ tree: request.tree_snapshot, state: request.state, message });
                if (routeChange) {
                    const response = await commitDecision(request, routeChange.decision, routeChange.turn, routeChange.label);
                    if (!response) { turn = null; continue; }
                    return response;
                }
                // «¿Dónde están?», «¿tienen agencia en Quito?», «¿qué horario tiene la Norte?»: answered with the branches of
                // the questions, no model (_shared/branch-questions.ts).
                if (!turn && request.objective === "appointments" && (request.status === "active" || request.status === "qualified")) {
                    const earlyField = request.status === "active" && !request.state?.nodeKey ? await earlyFieldProgress(request) : null;
                    const progress = request.status === "qualified" ? await leadFieldProgress(request) : null;
                    const plan = planBranchQuestion({ tree: request.tree_snapshot, state: request.state, message,
                        awaiting: earlyField || progress?.nextField ? "field" : progress ? "booking" : "question" });
                    if (plan) {
                        const state = earlyField ? null : plan.state;
                        if (state || (earlyField && !request.early_capture_started)) {
                            const { data: committed, error: commitError } = await db.rpc("commit_qualification_turn", {
                                p_request_id: request.id, p_message_id: messageId, p_expected_revision: request.revision,
                                p_state: state, p_action: earlyField ? "ask_field" : "answer_catalog",
                                p_selected_option_keys: [], p_response_value: null,
                            });
                            if (commitError) throw commitError;
                            if (committed?.status === "conflict") continue;
                        }
                        return json({ stage, requestId: request.id, status: request.status, action: "location_info",
                            objective: request.objective, bookingAllowed: false,
                            text: progress && !progress.nextField ? `${plan.text}\n\n¿Qué día y a qué hora le gustaría agendar su cita?` : plan.text,
                            question: !earlyField && plan.question ? presentQuestion(plan.question) : null,
                            ...(progress?.nextField ? await presentCurrentLeadMessage(request, progress) : {}),
                            ...(earlyField ? { field: await presentField(request, earlyField) } : {}) });
                    }
                    // «¿Puedo agendar en la Norte?» asks for a booking there, it is not only a question.
                    if (!earlyField && !progress && booksNamedBranch(request.tree_snapshot, message)) {
                        turn = { text: message, intent: request.state ? "answer" : "advance" };
                    }
                }
                // A completed branch has no active question node. Interpret a city,
                // name or email as the answer to the pending lead field, rather than
                // classifying it as an unrelated catalogue query.
                // Only while a lead field is pending (agenda data, or the early field before
                // P1). Once a question node is active the answer must go through
                // the turn policy — otherwise "carro"/"veicular" never reached the classifier.
                if (!turn && (request.status === "qualified" || request.status === "bypass"
                    || (request.early_capture_started && !request.state?.nodeKey))) {
                    turn = { text: message, intent: looksLikeInformationRequest(message) || visitorKind === "objection" ? "information" : "answer" };
                }
                // First contact = the visitor has never received a message from the
                // assistant in this conversation (n8n reads it from the chat memory).
                const firstContact = body?.firstContact === true;
                // The welcome template is only for an opener with no topic ("hola",
                // "info"); a concrete question is answered directly and a booking
                // request goes straight into the flow (2026-10-14).
                const firstKind = firstContact ? classifyFirstMessage(message) : null;
                // A greeting that opens the conversation gets the welcome: no need to ask the model.
                const opensWithGreeting = request.state === null && request.status === "active"
                    && (firstContact ? firstKind === "greeting" : globalIntent === "greeting");
                turn ||= opensWithGreeting ? { text: message, intent: "information" }
                    : await interpretQualifyingMessage({ tree: request.tree_snapshot, state: request.state, message,
                        advanceOffered: body?.advanceOffered === true, askModel: askQualifierModel(resolveBotKey, botModel) });
                if (firstKind === "booking" && turn.intent === "information") turn = { text: message, intent: "advance" };
                if (request.state === null && request.status === "active") {
                    const earlyField = await earlyFieldProgress(request);
                    if (earlyField && !request.early_capture_started
                        && ["advance", "information"].includes(turn.intent)) {
                        const { data: committed, error: commitError } = await db.rpc("commit_qualification_turn", {
                            p_request_id: request.id, p_message_id: messageId,
                            p_expected_revision: request.revision, p_state: null,
                            p_action: "ask_field", p_selected_option_keys: [],
                            p_response_value: turn.intent === "advance" ? message : null,
                        });
                        if (commitError) throw commitError;
                        if (committed?.status === "conflict") { turn = null; continue; }
                        // Opener → welcome template + first configured question; "qué hacen" →
                        // welcome + short answer + question; concrete question → answer +
                        // question; booking → the question directly. The model never
                        // improvises the welcome.
                        const welcomeKind = firstContact ? firstKind : globalIntent === "greeting" ? "greeting" : null;
                        return json({ stage, requestId: request.id,
                            action: welcomeKind === "greeting" ? "welcome_field"
                                : welcomeKind === "about" ? "welcome_answer"
                                : turn.intent === "information" ? "answer_catalog" : "ask_field",
                            fieldPrompt: "ask",
                            bookingAllowed: false, field: await presentField(request, earlyField) });
                    }
                    if (!earlyField && (firstContact ? firstKind === "greeting" : globalIntent === "greeting")) {
                        if (body?.firstContact === false || request.revision > 0 || body?.welcomeSent === true) {
                            return json({ stage, requestId: request.id, action: "welcome_repeat", bookingAllowed: false });
                        }
                        const { data: welcomed, error: welcomeError } = await db.rpc("commit_qualification_turn", {
                            p_request_id: request.id, p_message_id: messageId,
                            p_expected_revision: request.revision, p_state: null,
                            p_action: "welcome", p_selected_option_keys: [], p_response_value: null,
                        });
                        if (welcomeError) throw welcomeError;
                        if (welcomed?.status === "conflict") { turn = null; continue; }
                        return json({ stage, requestId: request.id, action: "welcome",
                            duplicate: welcomed?.status === "duplicate", bookingAllowed: false });
                    }
                    if (!earlyField && turn.intent === "information") {
                        // An informational answer must never leave the commercial flow
                        // without a next step. Start and persist P1 now, even though the
                        // model still answers the visitor's question first. This keeps the
                        // next reply attached to the exact configured root (including
                        // free-text roots) instead of depending on a later generic "sí".
                        // Asked first, answered by the model. A question chooses nothing for the visitor, but it
                        // places them on the branch it is about when only one branch has it: «¿rentabilidad del
                        // papel comercial?» asks the amount, not «¿comprar o vender?» (GO_STRAIGHT_TO_BRANCH_2026_12_10).
                        const start = positionForQuestion(request.tree_snapshot, null, turn.text);
                        if (start.action === "ask" || start.action === "bypass") {
                            const { data: started, error: startError } = await db.rpc("commit_qualification_turn", {
                                p_request_id: request.id, p_message_id: messageId,
                                p_expected_revision: request.revision, p_state: start.state,
                                p_action: "answer_catalog", p_selected_option_keys: [], p_response_value: null,
                            });
                            if (startError) throw startError;
                            if (started?.status === "conflict") { turn = null; continue; }
                            const startedRequest = started?.request as RequestRow | undefined;
                            if (!startedRequest) throw new Error("No se pudo iniciar el siguiente paso comercial.");
                            const responseAction = firstKind === "about" ? "welcome_answer" : "answer_catalog";
                            if (start.action === "ask" && start.question) {
                                return json({ stage, requestId: request.id, action: responseAction,
                                    status: "active", bookingAllowed: false, objective: request.objective,
                                    question: presentQuestion(start.question),
                                });
                            }
                            // A business without filter questions still answers first and
                            // then continues through its configured lead data or a booking CTA.
                            const next = await presentLeadStep(startedRequest, started?.status === "duplicate");
                            if (next.action === "ask_field") {
                                // Answer first and OFFER to book («¿Desea agendar su cita?»): the data is
                                // requested only after the visitor agrees (turn policy → advance → bypass).
                                // Asking for the name right after an answer left the request `active` and
                                // never booked (Coriesgos, 2026-10-28).
                                return json({ stage, requestId: request.id, action: responseAction,
                                    status: startedRequest.status, bookingAllowed: false,
                                    objective: request.objective, offerBooking: true });
                            }
                            return json({ stage, requestId: request.id, action: responseAction,
                                status: startedRequest.status, bookingAllowed: false,
                                objective: request.objective,
                                field: next.action === "ask_field" && "field" in next ? next.field : null,
                                fieldPrompt: next.action === "ask_field" ? "ask" : undefined,
                                continueToBooking: next.action === "ready_to_book",
                            });
                        }
                        return json({ stage, requestId: request.id,
                            action: firstKind === "about" ? "welcome_answer" : "answer_catalog",
                            bookingAllowed: false, objective: request.objective });
                    }
                    if (earlyField && request.early_capture_started) {
                        const isNameField = leadFieldKey(earlyField) === "full_name";
                        const skip = wantsToDeclineField(message);
                        const requiredEarly = earlyField.blocksEarlyFlow === true || earlyField.required === true;
                        const country = await resolveBusinessCountry();
                        // Name in pieces ("jaime" → "cevallos es mi apellido"): the first piece is
                        // kept and combined with the next one (live QA 2026-10-15, conversation 62).
                        let nameValue: string | null = null;
                        if (isNameField && !skip && !looksLikeConfusion(message) && turn.intent !== "information") {
                            const name = await resolveNameTurn(request, message, messageId);
                            nameValue = name.value;
                            // «jaime» ya es un dato personal: el aviso sale antes de pedir el apellido.
                            if (name.prompt) return json({ stage, requestId: request.id, action: "ask_field",
                                bookingAllowed: false, prompt: name.prompt, field: await presentField(request, earlyField),
                                lopd: await claimLopdNotice(request, messageId) ? true : undefined });
                        }
                        // A question, or not understanding why we ask: answer it and remind,
                        // deterministically, what is still missing. Never stored as the value.
                        if (!nameValue && !skip && (turn.intent === "information" || looksLikeConfusion(message))) {
                            return json({ stage, requestId: request.id, action: "answer_catalog",
                                fieldPrompt: "pending", bookingAllowed: false,
                                field: await presentField(request, earlyField),
                            });
                        }
                        // A new greeting while the field is pending: greet back, never the same reminder.
                        if (!nameValue && globalIntent === "greeting") {
                            return json({ stage, requestId: request.id, action: "ask_field", bookingAllowed: false,
                                prompt: `¡Hola de nuevo! ${fieldQuestion(earlyField)}`,
                                field: await presentField(request, earlyField) });
                        }
                        if (!nameValue && !skip && fieldFillerKind({ message, customField: earlyField.fieldKey === "custom" })) {
                            return json({ stage, requestId: request.id, action: "ask_field",
                                fieldPrompt: "pending", bookingAllowed: false,
                                field: await presentField(request, earlyField),
                            });
                        }
                        if (skip && requiredEarly) {
                            return json({ stage, requestId: request.id, action: "ask_field", bookingAllowed: false,
                                prompt: requiredFieldExplanation(earlyField),
                                field: await presentField(request, earlyField) });
                        }
                        // Not a question and not a name ("quiero cotizar"): no model, just the
                        // deterministic reminder, so the model cannot improvise the next step.
                        if (!skip && isNameField && !nameValue) {
                            return json({ stage, requestId: request.id, action: "ask_field",
                                fieldPrompt: "pending", bookingAllowed: false,
                                field: await presentField(request, earlyField),
                            });
                        }
                        const parsedName = { name: nameValue };
                        if (skip && !requiredEarly) {
                            const { data: skipped, error: skipError } = await db.rpc("skip_qualification_early_field", {
                                p_request_id: request.id, p_message_id: messageId,
                                p_field_key: leadFieldKey(earlyField),
                            });
                            if (skipError) throw skipError;
                            if (skipped?.status !== "skipped" && skipped?.status !== "duplicate") {
                                return json({ stage, action: "handoff", bookingAllowed: false, handoffTeamId }, 409);
                            }
                        } else {
                            const rawValue = parsedName.name || message;
                            const error = validateLeadValue(earlyField, rawValue, country);
                            if (error) return json({ stage, requestId: request.id,
                                action: "ask_field", bookingAllowed: false, error,
                                field: await presentField(request, earlyField),
                            });
                            const { data: captured, error: captureError } = await db.rpc("record_qualification_field_turn", {
                                p_request_id: request.id, p_message_id: messageId,
                                p_field_key: leadFieldKey(earlyField), p_value: normalizeLeadValue(earlyField, rawValue, country),
                                p_source: "chat",
                            });
                            if (captureError) throw captureError;
                            if (captured?.status === "field_already_present") { turn = null; continue; }
                            if (!["captured", "duplicate"].includes(captured?.status)) {
                                return json({ stage, action: "handoff", bookingAllowed: false, handoffTeamId }, 409);
                            }
                            if (isNameField) await clearPartialName(request.id);
                        }
                        // LOPD once, right after the visitor shares their first data at the start (a name, a phone, …).
                        const lopd = skip ? false : await claimLopdNotice(request, messageId);
                        const updated = await getRequest(request.id);
                        if (!updated) throw new Error("Solicitud desaparecida.");
                        const nextEarly = await earlyFieldProgress(updated);
                        if (nextEarly) return json({ stage, requestId: request.id,
                            action: "ask_field", bookingAllowed: false, greetName: parsedName?.name || null, lopd,
                            field: await presentField(request, nextEarly),
                        });
                        // This message is the name; what they said before asking for it may answer P1.
                        const { data: opening, error: openingError } = await db.from("qualification_turns")
                            .select("response_value,inbound_message_id").eq("request_id", request.id).eq("action", "ask_field")
                            .order("created_at", { ascending: true }).limit(1).maybeSingle();
                        if (openingError) throw openingError;
                        const carried = advanceQualifyingTurn(updated.tree_snapshot, null,
                            { text: String(opening?.response_value || ""), intent: "advance" });
                        // «Quiero una cita en el Condado» already answered with the branch: only the name was missing.
                        const choseBranch = carried.action !== "ask" && Boolean(carried.state?.location);
                        const start = carried.action === "ask" || choseBranch ? carried
                            : advanceQualifyingTurn(updated.tree_snapshot, null, { text: "", intent: "advance" });
                        const { data: started, error: startError } = await db.rpc("commit_qualification_turn", {
                            p_request_id: request.id, p_message_id: `${messageId}:start`,
                            p_expected_revision: updated.revision,
                            p_state: stampExit(start.state, text(opening?.inbound_message_id, 200) || messageId),
                            p_action: start.action, p_selected_option_keys: start.selectedOptionKeys, p_response_value: null,
                        });
                        if (startError) throw startError;
                        if (started?.status === "conflict") { turn = null; continue; }
                        if (start.action === "bypass" || (choseBranch && start.action === "qualified")) {
                            const next = await presentLeadStep(started.request as RequestRow, false, undefined, undefined, messageId);
                            return json({ ...next, greetName: parsedName?.name || null,
                                lopd: lopd || ("lopd" in next && next.lopd === true), transition: true });
                        }
                        return json({ stage, requestId: request.id, action: start.action,
                            status: start.state?.status ?? "active", notifyHuman: start.action === "handoff" ? true : undefined,
                            handoffReason: start.action === "handoff" ? "configured_option" : undefined, bookingAllowed: false, greetName: parsedName?.name || null, lopd,
                            question: start.question ? presentQuestion(start.question) : null,
                        });
                    }
                }
                if (request.status === "qualified" || request.status === "bypass") {
                    // Here the contact details are exactly what is being read.
                    const message = fullMessage;
                    const progress = await leadFieldProgress(request);
                    const { nextField, received, pending, shown } = progress;
                    const fillerKind = nextField ? fieldFillerKind({ message, customField: nextField.fieldKey === "custom" }) : null;
                    if (fillerKind) return json({ ...(await presentLeadStep(request, false, undefined, undefined, messageId)), messageKind: fillerKind });
                    const group = groupableFields(pending);
                    // Dos o más datos pendientes: se pidieron juntos y se leen juntos
                    // (2026-10-26). Con uno solo se sigue el camino de siempre (nombre por
                    // partes, teléfono suelto, reintento de un dato mal escrito). Con «dos
                    // mensajes» se lee todo lo pendiente, también lo que el cliente adelanta
                    // del segundo, pero solo se omite lo opcional del mensaje que vio.
                    if (nextField && group.length >= 2 && nextField.valueType !== "file") {
                        const skip = wantsToDeclineField(message);
                        const country = await resolveBusinessCountry();
                        const extracted = await extractLeadValues(resolveBotKey, group, message, botModel, country);
                        const errors: string[] = [];
                        let capturedAny = false;
                        for (const field of pending) {
                            const key = leadFieldKey(field) || "";
                            let value = extracted[key];
                            if (!value) continue;
                            if (key === "full_name") {
                                const parts = parsePersonNameParts(value);
                                value = parts.full || value;
                            }
                            const error = validateLeadValue(field, value, country);
                            if (error) {
                                // An optional one stays pending too, so it is asked again with the reason
                                // instead of being repeated in silence (conversation 19).
                                errors.push(error);
                                continue;
                            }
                            const { data: captured, error: captureError } = await db.rpc("record_qualification_field_turn", {
                                p_request_id: request.id, p_message_id: leadFieldTurnMessageId(messageId, key),
                                p_field_key: key, p_value: normalizeLeadValue(field, value, country), p_source: "chat",
                            });
                            if (captureError) throw captureError;
                            if (["captured", "duplicate", "field_already_present"].includes(captured?.status)) capturedAny = true;
                        }
                        // Ni un dato y no se negó: es una pregunta o un comentario. Se
                        // responde y se vuelven a pedir todos juntos.
                        if (!capturedAny && !skip) {
                            return json({ stage, requestId: request.id, action: "answer_catalog", bookingAllowed: false,
                                ...(await presentCurrentLeadMessage(request, progress)) });
                        }
                        // Lo opcional que no dio se omite y no se vuelve a pedir (solo lo que se le pidió).
                        for (const field of shown) {
                            const key = leadFieldKey(field) || "";
                            if (field.required === true || extracted[key]) continue;
                            const { error: skipError } = await db.rpc("skip_qualification_lead_field", {
                                p_request_id: request.id, p_message_id: leadFieldTurnMessageId(messageId, key),
                                p_field_key: key,
                            });
                            if (skipError) throw skipError;
                        }
                        const refreshed = (await getRequest(request.id)) || request;
                        const nextStep = await presentLeadStep(refreshed, false, AFTER_CAPTURE_LEAD, shown.map((field) => leadFieldKey(field) || ""), messageId);
                        if (nextStep.action !== "ask_field") return json(nextStep);
                        const firstMissing = (await leadFieldProgress(refreshed)).nextField;
                        return json({ ...nextStep,
                            prompt: skip && !capturedAny && firstMissing ? requiredFieldExplanation(firstMissing) : undefined,
                            error: errors.length ? errors.join(" ") : undefined });
                    }
                    if (nextField) {
                        const skip = wantsToDeclineField(message);
                        const country = await resolveBusinessCountry();
                        // A valid phone sent while another field is pending is kept, not
                        // ignored (live QA 2026-10-16). Only a bare phone message: one that
                        // also carries an e-mail or words stays with the pending field.
                        const phoneCandidate = phoneCandidates(message).find((candidate) => normalizePhone(candidate, country)) || "";
                        const phoneField = ((request.lead_fields_snapshot || []) as LeadField[])
                            .find((field) => field.enabled === true
                                && leadFieldApplies(field, request.state?.captures, request.state?.path, request.state?.handoffAfterData === true, request.state?.handoffFieldKeys)
                                && leadFieldKey(field) === "phone");
                        const strayPhone = !skip && phoneField && leadFieldKey(nextField) !== "phone"
                            && !received.has("phone") && phoneCandidate && !/@/.test(message)
                            && !/\p{L}/u.test(message.replace(phoneCandidate, ""))
                            ? normalizePhone(phoneCandidate, country) : null;
                        if (strayPhone) {
                            const { data: phoneTurn, error: phoneError } = await db.rpc("record_qualification_field_turn", {
                                p_request_id: request.id, p_message_id: messageId,
                                p_field_key: "phone", p_value: strayPhone, p_source: "chat",
                            });
                            if (phoneError) throw phoneError;
                            const refreshed = (await getRequest(request.id)) || request;
                            return json({ ...(await presentLeadStep(refreshed, phoneTurn?.status === "duplicate", undefined, undefined, messageId)),
                                notice: phoneTurn?.status === "captured" ? "Gracias, guardé su teléfono." : null });
                        }
                        // A question, a complaint or a comment ("¿invitación de qué?", "es para mi
                        // mamá") is answered and the field asked again — never "no parece válido"
                        // (live QA 2026-10-15, conversations 58 and 59).
                        if (!skip && (turn.intent === "information" || !looksLikeFieldAttempt(nextField, message))) {
                            return json({ stage, requestId: request.id, action: "answer_catalog", bookingAllowed: false,
                                field: await presentField(request, nextField),
                            });
                        }
                        if (skip && nextField.required === true) {
                            return json({ stage, requestId: request.id, action: "ask_field",
                                bookingAllowed: false, prompt: requiredFieldExplanation(nextField),
                                field: await presentField(request, nextField) });
                        }
                        // An optional field never blocks: declined or invalid, the flow moves on
                        // (live QA 2026-10-15, conversation 65: the phone is optional).
                        const optionalError = !skip && nextField.required !== true
                            ? validateLeadValue(nextField, message, country) : null;
                        const optionalInvalid = Boolean(optionalError);
                        // First invalid answer: asked once more, saying it is optional. The
                        // second one moves on (live QA 2026-10-16: skipping at once lost a typo).
                        if (optionalInvalid) {
                            const markerKey = `_invalid_${leadFieldKey(nextField)}`;
                            const { data: marker } = await db.from("lead_request_values").select("field_key")
                                .eq("request_id", request.id).eq("field_key", markerKey).maybeSingle();
                            if (!marker) {
                                await db.from("lead_request_values").insert({
                                    request_id: request.id, field_key: markerKey, field_value: new Date().toISOString(),
                                    source_message_id: messageId, source: "chat", prompt_version_id: request.prompt_version_id,
                                });
                                return json({ stage, requestId: request.id, action: "ask_field", bookingAllowed: false,
                                    error: optionalError,
                                    field: await presentField(request, nextField) });
                            }
                        }
                        if ((skip || optionalInvalid) && nextField.required !== true) {
                            const { data: skipped, error: skipError } = await db.rpc("skip_qualification_lead_field", {
                                p_request_id: request.id, p_message_id: messageId,
                                p_field_key: leadFieldKey(nextField),
                            });
                            if (skipError) throw skipError;
                            if (!["skipped", "duplicate"].includes(skipped?.status)) {
                                return json({ stage, requestId: request.id, action: "ask_field",
                                    bookingAllowed: false, field: await presentField(request, nextField) });
                            }
                            const updated = await getRequest(request.id);
                            if (!updated) throw new Error("Solicitud desaparecida.");
                            return json({ ...(await presentLeadStep(updated, false, undefined, undefined, messageId)),
                                notice: optionalInvalid ? "Sin problema, seguimos sin ese dato." : null });
                        }
                        // The name asked before booking also accepts it in pieces (2026-10-16): before,
                        // "jaime" → "cevallos" asked for the surname forever and stored nothing.
                        let fieldValue = message;
                        if (leadFieldKey(nextField) === "full_name") {
                            const name = await resolveNameTurn(request, message, messageId);
                            if (name.prompt) return json({ stage, requestId: request.id, action: "ask_field",
                                bookingAllowed: false, prompt: name.prompt, field: await presentField(request, nextField),
                                lopd: await claimLopdWithFirstData(request, messageId) ? true : undefined });
                            fieldValue = name.value || message;
                        }
                        const error = validateLeadValue(nextField, fieldValue, country);
                        if (error) return json({ stage, requestId: request.id,
                            action: "ask_field", bookingAllowed: false, error,
                            field: await presentField(request, nextField),
                        });
                        const { data: captured, error: captureError } = await db.rpc("record_qualification_field_turn", {
                            p_request_id: request.id, p_message_id: messageId,
                            p_field_key: leadFieldKey(nextField),
                            p_value: normalizeLeadValue(nextField, fieldValue, country),
                            p_source: "chat",
                        });
                        if (captureError) throw captureError;
                        if (captured?.status === "field_already_present") continue;
                        if (!["captured", "duplicate"].includes(captured?.status)) {
                            return json({ stage, action: "handoff", bookingAllowed: false, handoffTeamId }, 409);
                        }
                        if (leadFieldKey(nextField) === "full_name") await clearPartialName(request.id);
                        return json(await presentLeadStep(request, captured.status === "duplicate", undefined, undefined, messageId));
                    }
                    const step = await presentLeadStep(request, false, undefined, undefined, messageId);
                    // Un día o una hora en que la sede no atiende se responde aquí: el modelo podía aceptarla.
                    const outside = "location" in step && step.location && step.freeSlots
                        ? outsideBranchHoursReply({ branchName: step.location.name, weeklyHours: step.location.weeklyHours,
                            durationMinutes: step.durationMinutes ?? 30, timezone: step.freeSlots.timezone, now: new Date(), message,
                            previous: text(body?.lastAssistant, 2000), freeDays: step.freeSlots.window?.list ?? step.freeSlots.days })
                        : null;
                    return json(outside ? { ...step, action: "location_info", text: outside } : step);
                }
                const decision = advanceQualifyingTurn(request.tree_snapshot, request.state, turn);
                const response = await commitDecision(request, decision, turn);
                if (!response) { turn = null; continue; }
                return response;
            }
            return json({ error: "La conversación recibió mensajes simultáneos. Reintente el turno." }, 409);
        }

        const requestId = uuid(body?.requestId);
        if (!requestId) return json({ error: "requestId inválido." }, 400);
        const request = await getRequest(requestId);
        if (!request) return json({ error: "Solicitud no encontrada." }, 404);
        addressForm = addressFormOfConfig(request.tree_snapshot?.config);

        if (action === "authorize_booking") {
            // Última barrera antes de guardar: n8n manda el día y la hora de la confirmación (SEDE_Y_HORARIO_2026_12_21).
            const branch = request.objective === "appointments" ? request.state?.location : null;
            const date = text(body?.appointmentDate, 10);
            const time = text(body?.appointmentTime, 8);
            if (branch && date && time) {
                const { durationMinutes = 30 } = await bookedBranch(request.state);
                const problem = branchHoursProblem({ weeklyHours: branch.weeklyHours, durationMinutes, date, time });
                if (problem) {
                    return json({ stage, allowed: false, reason: "outside_branch_hours", missingFields: [],
                        message: `Ese día y esa hora están fuera del horario de atención de ${branch.name}, así que la cita no quedó agendada. ¿Qué otro día y hora le quedan bien?` });
                }
            }
            const { data, error } = await db.rpc("authorize_qualification_booking", { p_request_id: requestId });
            if (error) throw error;
            return json({ stage, ...data });
        }
        if (action === "confirm_booking") {
            const externalBookingId = text(body?.externalBookingId, 200);
            if (!externalBookingId) return json({ error: "Falta la reserva externa." }, 400);
            const { data, error } = await db.rpc("confirm_qualification_booking", {
                p_request_id: requestId, p_external_booking_id: externalBookingId,
            });
            if (error) throw error;
            return json({ stage, ...data });
        }

        if (action === "create_file_link") {
            const fieldKey = text(body?.fieldKey, 80);
            const field = request.lead_fields_snapshot.find((item) =>
                (item.fieldKey === "custom" ? item.customKey : item.fieldKey) === fieldKey
                && item.enabled === true && item.valueType === "file"
                && leadFieldApplies(item, request.state?.captures, request.state?.path, request.state?.handoffAfterData === true, request.state?.handoffFieldKeys));
            if (!field) return json({ error: "Campo de archivo no configurado." }, 400);
            const linkSecret = Deno.env.get("LEAD_FILE_LINK_SECRET") || "";
            if (!linkSecret) return json({ error: "Carga privada no configurada." }, 503);
            const token = await signLeadFileLink({
                requestId, organizationId, fieldKey, expiresAt: Date.now() + 20 * 60_000,
            }, linkSecret);
            return json({
                stage, url: `${url}/functions/v1/lead-file-upload-api?token=${encodeURIComponent(token)}`,
                expiresInSeconds: 1200,
            });
        }

        if (action === "capture_field") {
            const fieldKey = text(body?.fieldKey, 80);
            const source = text(body?.source, 30);
            const value = text(body?.value, 500);
            if (!fieldKey || !value || !["chat", "secure_link", "human", "integration"].includes(source)) {
                return json({ error: "Dato inválido." }, 400);
            }
            const field = request.lead_fields_snapshot.find((item) => {
                const key = item.fieldKey === "custom" ? item.customKey : item.fieldKey;
                return key === fieldKey && item.enabled === true
                    && leadFieldApplies(item, request.state?.captures, request.state?.path, request.state?.handoffAfterData === true, request.state?.handoffFieldKeys);
            });
            if (!field || field.valueType === "file") return json({ error: "Campo no configurado para texto." }, 400);
            if (fieldKey === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                return json({ error: "Correo inválido." }, 400);
            }
            if (fieldKey === "phone" && !/^\+?[0-9\s()\-]{7,25}$/.test(value)) {
                return json({ error: "Teléfono inválido." }, 400);
            }
            if (field.valueType === "number" && !Number.isFinite(Number(value))) {
                return json({ error: "Número inválido." }, 400);
            }
            if (field.valueType === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
                return json({ error: "Fecha inválida." }, 400);
            }
            if (field.valueType === "choice" && !(Array.isArray(field.choiceOptions) && field.choiceOptions.includes(value))) {
                return json({ error: "Opción inválida." }, 400);
            }
            const { data: existing, error: existingError } = await db.from("lead_request_values")
                .select("field_value").eq("request_id", requestId).eq("field_key", fieldKey).maybeSingle();
            if (existingError) throw existingError;
            if (existing) return json({ captured: true, alreadyPresent: true });
            const { error } = await db.from("lead_request_values").insert({
                request_id: requestId, field_key: fieldKey, field_value: value,
                source_message_id: text(body?.messageId, 200) || null, source,
                prompt_version_id: request.prompt_version_id,
            });
            if (error?.code === "23505") return json({ captured: true, alreadyPresent: true });
            if (error) throw error;
            return json({ captured: true, alreadyPresent: false });
        }
        return json({ error: "Acción desconocida." }, 400);
    } catch (error) {
        console.error("[qualification-runtime] request failed", error instanceof Error ? error.name : "unknown");
        return json({ error: "No se pudo procesar la solicitud." }, 500);
    }
};

serve(async (req) => {
    const context: { botModel: string | null } = { botModel: null };
    const response = await handle(req, context);
    if (!context.botModel) return response;
    const payload = await response.json();
    return jsonResponse({ ...payload, botModel: context.botModel }, response.status);
});
