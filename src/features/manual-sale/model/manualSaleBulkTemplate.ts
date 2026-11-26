import * as xlsx from "xlsx";
import { applyPlainHeaderStyle } from "@/infrastructure/report/excelSheetStyles";
import { META_CAPI_SALE_ORIGIN_OPTIONS } from "@/domain/meta/metaCapiConfig";
import {
    MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES,
    MANUAL_SALE_BULK_MAX_ROWS,
    MANUAL_SALE_TEMPLATE_COLUMNS,
} from "../domain/manualSaleBulkTypes";

const buildInstructionsRows = (): unknown[][] => {
    const rows: unknown[][] = [
        ["Carga masiva de ventas manuales — instrucciones"],
        [],
        ["Columna", "Obligatoria", "Formato / valores válidos"],
    ];

    MANUAL_SALE_TEMPLATE_COLUMNS.forEach((column) => {
        rows.push([column.header, column.required ? "Sí" : "No", column.hint]);
    });

    rows.push([]);
    rows.push(["Valores válidos para \"Dónde se concretó la venta\":"]);
    META_CAPI_SALE_ORIGIN_OPTIONS.forEach((option) => {
        rows.push([option.value, option.label, option.hint]);
    });

    rows.push([]);
    rows.push(["Límites de esta carga"]);
    rows.push([`Máximo ${MANUAL_SALE_BULK_MAX_ROWS} filas por archivo.`]);
    rows.push([`Máximo ${Math.round(MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB por archivo.`]);
    rows.push(["Una fila con un dato obligatorio vacío o inválido no se carga; el resto del archivo sigue adelante."]);
    rows.push(["Volver a subir el mismo archivo no duplica las filas ya guardadas."]);
    rows.push(["El envío a Meta CAPI de estas ventas se procesa automáticamente, en los siguientes minutos (no es inmediato como en el registro de una sola venta)."]);

    return rows;
};

export const downloadManualSaleBulkTemplate = () => {
    const workbook = xlsx.utils.book_new();

    const headerRow = MANUAL_SALE_TEMPLATE_COLUMNS.map((column) => column.header);
    const exampleRow = MANUAL_SALE_TEMPLATE_COLUMNS.map((column) => column.example);
    const dataSheet = xlsx.utils.aoa_to_sheet([headerRow, exampleRow]);
    applyPlainHeaderStyle(dataSheet);
    dataSheet["!cols"] = MANUAL_SALE_TEMPLATE_COLUMNS.map(() => ({ wch: 22 }));
    xlsx.utils.book_append_sheet(workbook, dataSheet, "Ventas");

    const instructionsSheet = xlsx.utils.aoa_to_sheet(buildInstructionsRows());
    instructionsSheet["!cols"] = [{ wch: 32 }, { wch: 14 }, { wch: 60 }];
    xlsx.utils.book_append_sheet(workbook, instructionsSheet, "Instrucciones");

    xlsx.writeFile(workbook, "plantilla_ventas_manuales.xlsx");
};
