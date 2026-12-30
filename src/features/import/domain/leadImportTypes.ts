import { IMPORT_SUMMARY_MAX, LEAD_BULK_MAX_ROWS_PER_FILE } from "@/domain/lead/leadBulkRules";

/** Lo que escribe una persona al importar un lead, todo en texto (el responsable es un `user_id` en el formulario). */
export interface LeadImportFormValues {
    nombre: string;
    /** El nombre del canal («WhatsApp», «Sitio web»…) o su clave: `parseImportChannel` acepta las dos. */
    canal: string;
    cedula: string;
    telefono: string;
    correo: string;
    resumen: string;
    /**
     * El asesor que va a atender al lead. «Un lead»: el `user_id` que se elige en el formulario. Carga masiva: NO viene en
     * el archivo (2026-12-29): lo pone el reparto que se eligió en la pantalla antes de subirlo.
     */
    asesor: string;
    /** AAAA-MM-DD: la última vez que el lead escribió. */
    ultima_interaccion: string;
}

export interface LeadImportTemplateColumn {
    key: Exclude<keyof LeadImportFormValues, "asesor">;
    header: string;
    /** «Sí», «No» o la regla compartida de teléfono y correo, tal como se lee en la hoja «Cómo llenarla». */
    requirement: string;
    required: boolean;
    /** Qué escribir. */
    hint: string;
    example: string;
    /** El error común que evita. */
    avoid: string;
}

const PHONE_OR_EMAIL = "Teléfono o correo: al menos uno";

/**
 * Única definición de las columnas de la plantilla de la carga masiva: el generador del .xlsx y el lector del archivo
 * subido importan esta misma lista, así no se desincronizan. Sin «Asesor» desde el 2026-12-29: a quién van los leads se
 * elige en la pantalla antes de subir el archivo (un asesor, repartir entre el equipo o por producto).
 */
export const LEAD_IMPORT_TEMPLATE_COLUMNS: LeadImportTemplateColumn[] = [
    {
        key: "nombre",
        header: "Nombre",
        requirement: "Sí",
        required: true,
        hint: "El nombre y apellido del lead.",
        example: "Ana Ruiz",
        avoid: "No la dejes vacía. Si solo sabes el nombre, escríbelo igual.",
    },
    {
        key: "canal",
        header: "Canal",
        requirement: "Sí",
        required: true,
        hint: "Por dónde te escribió. Escríbelo tal cual: WhatsApp, Instagram, Facebook, Telegram, Sitio web o TikTok.",
        example: "WhatsApp",
        avoid: "No escribas «wsp», «IG» ni un número: usa una palabra de la lista.",
    },
    {
        key: "telefono",
        header: "Teléfono",
        requirement: PHONE_OR_EMAIL,
        required: false,
        hint: "El celular. Vale con o sin el 0 del inicio y con o sin el código del país; los espacios y guiones se quitan solos. Sin código de país se usa el «Código de país de los teléfonos» de la pantalla. Si es de otro país, escríbelo con su código (+57…).",
        example: "0987654321",
        avoid: "Un solo número por celda, sin letras ni «ext.».",
    },
    {
        key: "correo",
        header: "Correo",
        requirement: PHONE_OR_EMAIL,
        required: false,
        hint: "Un correo.",
        example: "ana@ejemplo.com",
        avoid: "Un solo correo por celda, sin espacios.",
    },
    {
        key: "cedula",
        header: "Cédula / RUC",
        requirement: "No",
        required: false,
        hint: "La cédula o el RUC, si la tienes.",
        example: "0912345678",
        avoid: "Si Excel le quita el 0 del inicio, pon la celda en formato Texto.",
    },
    {
        key: "ultima_interaccion",
        header: "Última interacción",
        requirement: "Sí",
        required: true,
        hint: "La fecha en que el lead escribió por última vez: una celda con formato de fecha de Excel o, escrita a mano, AAAA-MM-DD (año-mes-día).",
        example: "2026-12-10",
        avoid: "No sirve «ayer», «hace 2 días» ni «10 de diciembre». Escrita a mano, primero el año: 2026-12-10.",
    },
    {
        key: "resumen",
        header: "Resumen del historial",
        requirement: "No",
        required: false,
        hint: `En qué quedó la conversación. Lo lee el asesor al abrir el lead (máximo ${IMPORT_SUMMARY_MAX} caracteres).`,
        example: "Pidió la cotización del seguro y quedó de confirmar.",
        avoid: "No pongas datos de tarjetas ni contraseñas.",
    },
];

/**
 * El inicio del nombre de la fila de ejemplo de la plantilla. Esa fila no se importa: el lector la salta, así que se
 * puede dejar en el archivo (pedido del dueño, 2026-12-29).
 */
export const LEAD_IMPORT_EXAMPLE_PREFIX = "EJEMPLO (no se importa)";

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
    /** Filas de ejemplo que se saltaron. */
    exampleRowsSkipped: number;
    /** Columnas de una plantilla vieja que ya no se leen (hoy, «Asesor»: manda el reparto elegido en la pantalla). */
    ignoredColumns: string[];
}
