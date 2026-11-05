/**
 * Reglas puras del módulo Campañas → "Seguimiento automático" (/campanas).
 *
 * Una campaña de seguimiento vuelve a escribirle al lead que dejó de responder:
 * un mensaje a los N minutos, otro a las M horas y, si sigue sin contestar, el
 * traspaso a seguimiento humano (que NO manda mensaje — solo etiqueta la
 * conversación para que la retome un vendedor).
 *
 * Estas reglas son el espejo exacto de los CHECK de
 * `public.organization_campaign_settings` (migración 20260805120000). La
 * validación que manda es la de la base de datos; esto existe para que la UI
 * pueda explicar el problema antes de mandar la petición, no para sustituirla.
 * Si cambia una, tiene que cambiar la otra.
 *
 * Sin React, sin Supabase, sin APIs del navegador.
 */

/** Los tres momentos de una campaña. `handoff` es el único que no envía texto. */
export type FollowUpStepKey = "step_1" | "step_2" | "handoff";

/** Estado de un envío ya registrado, tal cual lo guarda n8n_followups_sent.status. */
export type FollowUpDeliveryStatus = "claimed" | "sent" | "skipped" | "failed";

/**
 * Vocabulario de etapas del embudo, tal cual lo produce el matcher generado
 * (`buildMatcherCode` en onboarding-bre-api). Son exactamente seis; no hay más.
 */
export type PipelineStage =
    | 'bienvenida'
    | 'solicita_informacion'
    | 'interesado'
    | 'desinteresado'
    | 'cita_agendada'
    | 'tiene_dudas';

export const PIPELINE_STAGES: PipelineStage[] = [
    'bienvenida', 'solicita_informacion', 'interesado', 'desinteresado', 'cita_agendada', 'tiene_dudas',
];

/** Cómo se le explica cada etapa al negocio, que no habla en nombres técnicos. */
export const PIPELINE_STAGE_LABELS: Record<PipelineStage, { label: string; hint: string }> = {
    bienvenida: {
        label: 'Recién llegados',
        hint: 'Escribieron por primera vez y la conversación apenas empezaba.',
    },
    solicita_informacion: {
        label: 'Preguntando',
        hint: 'Estaban pidiendo información sobre lo que ofreces.',
    },
    interesado: {
        label: 'Interesados',
        hint: 'Mostraron interés claro pero no llegaron a agendar. Suelen ser los que más vale la pena recuperar.',
    },
    desinteresado: {
        label: 'No interesados',
        hint: 'Dijeron que no les interesa. Insistirles suele ser contraproducente.',
    },
    cita_agendada: {
        label: 'Ya agendaron',
        hint: 'Ya cerraron su cita o reunión. No tienen nada que recuperar.',
    },
    tiene_dudas: {
        label: 'Pidieron hablar con una persona',
        hint: 'Ya solicitaron atención humana; el recordatorio automático se cruzaría con tu equipo.',
    },
};

/**
 * Etapas donde el lead ya cerró la conversación en un sentido o en otro.
 * Se pueden elegir —es decisión del negocio— pero la interfaz avisa.
 */
export const TERMINAL_PIPELINE_STAGES: PipelineStage[] = ['desinteresado', 'cita_agendada', 'tiene_dudas'];

export interface FollowUpCampaignSettings {
    enabled: boolean;
    /**
     * Lista de INCLUSIÓN: a qué leads les escribe la campaña. Lo que no está
     * aquí no recibe nada. Como es de inclusión se cierra sola — en cuanto el
     * traspaso marca `seguimiento_humano`, esa conversación sale de la campaña
     * sin que haya que acordarse de excluirla.
     */
    eligibleStages: PipelineStage[];
    step1DelayMinutes: number;
    step1Message: string;
    step2DelayMinutes: number;
    step2Message: string;
    handoffEnabled: boolean;
    handoffDelayMinutes: number;
    /** Cuánto sigue siendo válido enviar un paso que ya venció. */
    graceMinutes: number;
    /** No escribirle a quien acaba de escribir: probablemente sigue conversando. */
    quietRecentMinutes: number;
}

export interface FollowUpDelivery {
    id: string;
    conversationId: string;
    stepKey: FollowUpStepKey;
    status: FollowUpDeliveryStatus;
    channel: string | null;
    sentAt: string;
    skipReason: string | null;
    errorMessage: string | null;
}

// --- Límites (idénticos a los CHECK de la migración) ---

export const MIN_STEP_DELAY_MINUTES = 5;
/**
 * 20 h. El paso más tardío tiene que caber holgadamente dentro de la ventana de
 * atención al cliente de WhatsApp (24 h desde el último mensaje del lead): fuera
 * de ella Meta solo permite plantillas aprobadas, no texto libre.
 */
export const MAX_HANDOFF_DELAY_MINUTES = 1200;
export const MIN_GRACE_MINUTES = 5;
export const MAX_GRACE_MINUTES = 60;
export const MAX_QUIET_RECENT_MINUTES = 120;

export const DEFAULT_CAMPAIGN_SETTINGS: FollowUpCampaignSettings = {
    enabled: false,
    // `interesado` por defecto desde 2026-11-05: son los leads más valiosos, y se quedaban sin recordatorio.
    eligibleStages: ['bienvenida', 'solicita_informacion', 'interesado'],
    step1DelayMinutes: 20,
    step1Message: "",
    step2DelayMinutes: 180,
    step2Message: "",
    handoffEnabled: true,
    handoffDelayMinutes: 960,
    graceMinutes: 10,
    quietRecentMinutes: 15,
};

export const FOLLOW_UP_STEP_LABELS: Record<FollowUpStepKey, string> = {
    step_1: "Primer recordatorio",
    step_2: "Segundo recordatorio",
    handoff: "Traspaso a seguimiento humano",
};

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpDeliveryStatus, string> = {
    claimed: "En curso",
    sent: "Enviado",
    skipped: "Omitido",
    failed: "Falló",
};

const isWholeNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && Number.isFinite(value);

/**
 * Devuelve un problema por campo, en el mismo idioma que ve el negocio. Vacío =
 * se puede guardar.
 *
 * Los mensajes solo son obligatorios cuando la campaña está activa: así el
 * negocio puede dejar preparados los tiempos, guardarlos y escribir los textos
 * después sin que el formulario se lo impida.
 */
export const validateCampaignSettings = (
    settings: FollowUpCampaignSettings,
): Partial<Record<keyof FollowUpCampaignSettings, string>> => {
    const errors: Partial<Record<keyof FollowUpCampaignSettings, string>> = {};

    if (!isWholeNumber(settings.step1DelayMinutes) || settings.step1DelayMinutes < MIN_STEP_DELAY_MINUTES) {
        errors.step1DelayMinutes = `El primer recordatorio no puede salir antes de ${MIN_STEP_DELAY_MINUTES} minutos.`;
    }

    if (!isWholeNumber(settings.step2DelayMinutes) || settings.step2DelayMinutes <= settings.step1DelayMinutes) {
        errors.step2DelayMinutes = "El segundo recordatorio tiene que ir después del primero.";
    }

    if (!isWholeNumber(settings.handoffDelayMinutes) || settings.handoffDelayMinutes <= settings.step2DelayMinutes) {
        errors.handoffDelayMinutes = "El traspaso a seguimiento humano tiene que ir después del segundo recordatorio.";
    } else if (settings.handoffDelayMinutes > MAX_HANDOFF_DELAY_MINUTES) {
        errors.handoffDelayMinutes = `El traspaso no puede pasar de las ${MAX_HANDOFF_DELAY_MINUTES / 60} horas: WhatsApp deja de permitir mensajes de texto libre a las 24 horas.`;
    }

    if (
        !isWholeNumber(settings.graceMinutes)
        || settings.graceMinutes < MIN_GRACE_MINUTES
        || settings.graceMinutes > MAX_GRACE_MINUTES
    ) {
        errors.graceMinutes = `El margen de envío tiene que estar entre ${MIN_GRACE_MINUTES} y ${MAX_GRACE_MINUTES} minutos.`;
    }

    if (
        !isWholeNumber(settings.quietRecentMinutes)
        || settings.quietRecentMinutes < 0
        || settings.quietRecentMinutes > MAX_QUIET_RECENT_MINUTES
    ) {
        errors.quietRecentMinutes = `La espera tras el último mensaje del lead tiene que estar entre 0 y ${MAX_QUIET_RECENT_MINUTES} minutos.`;
    } else if (
        isWholeNumber(settings.step1DelayMinutes)
        && settings.quietRecentMinutes >= settings.step1DelayMinutes
    ) {
        // Las dos condiciones se excluirían ("han pasado ya 20 minutos" contra
        // "no escribas si habló hace menos de 30") y la campaña no enviaría
        // NUNCA nada, sin error visible: el negocio la vería activa y sin
        // efecto. Mismo CHECK en la tabla.
        errors.quietRecentMinutes = 'Esta espera tiene que ser menor que el primer recordatorio; si no, no se enviaría nunca.';
    }

    if (!Array.isArray(settings.eligibleStages) || settings.eligibleStages.length === 0) {
        errors.eligibleStages = 'Elige al menos un tipo de lead al que escribirle; si no, la campaña no haría nada.';
    } else if (settings.eligibleStages.some((stage) => !PIPELINE_STAGES.includes(stage))) {
        errors.eligibleStages = 'Hay un tipo de lead que no existe.';
    }

    if (settings.enabled) {
        if (!settings.step1Message.trim()) {
            errors.step1Message = "Escribe el mensaje del primer recordatorio para poder activar la campaña.";
        }
        if (!settings.step2Message.trim()) {
            errors.step2Message = "Escribe el mensaje del segundo recordatorio para poder activar la campaña.";
        }
    }

    return errors;
};

export const campaignSettingsAreValid = (settings: FollowUpCampaignSettings): boolean =>
    Object.keys(validateCampaignSettings(settings)).length === 0;

/**
 * "20 min", "3 h", "2 h 30 min" — cómo se le enseña al negocio un retraso que
 * por dentro siempre son minutos.
 */
export const formatDelayLabel = (minutes: number): string => {
    if (!isWholeNumber(minutes) || minutes < 0) return "—";
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

/**
 * Cuántos mensajes manda una campaña por lead que nunca responde. El traspaso no
 * cuenta: no envía nada.
 *
 * Importa porque cada saliente de WhatsApp se le factura al negocio
 * (public.count_whatsapp_messages), así que la UI tiene que poder decir "esto te
 * puede consumir hasta N mensajes por lead" antes de que active la campaña.
 */
export const messagesPerUnansweredLead = (settings: FollowUpCampaignSettings): number =>
    [settings.step1Message, settings.step2Message].filter((message) => message.trim().length > 0).length;
