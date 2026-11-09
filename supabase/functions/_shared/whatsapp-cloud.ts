// Cliente mínimo de la WhatsApp Cloud API (Graph API de Meta) para campañas:
// plantillas (crear, editar, listar, borrar) y envío de mensajes de plantilla.
//
// Cada llamada usa el token permanente DEL NEGOCIO (Vault,
// `whatsapp_cloud_access_token`), nunca uno de Simplia: el costo de cada
// plantilla lo cobra Meta a la cuenta de WhatsApp del negocio.
//
// No hay webhook de Meta hacia nosotros: el webhook del número pertenece a la
// app conectada a Chatwoot. Por eso el estado de una plantilla se consulta
// (cron + botón «Actualizar estado») en vez de recibirse.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

const GRAPH_BASE_URL = "https://graph.facebook.com";
const DEFAULT_GRAPH_VERSION = "v24.0";
const REQUEST_TIMEOUT_MS = 20_000;

export const graphVersion = () => (Deno.env.get("WHATSAPP_GRAPH_VERSION") || DEFAULT_GRAPH_VERSION).trim();

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

/** Mensajes en español para los códigos de error de Meta que un negocio puede encontrar. */
const META_ERROR_MESSAGES: Record<number, string> = {
    190: "El token de WhatsApp venció o fue revocado. Genera uno nuevo en Meta Business y guárdalo otra vez.",
    10: "El token no tiene permiso sobre esta cuenta de WhatsApp (whatsapp_business_management).",
    200: "El token no tiene permiso sobre esta cuenta de WhatsApp (whatsapp_business_management).",
    100: "Meta rechazó un dato de la solicitud. Revisa el Phone Number ID, el WABA o el contenido.",
    4: "Meta está limitando las solicitudes de esta cuenta. Se reintentará en unos minutos.",
    80007: "Meta está limitando las solicitudes de esta cuenta. Se reintentará en unos minutos.",
    130429: "Se alcanzó el límite de envío por segundo del número. Se reintentará en unos minutos.",
    131056: "Demasiados mensajes seguidos al mismo número. Se reintentará en unos minutos.",
    131026: "El número no tiene WhatsApp o no puede recibir mensajes.",
    131047: "Pasaron más de 24 h desde su último mensaje: solo se le puede escribir con plantilla.",
    131049: "Meta no lo entregó para cuidar la experiencia del usuario (límite de mensajes de marketing).",
    131050: "La persona desactivó los mensajes de marketing de empresas.",
    131051: "Tipo de mensaje no admitido.",
    132000: "La cantidad de variables no coincide con la plantilla aprobada.",
    132001: "La plantilla no existe en ese idioma o todavía no está aprobada.",
    132005: "El texto con las variables quedó demasiado largo.",
    132007: "El contenido infringe las políticas de Meta.",
    132012: "El formato de una variable no coincide con la plantilla.",
    132015: "La plantilla está pausada por baja calidad.",
    132016: "La plantilla está desactivada por baja calidad.",
    368: "Meta bloqueó temporalmente esta cuenta por infringir sus políticas.",
    131031: "La cuenta de WhatsApp está bloqueada o restringida por Meta.",
    133010: "El número de teléfono no está registrado en la Cloud API.",
    2388024: "Ya existe una plantilla con ese nombre e idioma.",
};

const RETRYABLE_CODES = new Set([1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131056]);

export class WhatsappCloudError extends Error {
    status: number;
    code: number | null;
    subcode: number | null;
    retryable: boolean;
    userMessage: string;

    constructor(status: number, payload: unknown, fallback: string) {
        const error = asRecord(asRecord(payload).error);
        const code = Number.isFinite(Number(error.code)) && error.code !== undefined ? Number(error.code) : null;
        const subcode = Number.isFinite(Number(error.error_subcode)) && error.error_subcode !== undefined
            ? Number(error.error_subcode)
            : null;
        const detail = String(error.error_user_msg || error.message || fallback);
        super(detail);
        this.name = "WhatsappCloudError";
        this.status = status;
        this.code = code;
        this.subcode = subcode;
        this.retryable = status === 429 || status >= 500 || (code !== null && RETRYABLE_CODES.has(code));
        this.userMessage = (subcode !== null && META_ERROR_MESSAGES[subcode])
            || (code !== null && META_ERROR_MESSAGES[code])
            || `Meta respondió: ${detail}`;
    }
}

const graphRequest = async (
    path: string,
    token: string,
    init: { method?: string; body?: unknown; query?: Record<string, string> } = {},
): Promise<UnknownRecord> => {
    const url = new URL(`${GRAPH_BASE_URL}/${graphVersion()}/${path.replace(/^\/+/, "")}`);
    for (const [key, value] of Object.entries(init.query || {})) url.searchParams.set(key, value);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(url, {
            method: init.method || "GET",
            headers: {
                Authorization: `Bearer ${token}`,
                ...(init.body === undefined ? {} : { "Content-Type": "application/json" }),
            },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
            signal: controller.signal,
        });
        const text = await response.text();
        let payload: unknown = {};
        try {
            payload = text ? JSON.parse(text) : {};
        } catch {
            payload = { error: { message: text.slice(0, 300) } };
        }
        if (!response.ok || asRecord(payload).error) {
            throw new WhatsappCloudError(response.ok ? 400 : response.status, payload, `HTTP ${response.status}`);
        }
        return asRecord(payload);
    } catch (error) {
        if (error instanceof WhatsappCloudError) throw error;
        const aborted = error instanceof DOMException && error.name === "AbortError";
        throw new WhatsappCloudError(503, {}, aborted ? "Meta no respondió a tiempo." : String(error));
    } finally {
        clearTimeout(timer);
    }
};

export interface WhatsappPhoneNumberInfo {
    displayPhoneNumber: string;
    verifiedName: string;
    qualityRating: string;
}

export const getPhoneNumberInfo = async (phoneNumberId: string, token: string): Promise<WhatsappPhoneNumberInfo> => {
    const data = await graphRequest(phoneNumberId, token, {
        query: { fields: "display_phone_number,verified_name,quality_rating" },
    });
    return {
        displayPhoneNumber: String(data.display_phone_number ?? ""),
        verifiedName: String(data.verified_name ?? ""),
        qualityRating: String(data.quality_rating ?? ""),
    };
};

const TEMPLATE_FIELDS = "id,name,status,category,language,components,rejected_reason,quality_score,parameter_format";

export const listMessageTemplates = async (
    wabaId: string,
    token: string,
    options: { name?: string; maxPages?: number } = {},
): Promise<UnknownRecord[]> => {
    const templates: UnknownRecord[] = [];
    const query: Record<string, string> = { fields: TEMPLATE_FIELDS, limit: "100" };
    if (options.name) query.name = options.name;
    let after = "";
    for (let page = 0; page < (options.maxPages ?? 10); page += 1) {
        const data = await graphRequest(`${wabaId}/message_templates`, token, {
            query: after ? { ...query, after } : query,
        });
        const rows = Array.isArray(data.data) ? data.data.map(asRecord) : [];
        templates.push(...rows);
        const paging = asRecord(data.paging);
        const cursors = asRecord(paging.cursors);
        if (!paging.next || !cursors.after) break;
        after = String(cursors.after);
    }
    return templates;
};

export const getMessageTemplate = (templateId: string, token: string) =>
    graphRequest(templateId, token, { query: { fields: TEMPLATE_FIELDS } });

export const createMessageTemplate = async (
    wabaId: string,
    token: string,
    definition: UnknownRecord,
): Promise<{ id: string; status: string; category: string }> => {
    const data = await graphRequest(`${wabaId}/message_templates`, token, { method: "POST", body: definition });
    return { id: String(data.id ?? ""), status: String(data.status ?? "PENDING"), category: String(data.category ?? "") };
};

/** Meta solo deja editar componentes (y categoría si no está aprobada); el nombre y el idioma no cambian. */
export const editMessageTemplate = (templateId: string, token: string, body: UnknownRecord) =>
    graphRequest(templateId, token, { method: "POST", body });

export const deleteMessageTemplate = (wabaId: string, token: string, name: string, templateId?: string | null) =>
    graphRequest(`${wabaId}/message_templates`, token, {
        method: "DELETE",
        query: templateId ? { name, hsm_id: templateId } : { name },
    });

export const sendTemplateMessage = async (
    phoneNumberId: string,
    token: string,
    message: { to: string; templateName: string; language: string; components: Array<Record<string, unknown>> },
): Promise<string> => {
    const data = await graphRequest(`${phoneNumberId}/messages`, token, {
        method: "POST",
        body: {
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: message.to.replace(/^\+/, ""),
            type: "template",
            template: {
                name: message.templateName,
                language: { code: message.language },
                ...(message.components.length > 0 ? { components: message.components } : {}),
            },
        },
    });
    const messages = Array.isArray(data.messages) ? data.messages.map(asRecord) : [];
    const id = String(messages[0]?.id ?? "");
    if (!id) throw new WhatsappCloudError(502, data, "Meta no devolvió el id del mensaje.");
    return id;
};

export interface WhatsappCloudCredentials {
    phoneNumberId: string;
    wabaId: string;
    displayPhoneNumber: string;
    status: string;
    accessToken: string;
}

/** Lee la cuenta y el token de WhatsApp Cloud de un negocio. Null si no está configurada. */
export const loadWhatsappCloudCredentials = async (
    supabase: SupabaseClient,
    organizationId: string,
): Promise<WhatsappCloudCredentials | null> => {
    const { data: account, error } = await supabase
        .from("organization_whatsapp_cloud_accounts")
        .select("phone_number_id, waba_id, display_phone_number, status")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!account?.phone_number_id || !account?.waba_id) return null;
    const { data: token } = await supabase.rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "whatsapp_cloud_access_token",
    });
    const accessToken = String(token ?? "").trim();
    if (!accessToken) return null;
    return {
        phoneNumberId: String(account.phone_number_id),
        wabaId: String(account.waba_id),
        displayPhoneNumber: String(account.display_phone_number ?? ""),
        status: String(account.status ?? "unchecked"),
        accessToken,
    };
};
