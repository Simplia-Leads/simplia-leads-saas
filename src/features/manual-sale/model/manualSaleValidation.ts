import { parseAmountValue } from "@/features/import/model/importNormalizers";
import { META_CAPI_SALE_ORIGIN_OPTIONS } from "@/domain/meta/metaCapiConfig";
import type { ManualSaleFormValues } from "../domain/manualSaleTypes";

const VALID_SALE_ORIGINS = new Set(META_CAPI_SALE_ORIGIN_OPTIONS.map((option) => option.value));

/**
 * Única fuente de verdad de las reglas de una venta manual. La usan tanto el formulario de una
 * sola venta (ManualSaleDialog) como cada fila de la carga masiva (manualSaleBulkParser), para que
 * nunca puedan divergir en qué se acepta y qué no.
 */
export const validateManualSaleRow = (values: ManualSaleFormValues): string[] => {
    const errors: string[] = [];

    if (values.nombre_completo.trim().length < 3) {
        errors.push("El nombre completo es obligatorio y debe tener al menos 3 letras.");
    }

    if (!values.fecha_monto_operacion.trim()) {
        errors.push("La fecha en que se registró el monto es obligatoria.");
    }

    if (parseAmountValue(values.monto_operacion).number <= 0) {
        errors.push("El monto de la operación es obligatorio y debe ser un número mayor a 0.");
    }

    // Meta quiere el lugar real del cierre como origen del evento. Sin este dato la venta
    // saldría como `system_generated`, que no dice nada.
    if (!values.sale_origin) {
        errors.push("Indica dónde se concretó la venta (chat, llamada, local o página web).");
    } else if (!VALID_SALE_ORIGINS.has(values.sale_origin)) {
        errors.push(`"${values.sale_origin}" no es un origen de venta válido (chat, phone_call, physical_store, website).`);
    }

    return errors;
};
