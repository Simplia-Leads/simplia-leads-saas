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
    compiled_prompt: 'Prompt compilado',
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

/** Only an archived version can be restored; only a candidate can be published. */
export const canPublishVersion = (version: Pick<BotPromptVersionSummary, 'status'> | null): boolean =>
    version?.status === 'candidate';

export const canRollbackToVersion = (version: Pick<BotPromptVersionSummary, 'status'>): boolean =>
    version.status === 'archived';
