"""Build the customer-facing onboarding workbook.

Output: docs/onboarding-cliente/plantillas/Plantilla_Catalogo_SimpliaLeads_v1.0.xlsx

The workbook is the paper form for the parts of the initial configuration that a
business cannot improvise in the meeting: catalog, qualifying tree, locations,
internal metrics and the credential checklist. Columns mirror the real product
fields one to one, so the operator can transcribe without translating:

  - "Productos y servicios" -> CatalogItem (src/domain/bre/catalog.ts)
  - "Preguntas filtro"      -> QualifyingQuestion / QualifyingOption
                               (src/domain/bre/qualifyingTree.ts)
  - "Sedes"                 -> the locations step of the wizard
  - "Datos internos"        -> src/domain/business/internalBusinessData.ts

Limits printed in the sheets are the defaults in CATALOG_DEFAULT_LIMITS; they can
be overridden per deployment through billing_settings.bre_catalog_limits, so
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
OUTPUT = ROOT / "docs" / "onboarding-cliente" / "plantillas" / "Plantilla_Catalogo_SimpliaLeads_v1.0.xlsx"

# Brand V2
NAVY = "071D4F"
VIOLET = "773AFB"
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
EXAMPLE_FONT = Font(name="Aptos", size=10, italic=True, color=MUTED)
WARN_FONT = Font(name="Aptos", size=10, bold=True, color="B42318")

THIN = Side(style="thin", color=BORDER)
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

WRAP = Alignment(vertical="top", wrap_text=True)
TOP = Alignment(vertical="top")
CENTER = Alignment(vertical="center", horizontal="center", wrap_text=True)

CURRENCIES = "USD,EUR,COP,MXN,PEN,CLP,ARS,BRL"


def write_title(ws, title: str, subtitle: str, span: int) -> int:
    """Write the two title rows. Returns the next free row."""
    ws.cell(row=1, column=1, value=title).font = TITLE_FONT
    ws.cell(row=2, column=1, value=subtitle).font = SUBTITLE_FONT
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=span)
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=span)
    ws.row_dimensions[1].height = 24
    ws.row_dimensions[2].height = 30
    ws.cell(row=2, column=1).alignment = WRAP
    return 4


def write_header(ws, row: int, headers: list[str], widths: list[int]) -> int:
    for index, (label, width) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(row=row, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.row_dimensions[row].height = 30
    ws.freeze_panes = ws.cell(row=row + 1, column=1)
    return row + 1


def write_row(ws, row: int, values: list, example: bool = False) -> int:
    for index, value in enumerate(values, start=1):
        cell = ws.cell(row=row, column=index, value=value)
        cell.font = EXAMPLE_FONT if example else BODY_FONT
        cell.alignment = WRAP
        cell.border = BOX
        if example:
            cell.fill = EXAMPLE_FILL
    return row + 1


def blank_rows(ws, start: int, count: int, columns: int) -> int:
    for row in range(start, start + count):
        for column in range(1, columns + 1):
            cell = ws.cell(row=row, column=column)
            cell.border = BOX
            cell.font = BODY_FONT
            cell.alignment = WRAP
    return start + count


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
    ws.column_dimensions["A"].width = 4
    ws.column_dimensions["B"].width = 34
    ws.column_dimensions["C"].width = 86

    ws["B1"] = "Plantilla de configuración inicial — SimpliaLeads"
    ws["B1"].font = TITLE_FONT
    ws["B2"] = (
        "Llena esta plantilla antes de tu sesión de configuración y devuélvela 3 días antes. "
        "Cada hoja corresponde a un paso de la configuración de tu asistente."
    )
    ws["B2"].font = SUBTITLE_FONT
    ws["B2"].alignment = WRAP
    ws.row_dimensions[2].height = 30

    row = 4
    blocks = [
        (
            "Productos y servicios",
            "Lo que vendes. El NOMBRE y el PRECIO los tiene siempre presentes tu asistente, así que "
            "escríbelos como los dice tu cliente, no como los tienes en tu sistema interno. El DETALLE "
            "lo consulta cuando la conversación lo pide, ahí sí puedes extenderte. Hasta 60 fichas.",
        ),
        (
            "Preguntas filtro",
            "Opcional. Las preguntas que hace tu asistente antes de agendar para entender qué busca el "
            "cliente. Diséñalas en papel primero. Si no las vas a usar, deja la hoja vacía: es una "
            "respuesta válida.",
        ),
        (
            "Sedes",
            "Solo si tu asistente agenda CITAS (el cliente va a un lugar). Una fila por sede, con su "
            "dirección completa y su horario de los 7 días.",
        ),
        (
            "Datos internos",
            "Obligatorio. Ticket promedio, LTV, CAC y modelo de negocio. No están en internet: solo los "
            "tienes tú. Si no los tienes calculados, la hoja trae las fórmulas.",
        ),
        (
            "Accesos y credenciales",
            "Checklist de lo que debe estar CREADO antes de la sesión. No escribas aquí ninguna clave.",
        ),
    ]
    for name, description in blocks:
        cell = ws.cell(row=row, column=2, value=name)
        cell.font = SECTION_FONT
        cell.fill = SECTION_FILL
        cell.alignment = TOP
        cell.border = BOX
        detail = ws.cell(row=row, column=3, value=description)
        detail.font = BODY_FONT
        detail.alignment = WRAP
        detail.border = BOX
        detail.fill = SECTION_FILL
        ws.row_dimensions[row].height = 46
        row += 1

    row += 1
    ws.cell(row=row, column=2, value="Reglas que evitan retrabajo").font = SECTION_FONT
    row += 1
    rules = [
        "Las filas en gris y cursiva son EJEMPLOS. Bórralas o escribe encima.",
        "No cambies el orden ni el nombre de las columnas: se transcriben directo al sistema.",
        "Los precios van solo como número, sin símbolo de moneda. La moneda tiene su propia columna.",
        "Si un producto tiene precio variable, usa 'Precio desde' y 'Precio hasta'.",
        "El detalle admite hasta 2.000 caracteres por producto.",
        "Si tienes más de 60 productos, carga aquí los 60 más vendidos y sube el resto como documento "
        "(PDF, Word o Excel) durante la sesión.",
        "Un PDF escaneado no sirve: el texto debe poder seleccionarse con el mouse.",
    ]
    for rule in rules:
        cell = ws.cell(row=row, column=3, value="•  " + rule)
        cell.font = BODY_FONT
        cell.alignment = WRAP
        ws.row_dimensions[row].height = 28
        row += 1

    row += 1
    warning = ws.cell(
        row=row,
        column=3,
        value=(
            "SEGURIDAD: nunca escribas contraseñas ni claves de API en este archivo. Simplia jamás te "
            "las pedirá por correo, WhatsApp ni Excel. Las pegas tú, en tu pantalla, durante la sesión."
        ),
    )
    warning.font = WARN_FONT
    warning.alignment = WRAP
    ws.row_dimensions[row].height = 34


def sheet_catalog(wb: Workbook) -> None:
    ws = wb.create_sheet("Productos y servicios")
    ws.sheet_view.showGridLines = False
    row = write_title(
        ws,
        "Productos y servicios",
        "Una fila por producto o servicio. Hasta 60 filas. Nombre y Tipo son obligatorios; "
        "el resto ayuda a que tu asistente responda mejor.",
        8,
    )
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
    widths = [34, 12, 20, 10, 14, 14, 20, 72]
    row = write_header(ws, row, headers, widths)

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
    for example in examples:
        row = write_row(ws, row, example, example=True)

    first_blank = row
    row = blank_rows(ws, row, 57, len(headers))
    add_list_validation(ws, "Producto,Servicio", [f"B{first_blank - 3}:B{row - 1}"])
    add_list_validation(ws, CURRENCIES, [f"D{first_blank - 3}:D{row - 1}"])


def sheet_qualifying(wb: Workbook) -> None:
    ws = wb.create_sheet("Preguntas filtro")
    ws.sheet_view.showGridLines = False
    row = write_title(
        ws,
        "Preguntas filtro (opcional)",
        "Una fila por OPCIÓN de respuesta; repite el ID de la pregunta en todas sus opciones. "
        "Máximo 20 preguntas, 5 niveles de profundidad y de 2 a 8 opciones por pregunta. "
        "Si no vas a usarlas, deja la hoja vacía.",
        10,
    )
    headers = [
        "ID pregunta",
        "Pregunta",
        "¿Es la primera?",
        "¿Obligatoria?",
        "Tipo de respuesta",
        "Opción de respuesta",
        "Qué pasa después",
        "Ir a (ID)",
        "Guardar en",
        "Valor exacto a guardar",
    ]
    widths = [12, 40, 15, 14, 18, 26, 24, 12, 22, 28]
    row = write_header(ws, row, headers, widths)

    examples = [
        ["P1", "¿Qué tratamiento te interesa?", "Sí", "Sí", "Opciones", "Ortodoncia invisible",
         "Ir a otra pregunta", "P2", "Producto de interés", "Ortodoncia invisible"],
        ["P1", "¿Qué tratamiento te interesa?", "Sí", "Sí", "Opciones", "Limpieza dental",
         "Continuar con el agendamiento", "", "Producto de interés", "Limpieza dental profunda"],
        ["P1", "¿Qué tratamiento te interesa?", "Sí", "Sí", "Opciones", "Otro / no estoy seguro",
         "Continuar con el agendamiento", "", "No guardar", ""],
        ["P2", "¿Ya te hiciste una valoración con nosotros?", "No", "No", "Opciones", "Sí, ya me la hice",
         "Continuar con el agendamiento", "", "No guardar", ""],
        ["P2", "¿Ya te hiciste una valoración con nosotros?", "No", "No", "Opciones", "Todavía no",
         "Continuar con el agendamiento", "", "No guardar", ""],
    ]
    for example in examples:
        row = write_row(ws, row, example, example=True)

    first = row - 5
    row = blank_rows(ws, row, 40, len(headers))
    add_list_validation(ws, "Sí,No", [f"C{first}:D{row - 1}"])
    add_list_validation(ws, "Opciones,Opciones (varias),Respuesta abierta", [f"E{first}:E{row - 1}"])
    add_list_validation(
        ws,
        "Continuar con el agendamiento,Ir a otra pregunta,No aplica: no ofrecer agenda",
        [f"G{first}:G{row - 1}"],
    )
    add_list_validation(
        ws,
        "No guardar,Producto de interés,Necesidad principal,Volumen o frecuencia,Rango de inversión,Clasificación del lead",
        [f"I{first}:I{row - 1}"],
    )

    note = ws.cell(
        row=row + 1,
        column=2,
        value=(
            "Solo una pregunta puede ser la primera. «Obligatoria» bloquea el agendamiento únicamente si "
            "la conversación llegó hasta esa pregunta. «No aplica» significa que a esa persona no se le "
            "ofrece agenda: úsalo para descartar a quien no calificas."
        ),
    )
    note.font = SUBTITLE_FONT
    note.alignment = WRAP
    ws.merge_cells(start_row=row + 1, start_column=2, end_row=row + 1, end_column=10)
    ws.row_dimensions[row + 1].height = 34


def sheet_locations(wb: Workbook) -> None:
    ws = wb.create_sheet("Sedes")
    ws.sheet_view.showGridLines = False
    row = write_title(
        ws,
        "Sedes (solo si agendas CITAS)",
        "Una fila por sede. Nombre y ubicación son obligatorios. En cada día escribe el horario "
        "como 09:00-17:00, o «Cerrado» si no atiende.",
        11,
    )
    headers = [
        "Nombre *",
        "Ubicación completa *",
        "Google Maps",
        "Lunes",
        "Martes",
        "Miércoles",
        "Jueves",
        "Viernes",
        "Sábado",
        "Domingo",
        "Notas (feriados, almuerzo, solo con cita previa)",
    ]
    widths = [24, 52, 30, 14, 14, 14, 14, 14, 14, 14, 46]
    row = write_header(ws, row, headers, widths)

    examples = [
        [
            "Sede Norte",
            "Av. Eloy Alfaro N39-123 y Portugal, Quito. Edificio Torre Alfaro, planta baja, "
            "junto al Banco Pichincha.",
            "https://maps.app.goo.gl/ejemplo1",
            "09:00-18:00", "09:00-18:00", "09:00-18:00", "09:00-18:00", "09:00-18:00",
            "09:00-13:00", "Cerrado",
            "Almuerzo de 13:00 a 14:00. Sábados solo urgencias.",
        ],
        [
            "Sede Valle",
            "Av. Ilaló y Río Pastaza, Valle de los Chillos, Quito. Centro Comercial San Luis, local 24.",
            "https://maps.app.goo.gl/ejemplo2",
            "10:00-19:00", "10:00-19:00", "10:00-19:00", "10:00-19:00", "10:00-19:00",
            "10:00-14:00", "Cerrado",
            "",
        ],
    ]
    for example in examples:
        row = write_row(ws, row, example, example=True)

    row = blank_rows(ws, row, 14, len(headers))
    note = ws.cell(
        row=row + 1,
        column=1,
        value=(
            "Mientras más precisa la ubicación, mejor reconoce tu asistente de qué sede habla el cliente. "
            "No hace falta que escribas los apodos («la del norte», «la del centro comercial»): "
            "el sistema los aprende solo a partir de la dirección."
        ),
    )
    note.font = SUBTITLE_FONT
    note.alignment = WRAP
    ws.merge_cells(start_row=row + 1, start_column=1, end_row=row + 1, end_column=11)
    ws.row_dimensions[row + 1].height = 32


def sheet_internal(wb: Workbook) -> None:
    ws = wb.create_sheet("Datos internos")
    ws.sheet_view.showGridLines = False
    row = write_title(
        ws,
        "Datos internos (obligatorio)",
        "Estos cuatro datos no existen en internet. Usa los últimos 3 meses y quédate con un número "
        "redondo: buscamos el orden de magnitud, no precisión contable.",
        6,
    )
    headers = ["Concepto", "Moneda *", "Valor único", "o Mínimo", "o Máximo", "¿Es estimado?"]
    widths = [26, 12, 16, 16, 16, 16]
    row = write_header(ws, row, headers, widths)

    first = row
    for concept in ("Ticket promedio *", "LTV del cliente *", "CAC del negocio *"):
        cell_row = row
        row = write_row(ws, row, [concept, None, None, None, None, None])
        ws.cell(row=cell_row, column=1).font = Font(name="Aptos", size=10, bold=True, color=INK)
    add_list_validation(ws, CURRENCIES, [f"B{first}:B{row - 1}"])
    add_list_validation(ws, "Sí,No", [f"F{first}:F{row - 1}"])

    row += 1
    ws.cell(row=row, column=1, value="Cómo calcularlos").font = SECTION_FONT
    row += 1
    formulas = [
        ("Ticket promedio", "Ventas totales del período / Número de ventas",
         "USD 24.000 en 3 meses con 80 ventas = USD 300"),
        ("LTV", "Ticket promedio x Compras al año x Años que dura un cliente",
         "300 x 2 x 3 = USD 1.800. Si vendes una sola vez, tu LTV es igual a tu ticket."),
        ("CAC", "(Gasto en marketing + Gasto en ventas) / Clientes nuevos",
         "USD 6.000 entre 40 clientes nuevos = USD 150"),
    ]
    header_row = row
    for index, label in enumerate(["Concepto", "Fórmula", "Ejemplo"], start=1):
        cell = ws.cell(row=header_row, column=index, value=label)
        cell.font = HEADER_FONT
        cell.fill = HEADER_FILL
        cell.alignment = CENTER
        cell.border = BOX
    row += 1
    for concept, formula, example in formulas:
        for index, value in enumerate([concept, formula, example], start=1):
            cell = ws.cell(row=row, column=index, value=value)
            cell.font = BODY_FONT
            cell.alignment = WRAP
            cell.border = BOX
        ws.row_dimensions[row].height = 30
        row += 1
    ws.merge_cells(start_row=header_row, start_column=3, end_row=header_row, end_column=6)
    for data_row in range(header_row + 1, row):
        ws.merge_cells(start_row=data_row, start_column=3, end_row=data_row, end_column=6)

    row += 1
    ws.cell(row=row, column=1, value="Modelo de negocio (marca Sí en los que apliquen)").font = SECTION_FONT
    row += 1
    models = [
        "Venta única", "Venta recurrente", "Suscripción", "Membresía", "Comisión",
        "Financiamiento", "SaaS", "Marketplace", "Servicios por proyecto",
        "Servicios por cita", "Servicios por contrato", "Franquicia", "Otro (describe cuál)",
    ]
    first_model = row
    for model in models:
        label = ws.cell(row=row, column=1, value=model)
        label.font = BODY_FONT
        label.border = BOX
        answer = ws.cell(row=row, column=2)
        answer.border = BOX
        answer.font = BODY_FONT
        detail = ws.cell(row=row, column=3)
        detail.border = BOX
        detail.font = BODY_FONT
        row += 1
    add_list_validation(ws, "Sí,No", [f"B{first_model}:B{row - 1}"])


def sheet_access(wb: Workbook) -> None:
    ws = wb.create_sheet("Accesos y credenciales")
    ws.sheet_view.showGridLines = False
    row = write_title(
        ws,
        "Accesos y credenciales",
        "Todo esto debe estar CREADO antes de la sesión. Es lo que más se atrasa. "
        "No escribas aquí ninguna clave: las pegas tú en la plataforma durante la sesión.",
        6,
    )
    headers = ["Elemento", "Obligatorio", "Aplica a", "Responsable", "Estado", "Notas"]
    widths = [56, 14, 16, 24, 14, 40]
    row = write_header(ws, row, headers, widths)

    items = [
        ("Decisión: ¿citas o reuniones?", "Sí", "Ambos"),
        ("Cuenta de Google elegida (mejor una cuenta de empresa)", "Sí", "Ambos"),
        ("Proyecto creado en Google Cloud", "Sí", "Ambos"),
        ("Gmail API habilitada", "Sí", "Ambos"),
        ("Google Calendar API habilitada (en el MISMO proyecto)", "Sí", "Ambos"),
        ("Cliente OAuth creado con la URL de redirección pegada sin barra final", "Sí", "Ambos"),
        ("Client ID y Client Secret guardados en lugar seguro", "Sí", "Ambos"),
        ("Cuenta creada en platform.openai.com", "Sí", "Ambos"),
        ("Método de pago agregado en OpenAI", "Sí", "Ambos"),
        ("Saldo cargado en OpenAI", "Sí", "Ambos"),
        ("Proyecto 'Simplia Leads - Bot' creado en OpenAI", "Sí", "Ambos"),
        ("Secret key de OpenAI generada y guardada", "Sí", "Ambos"),
        ("Correo para leads con dudas / que piden asesor", "Sí", "Ambos"),
        ("Correo para errores del asistente", "Sí", "Ambos"),
        ("Correo para cancelaciones de cita o reunión", "Sí", "Ambos"),
        ("Sitio web y redes registrados en la plataforma", "Sí", "Ambos"),
        ("Análisis automático lanzado y terminado", "Sí", "Ambos"),
        ("Zona horaria del negocio definida (America/Guayaquil, Europe/Madrid…)", "Sí", "Reuniones"),
        ("Duración de la reunión decidida (15, 30, 60 o 120 min)", "Sí", "Reuniones"),
        ("Texto de protección de datos personales", "Sí", "Fuera de Ecuador"),
        ("ID de cuenta publicitaria de Meta (act_...)", "No", "Ambos"),
        ("Token de larga duración de Meta", "No", "Ambos"),
        ("Dataset ID de Meta CAPI", "No", "Ambos"),
        ("Credenciales de WhatsApp Cloud API", "No", "Ambos"),
        ("Token del bot de Telegram", "No", "Ambos"),
        ("Canales asistidos solicitados (Facebook, Instagram, TikTok)", "No", "Ambos"),
        ("Participantes confirmados para la sesión de 2 horas", "Sí", "Ambos"),
    ]
    first = row
    for label, mandatory, applies in items:
        row = write_row(ws, row, [label, mandatory, applies, None, None, None])
    add_list_validation(ws, "Pendiente,Listo,No aplica", [f"E{first}:E{row - 1}"])

    warning = ws.cell(
        row=row + 1,
        column=1,
        value=(
            "SEGURIDAD: este archivo no es lugar para claves. Simplia nunca te pedirá una API key ni una "
            "contraseña por correo, WhatsApp o Excel. Si alguien lo hace, no es Simplia."
        ),
    )
    warning.font = WARN_FONT
    warning.alignment = WRAP
    ws.merge_cells(start_row=row + 1, start_column=1, end_row=row + 1, end_column=6)
    ws.row_dimensions[row + 1].height = 32


def main() -> None:
    wb = Workbook()
    wb.remove(wb.active)
    sheet_instructions(wb)
    sheet_catalog(wb)
    sheet_qualifying(wb)
    sheet_locations(wb)
    sheet_internal(wb)
    sheet_access(wb)
    wb.properties.title = "Plantilla de configuración inicial — SimpliaLeads"
    wb.properties.creator = "Simplia"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUTPUT)
    print(f"Generated {OUTPUT}")


if __name__ == "__main__":
    main()
