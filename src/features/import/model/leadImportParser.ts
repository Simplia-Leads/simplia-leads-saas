import * as XLSX from "xlsx";
import type { BulkMember } from "@/domain/lead/leadBulkRules";
import { chooseCsvEncoding, findHeaderRowIndex, getFileType } from "./importParser";
import { isBlankCell, normalizeCell, normalizeDateOnlyCell, normalizeText } from "./importNormalizers";
import { validateLeadImportRow } from "./leadImportValidation";
import {
    LEAD_IMPORT_MAX_ROWS,
    LEAD_IMPORT_TEMPLATE_COLUMNS,
    type LeadImportBulkParseResult,
    type LeadImportBulkRow,
    type LeadImportFormValues,
} from "../domain/leadImportTypes";

export class LeadImportFileError extends Error {}

const nonEmptyCount = (row: unknown[] = []) => row.filter((cell) => !isBlankCell(cell)).length;

/**
 * Lee la plantilla de «Importar leads». Los encabezados son los de la plantilla (coincidencia exacta, sin mayúsculas
 * ni tildes): no hay paso de mapeo de columnas, porque cada columna significa una sola cosa.
 */
export const readLeadImportFile = async (
    file: File,
    members: readonly BulkMember[],
    callingCode: string,
): Promise<LeadImportBulkParseResult> => {
    const fileType = getFileType(file.name);
    const buffer = await file.arrayBuffer();
    const encodingResult = fileType === "csv" ? chooseCsvEncoding(buffer) : undefined;
    const workbook = fileType === "csv"
        ? XLSX.read(encodingResult?.text || "", { type: "string", raw: true, cellDates: true })
        : XLSX.read(buffer, { type: "array", raw: true, cellDates: true });

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new LeadImportFileError("El archivo no tiene hojas legibles.");
    const allRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        defval: "",
        blankrows: false,
        raw: true,
    }) as unknown[][];
    if (allRows.length === 0) throw new LeadImportFileError("El archivo está vacío.");

    const headerRowIndex = findHeaderRowIndex(allRows);
    const headerRow = allRows[headerRowIndex] || [];
    const dataRows = allRows.slice(headerRowIndex + 1).filter((row) => nonEmptyCount(row) > 0);
    if (dataRows.length > LEAD_IMPORT_MAX_ROWS) {
        throw new LeadImportFileError(
            `El archivo trae ${dataRows.length} filas; el máximo por carga es ${LEAD_IMPORT_MAX_ROWS}. Divídelo en varios archivos.`,
        );
    }

    const headerIndexByNormalized = new Map<string, number>();
    headerRow.forEach((cell, index) => {
        const normalized = normalizeText(cell);
        if (normalized && !headerIndexByNormalized.has(normalized)) headerIndexByNormalized.set(normalized, index);
    });
    const columnIndexFor = (key: keyof LeadImportFormValues) => {
        const column = LEAD_IMPORT_TEMPLATE_COLUMNS.find((candidate) => candidate.key === key);
        return column ? headerIndexByNormalized.get(normalizeText(column.header)) : undefined;
    };

    const missingColumns = LEAD_IMPORT_TEMPLATE_COLUMNS
        .filter((column) => column.required && columnIndexFor(column.key) === undefined)
        .map((column) => column.header);
    if (missingColumns.length > 0) {
        throw new LeadImportFileError(
            `Faltan columnas obligatorias en el archivo: ${missingColumns.join(", ")}. Descarga la plantilla de nuevo si no estás seguro del encabezado exacto.`,
        );
    }
    if (columnIndexFor("telefono") === undefined && columnIndexFor("correo") === undefined) {
        throw new LeadImportFileError("El archivo necesita la columna Teléfono o la columna Correo: sin ellas no hay cómo reconocer a cada lead.");
    }

    const getCell = (row: unknown[], key: keyof LeadImportFormValues) => {
        const columnIndex = columnIndexFor(key);
        if (columnIndex === undefined) return "";
        return key === "ultima_interaccion" ? normalizeDateOnlyCell(row[columnIndex]) : normalizeCell(row[columnIndex]);
    };

    const rows: LeadImportBulkRow[] = dataRows.map((row, index) => {
        const values: LeadImportFormValues = {
            nombre: getCell(row, "nombre"),
            canal: getCell(row, "canal"),
            cedula: getCell(row, "cedula"),
            telefono: getCell(row, "telefono"),
            correo: getCell(row, "correo"),
            resumen: getCell(row, "resumen"),
            asesor: getCell(row, "asesor"),
            ultima_interaccion: getCell(row, "ultima_interaccion"),
        };
        return {
            // El número que la persona ve en Excel: índice + 1 de la fila de datos + la fila del encabezado.
            rowNumber: headerRowIndex + index + 2,
            values,
            errors: validateLeadImportRow(values, members, callingCode),
        };
    });

    return { fileName: file.name, totalRows: rows.length, rows };
};
