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

## Por qué la plantilla tiene UNA hoja, sin título y sin filas de ejemplo

El fichero se sube y lo digiere `extract_xlsx` en `workers/onboarding-bre/app/
catalog.py`, que impone tres restricciones que no son negociables:

1. **Recorre TODAS las hojas** (`for sheet in workbook.worksheets`). Una hoja de
   "Instrucciones" acabaría indexada como catálogo, y el bot podría responderle
   a un cliente con nuestro propio texto de ayuda. Por eso las instrucciones
   viven en comentarios de celda —que `iter_rows(values_only=True)` no lee— y en
   la sección 5 del kit.
2. **Toma la PRIMERA fila como cabecera** y luego repite `cabecera: valor` en
   cada fila para que un fragmento cortado por la mitad no deje precios
   huérfanos. Un título decorativo en la fila 1 rompe eso: todos los productos
   se guardarían como `Productos y servicios: Ortodoncia invisible`, sin nombres
   de columna. La cabecera va en la fila 1, y punto.
3. **Todo lo que tenga datos se indexa.** Unas filas de ejemplo que el negocio
   olvide borrar convierten a su asistente en vendedor de ortodoncia. Los
   ejemplos van en los comentarios, no en las celdas.

Las cabeceras se escriben limpias (sin asteriscos ni paréntesis) porque **son
literalmente el texto que lee el bot**: `Nombre: Ortodoncia invisible | Tipo:
Servicio | ...`. Lo obligatorio se señala con color y con el comentario.

Las columnas replican `CatalogItem` (`src/domain/bre/catalog.ts`) una a una, y
los límites impresos son `CATALOG_DEFAULT_LIMITS`. Esos valores por defecto se
pueden sobreescribir por despliegue desde `billing_settings.bre_catalog_limits`,
así que conviene revisarlos antes de enviar la plantilla a un cliente nuevo.

Paleta Brand V2 (docs/brand/BRAND_UI_V2.md). Ejecutar con:
    python scripts/docs_generation/build_catalog_template_xlsx.py
"""

from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "plantillas" / "Plantilla_Catalogo_SimpliaLeads.xlsx"

VERSION = "v1.1"
DATA_ROWS = 200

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

CURRENCIES = "USD,EUR,COP,MXN,PEN,CLP,ARS,BRL"

# (cabecera, ancho, obligatoria, comentario)
#
# El comentario es el manual de la plantilla: es lo único que el negocio ve al
# abrir el fichero, y lo único que NO viaja a la ingesta.
COLUMNS = [
    (
        "Nombre",
        34,
        True,
        "OBLIGATORIO.\n\n"
        "El nombre con el que tu CLIENTE lo pide, no el codigo de tu sistema "
        "interno. Tu asistente lo tiene siempre presente.\n\n"
        "Entre 2 y 120 caracteres. No repitas el mismo nombre dentro del mismo tipo.\n\n"
        "Ejemplos:\n"
        "  Ortodoncia invisible\n"
        "  Limpieza dental profunda\n"
        "  Kit de blanqueamiento en casa",
    ),
    (
        "Tipo",
        14,
        True,
        "OBLIGATORIO.\n\n"
        "Elige de la lista: Producto o Servicio.\n\n"
        "Producto = algo que entregas.\n"
        "Servicio = algo que haces.",
    ),
    (
        "Categoria",
        20,
        False,
        "Opcional.\n\n"
        "Agrupa tu oferta para que el asistente entienda de que familia hablas.\n\n"
        "Ejemplos:\n"
        "  Ortodoncia\n"
        "  Prevencion\n"
        "  Creditos\n"
        "  Departamentos",
    ),
    (
        "Moneda",
        12,
        False,
        "Obligatoria SOLO si escribes un precio.\n\n"
        "Elige de la lista: USD, EUR, COP, MXN, PEN, CLP, ARS o BRL.",
    ),
    (
        "Precio desde",
        14,
        False,
        "Opcional.\n\n"
        "Solo el numero: 1800\n\n"
        "Sin simbolo de moneda, sin puntos de miles y sin texto. "
        "La moneda va en su propia columna.",
    ),
    (
        "Precio hasta",
        14,
        False,
        "Opcional. Solo si manejas un rango de precio.\n\n"
        "No puede ser menor que 'Precio desde'.\n\n"
        "Si tienes precio unico, deja esta celda vacia.",
    ),
    (
        "Nota de precio",
        20,
        False,
        "Opcional. Maximo 40 caracteres.\n\n"
        "La condicion del precio, en pocas palabras.\n\n"
        "Ejemplos:\n"
        "  desde\n"
        "  por sesion\n"
        "  + IVA\n"
        "  segun caso",
    ),
    (
        "Detalle",
        80,
        False,
        "Opcional pero MUY recomendado. Hasta 2000 caracteres.\n\n"
        "Aqui si conviene extenderse: es lo que tu asistente consulta para "
        "responder con datos exactos.\n\n"
        "Escribe requisitos, condiciones, que incluye y que NO incluye.\n\n"
        "Ejemplo:\n"
        "Incluye valoracion inicial, escaneo 3D y controles mensuales durante "
        "todo el tratamiento. Duracion de 12 a 18 meses. Financiamiento hasta "
        "12 meses sin intereses. No aplica para pacientes con enfermedad "
        "periodontal activa.",
    ),
]


def build_sheet(wb: Workbook) -> None:
    ws = wb.create_sheet("Productos y servicios")
    ws.sheet_view.showGridLines = False

    for index, (label, width, required, help_text) in enumerate(COLUMNS, start=1):
        cell = ws.cell(row=1, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = REQUIRED_FILL if required else HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
        comment = Comment(help_text, "SimpliaLeads")
        comment.width = 340
        comment.height = 210
        cell.comment = comment
        ws.column_dimensions[get_column_letter(index)].width = width

    ws.row_dimensions[1].height = 34
    ws.freeze_panes = "A2"

    for row in range(2, 2 + DATA_ROWS):
        for column in range(1, len(COLUMNS) + 1):
            cell = ws.cell(row=row, column=column)
            cell.border = BOX
            cell.font = BODY_FONT
            cell.alignment = WRAP

    last = 1 + DATA_ROWS
    for options, column in ((("Producto,Servicio"), "B"), (CURRENCIES, "D")):
        validation = DataValidation(type="list", formula1=f'"{options}"', allow_blank=True)
        validation.error = "Elige un valor de la lista."
        validation.errorTitle = "Valor no permitido"
        ws.add_data_validation(validation)
        validation.add(f"{column}2:{column}{last}")

    # Pista permanente en la barra de estado al entrar a la primera celda. No es
    # una fila de datos, asi que no llega a la ingesta.
    ws["A2"].comment = Comment(
        "Escribe aqui tu primer producto o servicio, uno por fila.\n\n"
        "Pasa el mouse por encima de cada cabecera para ver que va en esa "
        "columna y un ejemplo.\n\n"
        "Cuando termines: guarda el archivo y subelo en el paso "
        "'Productos y servicios' de tu configuracion inicial, en la seccion "
        "'Documentos'.\n\n"
        f"Plantilla {VERSION} - SimpliaLeads",
        "SimpliaLeads",
    )
    ws["A2"].comment.width = 340
    ws["A2"].comment.height = 200


def main() -> None:
    wb = Workbook()
    wb.remove(wb.active)
    build_sheet(wb)
    wb.properties.title = "Plantilla de productos y servicios - SimpliaLeads"
    wb.properties.creator = "Simplia"
    wb.properties.description = (
        "Catalogo de productos y servicios para subir en el paso 'Productos y servicios' "
        f"de la configuracion inicial de SimpliaLeads. Plantilla {VERSION}."
    )
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUTPUT)
    print(f"Generated {OUTPUT}")


if __name__ == "__main__":
    main()
