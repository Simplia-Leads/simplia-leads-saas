import { parseAmountValue } from "@/features/import/model/importNormalizers";
import {
    RESPONSIBLE_PROBLEM,
    resolveResponsible,
    validateManualSaleInput,
    type BulkMember,
    type ManualSaleRowInput,
    type SaleOrigin,
} from "@/domain/lead/leadBulkRules";
import type { ManualSaleFormValues } from "../domain/manualSaleTypes";

/**
 * La fila lista para enviar: el monto ya es número y el responsable ya es una persona. `responsibleUserId` queda
 * vacío si lo escrito no es nadie del equipo (y la validación lo dice).
 */
export const toManualSaleSubmitRow = (values: ManualSaleFormValues, members: readonly BulkMember[]): ManualSaleRowInput => {
    const resolved = resolveResponsible(values.responsable, members);
    return {
        fullName: values.nombre_completo.trim(),
        cedula: values.cedula?.trim() || "",
        phone: values.celular?.trim() || "",
        amount: parseAmountValue(values.monto_operacion).number,
        saleDate: values.fecha_monto_operacion.trim(),
        saleOrigin: values.sale_origin as SaleOrigin,
        agency: values.agencia?.trim() || "",
        responsibleUserId: resolved.ok ? resolved.userId : "",
    };
};

/**
 * Única fuente de verdad de las reglas de una venta manual. La usan tanto el formulario de una
 * sola venta (ManualSaleDialog) como cada fila de la carga masiva (manualSaleBulkParser), para que
 * nunca puedan divergir en qué se acepta y qué no. Las reglas viven en `leadBulkRules` (el servidor las repite
 * con su copia exacta); aquí solo se traduce lo que escribió la persona.
 *
 * `members` son las personas ACTIVAS del equipo: el responsable es obligatorio y tiene que ser una de ellas. Quien
 * no existe todavía se invita primero (no se crea desde aquí).
 */
export const validateManualSaleRow = (values: ManualSaleFormValues, members: readonly BulkMember[]): string[] => {
    const resolved = resolveResponsible(values.responsable, members);
    const errors = validateManualSaleInput(toManualSaleSubmitRow(values, members), {
        activeMemberIds: new Set(members.map((member) => member.userId)),
    });
    // Un responsable que no se pudo leer dice por qué (vacío, desconocido o con nombre repetido).
    if (!("reason" in resolved)) return errors;
    const reason = resolved.reason;
    return errors.map((error) => (error === RESPONSIBLE_PROBLEM.empty ? RESPONSIBLE_PROBLEM[reason] : error));
};
