// Importación masiva de contactos de Marketing desde un archivo (XLSX/CSV/XLS).
//
// Reemplaza el diálogo de "pegar texto" que existía en ContactsPanel.tsx
// (una línea por contacto, formato posicional fijo `correo,nombre,apellido,
// empresa`, sin cabecera, sin comillas — una empresa como "Acme, S.A."
// rompía la fila — y sin límite de filas). El archivo se sigue leyendo con
// `@/features/import/model/importParser` (mismo patrón que
// `ManualSaleDialog.tsx`/`ManualSaleRepository.ts`, que ya reutilizan ese
// parser fuera del wizard de leads) — esta capa solo añade el mapeo de
// columnas y la validación específicos de un contacto de marketing, que son
// distintos de los 14 campos de un lead.
//
// Puro a propósito (domain/): sin React, sin Supabase, sin depender del tipo
// exacto que expone el feature de import — la forma de columna que necesita
// se declara aquí mismo (`ImportColumnLike`), estructuralmente compatible
// con `LeadImportColumn` pero sin importarlo, para no cruzar la frontera de
// features/ desde domain/.

export type ContactImportTargetField = "email" | "firstName" | "lastName" | "companyName" | "tags" | "notes";

export interface ContactImportTarget {
    field: ContactImportTargetField;
    label: string;
    description: string;
    required: boolean;
}

export const CONTACT_IMPORT_TARGETS: ContactImportTarget[] = [
    { field: "email", label: "Correo", description: "Obligatorio. Es la clave: reimportar el mismo correo actualiza el contacto en vez de duplicarlo.", required: true },
    { field: "firstName", label: "Nombre", description: "Se usa en {{firstName}} al personalizar un correo.", required: false },
    { field: "lastName", label: "Apellido", description: "Se usa en {{lastName}}.", required: false },
    { field: "companyName", label: "Empresa", description: "Se usa en {{companyName}}.", required: false },
    { field: "tags", label: "Etiquetas", description: "Varias separadas por coma o punto y coma dentro de la misma celda — sirven para armar segmentos.", required: false },
    { field: "notes", label: "Notas", description: "Texto libre interno, el contacto nunca lo ve.", required: false },
];

/** Máximo de filas por importación — debe coincidir con MAX_BULK_IMPORT_ROWS en marketing-api/index.ts; se valida aquí también para avisar ANTES de subir el archivo. */
export const MAX_CONTACT_IMPORT_ROWS = 5000;

/** Forma mínima de una columna detectada en el archivo — compatible con `LeadImportColumn` sin importarlo. */
export interface ImportColumnLike {
    id: string;
    index: number;
    header: string;
    normalizedHeader: string;
    sampleValues: string[];
}

export type ContactImportMapping = Partial<Record<ContactImportTargetField, string | null>>;

const normalizeCell = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    return String(value).trim();
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Puntúa qué tan bien encaja una columna con un campo destino, combinando
 * el texto de la cabecera con la FORMA de sus valores de muestra — mismo
 * principio que `importMapper.ts::scoreColumn`, pero con el catálogo propio
 * de marketing (email/nombre/apellido/empresa/etiquetas/notas) en vez de
 * los 14 campos de un lead.
 */
function scoreColumnForField(column: ImportColumnLike, field: ContactImportTargetField): number {
    const header = column.normalizedHeader;
    let score = 0;

    const headerKeywords: Record<ContactImportTargetField, string[]> = {
        email: ["correo", "email", "e mail", "mail"],
        firstName: ["nombre", "first name", "firstname", "nombres"],
        lastName: ["apellido", "last name", "lastname", "apellidos"],
        companyName: ["empresa", "compania", "company", "negocio", "organizacion"],
        tags: ["etiqueta", "tag", "etiquetas", "tags"],
        notes: ["nota", "notas", "note", "notes", "observacion", "comentario"],
    };
    if (headerKeywords[field].some((keyword) => header.includes(keyword))) score += 70;

    if (field === "email") {
        const emailLike = column.sampleValues.filter((v) => EMAIL_PATTERN.test(v)).length;
        if (column.sampleValues.length > 0) score += (emailLike / column.sampleValues.length) * 40;
    }
    // "nombre" también matchea "nombre de la empresa" — desempata dando
    // preferencia a companyName cuando el header lo menciona explícitamente.
    if (field === "firstName" && header.includes("empresa")) score -= 50;

    return score;
}

/** Auto-mapeo: para cada campo, la columna sin usar todavía con mejor puntuación por encima de un umbral. */
export function createDefaultContactImportMapping(columns: ImportColumnLike[]): ContactImportMapping {
    const mapping: ContactImportMapping = {};
    const used = new Set<string>();
    for (const target of CONTACT_IMPORT_TARGETS) {
        let best: { columnId: string; score: number } | null = null;
        for (const column of columns) {
            if (used.has(column.id)) continue;
            const score = scoreColumnForField(column, target.field);
            if (score > 0 && (!best || score > best.score)) best = { columnId: column.id, score };
        }
        const threshold = target.field === "email" ? 40 : 60;
        if (best && best.score >= threshold) {
            mapping[target.field] = best.columnId;
            used.add(best.columnId);
        } else {
            mapping[target.field] = null;
        }
    }
    return mapping;
}

export type ContactImportRowOutcome = "ok" | "invalid_email" | "missing_email" | "duplicate_in_file";

export interface ContactImportPreviewRow {
    /** Fila tal como la ve el usuario en su archivo (ya contando la cabecera). */
    rowNumber: number;
    email: string;
    firstName: string | null;
    lastName: string | null;
    companyName: string | null;
    tags: string[];
    notes: string | null;
    outcome: ContactImportRowOutcome;
}

export interface ContactImportPreview {
    rows: ContactImportPreviewRow[];
    validRows: ContactImportPreviewRow[];
    counts: Record<ContactImportRowOutcome, number>;
    exceedsMaxRows: boolean;
}

const splitTags = (raw: string): string[] =>
    raw.split(/[,;]/).map((t) => t.trim()).filter(Boolean);

/**
 * Aplica el mapeo sobre las filas de datos ya leídas del archivo y clasifica
 * cada una — se recalcula en caliente cada vez que el usuario cambia una
 * columna, igual que el wizard de leads.
 *
 * `headerRowIndex` es el índice (0-based) de la fila de cabecera dentro del
 * archivo completo — se necesita para que `rowNumber` sea el número de fila
 * REAL que la persona ve al abrir su Excel (`headerRowIndex + i + 2`, el
 * mismo cálculo que ya usa `importRowBuilders.ts`), no un contador interno
 * que no coincide con nada visible.
 */
export function buildContactImportPreview(
    dataRows: unknown[][],
    columns: ImportColumnLike[],
    mapping: ContactImportMapping,
    headerRowIndex: number,
): ContactImportPreview {
    const columnByIndex = (columnId: string | null | undefined): number | null => {
        if (!columnId) return null;
        const column = columns.find((c) => c.id === columnId);
        return column ? column.index : null;
    };
    const emailIdx = columnByIndex(mapping.email);
    const firstNameIdx = columnByIndex(mapping.firstName);
    const lastNameIdx = columnByIndex(mapping.lastName);
    const companyNameIdx = columnByIndex(mapping.companyName);
    const tagsIdx = columnByIndex(mapping.tags);
    const notesIdx = columnByIndex(mapping.notes);

    const seenEmails = new Set<string>();
    const rows: ContactImportPreviewRow[] = dataRows.map((row, i) => {
        const rowNumber = headerRowIndex + i + 2;
        const email = emailIdx !== null ? normalizeCell(row[emailIdx]).toLowerCase() : "";
        const firstName = firstNameIdx !== null ? normalizeCell(row[firstNameIdx]) || null : null;
        const lastName = lastNameIdx !== null ? normalizeCell(row[lastNameIdx]) || null : null;
        const companyName = companyNameIdx !== null ? normalizeCell(row[companyNameIdx]) || null : null;
        const tags = tagsIdx !== null ? splitTags(normalizeCell(row[tagsIdx])) : [];
        const notes = notesIdx !== null ? normalizeCell(row[notesIdx]) || null : null;

        let outcome: ContactImportRowOutcome = "ok";
        if (!email) outcome = "missing_email";
        else if (!EMAIL_PATTERN.test(email)) outcome = "invalid_email";
        else if (seenEmails.has(email)) outcome = "duplicate_in_file";
        else seenEmails.add(email);

        return { rowNumber, email, firstName, lastName, companyName, tags, notes, outcome };
    });

    const counts: Record<ContactImportRowOutcome, number> = { ok: 0, invalid_email: 0, missing_email: 0, duplicate_in_file: 0 };
    for (const row of rows) counts[row.outcome] += 1;

    return {
        rows,
        validRows: rows.filter((r) => r.outcome === "ok"),
        counts,
        exceedsMaxRows: rows.length > MAX_CONTACT_IMPORT_ROWS,
    };
}
