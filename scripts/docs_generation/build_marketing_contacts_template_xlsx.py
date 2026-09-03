"""Build the marketing bulk-contacts import template.

Output: public/plantillas/Plantilla_Contactos_Marketing_SimpliaLeads.xlsx

Mismo patrón que build_catalog_template_xlsx.py (mismo directorio): una hoja,
cabecera en la fila 1 sin título decorativo, CERO filas de ejemplo (todo lo
que tenga datos se sube tal cual — un ejemplo olvidado se importaría como un
contacto real), instrucciones en comentarios de celda (nunca en una celda de
datos, ni en una segunda hoja: ContactImportDialog.tsx lee solo la primera
hoja y la primera fila de cada columna como cabecera).

Consumidor: ContactsPanel.tsx -> ContactImportDialog.tsx, botón "Descargar
la plantilla de Excel" en el primer paso del asistente de importación
(docs/campaigns/MARKETING_INTERNO_SIMPLIALEADS.md §7.2). Se sirve desde
public/ para que la URL de descarga sea estable — el nombre no lleva versión
a propósito, igual que la plantilla de catálogo.

Las columnas reflejan exactamente el catálogo de
src/domain/marketing/contactImport.ts (CONTACT_IMPORT_TARGETS) y el mapeo
automático de esa misma pieza detecta estas cabeceras por texto — cambiar un
nombre de columna aquí sin revisar `scoreColumnForField` puede hacer que el
asistente ya no la reconozca sola (seguiría funcionando por mapeo manual,
pero perdería la comodidad de la detección automática).

Paleta Brand V2 (docs/brand/BRAND_UI_V2.md). Ejecutar con:
    python scripts/docs_generation/build_marketing_contacts_template_xlsx.py
"""

from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "plantillas" / "Plantilla_Contactos_Marketing_SimpliaLeads.xlsx"

VERSION = "v1.0"
DATA_ROWS = 500

# Brand V2
NAVY = "071D4F"
VIOLET_TINT = "5B3AA8"
BORDER = "DFDDED"
INK = "0F172A"

HEADER_FILL = PatternFill("solid", fgColor=NAVY)
REQUIRED_FILL = PatternFill("solid", fgColor=VIOLET_TINT)
HEADER_FONT = Font(name="Aptos", size=11, bold=True, color="FFFFFF")
BODY_FONT = Font(name="Aptos", size=10, color=INK)

THIN = Side(style="thin", color=BORDER)
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(vertical="top", wrap_text=True)
CENTER = Alignment(vertical="center", horizontal="center", wrap_text=True)

# (cabecera, ancho, obligatoria, comentario, título del prompt, mensaje corto)
COLUMNS = [
    (
        "Correo",
        30,
        True,
        "OBLIGATORIO.\n\n"
        "El unico dato que de verdad hace falta. Si vuelves a subir un correo "
        "que ya existe, se ACTUALIZA con los demas datos de esta fila en vez "
        "de crear un contacto repetido.\n\n"
        "Ejemplo:\n"
        "  ana@empresa.com",
        "Correo  (OBLIGATORIO)",
        "El unico dato obligatorio. Reimportar el mismo correo actualiza, no duplica.",
    ),
    (
        "Nombre",
        18,
        False,
        "Opcional.\n\n"
        "Se usa para personalizar el correo: escribiendo {{firstName}} en la "
        "plantilla, cada contacto ve su propio nombre.",
        "Nombre  (opcional)",
        "Se usa para personalizar el correo con {{firstName}}.",
    ),
    (
        "Apellido",
        18,
        False,
        "Opcional. Se usa con {{lastName}} en la plantilla del correo.",
        "Apellido  (opcional)",
        "Se usa para personalizar el correo con {{lastName}}.",
    ),
    (
        "Empresa",
        26,
        False,
        "Opcional. Se usa con {{companyName}} en la plantilla del correo.",
        "Empresa  (opcional)",
        "Se usa para personalizar el correo con {{companyName}}.",
    ),
    (
        "Etiquetas",
        26,
        False,
        "Opcional.\n\n"
        "Varias etiquetas en la MISMA celda, separadas por coma o punto y "
        "coma. Sirven para armar un segmento (por ejemplo, mandar solo a los "
        "contactos etiquetados 'evento_2026').\n\n"
        "Ejemplo:\n"
        "  cliente_activo, evento_2026",
        "Etiquetas  (opcional)",
        "Varias en la misma celda, separadas por coma. Sirven para armar segmentos.",
    ),
    (
        "Notas",
        40,
        False,
        "Opcional. Texto libre interno — el contacto NUNCA lo ve, es solo "
        "para quien administra la lista.",
        "Notas  (opcional, interno)",
        "Texto libre interno. El contacto nunca lo ve.",
    ),
]


def build_sheet(wb: Workbook) -> None:
    ws = wb.create_sheet("Contactos")
    ws.sheet_view.showGridLines = False

    for index, (label, width, required, help_text, _title, _prompt) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=1, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = REQUIRED_FILL if required else HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
        comment = Comment(help_text, "SimpliaLeads")
        comment.width = 320
        comment.height = 180
        cell.comment = comment
        ws.column_dimensions[get_column_letter(index)].width = width

    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "A2"

    for row in range(2, 2 + DATA_ROWS):
        for column in range(1, len(COLUMNS) + 1):
            cell = ws.cell(row=row, column=column)
            cell.border = BOX
            cell.font = BODY_FONT
            cell.alignment = WRAP

    last = 1 + DATA_ROWS
    for index, (_label, _width, _required, _help, title, prompt) in enumerate(COLUMNS, start=1):
        validation = DataValidation(type=None, allow_blank=True)
        validation.showInputMessage = True
        validation.promptTitle = title
        validation.prompt = prompt
        ws.add_data_validation(validation)
        column = get_column_letter(index)
        validation.add(f"{column}2:{column}{last}")

    ws["A2"].comment = Comment(
        "Escribe aqui tu primer contacto, uno por fila.\n\n"
        "Al hacer clic en cualquier celda te aparece que va en esa columna. "
        "Si pasas el mouse por el titulo de la columna ves la explicacion "
        "completa.\n\n"
        "Solo el Correo es obligatorio. Cuando termines: guarda el archivo y "
        "subelo en Marketing -> Bases -> Importar.\n\n"
        "No agregues hojas ni filas encima de los titulos, ni dejes filas de "
        "ejemplo: todo lo que tenga datos se importa tal cual.\n\n"
        f"Plantilla {VERSION} - SimpliaLeads",
        "SimpliaLeads",
    )
    ws["A2"].comment.width = 340
    ws["A2"].comment.height = 220


def main() -> None:
    wb = Workbook()
    wb.remove(wb.active)
    build_sheet(wb)
    wb.properties.title = "Plantilla de contactos - SimpliaLeads Marketing"
    wb.properties.creator = "Simplia"
    wb.properties.description = (
        "Contactos para importar en Marketing -> Bases -> Importar. "
        f"Plantilla {VERSION}."
    )
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUTPUT)
    print(f"Generated {OUTPUT}")


if __name__ == "__main__":
    main()
