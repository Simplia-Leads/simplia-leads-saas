// Elegibilidad para inscribir un lead del Historial en el seguimiento automático
// (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md «Inscribir desde el Historial», docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
//
// Todo aquí es puro y sin red: recibe lo que `followup_enrollment_context` y Chatwoot dicen del lead y devuelve si
// se puede inscribir y, sobre todo, POR QUÉ SÍ O POR QUÉ NO, en español claro, para que la pantalla lo muestre tal
// cual (la regla del dueño: «el sistema obligatoriamente tiene que indicar que ya no es elegible y dar la explicación
// detallada»). Solo vive en el servidor: la pantalla recibe el resultado ya armado.
//
// Las reglas espejan lo que de verdad hace `claim_due_followups`: el reloj corre desde el ÚLTIMO mensaje del cliente,
// cada recordatorio vence a su demora y vale hasta `demora + gracia`, nada es retroactivo (`enabled_at`), no se escribe
// donde el asistente está apagado y todo termina a las 24 h del último mensaje (el corte del traspaso).

export type FollowupStepKey = "step_1" | "step_2";

export type FollowupStepStatus =
    /** Saldrá: su momento todavía no pasó y cabe en la ventana del canal. */
    | "will_send"
    /** Ya se le mandó antes (`n8n_followups_sent`): nunca se repite. */
    | "already_sent"
    /** Su momento (demora + gracia) ya pasó. */
    | "too_late"
    /** Su momento cae después de que la ventana de atención del canal se cierra. */
    | "window_closes"
    /** El negocio no escribió el texto de este recordatorio. */
    | "no_message";

export interface FollowupStepOutcome {
    key: FollowupStepKey;
    label: string;
    status: FollowupStepStatus;
    /** Cuándo toca enviarlo (último mensaje del cliente + su demora). Nulo si no hay mensaje del cliente. */
    dueAtMs: number | null;
}

export interface FollowupEligibilityInput {
    nowMs: number;
    /** La etiqueta con la que el lead está (o va a quedar) en el Historial. Nula si no está en el Historial. */
    exitLabel: string | null;
    /** Ya tiene una inscripción vigente. */
    alreadyEnrolled: boolean;
    campaignEnabled: boolean;
    /** Desde cuándo está encendida la campaña (`organization_campaign_settings.enabled_at`). */
    enabledAtMs: number | null;
    step1DelayMinutes: number;
    step2DelayMinutes: number;
    graceMinutes: number;
    quietRecentMinutes: number;
    hasStep1Message: boolean;
    hasStep2Message: boolean;
    /** `whatsapp`, `instagram`, `facebook`, `tiktok`, `telegram`, `web` u `other`. */
    channelKind: string;
    /** El Asistente de Ventas está encendido en el canal de la conversación. */
    channelBotEnabled: boolean;
    /** Último mensaje ENTRANTE del cliente (`cw.messages_v2`). */
    lastIncomingAtMs: number | null;
    /** Los recordatorios que ya salieron para esta conversación (`n8n_followups_sent.followup_key`). */
    sentKeys: readonly string[];
    /** El envío desde el Historial está encendido (`billing_settings.followup_enrollment`). */
    deliveryAvailable: boolean;
}

export interface FollowupEligibility {
    /** La regla de negocio dice que se puede inscribir. */
    eligible: boolean;
    /** `eligible` y además el envío desde el Historial está encendido: es lo que habilita el botón. */
    canEnroll: boolean;
    deliveryAvailable: boolean;
    /** Una frase corta con la conclusión. */
    headline: string;
    /** Cada motivo, en español, uno por línea de la pantalla. */
    reasons: string[];
    steps: FollowupStepOutcome[];
    /** Hasta cuándo, si responde, vuelve al Listado (fin del seguimiento: 24 h del último mensaje). Nulo si no aplica. */
    expiresAtMs: number | null;
}

/**
 * Mismo mapa que `src/domain/campaigns/channelWindows.ts` y que `public.campaign_channel_window_hours`
 * (`followupEnrollmentRules.test.mjs` los compara). `hours: null` = el canal no caduca por sí mismo.
 */
export const FOLLOWUP_CHANNEL_WINDOWS: Record<string, { label: string; hours: number | null; supported: boolean }> = {
    whatsapp: { label: "WhatsApp", hours: 24, supported: true },
    instagram: { label: "Instagram", hours: 24, supported: true },
    facebook: { label: "Facebook", hours: 24, supported: true },
    tiktok: { label: "TikTok", hours: 48, supported: true },
    telegram: { label: "Telegram", hours: null, supported: true },
    web: { label: "Sitio web", hours: null, supported: false },
    other: { label: "este canal", hours: null, supported: false },
};

/** El traspaso a seguimiento humano corta todo a las 24 h del último mensaje (`claim_due_followups`). */
export const FOLLOWUP_HORIZON_MS = 24 * 3_600_000;

const MINUTE_MS = 60_000;

/** «menos de 1 min», «20 min», «3 h», «1 h 5 min». */
export const formatFollowupSpan = (ms: number): string => {
    const minutes = Math.floor(Math.max(0, ms) / MINUTE_MS);
    if (minutes < 1) return "menos de 1 min";
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours === 0) return `${rest} min`;
    return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

const STEP_LABEL: Record<FollowupStepKey, string> = { step_1: "El primer recordatorio", step_2: "El segundo recordatorio" };

const NON_ENROLLABLE_LABEL_REASON = (label: string): string => {
    switch (label) {
        case "desinteresado":
            return "Un lead que dijo que no le interesa no recibe recordatorios.";
        case "cita_agendada_humano":
        case "venta_exitosa":
        case "venta_perdida":
            return "Este lead ya cerró con una cita o una venta: no necesita recordatorios, y si vuelve a escribir se abre otro lead.";
        default:
            return "Solo se inscriben los leads que salen como «solicita información» o «interesado».";
    }
};

const hoursText = (hours: number) => (hours === 1 ? "1 hora" : `${hours} horas`);

const finish = (
    base: Pick<FollowupEligibilityInput, "deliveryAvailable">,
    eligible: boolean,
    headline: string,
    reasons: string[],
    steps: FollowupStepOutcome[] = [],
    expiresAtMs: number | null = null,
): FollowupEligibility => {
    const extra = eligible && !base.deliveryAvailable
        ? ["El envío de recordatorios a leads del Historial todavía no está activo en este negocio: por ahora no se puede inscribir."]
        : [];
    return {
        eligible,
        canEnroll: eligible && base.deliveryAvailable,
        deliveryAvailable: base.deliveryAvailable,
        headline,
        reasons: [...reasons, ...extra],
        steps,
        expiresAtMs: eligible ? expiresAtMs : null,
    };
};

/**
 * ¿Se puede inscribir este lead y por qué? El orden de las comprobaciones es el de la explicación: primero lo que no
 * se puede cambiar (etiqueta, campaña apagada, canal), después lo que depende del reloj (ventana y recordatorios).
 */
export const evaluateFollowupEligibility = (input: FollowupEligibilityInput): FollowupEligibility => {
    const no = (headline: string, reasons: string[], steps: FollowupStepOutcome[] = []) =>
        finish(input, false, headline, reasons, steps);

    if (!input.exitLabel) {
        return no("Todavía no se puede inscribir.", ["El lead tiene que estar en el Historial, con la etiqueta «solicita información» o «interesado»."]);
    }
    if (input.alreadyEnrolled) {
        return no("Ya está inscrito.", ["Este lead ya está en el seguimiento automático. Si responde, vuelve al Listado y el asistente lo retoma."]);
    }
    if (input.exitLabel !== "solicita_informacion" && input.exitLabel !== "interesado") {
        return no("No se puede inscribir.", [NON_ENROLLABLE_LABEL_REASON(input.exitLabel)]);
    }
    if (!input.campaignEnabled) {
        return no("No se puede inscribir.", ["El Seguimiento automático está apagado en este negocio. Enciéndelo en Campañas → Seguimiento automático para usarlo."]);
    }

    const channel = FOLLOWUP_CHANNEL_WINDOWS[input.channelKind] ?? FOLLOWUP_CHANNEL_WINDOWS.other;
    if (!channel.supported) {
        return no("No se puede inscribir.", [`${input.channelKind === "web" ? "El Sitio web" : "Este canal"} no admite recordatorios: el mensaje solo se entrega cuando la persona vuelve a abrir la página.`]);
    }
    if (!input.channelBotEnabled) {
        return no("No se puede inscribir.", [`El Asistente de Ventas está apagado en ${channel.label}: los recordatorios hablan con su voz y no se envían en ese canal.`]);
    }

    if (input.lastIncomingAtMs === null || !Number.isFinite(input.lastIncomingAtMs)) {
        return no("No se puede inscribir.", ["No hay un mensaje del cliente del que contar el tiempo: el reloj de los recordatorios corre desde su último mensaje."]);
    }
    const last = input.lastIncomingAtMs;
    if (input.enabledAtMs !== null && last < input.enabledAtMs) {
        return no("No se puede inscribir.", ["El Seguimiento automático se encendió después de su último mensaje. Encender la campaña nunca actúa sobre conversaciones anteriores."]);
    }

    const windowHours = Math.min(channel.hours ?? 24, 24);
    const ceilingMs = last + windowHours * 3_600_000;
    if (ceilingMs <= input.nowMs) {
        const real = channel.hours ?? 24;
        return no("Ya no se le puede escribir.", [
            `Pasaron más de ${hoursText(real)} desde su último mensaje: ${channel.hours === null ? "el seguimiento automático solo actúa dentro de las primeras 24 horas" : `${channel.label} ya no permite escribirle con texto libre`}.`,
            "Cuando él vuelva a escribir, el reloj empieza de cero.",
        ]);
    }

    const steps: FollowupStepOutcome[] = ([
        { key: "step_1", delay: input.step1DelayMinutes, hasMessage: input.hasStep1Message },
        { key: "step_2", delay: input.step2DelayMinutes, hasMessage: input.hasStep2Message },
    ] as const).map(({ key, delay, hasMessage }) => {
        const dueAtMs = last + delay * MINUTE_MS;
        const endMs = dueAtMs + input.graceMinutes * MINUTE_MS;
        let status: FollowupStepStatus;
        if (!hasMessage) status = "no_message";
        else if (input.sentKeys.includes(key)) status = "already_sent";
        else if (endMs <= input.nowMs) status = "too_late";
        else if (dueAtMs >= ceilingMs) status = "window_closes";
        else status = "will_send";
        return { key, label: STEP_LABEL[key], status, dueAtMs };
    });

    const willSend = steps.filter((step) => step.status === "will_send");
    const explain = (step: FollowupStepOutcome): string => {
        switch (step.status) {
            case "already_sent": return `${step.label} ya salió (o se intentó enviar) y no se repite.`;
            case "too_late": return `${step.label} tocaba hace tiempo y ya pasó su momento: ya no se envía.`;
            case "window_closes": return `${step.label} ya no alcanzaría: tocaba cuando la ventana de ${channel.label} ya estaría cerrada.`;
            case "no_message": return `${step.label} no tiene texto: el negocio no lo escribió en Seguimiento automático.`;
            case "will_send": {
                const wait = (step.dueAtMs ?? input.nowMs) - input.nowMs;
                return wait > 0 ? `${step.label} se le enviará dentro de ${formatFollowupSpan(wait)}.` : `${step.label} se le envía en cuanto corra el siguiente ciclo.`;
            }
        }
    };

    if (willSend.length === 0) {
        const bothSent = steps.every((step) => step.status === "already_sent");
        return no(
            bothSent ? "Ya se le mandaron los dos recordatorios." : "Ya no queda ningún recordatorio por enviar.",
            [
                ...steps.map(explain),
                ...(bothSent ? ["Un lead al que ya se le mandaron ambos recordatorios no puede volver a inscribirse."] : []),
            ],
            steps,
        );
    }

    const headline = willSend.length === 2
        ? "Se le enviarán los dos recordatorios."
        : `Solo se le enviará ${willSend[0].key === "step_1" ? "el primer" : "el segundo"} recordatorio.`;
    const reasons = steps.map(explain);
    reasons.push(`Si responde en las próximas ${formatFollowupSpan(ceilingMs - input.nowMs)}, vuelve al Listado y el asistente lo retoma; después, a Leads por atender de su asesor.`);
    return finish(input, true, headline, reasons, steps, ceilingMs);
};
