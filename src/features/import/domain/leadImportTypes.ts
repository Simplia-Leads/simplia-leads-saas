import { LEAD_BULK_MAX_ROWS_PER_FILE } from "@/domain/lead/leadBulkRules";

/** Lo que escribe una persona al importar un lead, todo en texto (el responsable es un `user_id` en el formulario). */
export interface LeadImportFormValues {
    nombre: string;
    /** El nombre del canal («WhatsApp», «Sitio web»…) o su clave: `parseImportChannel` acepta las dos. */
    canal: string;
    cedula: string;
    telefono: string;
    correo: string;
    resumen: string;
    /** Obligatorio: el asesor que va a atender al lead. Formulario: `user_id`. Excel: grupo, nombre, correo o «grupo · nombre · correo». */
    asesor: string;
    /** AAAA-MM-DD: la última vez que el lead escribió. */
    ultima_interaccion: string;
}

export interface LeadImportTemplateColumn {
    key: keyof LeadImportFormValues;
    header: string;
    required: boolean;
    hint: string;
    example: string;
}

/**
 * Única definición de las columnas de la plantilla: el generador del .xlsx y el lector del archivo subido importan
 * esta misma lista, así no se desincronizan. Teléfono y correo son opcionales por separado, pero uno de los dos es
 * obligatorio en cada fila (sin ninguno no hay cómo reconocer al lead).
 */
export const LEAD_IMPORT_TEMPLATE_COLUMNS: LeadImportTemplateColumn[] = [
    { key: "nombre", header: "Nombre", required: true, hint: "Nombre del lead.", example: "Ana Ruiz" },
    { key: "canal", header: "Canal", required: true, hint: "Uno de: Instagram, Facebook, WhatsApp, Telegram, Sitio web o TikTok.", example: "WhatsApp" },
    {
        key: "telefono",
        header: "Teléfono",
        required: false,
        hint: "Teléfono o correo: al menos uno es obligatorio. Con el código de país si no es del país del negocio.",
        example: "0987654321",
    },
    { key: "correo", header: "Correo", required: false, hint: "Teléfono o correo: al menos uno es obligatorio.", example: "ana@ejemplo.com" },
    { key: "cedula", header: "Cédula / RUC", required: false, hint: "Opcional.", example: "0912345678" },
    {
        key: "resumen",
        header: "Resumen del historial",
        required: false,
        hint: "Opcional: en qué quedó la conversación. Se muestra al asesor; no se interpreta.",
        example: "Pidió la cotización y quedó de confirmar.",
    },
    {
        key: "asesor",
        header: "Asesor",
        required: true,
        hint: "Una persona del equipo (nombre o correo, como aparece en la hoja Equipo). Recibe el lead en Leads por atender.",
        example: "Carlos Asesor",
    },
    { key: "ultima_interaccion", header: "Última interacción", required: true, hint: "Formato AAAA-MM-DD.", example: "2026-12-10" },
];

export const LEAD_IMPORT_MAX_ROWS = LEAD_BULK_MAX_ROWS_PER_FILE;
export const LEAD_IMPORT_MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export interface LeadImportBulkRow {
    rowNumber: number;
    values: LeadImportFormValues;
    errors: string[];
}

export interface LeadImportBulkParseResult {
    fileName: string;
    totalRows: number;
    rows: LeadImportBulkRow[];
}
