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

/**
 * La fila lista para enviar. El teléfono va como lo escribió la persona: el servidor lo lleva a E.164 con el mismo código
 * de país. `product`: carga masiva «por producto» (2026-12-29), el producto con el que se repartió.
 */
export const toLeadImportSubmitRow = (values: LeadImportFormValues, members: readonly BulkMember[], product?: string): ImportLeadRowInput => {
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
        ...(product?.trim() ? { product: product.trim() } : {}),
    };
};

const RESPONSIBLE_ERRORS = new Set(Object.values(RESPONSIBLE_PROBLEM));

/**
 * Única fuente de las reglas de un lead importado en la pantalla: la usan el formulario de un lead y cada fila del
 * Excel. Las reglas viven en `leadBulkRules` (el servidor repite la misma copia). `callingCode` es el código de país
 * con el que se completan los teléfonos locales. En la carga masiva (`advisorFromDistribution`) el asesor no viene en la
 * fila: lo pone el reparto elegido en la pantalla, así que no se pide aquí (el servidor sí lo valida al importar).
 */
export const validateLeadImportRow = (
    values: LeadImportFormValues,
    members: readonly BulkMember[],
    callingCode: string,
    options: { advisorFromDistribution?: boolean } = {},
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
    if (options.advisorFromDistribution) return result.errors.filter((error) => !RESPONSIBLE_ERRORS.has(error));
    const { errors } = result;
    if (!("reason" in resolved)) return errors;
    const reason = resolved.reason;
    return errors.map((error) => (error === RESPONSIBLE_PROBLEM.empty ? RESPONSIBLE_PROBLEM[reason] : error));
};
