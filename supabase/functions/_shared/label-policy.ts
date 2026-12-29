// Una sola etiqueta por conversación (2026-12-08, docs/operacion/BANDEJAS_Y_APROBACIONES.md).
// Copia EXACTA en src/domain/lead/labelPolicy.ts (labelPolicy.test.mjs las compara byte a byte) y, por
// comportamiento, en el nodo PIPELINE_STAGE_MATCHER de n8n (misma prueba). Cambia los tres juntos.
//
// Esta política decide lo que escriben los escritores AUTOMÁTICOS (asistente, sistema). Las acciones de
// una persona (Resuelto, Registrar venta, Enviar al Listado…) eligen su etiqueta de forma explícita en
// lead-workflow-api y no pasan por aquí.

/** Las que pone el asistente turno a turno. Suben, no bajan; solo cancelar una cita baja. */
export const BOT_LADDER_LABELS = ["bienvenida", "solicita_informacion", "desinteresado", "interesado"] as const;

/** Las pone el sistema cuando un mensaje llega fuera del horario del asistente (decisión P-3). */
export const OUT_OF_HOURS_LABEL = "fuera_de_horario";

/** Solo los nodos de reserva del asistente. */
export const BOT_BOOKING_LABEL = "cita_agendada";

/**
 * En manos del equipo: el asistente sigue respondiendo, pero la etiqueta solo cambia si reserva
 * (`cita_agendada`). `tiene_dudas`: el cliente pidió una persona. `gestion_humana`: el árbol o el
 * sistema pasó el lead al equipo. `seguimiento_humano`: paso 3 del seguimiento automático (Cola).
 */
export const FROZEN_LABELS = ["tiene_dudas", "gestion_humana", "seguimiento_humano"] as const;

/** Las cierra una persona. Ningún escritor automático las toca. */
export const UNTOUCHABLE_LABELS = ["cita_agendada_humano", "venta_exitosa", "venta_perdida"] as const;

export const POLICY_LABELS = [
    OUT_OF_HOURS_LABEL, ...BOT_LADDER_LABELS, BOT_BOOKING_LABEL, ...FROZEN_LABELS, ...UNTOUCHABLE_LABELS,
] as const;

export type PolicyLabel = typeof POLICY_LABELS[number];
export type BotLadderLabel = typeof BOT_LADDER_LABELS[number];

/**
 * Por qué el motor pasó el lead al equipo (`state.handoffReason`). Lo pidió el cliente → `tiene_dudas`;
 * lo decidió el árbol del negocio → `gestion_humana`.
 */
export type HandoffReason = "human_request" | "model_promised" | "configured_option" | "no_match";
export const HANDOFF_REASONS: readonly HandoffReason[] = ["human_request", "model_promised", "configured_option", "no_match"];

export type LabelIntent =
    | { kind: "turn"; stage: BotLadderLabel }
    | { kind: "handoff"; reason: HandoffReason | null | undefined }
    | { kind: "booked" }
    | { kind: "cancelled"; qualified?: boolean }
    | { kind: "out_of_hours" }
    | { kind: "ensure" };

export interface LabelDecisionInput {
    /** Etiquetas vivas de la conversación, leídas justo antes de escribir (no las del webhook). */
    current: readonly unknown[] | null | undefined;
    /** Atributo de conversación `en_historial`: una persona ya cerró este lead. */
    enHistorial?: boolean | null;
    intent: LabelIntent;
}

export interface LabelDecision {
    /** Lo que hay que escribir con POST /labels: siempre una sola etiqueta cuando `changed`. */
    labels: string[];
    /** `false`: no se escribe nada. */
    changed: boolean;
    reason: string;
}

const RANK: Record<string, number> = {
    fuera_de_horario: 0, bienvenida: 1, solicita_informacion: 2, desinteresado: 2, interesado: 3, cita_agendada: 5,
};

const has = (list: readonly string[], value: string) => list.includes(value);

export const handoffLabelFor = (reason: HandoffReason | null | undefined): "tiene_dudas" | "gestion_humana" =>
    reason === "configured_option" || reason === "no_match" ? "gestion_humana" : "tiene_dudas";

const cleanLabels = (current: readonly unknown[] | null | undefined): string[] => {
    const seen: string[] = [];
    for (const value of Array.isArray(current) ? current : []) {
        const label = typeof value === "string" ? value.trim().toLowerCase() : "";
        if (label && !seen.includes(label)) seen.push(label);
    }
    return seen;
};

/**
 * La etiqueta que manda cuando una conversación trae varias (datos de antes del 2026-12-08, o un
 * administrador que agregó otra en Chatwoot). Orden: cerradas por una persona, reserva del asistente,
 * en manos del equipo, escalera. `null`: ninguna de la política.
 */
export const dominantLabel = (current: readonly unknown[] | null | undefined): PolicyLabel | null => {
    const labels = cleanLabels(current);
    const order: PolicyLabel[] = [
        "venta_exitosa", "venta_perdida", "cita_agendada_humano", "cita_agendada",
        "tiene_dudas", "gestion_humana", "seguimiento_humano",
        "interesado", "desinteresado", "solicita_informacion", "bienvenida", "fuera_de_horario",
    ];
    return order.find((label) => labels.includes(label)) ?? null;
};

const climb = (top: string | null, next: string): string => {
    if (!top) return next;
    if (next === "desinteresado") return RANK[top] >= 4 ? top : "desinteresado";
    if (top === "desinteresado") return RANK[next] >= 3 ? next : top;
    return RANK[next] >= RANK[top] ? next : top;
};

const isPolicyLabel = (label: string) => (POLICY_LABELS as readonly string[]).includes(label);

// Una sola etiqueta DE LA POLÍTICA. Las que un negocio creó por su cuenta en Chatwoot se conservan
// detrás: POST /labels reemplaza todas, y borrarlas sería perder datos del negocio.
const decision = (labels: string[], target: string | null, reason: string): LabelDecision => {
    if (!target) return { labels, changed: false, reason };
    const own = labels.filter(isPolicyLabel);
    const changed = own.length !== 1 || own[0] !== target;
    return { labels: changed ? [target, ...labels.filter((label) => !isPolicyLabel(label))] : labels, changed, reason };
};

export const decideBotLabels = (input: LabelDecisionInput): LabelDecision => {
    const labels = cleanLabels(input.current);
    if (input.enHistorial === true) return { labels, changed: false, reason: "en_historial" };
    if (labels.some((label) => has(UNTOUCHABLE_LABELS, label))) return { labels, changed: false, reason: "untouchable" };

    const top = dominantLabel(labels);
    const intent = input.intent;

    if (intent.kind === "booked") return decision(labels, BOT_BOOKING_LABEL, "booked");

    if (intent.kind === "cancelled") {
        if (top !== BOT_BOOKING_LABEL) return decision(labels, top, "cancel_without_booking");
        return decision(labels, intent.qualified === false ? "solicita_informacion" : "interesado", "cancelled");
    }

    if (top && has(FROZEN_LABELS, top)) {
        if (intent.kind === "handoff" && top === "seguimiento_humano") {
            return decision(labels, handoffLabelFor(intent.reason), "handoff");
        }
        return decision(labels, top, "frozen");
    }
    if (top === BOT_BOOKING_LABEL) return decision(labels, top, "booked_stays");

    if (intent.kind === "handoff") return decision(labels, handoffLabelFor(intent.reason), "handoff");
    if (intent.kind === "out_of_hours") return decision(labels, OUT_OF_HOURS_LABEL, "out_of_hours");
    if (intent.kind === "turn") {
        const stage = has(BOT_LADDER_LABELS, intent.stage) ? intent.stage : "solicita_informacion";
        const from = top === OUT_OF_HOURS_LABEL ? null : top;
        return decision(labels, climb(from, stage), "turn");
    }
    return decision(labels, top, "ensure");
};

/** Lo que manda n8n en `apply_bot_labels`. `null`: no es una intención válida (400). */
export const parseLabelIntent = (value: unknown): LabelIntent | null => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    if (raw.kind === "turn") {
        const stage = String(raw.stage ?? "");
        return has(BOT_LADDER_LABELS, stage) ? { kind: "turn", stage: stage as BotLadderLabel } : null;
    }
    if (raw.kind === "handoff") {
        const reason = HANDOFF_REASONS.find((candidate) => candidate === raw.reason) ?? null;
        return { kind: "handoff", reason };
    }
    if (raw.kind === "booked") return { kind: "booked" };
    if (raw.kind === "cancelled") return { kind: "cancelled", qualified: raw.qualified !== false };
    if (raw.kind === "out_of_hours") return { kind: "out_of_hours" };
    if (raw.kind === "ensure") return { kind: "ensure" };
    return null;
};

/** El atributo de conversación `en_historial` (checkbox de Chatwoot): booleano, o texto si vino de una API vieja. */
export const readEnHistorial = (customAttributes: unknown): boolean => {
    if (!customAttributes || typeof customAttributes !== "object") return false;
    const value = (customAttributes as Record<string, unknown>).en_historial;
    return value === true || value === "true";
};

export type LeadInbox = "listado" | "leads_por_atender" | "cola" | "citas_agendadas" | "historial";

/** Dónde vive un lead según su etiqueta (la bandeja la confirma el dueño en `lead_assignments`). */
export const inboxForLabels = (current: readonly unknown[] | null | undefined, enHistorial?: boolean | null): LeadInbox => {
    const top = dominantLabel(current);
    if (enHistorial === true || top === "cita_agendada_humano" || top === "venta_exitosa" || top === "venta_perdida") {
        return "historial";
    }
    if (top === "tiene_dudas" || top === "gestion_humana") return "leads_por_atender";
    if (top === "seguimiento_humano") return "cola";
    if (top === "cita_agendada") return "citas_agendadas";
    return "listado";
};
