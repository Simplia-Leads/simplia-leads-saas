import { LEAD_BULK_MAX_ROWS_PER_FILE } from "@/domain/lead/leadBulkRules";
import type { ManualSaleFormValues } from "./manualSaleTypes";

export interface ManualSaleTemplateColumn {
    key: keyof ManualSaleFormValues;
    header: string;
    required: boolean;
    hint: string;
    example: string;
}

/**
 * Única definición de las columnas de la plantilla de carga masiva. Tanto el generador del
 * .xlsx (manualSaleBulkTemplate.ts) como el parser del archivo subido (manualSaleBulkParser.ts)
 * importan esta misma lista, para que nunca queden desincronizados.
 */
export const MANUAL_SALE_TEMPLATE_COLUMNS: ManualSaleTemplateColumn[] = [
    {
        key: "nombre_completo",
        header: "Nombre completo",
        required: true,
        hint: "Mínimo 3 letras.",
        example: "Juan Pérez",
    },
    {
        key: "monto_operacion",
        header: "Monto de la operación",
        required: true,
        hint: "Solo números, mayor a 0. Sin símbolo de moneda.",
        example: "15000",
    },
    {
        key: "fecha_monto_operacion",
        header: "Fecha de registro",
        required: true,
        hint: "Formato AAAA-MM-DD.",
        example: "2026-11-20",
    },
    {
        key: "sale_origin",
        header: "Dónde se concretó la venta",
        required: true,
        hint: "Uno de: chat, phone_call, physical_store, website.",
        example: "chat",
    },
    {
        key: "cedula",
        header: "Cédula / RUC",
        required: false,
        hint: "Opcional.",
        example: "0912345678",
    },
    {
        key: "celular",
        header: "Teléfono / Celular",
        required: false,
        hint: "Opcional.",
        example: "0987654321",
    },
    {
        key: "agencia",
        header: "Agencia",
        required: false,
        hint: "Opcional.",
        example: "Sucursal Centro",
    },
    {
        key: "responsable",
        header: "Responsable",
        required: true,
        hint: "Obligatorio: una persona del equipo (nombre o correo, como aparece en la hoja Equipo). La venta queda en el Historial de esa persona.",
        example: "Carlos Asesor",
    },
];

export const MANUAL_SALE_BULK_MAX_ROWS = LEAD_BULK_MAX_ROWS_PER_FILE;
export const MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export interface ManualSaleBulkRow {
    rowNumber: number;
    values: ManualSaleFormValues;
    errors: string[];
}

export interface ManualSaleBulkParseResult {
    fileName: string;
    totalRows: number;
    missingColumns: string[];
    rows: ManualSaleBulkRow[];
}
