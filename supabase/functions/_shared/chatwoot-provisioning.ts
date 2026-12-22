// Canonical SimpliaLeads catalog of Chatwoot labels + custom attributes (contact
// and conversation), plus pure "diff" planners. The executors that actually
// create them in a business's Chatwoot account live below and are called from
// organization-integrations-api's saveChatwootCredentialsForOrg, right next to
// the webhook provisioning — so connecting a Chatwoot account seeds everything
// SimpliaLeads needs in one place. Idempotent: creates what's missing and only
// rewrites a description that differs from the catalog. Existing businesses are
// brought up to date with scripts/chatwoot_catalog_backfill.mjs (--dry-run first).
//
// The catalog + planners are pure (no fetch, no Deno) and unit-tested from Node
// via jiti in tests/features/chatwootProvisioning.test.mjs.

export type ChatwootAttributeType = "text" | "number" | "date" | "checkbox";
export type ChatwootAttributeModel = "contact_attribute" | "conversation_attribute";

export interface ChatwootLabelSpec {
    title: string;
    color: string;
    description: string;
}

export interface ChatwootContactAttributeSpec {
    key: string;
    displayName: string;
    type: ChatwootAttributeType;
    description: string;
}

export interface ChatwootAttributeSpec extends ChatwootContactAttributeSpec {
    model: ChatwootAttributeModel;
}

/** Chatwoot stores descriptions as text, but its UI truncates long ones: keep each readable. */
export const CATALOG_DESCRIPTION_MAX = 255;

// One label per conversation (2026-12-08, docs/operacion/BANDEJAS_Y_APROBACIONES.md): each description
// says who sets it and where the lead lives. Semantic palette (green = sale, red = lost, amber =
// appointment, gray = disinterested, etc.). Any valid hex is accepted by the Chatwoot labels API.
export const SIMPLIA_LABELS: ChatwootLabelSpec[] = [
    { title: "bienvenida", color: "#1F93FF", description: "La pone el asistente al saludar al lead. Listado de conversaciones." },
    { title: "solicita_informacion", color: "#00B8D9", description: "El lead pide información. La pone el asistente (Listado) o una persona al resolver el lead (Historial)." },
    { title: "interesado", color: "#36B37E", description: "El lead calificó: quiere avanzar. La pone el asistente (Listado) o una persona al resolver (Historial). Cuenta en «Leads calificados»." },
    { title: "desinteresado", color: "#8792A2", description: "El lead dijo que no le interesa. La pone el asistente (Listado) o una persona al resolver (Historial)." },
    { title: "cita_agendada", color: "#FF8B00", description: "El asistente dejó guardada una cita o reunión: es el SQL que se cobra. Seguimiento → Citas Agendadas." },
    { title: "tiene_dudas", color: "#F2C94C", description: "El cliente pidió hablar con una persona. Leads por atender del asesor asignado." },
    { title: "gestion_humana", color: "#B07CD8", description: "Las preguntas filtro o el equipo pasaron el lead a una persona. Leads por atender del asesor asignado." },
    { title: "venta_exitosa", color: "#00875A", description: "Venta registrada por una persona del equipo. Historial de leads." },
    { title: "seguimiento_humano", color: "#6554C0", description: "El seguimiento automático terminó sin respuesta. Cola de Trabajo Diaria, sin asesor." },
    { title: "cita_agendada_humano", color: "#2A9D8F", description: "Una persona del equipo agendó la cita o reunión. Historial de leads." },
    { title: "venta_perdida", color: "#DE350B", description: "Una persona marcó la venta como perdida. Historial de leads." },
    { title: "fuera_de_horario", color: "#5E6C84", description: "El lead escribió fuera del horario del asistente y no recibió respuesta. Listado de conversaciones." },
];

// CONTACT-scoped attributes. displayName mirrors the key (as shown in Chatwoot's
// UI), and attribute_key is sent explicitly so Chatwoot never re-derives it.
// Spellings are corrected on purpose (the n8n bot uses the correct keys — e.g.
// "identificacion", not the "identificaicon" typo that exists in the legacy
// reference account). Descriptions: the owner's spec of who fills each one and when.
export const SIMPLIA_CONTACT_ATTRIBUTES: ChatwootContactAttributeSpec[] = [
    { key: "nombre_completo", displayName: "nombre_completo", type: "text", description: "Nombre y apellido del lead. Antes de agendar, solo si lo dice claro y estaba vacío (nunca pisa uno existente); al agendar, el confirmado; también al importar leads." },
    { key: "fecha_visita", displayName: "fecha_visita", type: "text", description: "Fecha de la cita o reunión. La escribe el asistente al guardar la reserva o una persona al registrar «Cita agendada» en la app. Si se cancela no se borra." },
    { key: "hora_visita", displayName: "hora_visita", type: "text", description: "Hora de la cita o reunión, en la hora del negocio. La escribe el asistente al guardar la reserva o una persona al registrar «Cita agendada» en la app. Si se cancela no se borra." },
    { key: "agencia", displayName: "agencia", type: "text", description: "Sede elegida para la cita (solo negocios de citas). La escribe el asistente al agendar; en reuniones queda vacía. Si la cita se cancela, se borra." },
    { key: "celular", displayName: "celular", type: "text", description: "Celular o teléfono que el lead dio en la conversación. Antes de agendar, si lo escribe claro y estaba vacío; al agendar, el confirmado; también al importar leads." },
    { key: "correo", displayName: "correo", type: "text", description: "Correo del lead. Antes de agendar, si lo escribe y estaba vacío; al agendar, el confirmado (obligatorio en reuniones: ahí llega la invitación); también al importar leads." },
    { key: "campana", displayName: "campana", type: "text", description: "Campaña de la que viene el lead. Se llena sola al entrar por un anuncio de Meta (nombre de campaña, o título del anuncio), al importar leads o a mano; nunca pisa un valor escrito. Los filtros buscan aquí, luego en utm_campaign y origen." },
    { key: "ciudad", displayName: "ciudad", type: "text", description: "Ciudad del lead. Se llena al agendar si el negocio la pide (en reuniones es obligatoria) y al importar leads." },
    { key: "edad", displayName: "edad", type: "text", description: "Edad del lead en años. Se llena al agendar, solo si el negocio la pide en sus datos del lead." },
    { key: "canal", displayName: "canal", type: "text", description: "Canal por el que escribe el lead (Whatsapp, WebWidget, Telegram, FacebookPage, Instagram, Api). Lo escribe el asistente en cada mensaje; también al importar leads." },
    { key: "agente", displayName: "agente", type: "checkbox", description: "«Seguimiento manual». Marcado = una persona atiende: el asistente no responde, no cambia etiquetas y no recibe seguimiento automático. Solo a mano; se desmarca al resolver el lead." },
    { key: "score_interes", displayName: "score_interes", type: "number", description: "Puntaje de interés del lead. Lo recalcula el asistente con cada mensaje del cliente (sube con señales de compra, baja con negativas). En Calidad: 70+ caliente, 45-69 tibio, menos frío." },
    { key: "monto_operacion", displayName: "monto_operacion", type: "text", description: "Valor de la venta en dinero. Lo ingresa el equipo en la app al registrar «Venta exitosa» o una venta manual (obligatorio, mayor a cero); también al importar." },
    { key: "fecha_monto_operacion", displayName: "fecha_monto_operacion", type: "date", description: "Fecha de la venta. La llena la app al registrar «Venta exitosa» o una venta manual (obligatoria); también al importar." },
    { key: "responsable", displayName: "responsable", type: "text", description: "Persona del equipo que registró la última cita o venta del lead. La llena la app al registrar «Cita agendada», «Venta exitosa» o una venta manual. Vacío no borra el anterior." },
    { key: "producto", displayName: "producto", type: "text", description: "Producto o servicio del catálogo que le interesa al lead (no lo que él vende). Antes de agendar si nombra uno solo; al agendar, el elegido. Decide el reparto por producto." },
    { key: "producto_relacionado", displayName: "producto_relacionado", type: "text", description: "Producto del catálogo con el que se repartió el lead a un asesor: el de la salida de «Qué preguntar antes» que lo pasó al equipo. Lo escribe el sistema al derivar; vacío = sin producto relacionado. No lo edites a mano; no es lo mismo que «producto»." },
    { key: "identificacion", displayName: "identificacion", type: "text", description: "Cédula, RUC, pasaporte u otra identificación del lead (5 a 20 letras o dígitos). Se llena al agendar, solo si el negocio la pide." },
    { key: "zona_horaria", displayName: "zona_horaria", type: "text", description: "Zona horaria de la cita: en citas, la del negocio; en reuniones, la del cliente (según su ciudad y país). La escribe el asistente al agendar." },
    // Capturas del arbol de preguntas filtro. `producto` (arriba) ya cubria
    // `producto_interes`; estas tres son el resto de la lista blanca que se
    // guarda. Sin el atributo, `save data1` escribiria una clave que Chatwoot
    // no conoce y el dato se perderia sin error. Ver QUALIFYING_PERSISTED_CAPTURES
    // en _shared/qualifying-tree.ts: esa es la fuente unica de la que salen.
    { key: "necesidad_principal", displayName: "necesidad_principal", type: "text", description: "Necesidad principal del lead, de su respuesta a las preguntas filtro. Se llena al agendar si una pregunta guarda «Necesidad principal» en la ficha del lead." },
    { key: "volumen_o_frecuencia", displayName: "volumen_o_frecuencia", type: "text", description: "Volumen o frecuencia que declaró el lead en las preguntas filtro. Se llena al agendar si una pregunta guarda «Volumen o frecuencia» en la ficha del lead." },
    { key: "rango_inversion", displayName: "rango_inversion", type: "text", description: "Presupuesto estimado que declaró el lead en las preguntas filtro. Se llena al agendar si una pregunta guarda «Presupuesto estimado» en la ficha del lead." },
];

// CONVERSATION-scoped on purpose: a returning customer gets a NEW conversation
// (the «lead extra») that must start outside the Historial. On the contact it
// would follow the person into that new lead.
export const SIMPLIA_CONVERSATION_ATTRIBUTES: ChatwootContactAttributeSpec[] = [
    { key: "en_historial", displayName: "en_historial", type: "checkbox", description: "Marcado = una persona del equipo cerró este lead y está en el Historial de leads. Lo ponen y lo quitan las acciones de la app (Resuelto, ventas, Regresar). No lo edites a mano." },
];

export const SIMPLIA_ATTRIBUTES: ChatwootAttributeSpec[] = [
    ...SIMPLIA_CONTACT_ATTRIBUTES.map((attr) => ({ ...attr, model: "contact_attribute" as const })),
    ...SIMPLIA_CONVERSATION_ATTRIBUTES.map((attr) => ({ ...attr, model: "conversation_attribute" as const })),
];

const normalize = (value: unknown): string => String(value ?? "").trim().toLowerCase();
const sameText = (left: unknown, right: unknown): boolean => String(left ?? "").trim() === String(right ?? "").trim();

export interface ExistingChatwootLabel {
    id?: number | string | null;
    title: string;
    description?: string | null;
}

export interface ExistingChatwootAttribute {
    id?: number | string | null;
    key: string;
    model: ChatwootAttributeModel;
    description?: string | null;
}

export interface CatalogPlan<T> {
    create: T[];
    /** Already in the account with another description: only the description is rewritten. */
    update: Array<{ id: number | string; spec: T; from: string }>;
}

// What the account is missing, and which existing labels carry a description
// other than the catalog's (case/whitespace tolerant on the title).
export const planLabelChanges = (existing: ExistingChatwootLabel[]): CatalogPlan<ChatwootLabelSpec> => {
    const byTitle = new Map(existing.map((label) => [normalize(label.title), label]));
    const plan: CatalogPlan<ChatwootLabelSpec> = { create: [], update: [] };
    for (const spec of SIMPLIA_LABELS) {
        const current = byTitle.get(normalize(spec.title));
        if (!current) plan.create.push(spec);
        else if (current.id != null && !sameText(current.description, spec.description)) {
            plan.update.push({ id: current.id, spec, from: String(current.description ?? "") });
        }
    }
    return plan;
};

export const planAttributeChanges = (existing: ExistingChatwootAttribute[]): CatalogPlan<ChatwootAttributeSpec> => {
    const byKey = new Map(existing.map((attr) => [`${attr.model}:${normalize(attr.key)}`, attr]));
    const plan: CatalogPlan<ChatwootAttributeSpec> = { create: [], update: [] };
    for (const spec of SIMPLIA_ATTRIBUTES) {
        const current = byKey.get(`${spec.model}:${normalize(spec.key)}`);
        if (!current) plan.create.push(spec);
        else if (current.id != null && !sameText(current.description, spec.description)) {
            plan.update.push({ id: current.id, spec, from: String(current.description ?? "") });
        }
    }
    return plan;
};

// Given the titles that already exist in the Chatwoot account, return only the
// catalog labels that are missing (case/whitespace tolerant).
export const planMissingLabels = (existingTitles: string[]): ChatwootLabelSpec[] =>
    planLabelChanges(existingTitles.map((title) => ({ title }))).create;

// Given the contact attribute keys that already exist, return only the missing
// catalog contact attributes.
export const planMissingContactAttributes = (existingKeys: string[]): ChatwootContactAttributeSpec[] => {
    const existing = new Set(existingKeys.map(normalize));
    return SIMPLIA_CONTACT_ATTRIBUTES.filter((attr) => !existing.has(normalize(attr.key)));
};

// ---------------------------------------------------------------------------
// Executors: bring a business's Chatwoot account up to the catalog. Idempotent
// — a duplicate create (HTTP 422) is treated as "already exists", so re-running
// is always safe even if the existence GET fails.
// ---------------------------------------------------------------------------

export interface ChatwootProvisioningResult {
    created: string[];
    updated: string[];
    skipped: number;
    errors: string[];
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord => (value && typeof value === "object" ? value as UnknownRecord : {});

// Chatwoot returns labels as { payload: [...] } and custom attribute
// definitions as a bare array — handle both shapes.
export const extractArray = (payload: unknown): UnknownRecord[] => {
    if (Array.isArray(payload)) return payload.map(asRecord);
    const record = asRecord(payload);
    if (Array.isArray(record.payload)) return (record.payload as unknown[]).map(asRecord);
    return [];
};

/** Chatwoot sends the model as 0/1 or as "conversation_attribute"/"contact_attribute". */
export const attributeModelOf = (def: UnknownRecord): ChatwootAttributeModel | null => {
    const model = def.attribute_model ?? def.attribute_model_type ?? def.attribute_scope ?? def.model;
    if (model === 1 || String(model ?? "").toLowerCase().includes("contact")) return "contact_attribute";
    if (model === 0 || String(model ?? "").toLowerCase().includes("conversation")) return "conversation_attribute";
    return null;
};

export const toExistingLabels = (payload: unknown): ExistingChatwootLabel[] =>
    extractArray(payload).map((label) => ({
        id: (label.id as number | string | null) ?? null,
        title: String(label.title ?? ""),
        description: label.description == null ? null : String(label.description),
    }));

export const toExistingAttributes = (payload: unknown): ExistingChatwootAttribute[] =>
    extractArray(payload).flatMap((def) => {
        const model = attributeModelOf(def);
        if (!model) return [];
        return [{
            id: (def.id as number | string | null) ?? null,
            key: String(def.attribute_key ?? def.key ?? ""),
            model,
            description: def.attribute_description == null ? null : String(def.attribute_description),
        }];
    });

const jsonHeaders = (apiToken: string) => ({ api_access_token: apiToken, "Content-Type": "application/json" });

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// Per-request timeout so a slow/hung Chatwoot never blocks activation forever
// (the frontend has no timeout of its own).
const REQUEST_TIMEOUT_MS = 15000;
const timedFetch = (url: string, init: RequestInit = {}) =>
    fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

// Creates the missing items concurrently (in bounded batches) instead of one by
// one — a first-time seed is ~35 authenticated calls, and a small self-hosted
// Chatwoot answers each in 1-2s, so sequential creation took ~60s. Batches of 5
// keep total time to a few seconds without hammering a tiny instance.
const CREATE_BATCH_SIZE = 5;

type CreateOutcome = { created?: string; updated?: string; skipped?: boolean; error?: string };

const runInBatches = async <T>(items: T[], worker: (item: T) => Promise<CreateOutcome>, result: ChatwootProvisioningResult) => {
    for (let i = 0; i < items.length; i += CREATE_BATCH_SIZE) {
        const outcomes = await Promise.all(items.slice(i, i + CREATE_BATCH_SIZE).map(worker));
        for (const outcome of outcomes) {
            if (outcome.created) result.created.push(outcome.created);
            else if (outcome.updated) result.updated.push(outcome.updated);
            else if (outcome.skipped) result.skipped++;
            else if (outcome.error) result.errors.push(outcome.error);
        }
    }
};

// Creates (or reuses) every SimpliaLeads label in the account and rewrites a
// description that differs. Requires the token to belong to an account administrator.
export const ensureChatwootLabels = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootProvisioningResult> => {
    const result: ChatwootProvisioningResult = { created: [], updated: [], skipped: 0, errors: [] };
    const endpoint = `${baseUrl}/api/v1/accounts/${accountId}/labels`;

    let existing: ExistingChatwootLabel[] = [];
    try {
        const listResponse = await timedFetch(endpoint, { headers: { api_access_token: apiToken } });
        if (listResponse.ok) existing = toExistingLabels(await listResponse.json().catch(() => []));
    } catch {
        // Best-effort: fall through and rely on the 422 dedupe on create.
    }

    const plan = planLabelChanges(existing);
    result.skipped = SIMPLIA_LABELS.length - plan.create.length - plan.update.length;

    await runInBatches(plan.create, async (label): Promise<CreateOutcome> => {
        try {
            const createResponse = await timedFetch(endpoint, {
                method: "POST",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({ title: label.title, description: label.description, color: label.color, show_on_sidebar: true }),
            });
            if (createResponse.ok) return { created: label.title };
            if (createResponse.status === 422) return { skipped: true }; // already exists
            return { error: `${label.title} (HTTP ${createResponse.status})` };
        } catch (error) {
            return { error: `${label.title} (${describeError(error)})` };
        }
    }, result);

    await runInBatches(plan.update, async ({ id, spec }): Promise<CreateOutcome> => {
        try {
            const response = await timedFetch(`${endpoint}/${encodeURIComponent(String(id))}`, {
                method: "PATCH",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({ description: spec.description }),
            });
            return response.ok ? { updated: spec.title } : { error: `${spec.title} (HTTP ${response.status})` };
        } catch (error) {
            return { error: `${spec.title} (${describeError(error)})` };
        }
    }, result);

    return result;
};

// Creates (or reuses) every SimpliaLeads custom attribute — contact and
// conversation — and rewrites a description that differs. attribute_key is sent
// explicitly so Chatwoot never re-derives it from the display name.
export const ensureChatwootCustomAttributes = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
): Promise<ChatwootProvisioningResult> => {
    const result: ChatwootProvisioningResult = { created: [], updated: [], skipped: 0, errors: [] };
    const endpoint = `${baseUrl}/api/v1/accounts/${accountId}/custom_attribute_definitions`;

    let existing: ExistingChatwootAttribute[] = [];
    try {
        // Without attribute_model Chatwoot lists only one model: ask for each.
        for (const model of ["contact_attribute", "conversation_attribute"] as const) {
            const listResponse = await timedFetch(`${endpoint}?attribute_model=${model}`, { headers: { api_access_token: apiToken } });
            if (listResponse.ok) existing.push(...toExistingAttributes(await listResponse.json().catch(() => [])));
        }
    } catch {
        // Best-effort: fall through and rely on the 422 dedupe on create.
        existing = [];
    }

    const plan = planAttributeChanges(existing);
    result.skipped = SIMPLIA_ATTRIBUTES.length - plan.create.length - plan.update.length;

    await runInBatches(plan.create, async (attr): Promise<CreateOutcome> => {
        try {
            const createResponse = await timedFetch(endpoint, {
                method: "POST",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({
                    attribute_display_name: attr.displayName,
                    attribute_key: attr.key,
                    attribute_display_type: attr.type,
                    attribute_description: attr.description,
                    attribute_model: attr.model,
                }),
            });
            if (createResponse.ok) return { created: attr.key };
            if (createResponse.status === 422) return { skipped: true }; // already exists
            return { error: `${attr.key} (HTTP ${createResponse.status})` };
        } catch (error) {
            return { error: `${attr.key} (${describeError(error)})` };
        }
    }, result);

    await runInBatches(plan.update, async ({ id, spec }): Promise<CreateOutcome> => {
        try {
            const response = await timedFetch(`${endpoint}/${encodeURIComponent(String(id))}`, {
                method: "PATCH",
                headers: jsonHeaders(apiToken),
                body: JSON.stringify({ attribute_description: spec.description }),
            });
            return response.ok ? { updated: spec.key } : { error: `${spec.key} (HTTP ${response.status})` };
        } catch (error) {
            return { error: `${spec.key} (${describeError(error)})` };
        }
    }, result);

    return result;
};
