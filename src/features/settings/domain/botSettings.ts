/**
 * Domain types + pure rules for the customer-facing bot settings (module Ajustes → Bot).
 * Mirrors the payloads served by onboarding-bre-api's settings actions.
 * The operational objective (appointments ↔ meetings) is IMMUTABLE by design — these
 * types deliberately expose it read-only and no update payload exists for it.
 */

export type BotSettingsModuleKey =
    | 'behavior'
    | 'faqs'
    | 'templates'
    | 'filters'
    | 'lead_fields'
    | 'locations'
    | 'agenda'
    | 'restrictions';

export type PromptVersionStatus = 'candidate' | 'published' | 'archived';
export type PromptVersionSource = 'onboarding' | 'settings' | 'rollback';

export interface BotPromptVersionSummary {
    id: string;
    versionNumber: number;
    status: PromptVersionStatus;
    source: PromptVersionSource;
    createdAt: string;
    publishedAt: string | null;
}

export interface BotFilterRule {
    ruleKey: string;
    question: string;
    gateType: 'blocking' | 'non_blocking';
    placement: 'welcome' | 'after_welcome' | 'before_scheduling';
    reason: string;
}

export interface BotLeadField {
    fieldKey: string;
    label: string;
    enabled: boolean;
    required: boolean;
    captureTiming: 'conversation_start' | 'when_scheduling';
    blocksEarlyFlow: boolean;
    reason: string | null;
    customKey: string | null;
}

export interface BotLocation {
    id: string;
    name: string;
    address: string;
    hours: string;
    googleMapsUrl: string | null;
    status: 'confirmed' | 'suggested';
}

export interface BotAgendaConfig {
    timezone: string;
    startIntervalMinutes: number;
    durationMinutes: number;
    capacityPerSlot: number;
    weeklyHours: Array<{ day: string; enabled: boolean; startTime: string; endTime: string }>;
    notes: string | null;
}

export interface BotTemplateEntry {
    name: string;
    content: string;
    group: 'universal' | 'objective' | 'faq';
    hasOverride: boolean;
}

export interface ServiceHoursWindow {
    enabled: boolean;
    start: string;
    end: string;
}

export type ServiceHoursDay = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

export const SERVICE_HOURS_DAYS: ServiceHoursDay[] = [
    'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
];

export const SERVICE_HOURS_DAY_LABELS: Record<ServiceHoursDay, string> = {
    monday: 'Lunes',
    tuesday: 'Martes',
    wednesday: 'Miércoles',
    thursday: 'Jueves',
    friday: 'Viernes',
    saturday: 'Sábado',
    sunday: 'Domingo',
};

export type BotServiceHoursDays = Record<ServiceHoursDay, ServiceHoursWindow>;

export interface BotServiceHours extends BotServiceHoursDays {
    /** false = el negocio nunca configuró horario de atención: el bot no aplica ninguna restricción. */
    configured: boolean;
    timezone: string;
}

export interface BotSettings {
    /** Kill switch: false = el bot no responde nada hasta reactivarse. Es runtime, no pasa por prompt_versions. */
    botEnabled: boolean;
    /** Horario de atención: runtime, evaluado por n8n en cada mensaje. No pasa por prompt_versions. */
    serviceHours: BotServiceHours;
    objective: {
        objective: 'appointments' | 'meetings';
        locationTerm: string | null;
        calendarEmail: string | null;
    };
    behavior: { tone: string; emojiMode: 'moderate' | 'none' | 'commercial_only' };
    faqs: string;
    restrictions: { general: string; lopdpText: string; lopdpStatus: string };
    filters: BotFilterRule[];
    leadFields: BotLeadField[];
    locations: BotLocation[];
    agenda: BotAgendaConfig;
    templates: BotTemplateEntry[];
    versions: BotPromptVersionSummary[];
    publishedVersion: BotPromptVersionSummary | null;
    pendingCandidate: BotPromptVersionSummary | null;
}

export interface BotSettingsUpdateResult {
    settings: BotSettings;
    changedBlocks: string[];
    warnings: string[];
}

/** Human labels for the prompt blocks shown in the publish diff. */
export const PROMPT_BLOCK_LABELS: Record<string, string> = {
    business_context: 'Contexto del negocio',
    objective_config: 'Objetivo',
    locations_block: 'Ubicaciones',
    agenda_block: 'Agenda',
    lead_fields_block: 'Datos del lead',
    filters_block: 'Filtros',
    lopdp_block: 'Protección de datos',
    templates_block: 'Plantillas',
    variables_block: 'Variables',
    faq_products_block: 'Preguntas frecuentes',
    // `compiled_prompt` a propósito NO está aquí: es el prompt ya ensamblado
    // (el resto de bloques concatenados) y el backend no lo envía al cliente.
};

/** A template override must be literal text: n8n-evaluated {{ }} expressions are forbidden. */
export const templateContentIsValid = (content: string): boolean =>
    content.trim().length >= 10 && !content.includes('{{');

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Mirrors the backend's timePattern check; an enabled window must have valid HH:MM bounds. */
export const serviceHoursWindowIsValid = (window: ServiceHoursWindow): boolean =>
    !window.enabled || (HHMM_PATTERN.test(window.start) && HHMM_PATTERN.test(window.end));

/** At least one day must be enabled — an all-disabled config would silence the bot every day. */
export const serviceHoursHasAtLeastOneWindow = (hours: BotServiceHoursDays): boolean =>
    SERVICE_HOURS_DAYS.some((day) => hours[day].enabled);

const WEEKDAY_TO_DAY: Record<string, ServiceHoursDay> = {
    Sunday: 'sunday', Monday: 'monday', Tuesday: 'tuesday', Wednesday: 'wednesday',
    Thursday: 'thursday', Friday: 'friday', Saturday: 'saturday',
};

const toMinutesOfDay = (hhmm: string): number | null => {
    if (!HHMM_PATTERN.test(hhmm)) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
};

export interface ServiceHoursLiveStatus {
    day: ServiceHoursDay;
    /** "15:42" in the configured timezone, right now. */
    timeLabel: string;
    /** Whether *today's* window (if enabled) currently covers this minute. */
    withinWindow: boolean;
}

/**
 * Mirrors, minute for minute, what n8n's "activation schedule" node evaluates on every
 * incoming message (same day-of-week lookup + midnight-crossing range check, same
 * deterministic Intl.DateTimeFormat approach) — so this UI never claims a status that
 * disagrees with what the bot will actually do. See N8N_WORKFLOW.md §9.1.
 */
export const computeServiceHoursLiveStatus = (
    hours: BotServiceHoursDays & { timezone: string },
    now: Date = new Date(),
): ServiceHoursLiveStatus => {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: hours.timezone,
        weekday: 'long',
        hour: 'numeric',
        minute: 'numeric',
        hourCycle: 'h23',
    }).formatToParts(now);
    const partMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const day = WEEKDAY_TO_DAY[partMap.weekday] ?? 'monday';
    const hour = Number(partMap.hour) % 24;
    const minute = Number(partMap.minute);
    const minutesNow = hour * 60 + minute;

    const window = hours[day];
    const start = toMinutesOfDay(window.start);
    const end = toMinutesOfDay(window.end);
    const withinWindow = Boolean(
        window.enabled && start !== null && end !== null
            && (start <= end ? (minutesNow >= start && minutesNow < end) : (minutesNow >= start || minutesNow < end)),
    );

    return {
        day,
        timeLabel: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        withinWindow,
    };
};

/** Only an archived version can be restored; only a candidate can be published. */
export const canPublishVersion = (version: Pick<BotPromptVersionSummary, 'status'> | null): boolean =>
    version?.status === 'candidate';

export const canRollbackToVersion = (version: Pick<BotPromptVersionSummary, 'status'>): boolean =>
    version.status === 'archived';

// --- FAQs: conversión entre el texto que guarda el backend y pares editables ---
//
// El backend guarda las FAQs como UN campo de texto (`context_fields.faqs`) y al
// compilar el prompt las separa por SALTO DE LÍNEA (`splitPromptLines`), tomando
// cada línea como una FAQ con el formato `¿Pregunta? Respuesta: ...`.
//
// Al leer, el backend puede devolver ese texto de dos formas según cómo se haya
// guardado: si el valor original es un array (lo que genera el onboarding), lo
// une con ", "; si ya es texto, lo devuelve tal cual. Por eso el parser acepta
// ambas y siempre se guarda separando por saltos de línea, que es lo único que
// el compilador entiende como varias FAQs.

export interface BotFaqEntry {
    question: string;
    answer: string;
}

const ANSWER_MARKER = /\s*respuesta\s*:\s*/i;

/** Texto guardado -> pares editables. Tolera separación por línea o por ", ¿". */
export const parseFaqEntries = (value: string): BotFaqEntry[] => {
    const text = String(value || '').trim();
    if (!text) return [];
    const byLine = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    // Una sola línea con varias preguntas = viene del array unido con comas.
    // Se corta antes de cada "¿", que en español abre toda pregunta.
    const chunks = byLine.length > 1 ? byLine : text.split(/,\s*(?=¿)/g);
    return chunks
        .map((chunk) => chunk.replace(/^[-*•]\s*/, '').trim())
        .filter(Boolean)
        .map((chunk) => {
            const [question, ...rest] = chunk.split(ANSWER_MARKER);
            return { question: question.trim(), answer: rest.join(' ').trim() };
        })
        .filter((entry) => entry.question.length > 0);
};

/** Pares editables -> el texto que espera el backend: una FAQ por línea. */
export const serializeFaqEntries = (entries: BotFaqEntry[]): string => entries
    .map((entry) => ({ question: entry.question.trim(), answer: entry.answer.trim() }))
    .filter((entry) => entry.question.length > 0 && entry.answer.length > 0)
    .map((entry) => `${entry.question} Respuesta: ${entry.answer}`)
    .join('\n');

/** Una FAQ cuenta solo si tiene pregunta y respuesta. */
export const faqEntryIsComplete = (entry: BotFaqEntry): boolean =>
    entry.question.trim().length > 0 && entry.answer.trim().length > 0;

// --- Comparación entre versiones del prompt ---
//
// El bot se arma por bloques (contexto, objetivo, plantillas, FAQs...). Comparar
// dos versiones bloque a bloque responde "¿qué cambia si restauro esto?" con la
// precisión que hace falta para decidir, en vez de un "hay cambios" a ciegas.

export type BotBlockChange = 'igual' | 'modificado' | 'nuevo' | 'eliminado';

export interface BotBlockDiff {
    blockKey: string;
    change: BotBlockChange;
    before: string | null;
    after: string | null;
}

export interface BotVersionComparison {
    target: { id: string; versionNumber: number; status: string; source: string | null };
    baseline: { id: string; versionNumber: number; status: string } | null;
    blocks: BotBlockDiff[];
    changedCount: number;
}

export const BLOCK_CHANGE_LABELS: Record<BotBlockChange, string> = {
    igual: 'Sin cambios',
    modificado: 'Modificado',
    nuevo: 'Nuevo',
    eliminado: 'Eliminado',
};
