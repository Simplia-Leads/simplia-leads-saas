"""Build the customer-facing catalog template.

Output: public/plantillas/Plantilla_Catalogo_SimpliaLeads.xlsx

Scope is deliberately narrow: this workbook is ONE thing, the catalog the
business uploads in the "Productos y servicios" step of the initial
configuration. It is not a general onboarding form — sedes, preguntas filtro and
datos internos are collected in the kit document, because they are typed into
other steps of the wizard and would have no meaning inside a file uploaded here.

Two consumers, one file:
  - The app serves it from public/ so the catalog editor can offer
    "Descargar plantilla" (that is why it lives here and not under docs/, and why
    the file name carries no version: the download URL must stay stable).
  - Implementación attaches the same file to the T-7 email with the kit.

Columns mirror CatalogItem (src/domain/bre/catalog.ts) one to one, and the
limits printed in the sheets are CATALOG_DEFAULT_LIMITS. Those defaults can be
overridden per deployment through billing_settings.bre_catalog_limits, so
re-check them before shipping the workbook to a new customer.

Palette is Brand V2 (docs/brand/BRAND_UI_V2.md). Run with:
    python scripts/docs_generation/build_catalog_template_xlsx.py
"""

from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "plantillas" / "Plantilla_Catalogo_SimpliaLeads.xlsx"

VERSION = "v1.0 · agosto 2026"

# Brand V2
NAVY = "071D4F"
LIGHT_VIOLET = "EFE9FE"
SURFACE = "F5F5F8"
BORDER = "DFDDED"
MUTED = "5F6F8C"
INK = "0F172A"

HEADER_FILL = PatternFill("solid", fgColor=NAVY)
SECTION_FILL = PatternFill("solid", fgColor=LIGHT_VIOLET)
EXAMPLE_FILL = PatternFill("solid", fgColor=SURFACE)
HEADER_FONT = Font(name="Aptos", size=10, bold=True, color="FFFFFF")
TITLE_FONT = Font(name="Aptos Display", size=16, bold=True, color=NAVY)
SUBTITLE_FONT = Font(name="Aptos", size=10, color=MUTED)
SECTION_FONT = Font(name="Aptos", size=11, bold=True, color=NAVY)
BODY_FONT = Font(name="Aptos", size=10, color=INK)
BOLD_BODY_FONT = Font(name="Aptos", size=10, bold=True, color=INK)
EXAMPLE_FONT = Font(name="Aptos", size=10, italic=True, color=MUTED)

THIN = Side(style="thin", color=BORDER)
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

WRAP = Alignment(vertical="top", wrap_text=True)
TOP = Alignment(vertical="top")
CENTER = Alignment(vertical="center", horizontal="center", wrap_text=True)

CURRENCIES = "USD,EUR,COP,MXN,PEN,CLP,ARS,BRL"


def add_list_validation(ws, options: str, ranges: list[str]) -> None:
    validation = DataValidation(type="list", formula1=f'"{options}"', allow_blank=True)
    validation.error = "Elige un valor de la lista."
    validation.errorTitle = "Valor no permitido"
    ws.add_data_validation(validation)
    for cell_range in ranges:
        validation.add(cell_range)


def sheet_instructions(wb: Workbook) -> None:
    ws = wb.create_sheet("Instrucciones")
    ws.sheet_view.showGridLines = False
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 30
    ws.column_dimensions["C"].width = 92

    ws["B1"] = "Plantilla de productos y servicios — SimpliaLeads"
    ws["B1"].font = TITLE_FONT
    ws["B2"] = (
        f"{VERSION}   ·   Este archivo se sube en el paso «Productos y servicios» de tu configuración "
        "inicial, en la sección «Documentos»."
    )
    ws["B2"].font = SUBTITLE_FONT
    ws["B2"].alignment = WRAP
    ws.row_dimensions[2].height = 28

    row = 4
    ws.cell(row=row, column=2, value="Para qué sirve").font = SECTION_FONT
    row += 1
    intro = ws.cell(
        row=row,
        column=3,
        value=(
            "Aquí escribes lo que vendes. Tu asistente lo usa en dos capas distintas: el NOMBRE, la "
            "CATEGORÍA y el PRECIO los tiene siempre presentes, así que sabe todo el tiempo qué ofreces; "
            "el DETALLE lo consulta cuando la conversación lo pide, para responder con datos exactos."
        ),
    )
    intro.font = BODY_FONT
    intro.alignment = WRAP
    ws.row_dimensions[row].height = 46
    row += 2

    ws.cell(row=row, column=2, value="Cómo se usa").font = SECTION_FONT
    row += 1
    steps = [
        "Llena la hoja «Productos y servicios». Una fila por producto o servicio.",
        "Borra las filas de ejemplo (están en gris y cursiva).",
        "Guarda el archivo y súbelo en el paso «Productos y servicios» de tu configuración inicial, "
        "en la sección «Documentos».",
        "Si tienes 60 productos o menos, además conviene cargarlos como fichas dentro de la "
        "plataforma: es lo que hace que tu asistente los tenga siempre presentes.",
        "Si tienes más de 60, carga como fichas los 60 más vendidos y deja el resto en este archivo. "
        "Nada se pierde: tu asistente igual los consulta desde el documento.",
    ]
    for index, step in enumerate(steps, start=1):
        cell = ws.cell(row=row, column=3, value=f"{index}.  {step}")
        cell.font = BODY_FONT
        cell.alignment = WRAP
        ws.row_dimensions[row].height = 30
        row += 1

    row += 1
    ws.cell(row=row, column=2, value="Qué significa cada columna").font = SECTION_FONT
    row += 1
    header_row = row
    for index, label in enumerate(["Columna", "Qué escribir"], start=2):
        cell = ws.cell(row=header_row, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
    row += 1
    columns = [
        ("Nombre *", "Obligatorio. Como lo dice tu cliente, no el código de tu sistema interno. "
                     "Entre 2 y 120 caracteres. No repitas el mismo nombre dentro del mismo tipo."),
        ("Tipo *", "Obligatorio. Producto o Servicio."),
        ("Categoría", "Agrupa tu oferta: Créditos, Ortodoncia, Departamentos. Ayuda a que el asistente "
                      "entienda de qué familia hablas."),
        ("Moneda", "Obligatoria si pones precio. USD, EUR, COP, MXN, PEN, CLP, ARS o BRL."),
        ("Precio desde", "Solo el número, sin símbolo de moneda ni separadores de miles."),
        ("Precio hasta", "Solo si manejas un rango. No puede ser menor que «Precio desde»."),
        ("Nota de precio", "Máximo 40 caracteres: «desde», «por sesión», «+ IVA», «según caso»."),
        ("Detalle", "Hasta 2.000 caracteres. Requisitos, condiciones, qué incluye y qué NO incluye. "
                    "Aquí sí conviene extenderse: es lo que tu asistente consulta para responder bien."),
    ]
    for label, description in columns:
        name_cell = ws.cell(row=row, column=2, value=label)
        name_cell.font = BOLD_BODY_FONT
        name_cell.alignment = TOP
        name_cell.border = BOX
        name_cell.fill = SECTION_FILL
        detail_cell = ws.cell(row=row, column=3, value=description)
        detail_cell.font = BODY_FONT
        detail_cell.alignment = WRAP
        detail_cell.border = BOX
        ws.row_dimensions[row].height = 34
        row += 1

    row += 1
    ws.cell(row=row, column=2, value="Límites y formatos aceptados").font = SECTION_FONT
    row += 1
    limits = [
        "Fichas dentro de la plataforma: hasta 60.",
        "Documentos: hasta 20 archivos, 20 MB por archivo y 50 MB en total.",
        "Formatos aceptados: XLSX, PDF, DOCX, CSV, TXT y MD. No se aceptan imágenes ni PPTX.",
        "En prueba gratuita el límite baja a 5 archivos y 10 MB en total.",
        "Un PDF escaneado NO sirve: el texto tiene que poder seleccionarse con el mouse. "
        "Si tu catálogo es una foto, envíalo en Word o en Excel.",
        "Si tu plan tiene otros límites, la propia pantalla te los muestra al subir el archivo.",
    ]
    for limit in limits:
        cell = ws.cell(row=row, column=3, value="•  " + limit)
        cell.font = BODY_FONT
        cell.alignment = WRAP
        ws.row_dimensions[row].height = 26
        row += 1

    row += 1
    ws.cell(row=row, column=2, value="Qué NO va en este archivo").font = SECTION_FONT
    row += 1
    excluded = ws.cell(
        row=row,
        column=3,
        value=(
            "Solo productos y servicios. Tus sedes, tus preguntas filtro, tu ticket promedio y tus "
            "credenciales NO se cargan aquí: se escriben en otros pasos de la configuración y están en "
            "el «Kit de datos previos» que te enviamos con esta plantilla. Y nunca escribas contraseñas "
            "ni claves de API en un archivo: esas se pegan directamente en la plataforma."
        ),
    )
    excluded.font = BODY_FONT
    excluded.alignment = WRAP
    ws.row_dimensions[row].height = 48


def sheet_catalog(wb: Workbook) -> None:
    ws = wb.create_sheet("Productos y servicios")
    ws.sheet_view.showGridLines = False

    ws.cell(row=1, column=1, value="Productos y servicios").font = TITLE_FONT
    ws.cell(
        row=2,
        column=1,
        value=(
            "Una fila por producto o servicio. Solo «Nombre» y «Tipo» son obligatorios; el resto mejora "
            "las respuestas de tu asistente. Borra las filas de ejemplo en gris."
        ),
    ).font = SUBTITLE_FONT
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=8)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=8)
    ws.cell(row=2, column=1).alignment = WRAP
    ws.row_dimensions[1].height = 24
    ws.row_dimensions[2].height = 28

    headers = [
        "Nombre *",
        "Tipo *",
        "Categoría",
        "Moneda",
        "Precio desde",
        "Precio hasta",
        "Nota de precio",
        "Detalle (requisitos, condiciones, qué incluye)",
    ]
    widths = [34, 12, 20, 10, 14, 14, 20, 78]
    row = 4
    for index, (label, width) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=row, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.row_dimensions[row].height = 30
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    row += 1

    examples = [
        [
            "Ortodoncia invisible",
            "Servicio",
            "Ortodoncia",
            "USD",
            1800,
            2600,
            "desde, según caso",
            "Incluye valoración inicial, escaneo 3D, juego completo de alineadores y controles mensuales "
            "durante todo el tratamiento. Duración promedio de 12 a 18 meses. Financiamiento propio hasta "
            "12 meses sin intereses. No aplica para pacientes con enfermedad periodontal activa.",
        ],
        [
            "Limpieza dental profunda",
            "Servicio",
            "Prevención",
            "USD",
            60,
            None,
            "por sesión",
            "Profilaxis con ultrasonido y pulido. Duración aproximada de 45 minutos. Se recomienda cada "
            "6 meses. Incluye diagnóstico y plan de tratamiento si se detecta algo.",
        ],
        [
            "Kit de blanqueamiento en casa",
            "Producto",
            "Estética",
            "USD",
            120,
            None,
            "+ IVA",
            "Férulas personalizadas tomadas en consulta más gel blanqueador para 14 días de uso. "
            "Requiere una limpieza previa.",
        ],
    ]
    first_data_row = row
    for example in examples:
        for index, value in enumerate(example, start=1):
            cell = ws.cell(row=row, column=index, value=value)
            cell.font = EXAMPLE_FONT
            cell.alignment = WRAP
            cell.border = BOX
            cell.fill = EXAMPLE_FILL
        row += 1

    for blank in range(row, row + 77):
        for column in range(1, len(headers) + 1):
            cell = ws.cell(row=blank, column=column)
            cell.border = BOX
            cell.font = BODY_FONT
            cell.alignment = WRAP
    last_row = row + 76

    add_list_validation(ws, "Producto,Servicio", [f"B{first_data_row}:B{last_row}"])
    add_list_validation(ws, CURRENCIES, [f"D{first_data_row}:D{last_row}"])


def main() -> None:
    wb = Workbook()
    wb.remove(wb.active)
    sheet_instructions(wb)
    sheet_catalog(wb)
    wb.properties.title = "Plantilla de productos y servicios — SimpliaLeads"
    wb.properties.creator = "Simplia"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUTPUT)
    print(f"Generated {OUTPUT}")


if __name__ == "__main__":
    main()
