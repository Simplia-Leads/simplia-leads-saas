/**
 * La ficha y el recorrido de un lead (docs/qualification/MAPA_DE_LA_CONVERSACION.md, fase 3). Puro: recibe lo
 * que entrega `public.lead_card` y arma lo que se muestra, sin saber de Supabase ni de React.
 */
// Ruta relativa a propósito: varios tests cargan este archivo con jiti sin el alias `@/`.
import { ADVISOR_SCOPE_ALL, isLeadInAdvisorScope } from "../followup/advisorScope";
import { classifyOpenAiAccountFailure, type OpenAiAccountFailure } from "./openAiAccountFailure";

export interface LeadCardRawQuestion {
    nodeKey: string;
    question: string;
    answerKind: string;
    captureVariable?: string | null;
    options: Array<{ optionKey: string; label: string }>;
}

export interface LeadCardRawTurn {
    action: string;
    nodeBefore: string | null;
    nodeAfter: string | null;
    optionKeys: string[] | null;
    response: string | null;
    at: string;
}

export interface LeadCardRaw {
    status: string;
    objective: string;
    openedAt: string;
    closedAt: string | null;
    bookedAt: string | null;
    state: {
        nodeKey: string | null;
        path: Array<{ nodeKey: string; exit?: string; optionKeys?: string[] }>;
        captures: Record<string, string>;
        handoffReason: string | null;
    };
    questions: LeadCardRawQuestion[];
    fields: Array<{ key: string; label: string | null; required: boolean; applies: boolean }>;
    skippedFields: string[];
    missingFields: string[];
    values: Array<{ key: string; value: string; source: string; receivedAt: string }>;
    turns: LeadCardRawTurn[];
    notice: { status: string; createdAt: string; sentAt: string | null } | null;
    appointments: Array<{ date: string; time: string; status: string; product: string | null; createdAt: string; updatedAt: string | null }>;
    /** El producto con el que se repartió el lead, o el de su salida del árbol (`lead_card`, 2026-12-21). Nulo = ninguno. */
    relatedProduct?: string | null;
}

export interface LeadCardField {
    key: string;
    label: string;
    value: string | null;
    state: "received" | "missing" | "skipped" | "optional";
}

export interface LeadCardEvent {
    at: string;
    label: string;
    detail?: string;
}

export interface LeadCardView {
    statusLabel: string;
    statusTone: "neutral" | "good" | "attention" | "closed";
    product: string | null;
    /** «Producto relacionado: X»; nulo = «Sin producto relacionado». No es `product` (lo que nombró el cliente). */
    relatedProduct: string | null;
    answers: Array<{ question: string; answer: string }>;
    pendingQuestion: string | null;
    fields: LeadCardField[];
    missing: string[];
    events: LeadCardEvent[];
}

const STANDARD_FIELD_LABEL: Record<string, string> = {
    full_name: "Nombre completo",
    email: "Correo",
    phone: "Teléfono",
    city: "Ciudad",
    national_id: "Identificación",
    age: "Edad",
};

const fieldLabel = (key: string, label?: string | null) => label?.trim() || STANDARD_FIELD_LABEL[key] || key;

/** La etapa en palabras del negocio, sin nombres internos. */
const leadStatus = (raw: LeadCardRaw): Pick<LeadCardView, "statusLabel" | "statusTone"> => {
    const lastAction = raw.turns[raw.turns.length - 1]?.action;
    if (lastAction === "declined_interest") return { statusLabel: "Dijo que no le interesa", statusTone: "closed" };
    if (lastAction === "postponed") return { statusLabel: "Lo dejó para después", statusTone: "attention" };
    switch (raw.status) {
        case "reserved": return { statusLabel: "Agendó", statusTone: "good" };
        case "handoff": return raw.state.handoffReason === "human_request"
            ? { statusLabel: "Pidió hablar con una persona", statusTone: "attention" }
            : { statusLabel: "Pasó a una persona", statusTone: "attention" };
        case "disqualified": return { statusLabel: "Descartado por su respuesta", statusTone: "closed" };
        case "qualified":
        case "bypass": return raw.missingFields.length
            ? { statusLabel: "Faltan datos para agendar", statusTone: "attention" }
            : { statusLabel: "Datos completos, sin agendar", statusTone: "attention" };
        default: return { statusLabel: raw.state.nodeKey ? "Respondiendo preguntas" : "Recién llegó", statusTone: "neutral" };
    }
};

const optionLabels = (question: LeadCardRawQuestion | undefined, keys: string[] | null | undefined) =>
    (keys ?? []).map((key) => question?.options.find((option) => option.optionKey === key)?.label ?? "").filter(Boolean);

/** Las preguntas respondidas, en el orden en que las respondió. */
const answersFrom = (raw: LeadCardRaw, questionOf: (key: string | null) => LeadCardRawQuestion | undefined) =>
    raw.state.path.flatMap((step) => {
        const question = questionOf(step.nodeKey);
        if (!question) return [];
        const labels = optionLabels(question, step.optionKeys);
        if (labels.length) return [{ question: question.question, answer: labels.join(", ") }];
        const captured = question.captureVariable ? raw.state.captures[question.captureVariable] : null;
        // Una pregunta abierta sin variable donde guardarla: su texto está en el turno en que se respondió.
        const said = captured || [...raw.turns].reverse().find((turn) => turn.nodeBefore === step.nodeKey && turn.response)?.response;
        if (said) return [{ question: question.question, answer: said }];
        return step.exit === "fallback" ? [{ question: question.question, answer: "Sin respuesta clara" }] : [];
    });

const fieldsFrom = (raw: LeadCardRaw): LeadCardField[] => {
    const valueOf = new Map(raw.values.map((item) => [item.key, item.value]));
    const skipped = new Set(raw.skippedFields);
    const shown: LeadCardField[] = raw.fields.filter((field) => field.applies).map((field) => ({
        key: field.key,
        label: fieldLabel(field.key, field.label),
        value: valueOf.get(field.key) ?? null,
        state: valueOf.has(field.key) ? "received" : skipped.has(field.key) ? "skipped" : field.required ? "missing" : "optional",
    }));
    // Lo que dio y este negocio ya no pide, o que no aplica a esta ruta: es suyo y sigue siendo útil.
    const known = new Set(shown.map((field) => field.key));
    for (const item of raw.values) {
        if (known.has(item.key)) continue;
        const configured = raw.fields.find((field) => field.key === item.key);
        shown.push({ key: item.key, label: fieldLabel(item.key, configured?.label), value: item.value, state: "received" });
    }
    return shown;
};

const describeTurn = (turn: LeadCardRawTurn, questionOf: (key: string | null) => LeadCardRawQuestion | undefined): LeadCardEvent | null => {
    const asked = questionOf(turn.nodeAfter)?.question;
    const chosen = optionLabels(questionOf(turn.nodeBefore), turn.optionKeys).join(", ");
    const chose = chosen ? `Eligió: ${chosen}` : undefined;
    const at = turn.at;
    switch (turn.action) {
        case "welcome": return { at, label: "Escribió por primera vez" };
        case "ask": return { at, label: chose ?? "Se le hizo una pregunta", detail: asked };
        case "clarify":
        case "ask_priority": return { at, label: "Se le repitió la pregunta", detail: turn.response ? `Escribió: ${turn.response}` : asked };
        case "explain_question": return { at, label: "No entendió y se le explicó", detail: asked };
        case "answer_catalog": return turn.response ? { at, label: "Nombró algo para más adelante", detail: turn.response } : { at, label: "Preguntó algo y se le respondió" };
        case "ask_field": return { at, label: "Se le pidieron sus datos" };
        case "qualified": return { at, label: chose ?? "Respondió las preguntas", detail: "Listo para dar sus datos" };
        case "bypass": return { at, label: "Pidió agendar" };
        case "handoff": return { at, label: chose ? `${chose}. Pasó a una persona` : "Pasó a una persona" };
        case "disqualified": return { at, label: chose ? `${chose}. Se descartó` : "Se descartó por su respuesta" };
        case "resume": return { at, label: "Retomó la conversación", detail: asked };
        case "declined_interest": return { at, label: "Dijo que no le interesa" };
        case "postponed": return { at, label: "Lo dejó para después" };
        default: return null;
    }
};

const describeAppointment = (appointment: LeadCardRaw["appointments"][number]): LeadCardEvent[] => {
    const when = `${appointment.date} a las ${String(appointment.time).slice(0, 5)}`;
    const booked: LeadCardEvent = { at: appointment.createdAt, label: `Agendó para el ${when}`, detail: appointment.product ?? undefined };
    if (appointment.status === "cancelled" && appointment.updatedAt) {
        return [booked, { at: appointment.updatedAt, label: `Canceló la del ${when}` }];
    }
    return [booked];
};

export const buildLeadCard = (raw: LeadCardRaw): LeadCardView => {
    const byKey = new Map(raw.questions.map((question) => [question.nodeKey, question]));
    const questionOf = (key: string | null) => (key ? byKey.get(key) : undefined);
    const events: LeadCardEvent[] = [
        ...raw.turns.flatMap((turn) => describeTurn(turn, questionOf) ?? []),
        ...raw.values.map((item) => ({ at: item.receivedAt, label: `Dio ${fieldLabel(item.key, raw.fields.find((field) => field.key === item.key)?.label).toLowerCase()}` })),
        ...raw.appointments.flatMap(describeAppointment),
    ];
    if (raw.notice?.sentAt) events.push({ at: raw.notice.sentAt, label: "Se avisó al equipo por correo" });
    else if (raw.notice?.status === "no_recipient") events.push({ at: raw.notice.createdAt, label: "No había a quién avisar: revisa los correos de notificación" });
    events.sort((a, b) => a.at.localeCompare(b.at));
    return {
        ...leadStatus(raw),
        product: raw.state.captures.producto_interes || raw.appointments[raw.appointments.length - 1]?.product || null,
        relatedProduct: raw.relatedProduct?.trim() || null,
        answers: answersFrom(raw, questionOf),
        pendingQuestion: raw.status === "active" ? questionOf(raw.state.nodeKey)?.question ?? null : null,
        fields: fieldsFrom(raw),
        missing: raw.missingFields,
        events,
    };
};

// --- Leads por atender ---------------------------------------------------------------------------

export type LeadAttendReason = "assistant_failed" | "asked_for_person" | "handed_off" | "data_complete" | "data_missing"
    | "out_of_hours" | "postponed" | "booked"
    // Lo tiene un asesor y el motor no lo lista: se lo mandó un administrador, se lo traspasaron o lo tomó (2026-12-01).
    | "assigned";

/** Cómo llegó el lead al asesor (`lead_assignments.assigned_by`). */
export type LeadAssignedBy = "auto" | "admin" | "transfer" | "claim";

export interface LeadToAttend {
    conversationId: string;
    reason: LeadAttendReason;
    /** 0 = lo más urgente. Es el orden que ya devuelve `leads_to_attend` (migración 20261201100000). */
    priority: number;
    waitingSince: string;
    product: string | null;
    leadName: string | null;
    contact: string | null;
    missingFields: string[];
    appointmentDate: string | null;
    appointmentTime: string | null;
    /** El asesor que tiene el lead (`lead_assignments`, fila abierta). Nulo = «Sin asignar». */
    assignedUserId: string | null;
    assignedUserName: string | null;
    /**
     * La última vez que una persona le respondió desde la app desde que el lead entró a la lista
     * (`lead_human_replies`). Nulo = nadie del equipo le ha respondido todavía.
     */
    lastHumanReplyAt: string | null;
    /** Cómo llegó al asesor que lo tiene. Nulo = sin asesor. */
    assignedBy?: LeadAssignedBy | null;
    /** Último mensaje del cliente: de ahí corre la ventana de 24 h (`leads_to_attend` v5, 2026-12-26). */
    lastIncomingAt?: string | null;
    /**
     * Mensajes del cliente desde la última vez que ESTA persona abrió la conversación (punto verde). Es por persona:
     * lo que abrió un asesor no se lo apaga a otro.
     */
    unreadCount?: number;
    /** `Channel::Whatsapp`…, para la ventana. */
    channelType?: string | null;
}

/**
 * El estado del lead en la bandeja (decisión del dueño, 2026-12-01): «Sin responder» hasta que una persona le
 * responde desde la app, y entonces «Activo». Los otros estados (cita, venta, enviado al historial) lo sacan de la
 * bandeja y viven en el Historial de leads.
 */
export type LeadAttendStatus = "Sin responder" | "Activo";

export const leadAttendStatus = (lead: Pick<LeadToAttend, "lastHumanReplyAt">): LeadAttendStatus =>
    lead.lastHumanReplyAt ? "Activo" : "Sin responder";

export type LeadAttendPriorityLevel = "Alta" | "Media" | "Baja";

/**
 * La prioridad en palabras. Alta: el cliente está esperando a alguien ahora (el asistente falló o pidió una
 * persona). Media: hay que moverlo hoy (faltan datos, se derivó). Baja: puede esperar (fuera de horario, lo pospuso).
 */
export const leadAttendPriorityLevel = (priority: number): LeadAttendPriorityLevel =>
    priority <= 1 ? "Alta" : priority <= 3 ? "Media" : "Baja";

export const LEAD_ATTEND_REASON_LABEL: Record<LeadAttendReason, string> = {
    assistant_failed: "El asistente no pudo responder",
    asked_for_person: "Pidió hablar con una persona",
    handed_off: "Necesita una persona",
    data_complete: "Datos completos, sin agendar",
    data_missing: "Faltan datos",
    out_of_hours: "Escribió fuera de horario",
    postponed: "Lo dejó para después",
    booked: "Agendó",
    assigned: "Asignado a un asesor",
};

/** Lo que el asesor tiene que hacer con ese lead, en una frase. */
export const describeLeadToAttend = (lead: LeadToAttend): string => {
    switch (lead.reason) {
        case "assistant_failed": return "Se le pidió disculpas y sigue sin respuesta: escríbale por el chat.";
        case "out_of_hours": return "Se le avisó cuándo le responderían. Escríbale cuando abran.";
        case "asked_for_person": return "Escríbale por el chat: está esperando a alguien.";
        case "handed_off": return "El asistente no pudo seguir: escríbale por el chat.";
        case "data_complete": return "Tiene todo para cotizar. Ofrézcale un horario.";
        case "data_missing": return `Le falta: ${lead.missingFields.join(", ") || "algún dato"}.`;
        case "postponed": return "Dijo que lo pensaría. Vale la pena un recordatorio.";
        case "booked": return `Reunión o cita el ${lead.appointmentDate}${lead.appointmentTime ? ` a las ${lead.appointmentTime.slice(0, 5)}` : ""}.`;
        case "assigned":
            if (!lead.assignedUserId) return "Nadie lo tiene: mándeselo a un asesor.";
            switch (lead.assignedBy) {
                case "admin": return "Un administrador se lo asignó: escríbale por el chat.";
                case "transfer": return "Se lo traspasaron de otro asesor: revise la conversación y escríbale.";
                case "claim": return "Lo tomó al atenderlo: siga con él.";
                default: return "Le llegó por el reparto: escríbale por el chat.";
            }
    }
};

// --- Historial de leads (2026-12-01) ------------------------------------------------------------------

/**
 * Cómo salió un lead de «Leads por atender» (`public.lead_history_entries`, `lead_history` v2). `lost`,
 * `resolved` y `migration` llegaron con la fase 4 de `docs/operacion/BANDEJAS_Y_APROBACIONES.md`.
 */
export type LeadHistoryOutcome = "appointment" | "sale" | "lost" | "resolved" | "migration" | "sent_to_history" | "product_change";

export const LEAD_HISTORY_OUTCOME_LABEL: Record<LeadHistoryOutcome, string> = {
    appointment: "Cita agendada",
    sale: "Venta exitosa",
    lost: "Venta perdida",
    resolved: "Resuelto",
    migration: "Migrado",
    sent_to_history: "Enviado al historial",
    // El lead sigue abierto con otro asesor: esta fila es solo el rastro del que lo tenía (2026-12-21).
    product_change: "Cambió de producto",
};

export interface LeadHistoryEntry {
    conversationId: string;
    outcome: LeadHistoryOutcome;
    outcomeAt: string;
    /** A quién se le cuenta (el asesor; si Simplia registró a su nombre, ese miembro). */
    creditedUserId: string | null;
    creditedUserName: string | null;
    leadName: string | null;
    contact: string | null;
    product: string | null;
    /** Id de la fila de `lead_history_entries`; vacío en lo que solo vive en el registro anterior. */
    entryId?: string | null;
    /** La etiqueta con la que salió (`cita_agendada_humano`, `venta_exitosa`, `venta_perdida`, o la del embudo). */
    exitLabel?: string | null;
    /** De dónde vino la salida (`resolved`, `sale`, `lost`, `migration`, `sent_to_history`, `product_change`). */
    origin?: string | null;
    amount?: number | null;
    /** `YYYY-MM-DD` y `HH:MM`: la fecha y hora de la cita o del cierre que el asesor registró. */
    eventDate?: string | null;
    eventTime?: string | null;
}

const LEAD_HISTORY_OUTCOMES: readonly LeadHistoryOutcome[] = [
    "appointment", "sale", "lost", "resolved", "migration", "sent_to_history", "product_change",
];

export const parseLeadHistoryOutcome = (value: unknown): LeadHistoryOutcome =>
    LEAD_HISTORY_OUTCOMES.find((item) => item === value) ?? "sent_to_history";

/** «Hace 3 h», «hace 2 días». Para ver de un vistazo quién lleva más tiempo esperando. */
export const formatWaitingTime = (since: string, now: number = Date.now()): string => {
    const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
    if (minutes < 1) return "Ahora";
    if (minutes < 60) return `Hace ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Hace ${hours} h`;
    const days = Math.floor(hours / 24);
    return days === 1 ? "Hace 1 día" : `Hace ${days} días`;
};

// --- El asistente no pudo responder ----------------------------------------------------------------

export interface AssistantIncident {
    kind: string;
    detail: string | null;
    createdAt: string;
}

export type AssistantIncidentCause = OpenAiAccountFailure | "other";

export interface AssistantIncidentSummary {
    count: number;
    cause: AssistantIncidentCause;
    /** Sin saldo o clave inválida: el asistente no le responde a NADIE hasta que el negocio lo arregle. */
    urgent: boolean;
    title: string | null;
    message: string;
}

/** Dónde se carga saldo en OpenAI. Lo abre el botón del aviso urgente. */
export const OPENAI_BILLING_URL = "https://platform.openai.com/settings/organization/billing/overview";

/**
 * Lo que tiene que saber el dueño del negocio: cuántos mensajes se quedaron sin respuesta y qué hacer. Casi siempre
 * es su clave de OpenAI, que es suya y solo él puede arreglar. Desde el 2026-12-02 Simplia ya no recibe esa alerta
 * (la clasificación es la misma del servidor, openAiAccountFailure.ts): este aviso y el correo al negocio son los
 * únicos, por eso son urgentes.
 */
export const summarizeAssistantIncidents = (incidents: AssistantIncident[]): AssistantIncidentSummary | null => {
    const failures = incidents.filter((incident) => incident.kind === "model_failed" || incident.kind === "audio_failed");
    if (!failures.length) return null;
    const causes = failures.map((incident) => classifyOpenAiAccountFailure(incident.detail));
    const cause: AssistantIncidentCause = causes.includes("no_credit") ? "no_credit" : causes.includes("invalid_key") ? "invalid_key" : "other";
    const count = failures.length;
    const subject = count === 1 ? "El asistente no pudo responder 1 mensaje" : `El asistente no pudo responder ${count} mensajes`;
    const solved = "Si ya lo resolviste, este aviso desaparece solo en 24 horas.";
    const advice = cause === "no_credit"
        ? `Tu cuenta de OpenAI se quedó sin saldo: mientras no la recargues, no responderá a ningún cliente. ${solved}`
        : cause === "invalid_key"
            ? `Tu clave de OpenAI no es válida: mientras no la cambies en Asistente de Ventas → Cuenta y objetivo, no responderá a ningún cliente. ${solved}`
            : "Simplia ya recibió el aviso. Esos clientes están en Conversaciones → Leads por atender.";
    const urgent = cause !== "other";
    return {
        count,
        cause,
        urgent,
        title: urgent ? "Urgente: tu asistente no está respondiendo" : null,
        message: `${subject} en las últimas 24 horas. ${advice}`,
    };
};

// --- Dónde se quedan los leads --------------------------------------------------------------------

export interface QuestionDropoff {
    nodeKey: string;
    question: string;
    reached: number;
    stuck: number;
    handedOff: number;
}

/** Parte de quienes llegaron que no siguieron. Sin volumen no dice nada, y entonces no se resalta. */
export const dropoffShare = (row: QuestionDropoff): number => (row.reached ? (row.stuck + row.handedOff) / row.reached : 0);
export const isSignificantDropoff = (row: QuestionDropoff): boolean => row.reached >= 5 && dropoffShare(row) >= 0.5;

/** Las tres cubetas de cada pregunta. Mismos nombres que los de `qualification_question_dropoff_leads`. */
export type QuestionDropoffBucket = "reached" | "stuck" | "handed_off";

export const QUESTION_DROPOFF_BUCKET_LABEL: Record<QuestionDropoffBucket, string> = {
    reached: "Llegaron a esta pregunta",
    stuck: "Se quedaron sin responder",
    handed_off: "Pasaron a una persona",
};

/** Qué significa cada cubeta, para que el número no se lea al revés. */
export const QUESTION_DROPOFF_BUCKET_HINT: Record<QuestionDropoffBucket, string> = {
    reached: "Vieron esta pregunta en algún momento de su conversación.",
    stuck: "Siguen en esta pregunta y llevan más de un día sin contestar.",
    handed_off: "Aquí mismo pasaron a una persona del equipo.",
};

export const questionDropoffCount = (row: QuestionDropoff, bucket: QuestionDropoffBucket): number => {
    switch (bucket) {
        case "reached": return row.reached;
        case "stuck": return row.stuck;
        case "handed_off": return row.handedOff;
    }
};

/**
 * La etapa del lead en palabras del negocio, para la lista del detalle. `leadStatus()` de arriba hace lo mismo
 * pero necesita la ficha completa (`LeadCardRaw`), y aquí solo llega la columna `status`.
 */
export const qualificationStatusLabel = (status: string): string => {
    switch (status) {
        case "active": return "Respondiendo preguntas";
        case "qualified":
        case "bypass": return "Calificó, sin agendar";
        case "handoff": return "Pasó a una persona";
        case "reserved": return "Agendó";
        case "disqualified": return "Descartado por su respuesta";
        default: return status;
    }
};

/** Un lead detrás de uno de esos números. */
export interface QuestionDropoffLead {
    conversationId: string;
    leadName: string | null;
    contact: string | null;
    status: string;
    lastActivityAt: string;
}

// --- Filtros de «Leads por atender» ---------------------------------------------------------------

/**
 * Por qué hace falta filtrar: la lista trae 30 días de leads y el mismo nombre aparece tantas veces como
 * conversaciones haya tenido esa persona (en Prodeseg Test, «Ana Pérez» son once conversaciones distintas, no
 * una fila repetida). Buscar por «ID 115» o por el motivo es lo que desambigua.
 *
 * `waitingAtLeastHours` filtra por antigüedad de la espera, no por fecha de calendario, porque esta tarjeta es
 * una cola de trabajo: lo que importa es quién lleva más tiempo esperando.
 */
export interface LeadToAttendFilters {
    reason: LeadAttendReason | "all";
    search: string;
    waitingAtLeastHours: number | null;
    /**
     * De quién son los leads que se ven: `all`, `__sin_asignar__` o el id de un asesor. Es la pastilla «Viendo los
     * leads de…», no un filtro que el usuario «puso»: por eso `hasLeadAttendFilters` no lo cuenta.
     */
    advisor: string;
    /** Solo los que nadie del equipo ha respondido desde que entraron a la lista (`lastHumanReplyAt` nulo). */
    onlyUnanswered?: boolean;
}

export const EMPTY_LEAD_ATTEND_FILTERS: LeadToAttendFilters = {
    reason: "all", search: "", waitingAtLeastHours: null, advisor: ADVISOR_SCOPE_ALL, onlyUnanswered: false,
};

export const hasLeadAttendFilters = (filters: LeadToAttendFilters): boolean =>
    filters.reason !== "all" || filters.search.trim().length > 0 || filters.waitingAtLeastHours !== null
    || filters.onlyUnanswered === true;

const matchesLeadAttendSearch = (lead: LeadToAttend, needle: string, displayName: string): boolean => {
    // «115» y «ID 115» tienen que encontrar la conversación 115, porque así se muestra en las tablas.
    const haystack = [displayName, lead.leadName, lead.contact, lead.product, lead.conversationId, `id ${lead.conversationId}`]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
    return haystack.includes(needle);
};

export const filterLeadsToAttend = (
    leads: LeadToAttend[],
    filters: LeadToAttendFilters,
    resolveName: (lead: LeadToAttend) => string = (lead) => lead.leadName || "",
    now: number = Date.now(),
): LeadToAttend[] => {
    const needle = filters.search.trim().toLowerCase().replace(/^#/, "");
    return leads.filter((lead) => {
        if (!isLeadInAdvisorScope(
            { advisorUserId: lead.assignedUserId ?? null, productValue: lead.product ?? null },
            filters.advisor ?? ADVISOR_SCOPE_ALL,
        )) return false;
        if (filters.reason !== "all" && lead.reason !== filters.reason) return false;
        if (filters.onlyUnanswered && lead.lastHumanReplyAt) return false;
        if (filters.waitingAtLeastHours !== null) {
            const hours = (now - new Date(lead.waitingSince).getTime()) / 3_600_000;
            if (!(hours >= filters.waitingAtLeastHours)) return false;
        }
        if (needle && !matchesLeadAttendSearch(lead, needle, resolveName(lead))) return false;
        return true;
    });
};
