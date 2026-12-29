// «Enviar plantilla» desde la conversación (decisión del dueño, 2026-12-26;
// docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §«Plantilla desde la conversación»).
//
// Cuando la ventana de 24 h de WhatsApp ya cerró, la única forma de escribirle al cliente es una plantilla aprobada.
// El envío es una campaña de un destinatario con origen «conversación» (`start_conversation_template_send`): el mismo
// envío por Graph y la misma nota privada que `campaign-dispatch-worker`, y `release_campaign_recipient` congela el
// costo. Lo usa quien puede responder en la conversación (dueño, administradores y asesores), nunca en la prueba
// gratuita (candado de `campaigns-api`).
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { asUntypedRpcClient } from "../_shared/chatwoot-test-instances.ts";
import { digitsOnly, normalizePhoneE164 } from "../_shared/phone.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { loadWhatsappCloudCredentials, sendTemplateMessage, WhatsappCloudError } from "../_shared/whatsapp-cloud.ts";
import {
    buildTemplateSendComponents,
    extractTemplateVariableKeys,
    renderTemplateText,
} from "../_shared/whatsapp-template.ts";
import { HttpError } from "./http-error.ts";

type Db = SupabaseClient<Database>;

const clean = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Quien puede responder en una conversación desde la app: los roles con el panel de atención, que está en
 * Conversaciones y Seguimiento (dueño, administradores y asesor). Calidad solo muestra el historial (decisión del
 * dueño, 2026-12-29), así que marketing, que solo ve Calidad, ya no envía plantillas. `viewer` no responde.
 */
export const CONVERSATION_TEMPLATE_ROLES = new Set(["company_owner", "company_admin", "project_admin", "operator"]);

/** Las variables de una plantilla, en el orden en que aparecen (encabezado y cuerpo), sin repetir. */
export const conversationTemplateKeys = (headerText: string, bodyText: string): string[] =>
    [...new Set([...extractTemplateVariableKeys(headerText), ...extractTemplateVariableKeys(bodyText)])];

/** Las variables sin valor: Meta rechaza un parámetro vacío y un «-» se ve roto. */
export const missingConversationTemplateValues = (keys: string[], values: Record<string, string>): string[] =>
    keys.filter((key) => !clean(values[key]));

/** El texto que verá el cliente, para la nota privada y el historial de la campaña. */
export const renderConversationTemplate = (headerText: string, bodyText: string, values: Record<string, string>): string =>
    [headerText ? renderTemplateText(headerText, values) : "", renderTemplateText(bodyText, values)].filter(Boolean).join("\n\n");

/** Un número de WhatsApp de Chatwoot siempre trae el código de país; sin «+» se le agrega. */
export const conversationPhoneE164 = (raw: unknown): string | null => {
    const text = clean(raw);
    if (!text) return null;
    const digits = digitsOnly(text);
    const result = normalizePhoneE164(text.startsWith("+") || text.startsWith("00") ? text : `+${digits}`);
    return result.ok ? result.e164 : null;
};

const readValues = (raw: unknown): Record<string, string> => {
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(asRecord(raw))) {
        if (/^[a-z0-9_]{1,40}$/i.test(key)) values[key] = clean(value).slice(0, 1000);
    }
    return values;
};

const parseConversationId = (raw: unknown): number => {
    const id = Number(clean(raw));
    if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, "Conversación inválida.");
    return id;
};

type Target = {
    conversationId: number;
    contactId: number | null;
    phoneE164: string;
    displayName: string;
};

/** La conversación del negocio, solo de WhatsApp, con el número del cliente. */
const loadTarget = async (db: Db, organizationId: string, conversationId: number): Promise<Target> => {
    const { data: conversation, error } = await db.schema("cw").from("conversations_current_v2")
        .select("chatwoot_contact_id, channel_type, nombre_completo, celular")
        .eq("organization_id", organizationId).eq("chatwoot_conversation_id", conversationId).maybeSingle();
    if (error) throw new Error(`conversations_current_v2: ${error.message}`);
    if (!conversation) throw new HttpError(404, "No encontramos esa conversación.");
    if (clean(conversation.channel_type) !== "Channel::Whatsapp") {
        throw new HttpError(409, "Las plantillas solo se envían por WhatsApp.");
    }
    const contactId = Number(conversation.chatwoot_contact_id) || null;
    let rawPhone: unknown = null;
    let contactName = "";
    if (contactId) {
        const { data: contact } = await db.schema("cw").from("contacts_current_v2")
            .select("phone_number, name").eq("organization_id", organizationId).eq("chatwoot_contact_id", contactId)
            .maybeSingle();
        rawPhone = contact?.phone_number;
        contactName = clean(contact?.name);
    }
    const phoneE164 = conversationPhoneE164(rawPhone) ?? conversationPhoneE164(conversation.celular);
    if (!phoneE164) throw new HttpError(409, "Esta conversación no tiene un número de WhatsApp válido.");
    return {
        conversationId,
        contactId,
        phoneE164,
        displayName: clean(conversation.nombre_completo) || contactName,
    };
};

const suppressed = async (db: Db, organizationId: string, phoneE164: string): Promise<boolean> => {
    const { data } = await db.from("campaign_suppressions").select("id")
        .eq("organization_id", organizationId).eq("phone_e164", phoneE164).limit(1);
    return (data ?? []).length > 0;
};

const estimatePrice = async (db: Db, phoneE164: string, templateCategory: string | null) => {
    const { data: category } = await db.rpc("campaign_cost_category", {
        p_kind: "template",
        p_channel: "whatsapp",
        p_template_category: templateCategory ?? "",
    });
    const { data: prices } = await db.rpc("whatsapp_message_price", { p_phone: phoneE164, p_category: clean(category) });
    const price = Array.isArray(prices) ? prices[0] : null;
    return {
        category: clean(category) || null,
        countryCode: price?.country_code ?? null,
        priceUsd: price ? Number(price.price_usd) : null,
    };
};

/** Las plantillas aprobadas del negocio, con lo que hace falta para llenarlas y el costo estimado de este envío. */
export const listConversationTemplates = async (db: Db, organizationId: string, body: Record<string, unknown>) => {
    const target = await loadTarget(db, organizationId, parseConversationId(body.conversationId));
    const { data: rows, error } = await db.from("whatsapp_templates")
        .select("id, name, language, category, category_requested, header_text, body_text, footer_text, variables")
        .eq("organization_id", organizationId).eq("status", "APPROVED").is("deleted_at", null)
        .order("name", { ascending: true });
    if (error) throw new Error(`whatsapp_templates: ${error.message}`);
    const templates = await Promise.all((rows ?? []).map(async (row) => {
        const category = clean(row.category) || clean(row.category_requested) || null;
        const price = await estimatePrice(db, target.phoneE164, category);
        return {
            id: row.id,
            name: row.name,
            language: row.language,
            category,
            headerText: row.header_text ?? "",
            bodyText: row.body_text ?? "",
            footerText: row.footer_text ?? "",
            variables: Array.isArray(row.variables) ? row.variables : [],
            keys: conversationTemplateKeys(row.header_text ?? "", row.body_text ?? ""),
            estimatedPriceUsd: price.priceUsd,
            priceCountryCode: price.countryCode,
        };
    }));
    const whatsapp = await loadWhatsappCloudCredentials(db, organizationId);
    return {
        templates,
        whatsappConnected: Boolean(whatsapp),
        suppressed: await suppressed(db, organizationId, target.phoneE164),
        contactName: target.displayName,
    };
};

const postPrivateNote = async (db: Db, organizationId: string, conversationId: number, content: string) => {
    const { data: mapping } = await db.from("organization_chatwoot_accounts")
        .select("chatwoot_account_id, chatwoot_base_url").eq("organization_id", organizationId).maybeSingle();
    const accountId = Number(mapping?.chatwoot_account_id);
    const { data: token } = await db.rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
    });
    if (!Number.isFinite(accountId) || accountId <= 0 || !clean(token)) return;
    const baseUrl = resolveOrganizationChatwootBaseUrl(mapping?.chatwoot_base_url, Deno.env.get("CHATWOOT_BASE_URL"));
    const response = await fetch(`${baseUrl}/api/v1/accounts/${Math.trunc(accountId)}/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", api_access_token: clean(token) },
        body: JSON.stringify({ content, message_type: "outgoing", private: true }),
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Chatwoot respondió ${response.status}`);
};

const release = async (db: Db, recipientId: string, outcome: {
    status: "sent" | "failed";
    providerMessageId?: string;
    renderedText?: string;
    error?: string;
}) => {
    const { error } = await db.rpc("release_campaign_recipient", {
        p_recipient_id: recipientId,
        p_status: outcome.status,
        p_provider_message_id: outcome.providerMessageId,
        p_rendered_text: outcome.renderedText,
        p_error: outcome.error,
    });
    if (error) console.error("campaigns-api", "release_campaign_recipient", recipientId, error.message);
};

/** El navegador lee estos códigos: solo `template_not_sent` le deja reintentar con otra solicitud. */
export const TEMPLATE_NOT_SENT = "template_not_sent";
export const TEMPLATE_DELIVERY_UNKNOWN = "template_delivery_unknown";
const DELIVERY_UNKNOWN_NOTE = "Entrega sin confirmar: Meta no respondió y la plantilla pudo haber llegado.";
const DELIVERY_UNKNOWN_MESSAGE =
    "Meta no confirmó el envío: puede que la plantilla sí haya llegado. Revisa la conversación en unos minutos antes de volver a enviarla.";

/** Meta respondió con un error (4xx): la plantilla no salió. `graphRequest` convierte un fallo de red en 503. */
export const isConfirmedRejection = (error: unknown): boolean =>
    error instanceof WhatsappCloudError && error.status >= 400 && error.status < 500;

/**
 * Envía una plantilla aprobada a la conversación. El costo queda congelado en su destinatario y la respuesta lo trae.
 * `requestId` (lo genera el navegador al abrir la ventana) hace que repetir la solicitud no mande otra plantilla.
 */
export const sendConversationTemplate = async (
    db: Db,
    input: { organizationId: string; userId: string; creditReply: boolean; body: Record<string, unknown> },
) => {
    const { organizationId, userId, body } = input;
    const requestId = clean(body.requestId);
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new HttpError(400, "Solicitud inválida.");
    const target = await loadTarget(db, organizationId, parseConversationId(body.conversationId));

    const { data: template, error: templateError } = await db.from("whatsapp_templates")
        .select("id, name, language, status, header_text, body_text")
        .eq("organization_id", organizationId).eq("id", clean(body.templateId)).is("deleted_at", null).maybeSingle();
    if (templateError) throw new Error(`whatsapp_templates: ${templateError.message}`);
    if (!template) throw new HttpError(404, "No encontramos esa plantilla.");
    if (template.status !== "APPROVED") throw new HttpError(409, "La plantilla todavía no está aprobada por Meta.");

    const values = readValues(body.values);
    const headerText = template.header_text ?? "";
    const bodyText = template.body_text ?? "";
    const missing = missingConversationTemplateValues(conversationTemplateKeys(headerText, bodyText), values);
    if (missing.length > 0) throw new HttpError(400, `Completa: ${missing.join(", ")}.`);
    if (await suppressed(db, organizationId, target.phoneE164)) {
        throw new HttpError(409, "Este cliente pidió no recibir mensajes de campañas: no se le puede enviar una plantilla.");
    }
    const credentials = await loadWhatsappCloudCredentials(db, organizationId);
    if (!credentials) throw new HttpError(409, "El negocio no tiene WhatsApp Cloud conectado en Integraciones.");

    const { data: started, error: startError } = await asUntypedRpcClient(db).rpc("start_conversation_template_send", {
        p_organization_id: organizationId,
        p_user_id: userId,
        p_request_id: requestId,
        p_template_id: template.id,
        p_conversation_id: target.conversationId,
        p_contact_id: target.contactId,
        p_phone_e164: target.phoneE164,
        p_display_name: target.displayName,
        p_values: values,
    });
    if (startError) {
        if ((startError as { code?: string }).code === "P0001") throw new HttpError(409, startError.message);
        throw new Error(`start_conversation_template_send: ${startError.message}`);
    }
    const startedRecord = asRecord(started);
    // Repetida: `previousStatus` dice si ya salió (sent), si se está enviando (claimed) o si no salió (failed).
    if (startedRecord.duplicate === true) {
        return { duplicate: true as const, previousStatus: clean(startedRecord.previousStatus) || null };
    }
    const recipientId = clean(startedRecord.recipientId);
    const campaignId = clean(startedRecord.campaignId);
    if (!recipientId) throw new Error("start_conversation_template_send no devolvió el destinatario.");

    const rendered = renderConversationTemplate(headerText, bodyText, values);
    let messageId: string;
    try {
        messageId = await sendTemplateMessage(credentials.phoneNumberId, credentials.accessToken, {
            to: target.phoneE164,
            templateName: template.name,
            language: template.language || "es",
            components: buildTemplateSendComponents({ headerText, bodyText }, values),
        });
    } catch (error) {
        // Solo una respuesta de error de Meta (4xx) prueba que la plantilla no salió. Un tiempo agotado, una red caída
        // o un 5xx no: Meta pudo haberla entregado y perdimos la respuesta. Las dos quedan `failed` (el costo no se
        // congela), pero solo la primera deja reintentar en la misma ventana: reintentar la segunda podría mandarla
        // y cobrarla dos veces (revisión de Codex, PR #153).
        const detail = error instanceof WhatsappCloudError
            ? `${error.userMessage} [Graph ${error.status} code=${error.code ?? "-"} subcode=${error.subcode ?? "-"}]`
            : errorMessage(error);
        console.error("campaigns-api", "send_conversation_template", recipientId, detail);
        if (isConfirmedRejection(error)) {
            await release(db, recipientId, { status: "failed", error: errorMessage(error) });
            throw new HttpError(502, (error as WhatsappCloudError).userMessage, TEMPLATE_NOT_SENT);
        }
        await release(db, recipientId, { status: "failed", error: `${DELIVERY_UNKNOWN_NOTE} ${errorMessage(error)}` });
        throw new HttpError(504, DELIVERY_UNKNOWN_MESSAGE, TEMPLATE_DELIVERY_UNKNOWN);
    }
    await release(db, recipientId, { status: "sent", providerMessageId: messageId, renderedText: rendered });

    // Nota privada: la plantilla salió por fuera de Chatwoot y no se vería en el chat.
    try {
        await postPrivateNote(db, organizationId, target.conversationId,
            `📣 Plantilla de WhatsApp enviada desde la conversación («${template.name}»):\n\n${rendered}`);
    } catch (error) {
        console.warn("campaigns-api", "nota privada de la plantilla", errorMessage(error));
    }
    // Escribirle al cliente es una respuesta de una persona: el lead pasa de «Sin responder» a «Activo».
    if (input.creditReply) {
        const { error: replyError } = await db.from("lead_human_replies").insert({
            organization_id: organizationId,
            conversation_id: String(target.conversationId),
            user_id: userId,
        } as never);
        if (replyError) console.error("campaigns-api", "lead_human_replies (no bloqueante)", replyError.message);
    }

    const { data: frozen } = await db.from("campaign_recipients").select("cost_usd, cost_category, cost_country_code")
        .eq("id", recipientId).maybeSingle();
    return {
        duplicate: false as const,
        campaignId,
        recipientId,
        renderedText: rendered,
        costUsd: frozen?.cost_usd ?? null,
        costCategory: frozen?.cost_category ?? null,
    };
};
