// Canonical SimpliaLeads catalog of Chatwoot labels + contact custom attributes,
// plus pure "diff" planners. The executors that actually create them in a
// business's Chatwoot account live below and are called from
// organization-integrations-api's saveChatwootCredentialsForOrg, right next to
// the webhook provisioning — so connecting a Chatwoot account seeds everything
// SimpliaLeads needs in one place. Idempotent: only what's missing is created.
//
// The catalog + planners are pure (no fetch, no Deno) and unit-tested from Node
// via jiti in tests/features/chatwootProvisioning.test.mjs.

export type ChatwootAttributeType = "text" | "number" | "date" | "checkbox";

export interface ChatwootLabelSpec {
    title: string;
    color: string;
}

export interface ChatwootContactAttributeSpec {
    key: string;
    displayName: string;
    type: ChatwootAttributeType;
    description: string;
}

// Semantic palette (green = sale, red = lost, amber = appointment, gray =
// disinterested, etc.). Any valid hex is accepted by the Chatwoot labels API.
export const SIMPLIA_LABELS: ChatwootLabelSpec[] = [
    { title: "bienvenida", color: "#1F93FF" },
    { title: "solicita_informacion", color: "#00B8D9" },
    { title: "interesado", color: "#36B37E" },
    { title: "desinteresado", color: "#8792A2" },
    { title: "cita_agendada", color: "#FF8B00" },
    { title: "tiene_dudas", color: "#F2C94C" },
    { title: "venta_exitosa", color: "#00875A" },
    { title: "seguimiento_humano", color: "#6554C0" },
    { title: "cita_agendada_humano", color: "#2A9D8F" },
    { title: "venta_perdida", color: "#DE350B" },
];

// All 18 are CONTACT-scoped attributes. displayName mirrors the key (as shown in
// Chatwoot's UI), and attribute_key is sent explicitly so Chatwoot never
// re-derives it. Spellings are corrected on purpose (the n8n bot uses the
// correct keys — e.g. "identificacion", not the "identificaicon" typo that
// exists in the legacy reference account).
export const SIMPLIA_CONTACT_ATTRIBUTES: ChatwootContactAttributeSpec[] = [
    { key: "nombre_completo", displayName: "nombre_completo", type: "text", description: "nombre completo del lead" },
    { key: "fecha_visita", displayName: "fecha_visita", type: "text", description: "fecha de agendar cita del lead" },
    { key: "hora_visita", displayName: "hora_visita", type: "text", description: "hora de visita del lead" },
    { key: "agencia", displayName: "agencia", type: "text", description: "agencia" },
    { key: "celular", displayName: "celular", type: "text", description: "celular del lead" },
    { key: "correo", displayName: "correo", type: "text", description: "correo del lead" },
    { key: "campana", displayName: "campana", type: "text", description: "campaña de donde viene el lead" },
    { key: "ciudad", displayName: "ciudad", type: "text", description: "ciudad" },
    { key: "edad", displayName: "edad", type: "text", description: "edad" },
    { key: "canal", displayName: "canal", type: "text", description: "canal del lead que llega" },
    { key: "agente", displayName: "agente", type: "checkbox", description: "activar y desactivar bot" },
    { key: "score_interes", displayName: "score_interes", type: "number", description: "score de interés que evalúa la calidad del lead" },
    { key: "monto_operacion", displayName: "monto_operacion", type: "text", description: "valor a ingresar manualmente de cantidad $" },
    { key: "fecha_monto_operacion", displayName: "fecha_monto_operacion", type: "date", description: "fecha de cuando se puso el monto de operación" },
    { key: "responsable", displayName: "responsable", type: "text", description: "nombre de la persona responsable cuando hace el uso manual" },
    { key: "producto", displayName: "producto", type: "text", description: "producto que vende" },
    { key: "identificacion", displayName: "identificacion", type: "text", description: "identificación" },
    { key: "zona_horaria", displayName: "zona_horaria", type: "text", description: "zona horaria" },
    // Capturas del arbol de preguntas filtro. `producto` (arriba) ya cubria
    // `producto_interes`; estas tres son el resto de la lista blanca que se
    // guarda. Sin el atributo, `save data1` escribiria una clave que Chatwoot
    // no conoce y el dato se perderia sin error. Ver QUALIFYING_PERSISTED_CAPTURES
    // en _shared/qualifying-tree.ts: esa es la fuente unica de la que salen.
    { key: "necesidad_principal", displayName: "necesidad_principal", type: "text", description: "que necesita el lead, segun las preguntas filtro" },
    { key: "volumen_o_frecuencia", displayName: "volumen_o_frecuencia", type: "text", description: "volumen o frecuencia que declaro el lead" },
    { key: "rango_inversion", displayName: "rango_inversion", type: "text", description: "presupuesto estimado que declaro el lead" },
];

const normalize = (value: unknown): string => String(value ?? "").trim().toLowerCase();

// Given the titles that already exist in the Chatwoot account, return only the
// catalog labels that are missing (case/whitespace tolerant).
export const planMissingLabels = (existingTitles: string[]): ChatwootLabelSpec[] => {
    const existing = new Set(existingTitles.map(normalize));
    return SIMPLIA_LABELS.filter((label) => !existing.has(normalize(label.title)));
};

// Given the contact attribute keys that already exist, return only the missing
// catalog attributes.
export const planMissingContactAttributes = (existingKeys: string[]): ChatwootContactAttributeSpec[] => {
    const existing = new Set(existingKeys.map(normalize));
    return SIMPLIA_CONTACT_ATTRIBUTES.filter((attr) => !existing.has(normalize(attr.key)));
};

// ---------------------------------------------------------------------------
// Executors: create the missing catalog entries in a business's Chatwoot
// account. Idempotent — a duplicate create (HTTP 422) is treated as "already
// exists", so re-running is always safe even if the existence GET fails.
// ---------------------------------------------------------------------------

export interface ChatwootProvisioningResult {
    created: string[];
    skipped: number;
    errors: string[];
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord => (value && typeof value === "object" ? value as UnknownRecord : {});

// Chatwoot returns labels as { payload: [...] } and custom attribute
// definitions as a bare array — handle both shapes.
const extractArray = (payload: unknown): UnknownRecord[] => {
    if (Array.isArray(payload)) return payload.map(asRecord);
    const record = asRecord(payload);
    if (Array.isArray(record.payload)) return (record.payload as unknown[]).map(asRecord);
    return [];
};

const isContactModel = (def: UnknownRecord): boolean => {
    const model = def.attribute_model ?? def.attribute_model_type ?? def.attribute_scope ?? def.model;
    if (model === 1) return true;
    return String(model ?? "").toLowerCase().includes("contact");
};

const jsonHeaders = (apiToken: string) => ({ api_access_token: apiToken, "Content-Type": "application/json" });

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Per-request timeout so a slow/hung Chatwoot never blocks activation forever
// (the frontend has no timeout of its own).
const REQUEST_TIMEOUT_MS = 15000;
const timedFetch = (url: string, init: RequestInit = {}) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

// Creates the missing items concurrently (in bounded batches) instead of one by
// one — a first-time seed is ~30 authenticated calls, and a small self-hosted
// Chatwoot answers each in 1-2s, so sequential creation took ~60s. Batches of 5
// keep total time to a few seconds without hammering a tiny instance.
const CREATE_BATCH_SIZE = 5;

type CreateOutcome = { created?: string; skipped?: boolean; error?: string };

const runInBatches = async <T>(items: T[], worker: (item: T) => Promise<CreateOutcome>, result: ChatwootProvisioningResult) => {
    for (let i = 0; i < items.length; i += CREATE_BATCH_SIZE) {
        const outcomes = await Promise.all(items.slice(i, i + CREATE_BATCH_SIZE).map(worker));
        for (const outcome of outcomes) {
            if (outcome.created) result.created.push(outcome.created);
            else if (outcome.skipped) result.skipped++;
            else if (outcome.error) result.errors.push(outcome.error);
        }
    }
};

// Creates (or reuses) every SimpliaLeads label in the account. Requires the
// token to belong to an account administrator.
export const ensureChatwootLabels = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootProvisioningResult> => {
    const result: ChatwootProvisioningResult = { created: [], skipped: 0, errors: [] };

    let existingTitles: string[] = [];
    try {
        const listResponse = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/labels`, {
            headers: { api_access_token: apiToken },
        });
        if (listResponse.ok) {
            existingTitles = extractArray(await listResponse.json().catch(() => [])).map((label) => String(label.title ?? ""));
        }
    } catch {
        // Best-effort: fall through and rely on the 422 dedupe on create.
    }

    const missing = planMissingLabels(existingTitles);
    result.skipped = SIMPLIA_LABELS.length - missing.length;

    await runInBatches(missing, async (label): Promise<CreateOutcome> => {
        try {
            const createResponse = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/labels`, {
                method: "POST",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({ title: label.title, description: "", color: label.color, show_on_sidebar: true }),
            });
            if (createResponse.ok) return { created: label.title };
            if (createResponse.status === 422) return { skipped: true }; // already exists
            return { error: `${label.title} (HTTP ${createResponse.status})` };
        } catch (error) {
            return { error: `${label.title} (${describeError(error)})` };
        }
    }, result);

    return result;
};

// Creates (or reuses) every SimpliaLeads CONTACT custom attribute. attribute_key
// is sent explicitly so Chatwoot never re-derives it from the display name.
export const ensureChatwootContactAttributes = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootProvisioningResult> => {
    const result: ChatwootProvisioningResult = { created: [], skipped: 0, errors: [] };

    let existingKeys: string[] = [];
    try {
        const listResponse = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/custom_attribute_definitions`, {
            headers: { api_access_token: apiToken },
        });
        if (listResponse.ok) {
            existingKeys = extractArray(await listResponse.json().catch(() => []))
                .filter(isContactModel)
                .map((def) => String(def.attribute_key ?? def.key ?? ""));
        }
    } catch {
        // Best-effort: fall through and rely on the 422 dedupe on create.
    }

    const missing = planMissingContactAttributes(existingKeys);
    result.skipped = SIMPLIA_CONTACT_ATTRIBUTES.length - missing.length;

    await runInBatches(missing, async (attr): Promise<CreateOutcome> => {
        try {
            const createResponse = await timedFetch(`${baseUrl}/api/v1/accounts/${accountId}/custom_attribute_definitions`, {
                method: "POST",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({
                    attribute_display_name: attr.displayName,
                    attribute_key: attr.key,
                    attribute_display_type: attr.type,
                    attribute_description: attr.description,
                    attribute_model: "contact_attribute",
                }),
            });
            if (createResponse.ok) return { created: attr.key };
            if (createResponse.status === 422) return { skipped: true }; // already exists
            return { error: `${attr.key} (HTTP ${createResponse.status})` };
        } catch (error) {
            return { error: `${attr.key} (${describeError(error)})` };
        }
    }, result);

    return result;
};
