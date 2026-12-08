/**
 * Evidencia de SQL calificados (regla v2, 2026-12-08; docs/ajustes/DEFINICION_OPERATIVA_SQL_v2.0.md).
 *
 * Un SQL es cada cita o reunión que el asistente deja guardada. Las filas anteriores al corte se contaron con la
 * regla anterior («primera vez interesado») y se muestran como tales. Las citas que NO cobraron también se listan,
 * con su motivo, para que el negocio vea por qué una reserva no sumó.
 *
 * Funciones puras: sin React ni Supabase.
 */

export type SqlEvidenceDecision = "billed" | "legacy" | "rescheduled" | "already_counted";

export type SqlLabelEvent = {
    at: string;
    before: string[];
    after: string[];
    source: string | null;
};

export type SqlEvidenceRow = {
    billed: boolean;
    ruleSource: "legacy_label" | "bot_booking" | null;
    decision: SqlEvidenceDecision;
    qualifiedAt: string;
    conversationId: number;
    appointmentId: string | null;
    relatedAppointmentId: string | null;
    appointmentDate: string | null;
    appointmentTime: string | null;
    appointmentTimezone: string | null;
    appointmentStatus: string | null;
    product: string | null;
    agency: string | null;
    leadName: string | null;
    legacyReason: string | null;
    messageContent: string | null;
    messageAt: string | null;
    labelTimeline: SqlLabelEvent[];
};

export const SQL_DEFINITION_TEXT =
    "Un SQL calificado es cada cita o reunión que el asistente de IA deja agendada: se cobra la calificación hecha por la IA. "
    + "«Interesado», «tiene dudas», «gestión humana», una cita o venta registrada por una persona y la venta manual no son SQL. "
    + "Varias citas de la misma conversación cuentan cada una; cambiar la hora, o cancelar y volver a agendar antes de la fecha "
    + "de la cita anterior, no cobra otra vez.";

const DECISIONS: readonly SqlEvidenceDecision[] = ["billed", "legacy", "rescheduled", "already_counted"];

const text = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
};

const labels = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

const parseTimeline = (value: unknown): SqlLabelEvent[] => {
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const record = item as Record<string, unknown>;
        const at = text(record.at);
        if (!at) return [];
        return [{ at, before: labels(record.before), after: labels(record.after), source: text(record.source) }];
    });
};

/** Traduce una fila de `public.qualified_leads_evidence` (snake_case) al modelo del dominio. */
export const parseSqlEvidenceRow = (raw: unknown): SqlEvidenceRow | null => {
    if (!raw || typeof raw !== "object") return null;
    const row = raw as Record<string, unknown>;
    const conversationId = Number(row.conversation_id);
    const qualifiedAt = text(row.qualified_at);
    const decision = DECISIONS.find((value) => value === row.decision);
    if (!Number.isFinite(conversationId) || !qualifiedAt || !decision) return null;
    const ruleSource = row.rule_source === "legacy_label" || row.rule_source === "bot_booking" ? row.rule_source : null;
    return {
        billed: row.billed === true,
        ruleSource,
        decision,
        qualifiedAt,
        conversationId,
        appointmentId: text(row.appointment_id),
        relatedAppointmentId: text(row.related_appointment_id),
        appointmentDate: text(row.appointment_date),
        appointmentTime: text(row.appointment_time),
        appointmentTimezone: text(row.appointment_timezone),
        appointmentStatus: text(row.appointment_status),
        product: text(row.product),
        agency: text(row.agency),
        leadName: text(row.lead_name),
        legacyReason: text(row.legacy_reason),
        messageContent: text(row.message_content),
        messageAt: text(row.message_at),
        labelTimeline: parseTimeline(row.label_timeline),
    };
};

/** Etiqueta corta de la columna «Cuenta». */
export const sqlEvidenceDecisionLabel = (decision: SqlEvidenceDecision): string => {
    switch (decision) {
        case "billed": return "Cuenta como SQL";
        case "legacy": return "Cuenta (regla anterior)";
        case "rescheduled": return "No cuenta: reagendó";
        case "already_counted": return "No cuenta: ya contado";
    }
};

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
    scheduled: "agendada",
    cancelled: "cancelada",
    pending_payment: "pendiente de pago",
    completed: "realizada",
    no_show: "no asistió",
};

/** Por qué esta fila cuenta (o no cuenta), en palabras del negocio. */
export const sqlEvidenceExplanation = (row: SqlEvidenceRow): string => {
    switch (row.decision) {
        case "billed": {
            const status = row.appointmentStatus ? APPOINTMENT_STATUS_LABELS[row.appointmentStatus] : null;
            const after = status && row.appointmentStatus !== "scheduled"
                ? ` Hoy figura como ${status}: cuenta igual, porque la calificación ya ocurrió.`
                : "";
            return `El asistente agendó esta cita o reunión con el lead.${after}`;
        }
        case "legacy":
            return row.legacyReason
                ? `Contado con la regla anterior al 8 de diciembre de 2026: la conversación recibió «interesado» por primera vez (${row.legacyReason}).`
                : "Contado con la regla anterior al 8 de diciembre de 2026: la conversación recibió «interesado» por primera vez.";
        case "rescheduled":
            return "No cuenta: el lead ya tenía una cita cuya fecha todavía no llegaba. Cambiar la hora, o cancelar y volver a agendar antes de esa fecha, no cobra otra vez.";
        case "already_counted":
            return "No cuenta: esta conversación ya se cobró como «interesado» en este mismo período, antes del cambio de regla. No se cobra dos veces.";
    }
};

/** «cita_agendada» → «cita agendada»; sin etiqueta → «sin etiqueta». */
export const describeLabelSet = (value: string[]): string =>
    value.length ? value.map((label) => label.replace(/_/g, " ")).join(" + ") : "sin etiqueta";

/** Totales de la cabecera: lo que cuenta y lo que no. */
export const summarizeSqlEvidence = (rows: SqlEvidenceRow[]) => ({
    counted: rows.filter((row) => row.billed).length,
    bookings: rows.filter((row) => row.decision === "billed").length,
    legacy: rows.filter((row) => row.decision === "legacy").length,
    notCounted: rows.filter((row) => !row.billed).length,
});
