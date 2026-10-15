"""Fills the official catalog template with the two FICTITIOUS demo businesses.

Used only to record the onboarding clips (docs/onboarding-cliente/
REDISENO_ONBOARDING_UI_UX.md §8): the "Qué vendes → Documentos" clip uploads
exactly the file a real business would — the official template
(public/plantillas/Plantilla_Catalogo_SimpliaLeads.xlsx), opened with openpyxl
so its dropdowns, colors and comments survive (SheetJS community drops them).

Output (gitignored): scripts/onboarding-demo/out/
    Catalogo_Clinica_Buena_Vida.xlsx
    Catalogo_Estudio_Contable_Horizonte.xlsx

Run: python scripts/onboarding-demo/build_demo_catalogs.py
"""
from pathlib import Path

from openpyxl import load_workbook

REPO = Path(__file__).resolve().parents[2]
TEMPLATE = REPO / "public" / "plantillas" / "Plantilla_Catalogo_SimpliaLeads.xlsx"
OUT = Path(__file__).resolve().parent / "out"
SHEET = "Productos y servicios"
HEADERS = ["Nombre", "Tipo", "Categoria", "Moneda", "Precio desde", "Precio hasta", "Nota de precio", "Detalle"]

CATALOGS = {
    "Catalogo_Clinica_Buena_Vida.xlsx": [
        ("Consulta de medicina general", "Servicio", "Medicina general", "USD", 25, None, "Por consulta", "Valoración completa, diagnóstico y receta. 30 minutos. Incluye toma de presión y peso."),
        ("Chequeo preventivo anual", "Servicio", "Medicina general", "USD", 65, None, "Paquete", "Consulta, exámenes de sangre básicos y electrocardiograma. 45 minutos."),
        ("Certificado médico", "Servicio", "Medicina general", "USD", 15, None, "Por certificado", "Para trabajo, estudios o deporte. Requiere consulta previa en los últimos 30 días."),
        ("Limpieza dental", "Servicio", "Odontología", "USD", 35, None, "Por sesión", "Profilaxis con ultrasonido y pulido. 40 minutos. Recomendada cada 6 meses."),
        ("Blanqueamiento dental", "Servicio", "Odontología", "USD", 120, None, "Una sesión", "Blanqueamiento en consultorio con lámpara LED. 60 minutos."),
        ("Calza de resina", "Servicio", "Odontología", "USD", 40, 70, "Según el tamaño", "Restauración del color del diente. El precio depende de cuántas caras del diente se trabajan."),
        ("Extracción simple", "Servicio", "Odontología", "USD", 45, None, "Por pieza", "Extracción de una pieza sin cirugía, con anestesia local."),
        ("Consulta pediátrica", "Servicio", "Pediatría", "USD", 30, None, "Por consulta", "Control de niño sano, vacunas y crecimiento hasta los 14 años. 30 minutos."),
        ("Kit de cuidado dental infantil", "Producto", "Pediatría", "USD", 12, None, "Por kit", "Cepillo suave, pasta con flúor para niños y guía de cepillado."),
        ("Perfil de laboratorio básico", "Servicio", "Laboratorio", "USD", 28, None, "Resultados en 24 h", "Biometría, glucosa, colesterol y triglicéridos. Ir en ayunas de 8 horas."),
    ],
    "Catalogo_Estudio_Contable_Horizonte.xlsx": [
        ("Contabilidad mensual para pymes", "Servicio", "Contabilidad", "USD", 180, 450, "Al mes, según el volumen", "Registro contable, conciliaciones bancarias y estados financieros mensuales."),
        ("Contabilidad para emprendedores (RIMPE)", "Servicio", "Contabilidad", "USD", 60, None, "Al mes", "Para negocios del régimen RIMPE: registros, declaraciones y recordatorios."),
        ("Declaración mensual de IVA", "Servicio", "Impuestos", "USD", 45, None, "Por declaración", "Preparación y envío de la declaración de IVA y retenciones."),
        ("Declaración anual de impuesto a la renta", "Servicio", "Impuestos", "USD", 90, 300, "Personas naturales y sociedades", "Incluye revisión de gastos deducibles y anexo de gastos personales."),
        ("Asesoría tributaria", "Servicio", "Asesoría", "USD", 60, None, "Por hora", "Videollamada de 60 minutos para dudas de impuestos, multas o planificación."),
        ("Reunión de diagnóstico", "Servicio", "Asesoría", "USD", 0, None, "Sin costo, 30 minutos", "Primera reunión para conocer su negocio y recomendarle un plan."),
        ("Nómina y roles de pago", "Servicio", "Nómina", "USD", 8, None, "Por empleado al mes", "Roles de pago, aportes al IESS y décimos."),
        ("Constitución de compañía SAS", "Servicio", "Empresas", "USD", 350, None, "Trámite completo", "Constitución, nombramientos y RUC en unos 15 días hábiles."),
        ("Plantilla de flujo de caja", "Producto", "Herramientas", "USD", 19, None, "Descarga digital", "Plantilla en Excel para proyectar ingresos y gastos de 12 meses."),
    ],
}


def fill(target: str, rows) -> Path:
    wb = load_workbook(TEMPLATE)
    ws = wb[SHEET]
    header = [cell.value for cell in ws[1]][: len(HEADERS)]
    if header != HEADERS:
        raise SystemExit(f"The template changed its columns: {header}")
    for offset, row in enumerate(rows):
        for col, value in enumerate(row, start=1):
            ws.cell(row=2 + offset, column=col, value=value)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / target
    wb.save(path)
    return path


if __name__ == "__main__":
    for name, rows in CATALOGS.items():
        print(f"{fill(name, rows).relative_to(REPO)}: {len(rows)} filas")
