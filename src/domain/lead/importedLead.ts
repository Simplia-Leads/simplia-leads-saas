import { asRecord, isRecord } from "../common/types";
import { resolveLeadAttributes } from "./leadAttributes";
import { IMPORT_ORIGIN_ATTRIBUTE } from "./leadBulkRules";

/** `source_system` de un lead que nació en «Importar leads» (`_shared/lead-bulk-executor.ts`). */
export const LEAD_IMPORT_SOURCE = "lead_import";

export type ImportedLeadInput = Parameters<typeof resolveLeadAttributes>[0] & {
    additional_attributes?: unknown;
    created_at?: unknown;
};

/** Lo que se cargó al importar un lead, tal como lo escribió la persona (pedido del dueño, 2026-12-29). */
export interface ImportedLeadDetails {
    /**
     * Todavía no escribe por su canal: es el lead que creó la importación (id negativo, sin mensajes). Falso cuando ya
     * escribió y la importación se unió con su conversación real (`_shared/lead-import-merge.ts` le pasa el resumen).
     */
    notYetContacted: boolean;
    name: string;
    phone: string;
    email: string;
    idNumber: string;
    channel: string;
    /** Como se guardó en `responsable`: el grupo («Operador 1») de quien lo recibió. */
    advisor: string;
    product: string;
    /** AAAA-MM-DD, como se cargó. */
    lastInteraction: string;
    /** Cuándo se importó, AAAA-MM-DD (la fecha de ingreso del lead sintético); nulo si ya se unió con su conversación real. */
    importedAt: string | null;
    summary: string;
}

const text = (value: unknown): string =>
    typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

const pad = (value: number): string => String(value).padStart(2, "0");

/**
 * La fecha de ingreso como AAAA-MM-DD, en la hora de quien mira. `ConversationMapper` la entrega en segundos Unix; también
 * se aceptan milisegundos y texto ISO. Lo que no se entiende devuelve nulo.
 */
export const importedDay = (value: unknown): string | null => {
    const raw = typeof value === "string" ? value.trim() : value;
    let ms: number | null = null;
    if (typeof raw === "number" || (typeof raw === "string" && /^\d+$/.test(raw))) {
        const numeric = Number(raw);
        if (Number.isFinite(numeric) && numeric > 0) ms = numeric > 1e12 ? numeric : numeric * 1000;
    } else if (typeof raw === "string" && raw) {
        const parsed = Date.parse(raw);
        if (!Number.isNaN(parsed)) ms = parsed;
    }
    if (ms === null) return null;
    const date = new Date(ms);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const markedImported = (lead: ImportedLeadInput, attrs: Record<string, unknown>): boolean => {
    if (text(attrs.source_system) === LEAD_IMPORT_SOURCE) return true;
    const sender = asRecord(asRecord(lead?.meta).sender);
    return [lead?.additional_attributes, sender.additional_attributes]
        .some((value) => isRecord(value) && value.imported === true);
};

/**
 * Los datos de importación de un lead, o `null` si no vino de «Importar leads». Un lead sintético se reconoce por su
 * marca (`source_system = lead_import`); uno real que ya escribió, por la marca que le deja la unión
 * (`origen_importacion`, desde el 2026-12-30) o, en las uniones de antes, por su resumen. Un id negativo solo no basta:
 * la venta manual también crea leads sin conversación.
 */
export const importedLeadDetails = (lead: ImportedLeadInput | null | undefined): ImportedLeadDetails | null => {
    if (!lead) return null;
    const attrs = resolveLeadAttributes(lead);
    const synthetic = markedImported(lead, attrs);
    const merged = text(attrs[IMPORT_ORIGIN_ATTRIBUTE]) === LEAD_IMPORT_SOURCE;
    const summary = text(attrs.resumen_historial);
    if (!synthetic && !merged && !summary) return null;
    return {
        notYetContacted: synthetic,
        name: text(attrs.nombre_completo),
        phone: text(attrs.celular),
        email: text(attrs.correo),
        idNumber: text(attrs.cedula),
        channel: text(attrs.canal),
        advisor: text(attrs.responsable),
        product: text(attrs.producto),
        lastInteraction: text(attrs.ultima_interaccion),
        importedAt: synthetic ? importedDay(lead.created_at) : null,
        summary,
    };
};

/** «2026-12-10» → «10/12/2026». Otro formato se muestra tal cual. */
export const formatImportedDate = (value: string): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    return match ? `${match[3]}/${match[2]}/${match[1]}` : value.trim();
};

/** Las filas del bloque «Datos cargados al importar», en orden, sin las vacías. */
export const importedLeadFields = (details: ImportedLeadDetails): Array<{ label: string; value: string }> => [
    { label: "Nombre", value: details.name },
    { label: "Celular", value: details.phone },
    { label: "Correo", value: details.email },
    { label: "Cédula / RUC", value: details.idNumber },
    { label: "Canal", value: details.channel },
    { label: "Asesor", value: details.advisor },
    { label: "Producto", value: details.product },
    { label: "Última interacción", value: details.lastInteraction ? formatImportedDate(details.lastInteraction) : "" },
].filter((field) => field.value !== "");

/** Lo que copia «Copiar datos»: una línea por dato y el resumen completo al final. */
export const importedLeadCopyText = (details: ImportedLeadDetails): string =>
    [
        ...importedLeadFields(details).map((field) => `${field.label}: ${field.value}`),
        details.summary ? `Resumen del historial:\n${details.summary}` : "",
    ].filter(Boolean).join("\n");
