import * as XLSX from "xlsx";
import { chooseCsvEncoding, findHeaderRowIndex, getFileType } from "@/features/import/model/importParser";
import { isBlankCell, normalizeCell, normalizeText } from "@/features/import/model/importNormalizers";
import { validateManualSaleRow } from "./manualSaleValidation";
import {
    MANUAL_SALE_BULK_MAX_ROWS,
    MANUAL_SALE_TEMPLATE_COLUMNS,
    type ManualSaleBulkParseResult,
    type ManualSaleBulkRow,
} from "../domain/manualSaleBulkTypes";
import type { ManualSaleFormValues } from "../domain/manualSaleTypes";

const nonEmptyCount = (row: unknown[] = []) => row.filter((cell) => !isBlankCell(cell)).length;

// Una celda de fecha puede llegar como texto ("2026-11-20") o, si Excel la formateó como fecha,
// como un objeto Date (en zona local). normalizeCell(Date) usa toISOString(), que trae hora y
// "Z" — la RPC espera solo AAAA-MM-DD, así que la fecha se extrae aparte, antes de normalizar.
const normalizeDateCell = (value: unknown) => {
    if (value instanceof Date) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, "0");
        const day = String(value.getDate()).padStart(2, "0");
        return `${year}-${month}-${day}`;
    }
    return normalizeCell(value);
};

export class ManualSaleBulkFileError extends Error {}

export const readManualSaleBulkFile = async (file: File): Promise<ManualSaleBulkParseResult> => {
    const fileType = getFileType(file.name);
    const buffer = await file.arrayBuffer();
    const encodingResult = fileType === "csv" ? chooseCsvEncoding(buffer) : undefined;
    const workbook = fileType === "csv"
        ? XLSX.read(encodingResult?.text || "", { type: "string", raw: true, cellDates: true })
        : XLSX.read(buffer, { type: "array", raw: true, cellDates: true });

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new ManualSaleBulkFileError("El archivo no tiene hojas legibles.");

    const worksheet = workbook.Sheets[sheetName];
    const allRows = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: "",
        blankrows: false,
        raw: true,
    }) as unknown[][];

    if (allRows.length === 0) throw new ManualSaleBulkFileError("El archivo está vacío.");

    const headerRowIndex = findHeaderRowIndex(allRows);
    const headerRow = allRows[headerRowIndex] || [];
    const dataRows = allRows.slice(headerRowIndex + 1).filter((row) => nonEmptyCount(row) > 0);

    if (dataRows.length > MANUAL_SALE_BULK_MAX_ROWS) {
        throw new ManualSaleBulkFileError(
            `El archivo trae ${dataRows.length} filas; el máximo por carga es ${MANUAL_SALE_BULK_MAX_ROWS}. Divídelo en varios archivos.`,
        );
    }

    // Coincidencia exacta de encabezado (normalizado): la plantilla la generamos nosotros, así que
    // no hace falta un paso de mapeo manual de columnas como en la importación de leads.
    const headerIndexByNormalized = new Map<string, number>();
    headerRow.forEach((cell, index) => {
        const normalized = normalizeText(cell);
        if (normalized && !headerIndexByNormalized.has(normalized)) {
            headerIndexByNormalized.set(normalized, index);
        }
    });

    const columnIndexFor = (key: keyof ManualSaleFormValues) => {
        const column = MANUAL_SALE_TEMPLATE_COLUMNS.find((candidate) => candidate.key === key);
        if (!column) return undefined;
        return headerIndexByNormalized.get(normalizeText(column.header));
    };

    const missingColumns = MANUAL_SALE_TEMPLATE_COLUMNS
        .filter((column) => column.required)
        .filter((column) => columnIndexFor(column.key) === undefined)
        .map((column) => column.header);

    if (missingColumns.length > 0) {
        throw new ManualSaleBulkFileError(
            `Faltan columnas obligatorias en el archivo: ${missingColumns.join(", ")}. Descarga la plantilla de nuevo si no estás seguro del encabezado exacto.`,
        );
    }

    const getCell = (row: unknown[], key: keyof ManualSaleFormValues) => {
        const columnIndex = columnIndexFor(key);
        if (columnIndex === undefined) return "";
        return key === "fecha_monto_operacion" ? normalizeDateCell(row[columnIndex]) : normalizeCell(row[columnIndex]);
    };

    const rows: ManualSaleBulkRow[] = dataRows.map((row, index) => {
        const values: ManualSaleFormValues = {
            nombre_completo: getCell(row, "nombre_completo"),
            cedula: getCell(row, "cedula"),
            celular: getCell(row, "celular"),
            fecha_monto_operacion: getCell(row, "fecha_monto_operacion"),
            monto_operacion: getCell(row, "monto_operacion"),
            agencia: getCell(row, "agencia"),
            responsable: getCell(row, "responsable"),
            sale_origin: getCell(row, "sale_origin") as ManualSaleFormValues["sale_origin"],
        };

        return {
            // +2: +1 para pasar de índice 0 a número de fila, +1 más por la fila de encabezado
            // que ya se descontó — así el número coincide con lo que el usuario ve en Excel.
            rowNumber: headerRowIndex + index + 2,
            values,
            errors: validateManualSaleRow(values),
        };
    });

    return {
        fileName: file.name,
        totalRows: rows.length,
        missingColumns: [],
        rows,
    };
};
