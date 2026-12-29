import type { AddressForm } from '@/domain/bre/addressForm';
import type { BreCatalogV1 } from "@/features/onboarding-bre/domain/types";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
/**
 * Domain types + pure rules for the customer-facing sales assistant settings.
 * Mirrors the payloads served by onboarding-bre-api's settings actions.
 * The operational objective (appointments ↔ meetings) is IMMUTABLE by design — these
 * types deliberately expose it read-only and no update payload exists for it.
 */

import type { InternalBusinessData } from '@/domain/business/internalBusinessData';
// Relative on purpose: tests/domain/serviceHoursParity.test.mjs loads this file through jiti WITHOUT
// the `@/` alias, and a value import (unlike the type-only ones above) is not erased.
import { localMoment, windowCoversMinute } from '../../../domain/assignment/weeklyShift';

export type BotSettingsModuleKey =
    | 'internal_data'
    | 'behavior'
    | 'faqs'
    | 'templates'
    | 'qualifying'
    /** Preguntas filtro + datos del lead en un guardado (2026-10-26). */
    | 'qualifying_flow'
    | 'catalog'
    | 'lead_fields'
    /** «Pedir los datos en dos mensajes» (2026-11-18). */
    | 'lead_messages'
    /** «Ofrecer contacto con un asesor sin agendar» (2026-11-18). */
    | 'contact_offer'
    | 'locations'
    | 'agenda'
    | 'restrictions'
    /** «Datos del negocio»: los campos que el scraper o el negocio dejaron en el contexto (2026-12-21). */
    | 'business_context';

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

export interface BotBusinessContextField {
    key: string;
    category: string;
    value: unknown;
    status: string;
}

/**
 * Una regla de `bre.filter_rules`. Ya no se edita en la app (2026-12-28): la arma el sistema al generar el asistente y
 * entra al prompt en `filters_block`. El tipo sigue porque `get_bot_settings` la devuelve.
 */
export interface BotFilterRule {
    ruleKey: string;
    question: string;
    gateType: 'blocking' | 'non_blocking';
    placement: 'welcome' | 'after_welcome' | 'before_scheduling';
    reason: string;
}

export interface BotLeadField {
    fieldKey: import("@/domain/bre/leadCaptureFields").LeadFieldKey;
    label: string;
    enabled: boolean;
    required: boolean;
    captureTiming: 'conversation_start' | 'when_scheduling';
    blocksEarlyFlow: boolean;
    reason: string | null;
    customKey: string | null;
    valueType?: 'text' | 'number' | 'choice' | 'date' | 'file';
    choiceOptions?: string[];
    isSensitive?: boolean;
    conditionCaptureVariable?: import("@/domain/bre/qualifyingTree").QualifyingCaptureVariable | null;
    conditionValues?: string[];
    /** Datos de ruta (2026-10-26): se eligen en el editor de preguntas; aquí se conservan al guardar. */
    conditionExitRefs?: import("@/domain/bre/leadFieldConditions").LeadFieldExitRef[];
    /** «Datos generales para pasar al equipo» (2026-11-19): se elige en el editor de preguntas; aquí se conserva al guardar. */
    generalScope?: import("@/domain/bre/leadFieldConditions").LeadFieldGeneralScope;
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
    weeklyHours: import('@/domain/bre/qualifyingLocations').WeeklyHour[];
    notes: string | null;
}

export interface BotTemplateEntry {
    name: string;
    content: string;
    group: 'universal' | 'objective' | 'faq';
    hasOverride: boolean;
    /** Solo en las plantillas de FAQ: la pregunta guardada, de la que sale «Cuándo la usa el asistente». */
    question?: string;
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
    /** Buffer de mensajes entrantes antes de responder, en segundos. Cambio inmediato. */
    responseWaitSeconds: number;
    /** Horario de atención: runtime, evaluado por n8n en cada mensaje. No pasa por prompt_versions. */
    serviceHours: BotServiceHours;
    objective: {
        objective: 'appointments' | 'meetings';
        locationTerm: string | null;
        calendarEmail: string | null;
    };
    /** Private business metrics used only to compile the assistant's strategic context. */
    internalData: InternalBusinessData | null;
    behavior: {
        tone: string;
        emojiMode: 'moderate' | 'none' | 'commercial_only';
        /** Trato del asistente con el cliente. Ausente = «usted», lo que ya tienen todos los negocios. */
        addressForm?: AddressForm;
        /** Plantillas que el negocio editó a mano y siguen escritas en el otro trato: la pantalla lo avisa. */
        templatesInOtherAddressForm?: string[];
    };
    faqs: string;
    /** Lo que el onboarding enseña en «Revisa lo que encontramos», menos tono, FAQs y restricciones (tienen su módulo). */
    businessContext: BotBusinessContextField[];
    restrictions: { general: string };
    filters: BotFilterRule[];
    /** Proyecto BRE del negocio; lo necesita la carga de documentos. */
    projectId: string;
    /** Catálogo que alimenta el índice del prompt y la búsqueda RAG. */
    catalog: BreCatalogV1;
    /** Árbol de preguntas filtro; `null` si el negocio nunca lo configuró. */
    qualifying: QualifyingTree | null;
    /** Árbol archivado al desactivar las preguntas, para «Restaurar». */
    qualifyingArchive?: import("@/domain/bre/leadCaptureFields").QualifyingArchive | null;
    leadFields: BotLeadField[];
    locations: BotLocation[];
    agenda: BotAgendaConfig;
    templates: BotTemplateEntry[];
    versions: BotPromptVersionSummary[];
    publishedVersion: BotPromptVersionSummary | null;
    pendingCandidate: BotPromptVersionSummary | null;
    candidateOutdated?: boolean;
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
    catalog_block: 'Productos y servicios',
    // Las reglas que el sistema arma desde «Qué preguntar antes» y «Datos del lead»; ya no hay pestaña «Filtros».
    filters_block: 'Reglas automáticas del asistente',
    qualifying_tree_block: 'Preguntas filtro',
    lopdp_block: 'Protección de datos',
    templates_block: 'Plantillas',
    variables_block: 'Variables',
    faq_products_block: 'Preguntas frecuentes',
    payment_block: 'Cobros',
    // No es un bloque del prompt: lo que el asistente lee de la versión y el texto no
    // muestra, como los «Sinónimos» (`_shared/runtime-rules-summary.ts`).
    runtime_rules: 'Reglas de respuestas y datos',
    // `compiled_prompt` a propósito NO está aquí: es el prompt ya ensamblado
    // (el resto de bloques concatenados) y el backend no lo envía al cliente.
};

/** A template override must be literal text: n8n-evaluated {{ }} expressions are forbidden. */
export const templateContentIsValid = (content: string): boolean =>
    content.trim().length >= 10 && !content.includes('{{');

/** Normalize browser/OS line endings without changing intentional blank lines. */
export const normalizeTemplateLineEndings = (content: string): string =>
    String(content || '').replace(/\r\n?/g, '\n');

/**
 * Runtime/template storage -> human editor text.
 *
 * The existing prompt contract represents a user-visible line break as the
 * two characters `\\n` followed by a real LF. Legacy overrides may contain
 * only one of those representations, so both are accepted here.
 */
export const templateRuntimeToEditorText = (content: string): string =>
    normalizeTemplateLineEndings(content)
        .replace(/\\n\n/g, '\n')
        .replace(/\\n/g, '\n');

/**
 * Human editor text -> canonical runtime representation used by the prompt.
 * Decoding first makes the operation safe for pasted legacy `\\n` tokens and
 * idempotent when a canonical value is submitted more than once.
 */
export const templateEditorToRuntimeText = (content: string): string =>
    templateRuntimeToEditorText(content).replace(/\n/g, '\\n\n');

/** Only template blocks need their runtime escape markers hidden in history. */
export const promptBlockContentForDisplay = (blockKey: string, content: string | null): string | null =>
    blockKey === 'templates_block' && content !== null
        ? templateRuntimeToEditorText(content)
        : content;

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Mirrors the backend's timePattern check; an enabled window must have valid HH:MM bounds. */
export const serviceHoursWindowIsValid = (window: ServiceHoursWindow): boolean =>
    !window.enabled || (HHMM_PATTERN.test(window.start) && HHMM_PATTERN.test(window.end));

/** At least one day must be enabled — an all-disabled config would silence the bot every day. */
export const serviceHoursHasAtLeastOneWindow = (hours: BotServiceHoursDays): boolean =>
    SERVICE_HOURS_DAYS.some((day) => hours[day].enabled);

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
 *
 * The day/minute math lives in `src/domain/assignment/weeklyShift.ts` since 2026-11-30, shared with
 * each advisor's shift: the assistant's hours and an advisor's shift are the same rule, and two
 * copies would drift.
 */
export const computeServiceHoursLiveStatus = (
    hours: BotServiceHoursDays & { timezone: string },
    now: Date = new Date(),
): ServiceHoursLiveStatus => {
    const moment = localMoment(hours.timezone, now);
    return {
        day: moment.day,
        timeLabel: `${String(moment.hour).padStart(2, '0')}:${String(moment.minute).padStart(2, '0')}`,
        withinWindow: windowCoversMinute(hours[moment.day], moment.minutesOfDay),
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

// --- Cuándo usa el bot cada plantilla ---
//
// El selector mostraba solo el nombre técnico (PLANTILLA_BIENVENIDA_SIN_DATOS),
// así que era imposible saber cuál gobierna cada momento de la conversación.
// El 2026-08-04 eso costó una confusión real: se editó PLANTILLA_BIENVENIDA y el
// bot siguió respondiendo con PLANTILLA_BIENVENIDA_SIN_DATOS —la correcta para
// un lead que llega sin nombre ni correo—, y pareció que el cambio no se había
// aplicado cuando sí lo estaba.
//
// Fuente: la clasificación oficial de plantillas (documento "variables prompt
// universales"). Si se añade una plantilla al prompt, añádela también aquí.

export const TEMPLATE_USAGE_HINTS: Record<string, string> = {
    // Bienvenida — las cuatro se parecen y es donde más se confunde
    PLANTILLA_BIENVENIDA: 'Primer mensaje, cuando hay que pedirle sus datos al lead.',
    PLANTILLA_BIENVENIDA_CON_DATOS: 'Primer mensaje cuando el lead ya llegó con algún dato suyo.',
    PLANTILLA_BIENVENIDA_SIN_DATOS: 'Primer mensaje cuando el lead llega sin ningún dato y no hace falta pedírselos.',
    PLANTILLA_BIENVENIDA_FALTAN_DATOS: 'Cuando compartió algunos datos pero faltan los obligatorios.',

    // Interés y cierre de conversación
    PLANTILLA_CLIENTE_INTERESADO: 'Cuando el lead muestra interés en lo que ofreces.',
    PLANTILLA_CLIENTE_TIENE_DUDAS: 'Cuando prefiere hablar con una persona: avisa que le contactarán.',
    PLANTILLA_AGRADECIMIENTO_UTIL: 'Despedida cuando sí pudiste resolver lo que preguntaba.',
    PLANTILLA_AGRADECIMIENTO_LIMITADO: 'Despedida cuando no se pudo resolver del todo.',
    PLANTILLA_NO_INTERES: 'Cuando dice que no le interesa.',
    PLANTILLA_NO_APLICA: 'Cuando su caso no encaja con lo que ofreces.',
    PLANTILLA_NO_AYUDA: 'Cuando pide algo que no puedes ayudarle a resolver.',
    PLANTILLA_EQUIVOCACION_CHAT: 'Cuando escribió por error.',
    PLANTILLA_LENGUAJE_OFENSIVO_CIERRE: 'Cierra la conversación ante lenguaje ofensivo.',
    PLANTILLA_LOPDP: 'Aviso de protección de datos. Va incrustado en otras plantillas, no se envía solo.',

    // Agenda: fechas y horas
    PLANTILLA_NO_AGENDAR_HOY: 'Cuando pide para hoy y solo se agenda desde el día siguiente.',
    PLANTILLA_FECHA_PASADA: 'Cuando pide una fecha que ya pasó.',
    PLANTILLA_DIA_NO_HABIL: 'Cuando el día que pide no es laborable.',
    PLANTILLA_HORA_NO_EN_PUNTO: 'Cuando pide una hora que no encaja en los bloques disponibles.',
    PLANTILLA_HORA_FUERA_DE_ATENCION: 'Cuando pide una hora fuera del horario de atención.',
    PLANTILLA_HORA_OCUPADA: 'Cuando esa hora ya está tomada.',
    PLANTILLA_MOSTRAR_HORARIOS: 'Lista los horarios libres para que elija.',
    PLANTILLA_PEDIR_UBICACION_REUNION: 'Pide ciudad y país, para calcular su hora local.',

    // Datos y confirmación
    PLANTILLA_DATOS_CITA: 'Pide los datos necesarios para agendar la cita.',
    PLANTILLA_DATOS_REUNION: 'Pide los datos necesarios para agendar la reunión.',
    PLANTILLA_DATOS_INCOMPLETOS: 'Cuando faltan datos para cerrar la cita.',
    PLANTILLA_DATOS_REUNION_INCOMPLETOS: 'Cuando faltan datos para cerrar la reunión.',
    PLANTILLA_CONFIRMACION: 'Confirma la cita agendada. Dispara el registro y las etiquetas.',
    PLANTILLA_CONFIRMACION_REUNION: 'Confirma la reunión agendada. Dispara el evento de Calendar y los correos.',

    // Consultar y cancelar
    PLANTILLA_MIS_CITAS: 'Cuando pregunta qué citas tiene agendadas.',
    PLANTILLA_SIN_CITAS: 'Cuando pregunta por sus citas y no tiene ninguna.',
    PLANTILLA_CONSULTA_UNA_REUNION: 'Cuando pregunta por sus reuniones y tiene una.',
    PLANTILLA_CONSULTA_VARIAS_REUNIONES: 'Cuando pregunta por sus reuniones y tiene varias.',
    PLANTILLA_CONSULTA_SIN_REUNIONES: 'Cuando pregunta por sus reuniones y no tiene ninguna.',
    PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR: 'Lista sus citas para que elija cuál cancelar.',
    PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR: 'Lista sus reuniones para que elija cuál cancelar.',
    PLANTILLA_NUMERO_OBLIGATORIO: 'Cuando responde con texto en vez del número de la lista.',
    PLANTILLA_CANCELACION_ABORTADA: 'Cuando desiste de cancelar y todo sigue igual.',

    // Sedes (solo citas presenciales)
    PLANTILLA_CIUDADES: 'Muestra las ciudades o sedes disponibles.',
    PLANTILLA_INTERES_CON_CIUDAD: 'Cuando ya sabes su ciudad y puedes mostrarle las sedes.',
    PLANTILLA_INTERES_CON_AGENCIA: 'Cuando ya eligió sede y se puede pasar a agendar.',
    PLANTILLA_UBICACIONES_CON_CIUDAD: 'Muestra las sedes de la ciudad que indicó.',
    PLANTILLA_UBICACIONES_SIN_CIUDAD: 'Muestra las sedes y le pide su ciudad.',
    PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA: 'Cuando se dedujo su zona por una referencia que dio.',
    PLANTILLA_UBICACION_DESCONOCIDA: 'Cuando no se reconoce la ubicación que indicó.',
    PLANTILLA_CIUDAD_SIN_AGENCIA: 'Cuando no hay sede en su ciudad.',
    PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE: 'Cuando insiste en una ciudad donde no hay sede.',
    PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA: 'Cuando la sede que menciona no existe.',
    PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD: 'Cuando da una referencia pero no su ciudad.',
};

// --- Canales con el asistente apagado (2026-12-08) -------------------------------------------------

/**
 * Lo que dice «Disponibilidad del asistente» cuando el interruptor general está encendido pero el asistente está
 * apagado en algún canal (Integraciones → Canales, `organization_channel_bot_settings`). Sin este aviso la pantalla
 * decía «Asistente activo» mientras los canales de Metrovalores llevaban 6 días sin pasarle nada (2026-12-02 a
 * 2026-12-08). `null` si no hay canales apagados.
 */
export const describeChannelsWithAssistantOff = (
    channels: ReadonlyArray<{ name: string; botEnabled: boolean }>,
): { title: string; detail: string } | null => {
    const off = channels.filter((channel) => !channel.botEnabled).map((channel) => channel.name.trim() || 'Sin nombre');
    if (!off.length) return null;
    const total = channels.length;
    const title = off.length === total
        ? 'El asistente está apagado en todos tus canales'
        : off.length === 1
            ? 'El asistente está apagado en 1 canal'
            : `El asistente está apagado en ${off.length} de ${total} canales`;
    const names = off.length === 1 ? `«${off[0]}»` : `${off.slice(0, -1).map((name) => `«${name}»`).join(', ')} y «${off.at(-1)}»`;
    return {
        title,
        detail: `En ${names} no responde aunque aquí diga «Asistente activo»: esos mensajes los atiende tu equipo. Se enciende en Integraciones → Canales.`,
    };
};
