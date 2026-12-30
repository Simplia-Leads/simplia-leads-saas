import * as xlsx from "xlsx";
import { IMPORT_CHANNELS } from "@/domain/lead/leadBulkRules";
import {
    LEAD_IMPORT_EXAMPLE_PREFIX,
    LEAD_IMPORT_MAX_FILE_SIZE_BYTES,
    LEAD_IMPORT_MAX_ROWS,
    LEAD_IMPORT_TEMPLATE_COLUMNS,
} from "../domain/leadImportTypes";

/**
 * La plantilla de la carga masiva de «Importar leads» (pedido del dueño, 2026-12-29: «que cualquier persona, incluso un
 * niño, pueda entender qué tiene que llenar»):
 *   - «Leads»: una línea que dice qué hacer, los títulos y una fila de EJEMPLO que no se importa (el lector la salta);
 *   - «Cómo llenarla»: los pasos, y por cada columna qué escribir, si es obligatoria, un ejemplo y el error que evita.
 * Sin «Asesor» ni hoja de equipo: a quién van los leads se elige en la pantalla antes de subir el archivo.
 */

export const LEAD_IMPORT_SHEET_NOTE =
    "Llena un lead por fila, debajo del EJEMPLO. La fila de EJEMPLO no se importa: puedes dejarla. Cómo llenar cada columna: hoja «Cómo llenarla».";

/** La hoja «Leads»: la línea de qué hacer, los títulos y la fila de ejemplo. */
export const buildLeadImportDataRows = (): unknown[][] => [
    [LEAD_IMPORT_SHEET_NOTE],
    LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => column.header),
    LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => (column.key === "nombre" ? `${LEAD_IMPORT_EXAMPLE_PREFIX} ${column.example}` : column.example)),
];

/** La hoja «Cómo llenarla». */
export const buildLeadImportInstructionsRows = (): unknown[][] => {
    const rows: unknown[][] = [
        ["Importar leads: cómo llenar esta plantilla"],
        [],
        ["Para qué sirve: cada lead que subas entra a «Leads por atender» del asesor que le toque, para darle seguimiento. No cuenta como venta ni como cita."],
        [],
        ["Paso a paso"],
        ["1. A quién van los leads ya lo elegiste en la pantalla (un asesor, repartir entre el equipo o por producto). Aquí NO se escribe el asesor."],
        ["2. Escribe un lead por fila en la hoja «Leads», debajo de la fila de EJEMPLO."],
        ["3. No cambies ni borres la fila de títulos (Nombre, Canal, Teléfono…)."],
        ["4. La fila de EJEMPLO no se importa: puedes dejarla tal cual."],
        ["5. Guarda el archivo y súbelo en la pantalla. Una fila con un error no se carga y la pantalla te dice por qué; las demás siguen adelante."],
        [],
        ["Columna", "¿Obligatoria?", "Qué escribir", "Ejemplo", "Evita"],
    ];
    LEAD_IMPORT_TEMPLATE_COLUMNS.forEach((column) => rows.push([column.header, column.requirement, column.hint, column.example, column.avoid]));
    rows.push([]);
    rows.push(["Canales válidos (escríbelos tal cual)"]);
    IMPORT_CHANNELS.forEach((channel) => rows.push([channel.label]));
    rows.push([]);
    rows.push(["Si el lead ya existe"]);
    rows.push(["Se reconoce por teléfono y, si no coincide, por correo: no se duplica. Si ya tiene asesor, se queda con el suyo; si ya tiene una cita agendada o una venta, no se mueve."]);
    rows.push(["Volver a subir el mismo archivo no duplica los leads."]);
    rows.push([]);
    rows.push(["Límites"]);
    rows.push([`Máximo ${LEAD_IMPORT_MAX_ROWS} filas y ${Math.round(LEAD_IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB por archivo.`]);
    return rows;
};

export const downloadLeadImportTemplate = () => {
    const workbook = xlsx.utils.book_new();

    const dataSheet = xlsx.utils.aoa_to_sheet(buildLeadImportDataRows());
    // La línea de qué hacer ocupa todo el ancho de la tabla. (SheetJS CE no escribe estilos: no se intenta poner negritas.)
    dataSheet["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: LEAD_IMPORT_TEMPLATE_COLUMNS.length - 1 } }];
    dataSheet["!cols"] = LEAD_IMPORT_TEMPLATE_COLUMNS.map((column) => ({ wch: column.key === "resumen" ? 48 : 24 }));
    xlsx.utils.book_append_sheet(workbook, dataSheet, "Leads");

    const instructionsSheet = xlsx.utils.aoa_to_sheet(buildLeadImportInstructionsRows());
    instructionsSheet["!cols"] = [{ wch: 26 }, { wch: 30 }, { wch: 70 }, { wch: 30 }, { wch: 60 }];
    xlsx.utils.book_append_sheet(workbook, instructionsSheet, "Cómo llenarla");

    xlsx.writeFile(workbook, "plantilla_importar_leads.xlsx");
};
