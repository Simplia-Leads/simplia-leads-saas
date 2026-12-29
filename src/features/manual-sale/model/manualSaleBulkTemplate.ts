import * as xlsx from "xlsx";
import { applyPlainHeaderStyle } from "@/infrastructure/report/excelSheetStyles";
import { META_CAPI_SALE_ORIGIN_OPTIONS } from "@/domain/meta/metaCapiConfig";
import { memberGroupLabel } from "@/domain/team/memberGroups";
import type { BulkMember } from "@/domain/lead/leadBulkRules";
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
    rows.push(["El responsable es obligatorio y debe ser una persona de la hoja Equipo (nombre o correo). Quien no esté ahí se invita primero al equipo."]);
    rows.push(["Una fila con un dato obligatorio vacío o inválido no se carga; el resto del archivo sigue adelante."]);
    rows.push(["Si quien sube el archivo es asesor, las ventas no se guardan al momento: quedan en Aprobaciones hasta que un administrador las apruebe."]);
    rows.push(["Volver a subir el mismo archivo no duplica las filas ya guardadas."]);
    rows.push(["El envío a Meta CAPI de estas ventas se procesa automáticamente, en los siguientes minutos (no es inmediato como en el registro de una sola venta)."]);

    return rows;
};

/** La hoja con las personas del equipo: lo que se puede escribir en «Responsable». */
export const buildTeamSheetRows = (members: readonly BulkMember[]): unknown[][] => [
    ["Personas del equipo (escribe el grupo, el nombre o el correo en la columna Responsable)"],
    [],
    ["Nombre", "Correo", "Como lo muestra la aplicación"],
    ...members.map((member) => [
        member.displayName ?? "",
        member.email ?? "",
        memberGroupLabel({ displayName: member.displayName, email: member.email, groupName: member.groupName ?? null }) ?? "",
    ]),
];

export const downloadManualSaleBulkTemplate = (members: readonly BulkMember[] = []) => {
    const workbook = xlsx.utils.book_new();

    const headerRow = MANUAL_SALE_TEMPLATE_COLUMNS.map((column) => column.header);
    const exampleResponsible = members[0]?.email || members[0]?.displayName || "";
    const exampleRow = MANUAL_SALE_TEMPLATE_COLUMNS.map((column) => (column.key === "responsable" && exampleResponsible ? exampleResponsible : column.example));
    const dataSheet = xlsx.utils.aoa_to_sheet([headerRow, exampleRow]);
    applyPlainHeaderStyle(dataSheet);
    dataSheet["!cols"] = MANUAL_SALE_TEMPLATE_COLUMNS.map(() => ({ wch: 22 }));
    xlsx.utils.book_append_sheet(workbook, dataSheet, "Ventas");

    const instructionsSheet = xlsx.utils.aoa_to_sheet(buildInstructionsRows());
    instructionsSheet["!cols"] = [{ wch: 32 }, { wch: 14 }, { wch: 60 }];
    xlsx.utils.book_append_sheet(workbook, instructionsSheet, "Instrucciones");

    // SheetJS (edición comunitaria) no escribe listas desplegables dentro de la celda: el equipo va en su propia hoja
    // y la validación ocurre al subir el archivo, fila por fila.
    const teamSheet = xlsx.utils.aoa_to_sheet(buildTeamSheetRows(members));
    teamSheet["!cols"] = [{ wch: 28 }, { wch: 32 }, { wch: 50 }];
    xlsx.utils.book_append_sheet(workbook, teamSheet, "Equipo");

    xlsx.writeFile(workbook, "plantilla_ventas_manuales.xlsx");
};
