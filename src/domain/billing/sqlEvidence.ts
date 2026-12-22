/**
 * Evidencia de SQL calificados (regla v3, SL-LEGAL-002; docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
 *
 * **Una fila por SQL** (decisión del dueño): así las filas suman exactamente lo que se cobra. Conviven las tres
 * reglas, porque un período puede cruzar cualquiera de los dos cortes globales:
 *   - `qualified_sql` — regla vigente: la salida de «Qué preguntar antes» hacia la cita, la reunión o el equipo.
 *   - `billed` — regla v2: la cita o reunión que el asistente agendó, hasta la fecha en que entró a regir la v3.
 *   - `legacy` — regla v1: la primera vez que la conversación recibió «interesado», antes del 8/12/2026.
 * Lo que NO cobró también se lista, con su motivo, para que el negocio vea por qué algo no sumó.
 *
 * Funciones puras: sin React ni Supabase.
 */

export type SqlEvidenceDecision =
    | "billed"
    | "legacy"
    | "rescheduled"
    | "already_counted"
    | "qualified_sql"
    | "sql_trial"
    | "sql_already_counted";

/** Las seis salidas que cuentan como SQL calificado (`public.qualification_sql_rule`, SL-LEGAL-002 §2). */
export type SqlEvidenceRuleCode =
    | "option_to_booking"
    | "option_to_team_with_data"
    | "option_to_team"
    | "free_text_to_booking"
    | "free_text_to_team_with_data"
    | "free_text_to_team";

export type SqlLabelEvent = {
    at: string;
    before: string[];
    after: string[];
    source: string | null;
};

export type SqlEvidenceRow = {
    billed: boolean;
    ruleSource: "legacy_label" | "bot_booking" | "qualified_sql" | null;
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
    /** Regla v3: el SQL calificado del que salió la fila. */
    sqlEventId: string | null;
    ruleCode: SqlEvidenceRuleCode | null;
    destination: "booking" | "team" | null;
    questionText: string | null;
    answerText: string | null;
    /** 1.º, 2.º… SQL de este lead. La fila lo dice cuando es más de uno. */
    leadSequence: number | null;
    /** Mensajes de la conversación que lo calificaron: se resaltan al abrirla. */
    highlightMessageIds: string[];
    /** El cobro, para poder objetarlo. Null en las filas que no cobraron: no hay nada que objetar. */
    qualifiedLeadId: number | null;
    /** SL-LEGAL-002 §9. Null = sin objetar. */
    objectionStatus: SqlObjectionStatus | null;
    /** Lo que escribió el negocio al objetar. */
    objectionReason: string | null;
    /** La respuesta de Simplia. Es lo que el negocio lee cuando vuelve a entrar. */
    objectionNote: string | null;
    objectionAt: string | null;
};

/** Ida y vuelta: el negocio objeta una vez y Simplia responde una vez (SL-LEGAL-002 §9). */
export type SqlObjectionStatus = "pending" | "accepted" | "rejected";

const OBJECTION_STATUSES: readonly SqlObjectionStatus[] = ["pending", "accepted", "rejected"];

/** Qué puede hacer el negocio con esta fila: objetarla, esperar respuesta, leerla, o nada. */
export const sqlObjectionState = (row: SqlEvidenceRow): "objetable" | "pendiente" | "respondida" | "no_aplica" => {
    if (row.objectionStatus === "pending") return "pendiente";
    if (row.objectionStatus) return "respondida";
    // Solo se objeta lo que se está cobrando con una regla que tiene tabla de decisiones. La regla v1 pertenece a
    // períodos ya cerrados y su evidencia no se toca.
    if (!row.billed || row.qualifiedLeadId === null) return "no_aplica";
    return row.ruleSource === "bot_booking" || row.ruleSource === "qualified_sql" ? "objetable" : "no_aplica";
};

/** Mínimo y máximo del motivo, los mismos que exige `public.qualified_sql_objections.reason`. */
export const SQL_OBJECTION_MIN_REASON = 10;
export const SQL_OBJECTION_MAX_REASON = 2000;

/** Qué significa objetar, en la pantalla, antes de que el negocio escriba nada (decisión del dueño, 2026-12-22). */
export const SQL_OBJECTION_HELP_TEXT =
    "Objetar es pedirnos que revisemos un SQL que crees que no debió cobrarse. Cuéntanos por qué: por ejemplo, que el "
    + "lead nunca eligió una de tus opciones, que es spam o una broma, que el contacto no existe o que la cita la "
    + "agendó una persona de tu equipo y no el asistente. Revisamos la conversación y te respondemos una sola vez: si "
    + "tenemos que darte la razón, ese SQL sale de «SQLs calificados» y deja de contar en tu facturación; si no, te "
    + "explicamos por qué sí cumple el documento. Que el lead no haya dejado datos no es motivo cuando tu propia "
    + "configuración pasa al equipo sin pedirlos.";

export const SQL_DEFINITION_TEXT =
    "Un SQL calificado es el lead que respondió tus preguntas de «Qué preguntar antes» y llegó a una salida hacia la cita, "
    + "la reunión o tu equipo humano: tu configuración define quién califica. Hacia la cita, la reunión o el equipo con "
    + "«Pedir datos» cuenta desde el primer dato que comparte; hacia el equipo sin pedir datos, apenas responde. "
    + "«Si no responde ninguna opción clara», «No aplica» y pedir una persona fuera de las preguntas nunca cuentan. "
    + "El detalle está en los Términos y Condiciones de SQL calificado.";

const DECISIONS: readonly SqlEvidenceDecision[] = [
    "billed", "legacy", "rescheduled", "already_counted", "qualified_sql", "sql_trial", "sql_already_counted",
];

const RULE_CODES: readonly SqlEvidenceRuleCode[] = [
    "option_to_booking", "option_to_team_with_data", "option_to_team",
    "free_text_to_booking", "free_text_to_team_with_data", "free_text_to_team",
];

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
    const ruleSource = row.rule_source === "legacy_label" || row.rule_source === "bot_booking"
        || row.rule_source === "qualified_sql" ? row.rule_source : null;
    const leadSequence = Number(row.lead_sequence);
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
        sqlEventId: text(row.sql_event_id),
        ruleCode: RULE_CODES.find((value) => value === row.rule_code) ?? null,
        destination: row.destination === "booking" || row.destination === "team" ? row.destination : null,
        questionText: text(row.question_text),
        answerText: text(row.answer_text),
        leadSequence: Number.isFinite(leadSequence) && leadSequence > 0 ? leadSequence : null,
        highlightMessageIds: Array.isArray(row.highlight_message_ids)
            ? row.highlight_message_ids.flatMap((id) => { const value = text(id); return value ? [value] : []; })
            : [],
        qualifiedLeadId: Number.isFinite(Number(row.qualified_lead_id)) && row.qualified_lead_id !== null
            ? Number(row.qualified_lead_id)
            : null,
        objectionStatus: OBJECTION_STATUSES.find((value) => value === row.objection_status) ?? null,
        objectionReason: text(row.objection_reason),
        objectionNote: text(row.objection_note),
        objectionAt: text(row.objection_at),
    };
};

/**
 * Qué regla de SL-LEGAL-002 §2 cumplió este SQL, en palabras del negocio. Es lo que la fila de evidencia cita: sin
 * esto el negocio ve un número y no puede comprobarlo contra el documento que aceptó.
 */
export const sqlEvidenceRuleText = (rule: SqlEvidenceRuleCode | null): string => {
    switch (rule) {
        case "option_to_booking":
            return "Eligió una de tus opciones, esa opción lleva a la cita o reunión y compartió su primer dato.";
        case "option_to_team_with_data":
            return "Eligió una de tus opciones, esa opción pasa a tu equipo pidiendo datos antes, y compartió su primer dato.";
        case "option_to_team":
            return "Eligió una de tus opciones y esa opción pasa a tu equipo sin pedir datos: cuenta al responder.";
        case "free_text_to_booking":
            return "Respondió con sus palabras una pregunta de respuesta libre que lleva a la cita o reunión, y compartió su primer dato.";
        case "free_text_to_team_with_data":
            return "Respondió con sus palabras una pregunta de respuesta libre que pasa a tu equipo pidiendo datos antes, y compartió su primer dato.";
        case "free_text_to_team":
            return "Respondió con sus palabras una pregunta de respuesta libre que pasa a tu equipo sin pedir datos: cuenta al responder.";
        default:
            return "Calificó con la regla vigente cuando ocurrió.";
    }
};

/** «2.º SQL de este lead», o null en el primero: la marca que hace que las filas se lean como la suma del cobro. */
export const sqlEvidenceSequenceLabel = (row: SqlEvidenceRow): string | null =>
    row.leadSequence && row.leadSequence > 1 ? `${row.leadSequence}.º SQL de este lead` : null;

/** Etiqueta corta de la columna «Cuenta». */
export const sqlEvidenceDecisionLabel = (decision: SqlEvidenceDecision): string => {
    switch (decision) {
        case "qualified_sql": return "Cuenta como SQL";
        case "billed": return "Cuenta (cita del asistente)";
        case "legacy": return "Cuenta (regla anterior)";
        case "rescheduled": return "No cuenta: reagendó";
        case "already_counted": return "No cuenta: ya contado";
        case "sql_trial": return "No se cobra: prueba gratuita";
        case "sql_already_counted": return "No cuenta: ya contado";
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
        case "qualified_sql":
            return sqlEvidenceRuleText(row.ruleCode);
        case "sql_trial":
            return "No se cobra: durante tu prueba gratuita el SQL calificado se registra para que veas el consumo, "
                + "y no se traslada a ninguna factura, tampoco al contratar un plan.";
        case "sql_already_counted":
            return "No cuenta: ese mismo caso ya se cobró con la regla anterior dentro de este período, antes de que "
                + "aceptaras los Términos y Condiciones de SQL calificado. No se cobra dos veces.";
        case "billed": {
            const status = row.appointmentStatus ? APPOINTMENT_STATUS_LABELS[row.appointmentStatus] : null;
            const after = status && row.appointmentStatus !== "scheduled"
                ? ` Hoy figura como ${status}: cuenta igual, porque la calificación ya ocurrió.`
                : "";
            return `El asistente agendó esta cita o reunión con el lead, con la regla vigente en ese momento.${after}`;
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

/**
 * Totales de la cabecera: lo que cuenta y lo que no. `counted` tiene que ser exactamente el número de SQLs que se
 * cobran en el período (lo garantiza tests/features/sqlBillingV3.test.mjs contra la medición real).
 */
export const summarizeSqlEvidence = (rows: SqlEvidenceRow[]) => ({
    counted: rows.filter((row) => row.billed).length,
    qualified: rows.filter((row) => row.decision === "qualified_sql").length,
    bookings: rows.filter((row) => row.decision === "billed").length,
    legacy: rows.filter((row) => row.decision === "legacy").length,
    notCounted: rows.filter((row) => !row.billed).length,
});
