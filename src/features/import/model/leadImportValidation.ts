import { normalizePhoneE164 } from "@/domain/phone/phoneNormalization";
import {
    RESPONSIBLE_PROBLEM,
    parseImportChannel,
    resolveResponsible,
    validateImportLeadInput,
    type BulkMember,
    type ImportLeadRowInput,
} from "@/domain/lead/leadBulkRules";
import type { LeadImportFormValues } from "../domain/leadImportTypes";

/** La fila lista para enviar. El teléfono va como lo escribió la persona: el servidor lo lleva a E.164 con el mismo código de país. */
export const toLeadImportSubmitRow = (values: LeadImportFormValues, members: readonly BulkMember[]): ImportLeadRowInput => {
    const resolved = resolveResponsible(values.asesor, members);
    return {
        fullName: values.nombre.trim(),
        channel: parseImportChannel(values.canal) ?? ("" as ImportLeadRowInput["channel"]),
        cedula: values.cedula.trim(),
        phone: values.telefono.trim(),
        email: values.correo.trim(),
        summary: values.resumen.trim(),
        responsibleUserId: resolved.ok ? resolved.userId : "",
        lastInteraction: values.ultima_interaccion.trim(),
    };
};

/**
 * Única fuente de las reglas de un lead importado en la pantalla: la usan el formulario de un lead y cada fila del
 * Excel. Las reglas viven en `leadBulkRules` (el servidor repite la misma copia). `callingCode` es el código de país
 * con el que se completan los teléfonos locales.
 */
export const validateLeadImportRow = (
    values: LeadImportFormValues,
    members: readonly BulkMember[],
    callingCode: string,
): string[] => {
    const resolved = resolveResponsible(values.asesor, members);
    const result = validateImportLeadInput(toLeadImportSubmitRow(values, members), {
        activeMemberIds: new Set(members.map((member) => member.userId)),
        normalizePhone: (raw) => {
            const phone = normalizePhoneE164(raw, callingCode);
            return phone.ok ? phone.e164 : null;
        },
    });
    if (!("errors" in result)) return [];
    const { errors } = result;
    if (!("reason" in resolved)) return errors;
    const reason = resolved.reason;
    return errors.map((error) => (error === RESPONSIBLE_PROBLEM.empty ? RESPONSIBLE_PROBLEM[reason] : error));
};
