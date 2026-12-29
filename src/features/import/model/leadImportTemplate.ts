import * as xlsx from "xlsx";
import { applyPlainHeaderStyle } from "@/infrastructure/report/excelSheetStyles";
import { IMPORT_CHANNELS, type BulkMember } from "@/domain/lead/leadBulkRules";
import { memberGroupLabel } from "@/domain/team/memberGroups";
import {
    LEAD_IMPORT_MAX_FILE_SIZE_BYTES,
    LEAD_IMPORT_MAX_ROWS,
    LEAD_IMPORT_TEMPLATE_COLUMNS,
} from "../domain/leadImportTypes";

export const buildLeadImportInstructionsRows = (): unknown[][] => {
    const rows: unknown[][] = [
        ["Importar leads — instrucciones"],
        [],
        ["Para qué sirve: los leads que subas entran a «Leads por atender» del asesor que elijas, para darles seguimiento. No cuentan como ventas ni como citas."],
        [],
        ["Columna", "Obligatoria", "Formato / valores válidos"],
    ];
    LEAD_IMPORT_TEMPLATE_COLUMNS.forEach((column) => rows.push([column.header, column.required ? "Sí" : "No", column.hint]));
    rows.push([]);
    rows.push(["Valores válidos para \"Canal\":"]);
    IMPORT_CHANNELS.forEach((channel) => rows.push([channel.label]));
    rows.push([]);
    rows.push(["Cómo se reconoce a un lead que ya existe"]);
    rows.push(["Primero por teléfono y, si no coincide, por correo. Si ya existe, no se duplica: pasa a Leads por atender del asesor elegido (salvo que ya tenga asesor, esté en Citas Agendadas o ya se haya cerrado)."]);
    rows.push(["Volver a subir el mismo archivo no duplica los leads."]);
    rows.push([]);
    rows.push(["Límites de esta carga"]);
    rows.push([`Máximo ${LEAD_IMPORT_MAX_ROWS} filas por archivo.`]);
    rows.push([`Máximo ${Math.round(LEAD_IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB por archivo.`]);
    rows.push(["Una fila sin teléfono ni correo, o con un dato obligatorio vacío, no se carga; el resto del archivo sigue adelante."]);
    rows.push(["El asesor debe ser una persona de la hoja Equipo. Quien no esté ahí se invita primero al equipo."]);
    rows.push(["Si quien sube el archivo es asesor, los leads no entran al momento: quedan en Aprobaciones hasta que un administrador los apruebe."]);
    return rows;
};

/** La hoja con las personas del equipo: lo que se puede escribir en «Asesor». */
export const buildLeadImportTeamRows = (members: readonly BulkMember[]): unknown[][] => [
    ["Personas del equipo (escribe el grupo, el nombre o el correo en la columna Asesor)"],
    [],
    ["Nombre", "Correo", "Como lo muestra la aplicación"],
    ...members.map((member) => [
        member.displayName ?? "",
        member.email ?? "",
        memberGroupLabel({ displayName: member.displayName, email: member.email, groupName: member.groupName ?? null }) ?? "",
    ]),
];

export const downloadLeadImportTemplate = (members: readonly BulkMember[] = []) => {
    const workbook = xlsx.utils.book_new();

    const exampleAdvisor = members[0]?.email || members[0]?.displayName || "";
    const headerRow = LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => column.header);
    const exampleRow = LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => (column.key === "asesor" && exampleAdvisor ? exampleAdvisor : column.example));
    const dataSheet = xlsx.utils.aoa_to_sheet([headerRow, exampleRow]);
    applyPlainHeaderStyle(dataSheet);
    dataSheet["!cols"] = LEAD_IMPORT_TEMPLATE_COLUMNS.map(() => ({ wch: 22 }));
    xlsx.utils.book_append_sheet(workbook, dataSheet, "Leads");

    const instructionsSheet = xlsx.utils.aoa_to_sheet(buildLeadImportInstructionsRows());
    instructionsSheet["!cols"] = [{ wch: 32 }, { wch: 14 }, { wch: 70 }];
    xlsx.utils.book_append_sheet(workbook, instructionsSheet, "Instrucciones");

    // SheetJS (edición comunitaria) no escribe listas desplegables dentro de la celda: el equipo y los canales van en
    // hojas aparte y la validación ocurre al subir el archivo, fila por fila.
    const teamSheet = xlsx.utils.aoa_to_sheet(buildLeadImportTeamRows(members));
    teamSheet["!cols"] = [{ wch: 28 }, { wch: 32 }, { wch: 50 }];
    xlsx.utils.book_append_sheet(workbook, teamSheet, "Equipo");

    xlsx.writeFile(workbook, "plantilla_importar_leads.xlsx");
};
