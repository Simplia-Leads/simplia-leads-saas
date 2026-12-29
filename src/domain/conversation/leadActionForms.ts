/**
 * Lo que piden los formularios de la ventana de un lead («Resuelto», «Registrar venta») antes de llamar a
 * `lead-workflow-api`. Puro: valida con las mismas reglas del servidor (`validateResolveInput`,
 * `validateSaleInput`) y arma lo que se manda, sin textos vacíos (un `""` en el responsable borraría al anterior).
 */
import {
    RESOLVE_LABELS,
    isFollowupEnrollableLabel,
    parseSaleAmount,
    validateResolveInput,
    validateSaleInput,
    type ResolveLabel,
} from "../lead/leadWorkflowRules";

export const RESOLVE_LABEL_TEXT: Record<ResolveLabel, string> = {
    solicita_informacion: "Solicita información",
    interesado: "Interesado",
    desinteresado: "Desinteresado",
    cita_agendada_humano: "Cita agendada",
};

export const resolveLabelOptions = (): ReadonlyArray<{ value: ResolveLabel; label: string }> =>
    RESOLVE_LABELS.map((value) => ({ value, label: RESOLVE_LABEL_TEXT[value] }));

export interface ResolveFormValues {
    label: string;
    eventDate: string;
    eventTime: string;
    /** Lo que eligió en el desplegable; vacío = no eligió. */
    responsibleUserId: string;
    /** Quien registra: si no eligió responsable, la cita cuenta para esta persona. */
    fallbackResponsibleUserId: string | null;
    /** Pidió inscribir al lead en el seguimiento automático. Solo vale con «solicita información» o «interesado». */
    enrollFollowup?: boolean;
}

/** Lo que se manda, o por qué no se puede mandar. Se distingue con `"error" in resultado`. */
export type FormResult<T> = { ok: true; input: T } | { ok: false; error: string };

export interface ResolveRequest {
    label: ResolveLabel;
    eventDate?: string;
    eventTime?: string;
    responsibleUserId?: string;
    /** Inscribir al lead en el seguimiento automático al resolverlo (el servidor explica si no se pudo). */
    enrollFollowup?: boolean;
}

/** «Resuelto»: con cita pide fecha, hora y responsable (por defecto, quien registra); sin cita no manda nada más. */
export const buildResolveRequest = (values: ResolveFormValues): FormResult<ResolveRequest> => {
    const label = values.label as ResolveLabel;
    if (label !== "cita_agendada_humano") {
        const problem = validateResolveInput({ label });
        if (problem) return { ok: false, error: problem };
        const enroll = values.enrollFollowup === true && isFollowupEnrollableLabel(label);
        return { ok: true, input: { label, ...(enroll ? { enrollFollowup: true } : {}) } };
    }
    const responsibleUserId = values.responsibleUserId.trim() || values.fallbackResponsibleUserId?.trim() || "";
    const eventDate = values.eventDate.trim();
    const eventTime = values.eventTime.trim();
    if (!responsibleUserId) return { ok: false, error: "Elige quién queda como responsable de la cita." };
    const problem = validateResolveInput({ label, eventDate, eventTime, responsibleUserId });
    return problem ? { ok: false, error: problem } : { ok: true, input: { label, eventDate, eventTime, responsibleUserId } };
};

export interface SaleFormValues {
    amount: string;
    eventDate: string;
    responsibleUserId: string;
}

export interface SaleRequest {
    amount: number;
    eventDate: string;
    responsibleUserId?: string;
}

/** «Registrar venta»: monto mayor que cero y fecha. El responsable solo se manda si se eligió uno. */
export const buildSaleRequest = (values: SaleFormValues): FormResult<SaleRequest> => {
    const eventDate = values.eventDate.trim();
    const problem = validateSaleInput({ amount: values.amount, eventDate });
    if (problem) return { ok: false, error: problem };
    const amount = parseSaleAmount(values.amount) as number;
    const responsibleUserId = values.responsibleUserId.trim();
    return { ok: true, input: { amount, eventDate, ...(responsibleUserId ? { responsibleUserId } : {}) } };
};
