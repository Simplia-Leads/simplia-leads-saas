from __future__ import annotations

from datetime import date
from pathlib import Path
from typing import Iterable

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "docs" / "Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP.docx"
LOGO = ROOT / "public" / "logo_simplia.png"

NAVY = RGBColor(21, 34, 82)
BLUE = RGBColor(32, 56, 133)
AMBER = RGBColor(245, 183, 43)
INK = RGBColor(15, 23, 42)
MUTED = RGBColor(100, 116, 139)
LIGHT_BLUE = "EAF0FF"
LIGHT_GRAY = "F2F4F7"
PALE_AMBER = "FFF8E8"
WHITE = "FFFFFF"


def set_cell_shading(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top: int = 90, start: int = 120, bottom: int = 90, end: int = 120) -> None:
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for margin_name, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{margin_name}"))
        if node is None:
            node = OxmlElement(f"w:{margin_name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_table_layout(table, widths: Iterable[float], header_fill: str = LIGHT_GRAY) -> None:
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    layout = tbl_pr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), "9360")
    tbl_w.set(qn("w:type"), "dxa")

    widths = list(widths)
    for row_index, row in enumerate(table.rows):
        for cell, width in zip(row.cells, widths):
            cell.width = Inches(width)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cell)
            if row_index == 0:
                set_cell_shading(cell, header_fill)
                for paragraph in cell.paragraphs:
                    for run in paragraph.runs:
                        run.bold = True
                        run.font.color.rgb = INK


def set_run(run, *, size: float | None = None, bold: bool | None = None, color: RGBColor | None = None) -> None:
    run.font.name = "Calibri"
    run._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    run._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def add_para(doc: Document, text: str = "", *, style: str | None = None, bold_prefix: str | None = None) -> None:
    paragraph = doc.add_paragraph(style=style)
    paragraph.paragraph_format.space_after = Pt(6)
    if bold_prefix and text.startswith(bold_prefix):
        run = paragraph.add_run(bold_prefix)
        set_run(run, bold=True, color=INK)
        rest = paragraph.add_run(text[len(bold_prefix):])
        set_run(rest, color=INK)
    else:
        run = paragraph.add_run(text)
        set_run(run, color=INK)


def add_bullet(doc: Document, text: str) -> None:
    paragraph = doc.add_paragraph(style="List Bullet")
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run(text)
    set_run(run, color=INK)


def add_number(doc: Document, text: str) -> None:
    paragraph = doc.add_paragraph(style="List Number")
    paragraph.paragraph_format.space_after = Pt(4)
    run = paragraph.add_run(text)
    set_run(run, color=INK)


def add_h1(doc: Document, text: str) -> None:
    paragraph = doc.add_heading(text, level=1)
    paragraph.paragraph_format.space_before = Pt(16)
    paragraph.paragraph_format.space_after = Pt(8)
    for run in paragraph.runs:
        set_run(run, size=16, bold=True, color=BLUE)


def add_h2(doc: Document, text: str) -> None:
    paragraph = doc.add_heading(text, level=2)
    paragraph.paragraph_format.space_before = Pt(12)
    paragraph.paragraph_format.space_after = Pt(6)
    for run in paragraph.runs:
        set_run(run, size=13, bold=True, color=BLUE)


def add_h3(doc: Document, text: str) -> None:
    paragraph = doc.add_heading(text, level=3)
    paragraph.paragraph_format.space_before = Pt(8)
    paragraph.paragraph_format.space_after = Pt(4)
    for run in paragraph.runs:
        set_run(run, size=12, bold=True, color=NAVY)


def add_label_table(doc: Document, rows: list[tuple[str, str]], *, label_width: float = 1.7) -> None:
    table = doc.add_table(rows=1, cols=2)
    table.style = "Table Grid"
    table.rows[0].cells[0].text = "Campo"
    table.rows[0].cells[1].text = "Detalle"
    for label, value in rows:
        cells = table.add_row().cells
        cells[0].text = label
        cells[1].text = value
    set_table_layout(table, [label_width, 6.5 - label_width], LIGHT_GRAY)
    for row in table.rows[1:]:
        set_cell_shading(row.cells[0], "F8FAFC")
        for run in row.cells[0].paragraphs[0].runs:
            run.bold = True
    doc.add_paragraph()


def add_status_table(doc: Document, rows: list[list[str]], widths: list[float], header_fill: str = LIGHT_BLUE) -> None:
    table = doc.add_table(rows=1, cols=len(rows[0]))
    table.style = "Table Grid"
    for index, value in enumerate(rows[0]):
        table.rows[0].cells[index].text = value
    for record in rows[1:]:
        cells = table.add_row().cells
        for index, value in enumerate(record):
            cells[index].text = value
    set_table_layout(table, widths, header_fill)
    doc.add_paragraph()


def configure_document(doc: Document) -> None:
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)

    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.10

    for style_name in ("Heading 1", "Heading 2", "Heading 3"):
        style = styles[style_name]
        style.font.name = "Calibri"
        style.font.color.rgb = BLUE if style_name != "Heading 3" else NAVY
        style.font.bold = True

    header = section.header.paragraphs[0]
    header.text = "SimpliaLeads | Centro de Ayuda, soporte y videos"
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    for run in header.runs:
        set_run(run, size=9, color=MUTED)

    footer = section.footer.paragraphs[0]
    footer.text = "Documento interno para aprobacion | Julio 2026"
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for run in footer.runs:
        set_run(run, size=9, color=MUTED)


HELP_SECTIONS = [
    ["Seccion", "Que contiene", "Objetivo de UX"],
    ["Empieza aqui", "Ruta recomendada con videos iniciales y pasos del primer uso.", "Que Gerencia sepa por donde empezar sin depender del grupo de soporte."],
    ["Onboarding", "BRE, fuentes, contexto, objetivo, agenda, campos del lead, estilo y generacion.", "Explicar el alta antes de conectar el dashboard."],
    ["Integraciones", "Meta Ads Insights, Meta CAPI y Google Calendar cuando aplique.", "Separar lo que el cliente configura de lo que configura Simplia."],
    ["Dashboard", "Estrategia, Embudo, Operacion, Seguimiento, Conversaciones, Rendimiento, Tendencias, Calidad y Reportes.", "Convertir cada pantalla en una pregunta de negocio facil de responder."],
    ["Facturacion", "Contenido previsto sobre plan, SQLs, WhatsApp incluido, extras y solicitudes.", "Dejar aprobada la explicacion, aunque la pantalla cliente sea futura."],
    ["Ajustes", "Equipo, roles, permisos y configuraciones futuras de cuenta.", "Preparar contenido sin prometer funciones que aun no existen."],
    ["Soporte", "FAQs, reglas de contacto, WhatsApp por empresa, email fallback y escalation.", "Reducir mensajes incompletos como 'no funciona'."],
]

VIDEO_ROWS = [
    ["#", "Video", "Seccion", "Estado", "Duracion"],
    ["1", "Bienvenida a SimpliaLeads", "Empieza aqui", "Grabable ahora", "2-3 min"],
    ["2", "Acceso, navegacion, filtros y exportacion", "Empieza aqui / Dashboard", "Grabable ahora", "4-5 min"],
    ["3", "Ruta general del onboarding", "Onboarding", "Grabable ahora", "4 min"],
    ["4", "Fuentes y contexto del negocio", "Onboarding", "Grabable ahora", "4-5 min"],
    ["5", "Objetivo, agenda, sedes y campos del lead", "Onboarding", "Grabable ahora", "4-5 min"],
    ["6", "Estilo del asistente y generacion", "Onboarding", "Grabable ahora", "4 min"],
    ["7", "Integracion Meta Ads Insights", "Integraciones", "Grabable ahora", "4 min"],
    ["8", "Integracion Meta CAPI", "Integraciones", "Grabable ahora", "4 min"],
    ["9", "Integracion Google Calendar", "Integraciones", "Condicional", "4 min"],
    ["10", "Como leer Estrategia", "Dashboard", "Grabable ahora", "4-5 min"],
    ["11", "Como leer Embudo", "Dashboard", "Grabable ahora", "4-5 min"],
    ["12", "Como usar Operacion", "Dashboard", "Grabable ahora", "4-5 min"],
    ["13", "Como usar Seguimiento", "Dashboard", "Grabable ahora", "5 min"],
    ["14", "Como revisar Conversaciones", "Dashboard", "Grabable ahora", "4-5 min"],
    ["15", "Como leer Rendimiento Humano", "Dashboard", "Grabable ahora", "4 min"],
    ["16", "Como leer Tendencias y Calidad", "Dashboard", "Grabable ahora", "5 min"],
    ["17", "Como descargar y usar Reportes", "Dashboard", "Grabable ahora", "4-5 min"],
    ["18", "Facturacion, planes, SQLs y WhatsApp", "Facturacion", "Futuro / pendiente", "4 min"],
    ["19", "Equipo, permisos y ajustes", "Ajustes", "Parcial / futuro", "4 min"],
    ["20", "Soporte y problemas comunes", "Soporte", "Grabable ahora", "4 min"],
]

VIDEOS = [
    {
        "num": 1,
        "title": "Bienvenida a SimpliaLeads",
        "section": "Empieza aqui",
        "status": "Grabable ahora",
        "duration": "2-3 min",
        "audience": "Gerencia, administradores y nuevos usuarios",
        "objective": "Alinear expectativas sobre que es SimpliaLeads, que problema resuelve y como debe usarse.",
        "description": "Presentacion corta de la plataforma como control comercial operativo para leads, conversaciones, seguimiento, calidad y reportes.",
        "screen": "Dashboard principal con sidebar conceptual, tabs del dashboard y una vista general de KPIs.",
        "common": "Creer que la plataforma garantiza ventas por si sola; confundir dashboard con CRM conversacional; esperar configuraciones de Chatwoot visibles al cliente.",
        "commercial_note": "Transformar el cierre hacia promesa de valor: visibilidad, orden y accion diaria, sin hablar demasiado de arquitectura.",
        "script": [
            ("0:00-0:20", "Hola, bienvenido a SimpliaLeads. En este video vamos a ver, en menos de tres minutos, que es la plataforma y como debe usarse durante las primeras semanas.", "Mostrar logo, sidebar y dashboard en estado inicial."),
            ("0:20-0:55", "SimpliaLeads es un sistema de control comercial. No reemplaza al equipo humano ni promete ventas automaticamente; ordena la informacion de leads, conversaciones, seguimiento, calidad y reportes para que Gerencia tome decisiones con datos.", "Recorrer visualmente Estrategia, Seguimiento, Conversaciones y Reportes sin entrar en detalle."),
            ("0:55-1:35", "La plataforma se usa en tres ritmos: diario para revisar seguimiento y conversaciones; semanal para revisar estrategia, embudo, operacion y rendimiento; mensual para comparar tendencias, reportes y decisiones comerciales.", "Mostrar cambio entre tabs y resaltar filtros de fecha/canal."),
            ("1:35-2:15", "Si ves datos en cero, no siempre significa que algo este mal. Puede ser el rango de fechas, un canal filtrado, una integracion pendiente o que todavia no hay leads en esa etapa. Por eso siempre revisa filtros antes de pedir soporte.", "Mostrar filtro de fechas y canal."),
            ("2:15-2:45", "Para empezar, entra a Ayuda y sigue la ruta Empieza aqui. Despues puedes profundizar por modulo o buscar una pregunta puntual en FAQs. Si algo sigue sin resolverse, ahi si contactas soporte con el modulo, descripcion y captura.", "Mostrar Centro de Ayuda y bloque de soporte."),
        ],
    },
    {
        "num": 2,
        "title": "Acceso, navegacion, filtros y exportacion",
        "section": "Empieza aqui / Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Todos los usuarios",
        "objective": "Ensenar a entrar, moverse por sidebar/tabs, usar filtros globales, actualizar datos y exportar informacion.",
        "description": "Guia practica para operar la interfaz base antes de interpretar metricas.",
        "screen": "Login, dashboard, sidebar, tabs horizontales, selector de canales, fechas, boton actualizar y menus de exportacion.",
        "common": "No encontrar una pantalla; comparar numeros con filtros distintos; exportar sin validar fechas; pensar que el boton actualizar cambia reglas de negocio.",
        "commercial_note": "Mantenerlo muy practico: 'asi evitas revisar informacion equivocada'.",
        "script": [
            ("0:00-0:30", "En este video veremos como ingresar, navegar y preparar la vista correcta antes de analizar cualquier numero. Este paso es clave porque la mayoria de dudas iniciales vienen de filtros o fechas mal seleccionadas.", "Mostrar login y entrada al dashboard."),
            ("0:30-1:10", "Al entrar veras la navegacion principal. Dashboard lleva a los indicadores comerciales; Onboarding permite completar o revisar el alta; Ayuda contiene videos y FAQs; Facturacion y Ajustes quedaran visibles como proximamente mientras se terminan sus pantallas.", "Mostrar sidebar conceptual y estados proximamente."),
            ("1:10-2:00", "Dentro del dashboard, las tabs organizan las preguntas de negocio: Estrategia para salud general, Embudo para conversiones, Operacion para respuesta, Seguimiento para tareas diarias, Conversaciones para auditoria y Reportes para exportar.", "Recorrer tabs sin abrir demasiado detalle."),
            ("2:00-3:00", "Antes de analizar, revisa dos filtros: canal y periodo. Si eliges Todos los canales, ves una lectura consolidada. Si eliges un canal especifico, los numeros cambian. Lo mismo pasa con el rango de fechas: no es lo mismo mirar esta semana que todo el mes.", "Cambiar canal y fechas mostrando que los KPIs se recalculan."),
            ("3:00-3:45", "El boton Actualizar solicita datos recientes. No cambia la definicion de las metricas, solo vuelve a pedir informacion disponible. Si los datos siguen vacios, revisa fecha, canal, integraciones y si ya existen leads reales.", "Mostrar boton actualizar y badge de datos."),
            ("3:45-4:40", "Cuando necesites compartir informacion, usa exportacion desde el modulo correspondiente. Antes de descargar, confirma que los filtros sean los correctos. Asi evitas enviar un reporte con un periodo incompleto o un canal aislado por error.", "Mostrar menu de exportacion en tab disponible."),
        ],
    },
    {
        "num": 3,
        "title": "Ruta general del onboarding",
        "section": "Onboarding",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Gerencia y responsables de implementacion",
        "objective": "Explicar el camino desde pago aprobado hasta dashboard activo.",
        "description": "Visión de punta a punta del onboarding BRE, incluyendo espera de activacion por Simplia.",
        "screen": "Checkout aprobado, login, ruta /onboarding-bre, wizard por etapas y pantalla de espera.",
        "common": "Esperar dashboard antes de completar integraciones; creer que Chatwoot se configura por cliente; confundir pago aprobado con activacion tecnica terminada.",
        "commercial_note": "Enfatizar tranquilidad: el cliente completa su parte y Simplia termina la activacion tecnica.",
        "script": [
            ("0:00-0:25", "Este video explica la ruta completa de onboarding: que pasa despues del pago aprobado, que debe completar el cliente y cuando queda activo el dashboard.", "Mostrar diagrama simple o pasos del wizard."),
            ("0:25-1:05", "Primero, Simplia aprueba el pago inicial y se habilita el registro. Despues el usuario entra al onboarding BRE. Un negocio trabaja con un proyecto principal, y ese proyecto contiene el contexto que usara la plataforma.", "Mostrar entrada a /onboarding-bre."),
            ("1:05-1:55", "El onboarding recopila fuentes, completa contexto, define objetivo operativo, agenda, campos del lead, estilo y genera la configuracion base del asistente. No se trata solo de llenar formularios: cada respuesta afecta como se interpretan leads y conversaciones.", "Recorrer etapas del wizard."),
            ("1:55-2:45", "Al final, el cliente completa sus integraciones permitidas: Meta Ads Insights, Meta CAPI y Google Calendar si su objetivo usa reuniones. OpenAI no se pide al cliente y Chatwoot no se muestra; Chatwoot lo configura Simplia desde el portal interno.", "Mostrar ConnectStep e integraciones."),
            ("2:45-3:30", "Cuando las integraciones estan completas, la plataforma avisa a Simplia. El cliente ve un estado de espera mientras el equipo conecta Chatwoot, valida webhooks y activa el dashboard.", "Mostrar pantalla de espera."),
            ("3:30-4:00", "La regla es simple: completa los pasos del onboarding, revisa los videos de integraciones y espera el correo de activacion. Si algo no avanza, contacta soporte indicando empresa, etapa y captura.", "Cerrar en Centro de Ayuda / Soporte."),
        ],
    },
    {
        "num": 4,
        "title": "Fuentes y contexto del negocio",
        "section": "Onboarding",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia, marketing e implementacion",
        "objective": "Explicar como las fuentes publicas y respuestas internas construyen el contexto comercial.",
        "description": "Guia para entender por que se piden sitio, redes y datos faltantes en el onboarding.",
        "screen": "Etapas de fuentes, procesamiento, campos de contexto y faltantes.",
        "common": "Pegar URLs incorrectas; esperar scraping perfecto de redes bloqueadas; dejar respuestas genericas que luego afectan el bot.",
        "commercial_note": "Traducir tecnica a confianza: 'mientras mejor contexto, mejor interpretacion de leads'.",
        "script": [
            ("0:00-0:25", "En este video veremos para que sirven las fuentes del onboarding y por que el contexto del negocio es una de las partes mas importantes de SimpliaLeads.", "Mostrar etapa Fuentes."),
            ("0:25-1:10", "Las fuentes publicas, como sitio web y redes disponibles, ayudan a obtener productos, servicios, tono, preguntas frecuentes y senales comerciales. No todas las redes permiten lectura automatica; si una plataforma bloquea acceso, el sistema lo marca y pide completar la informacion manualmente.", "Mostrar URLs y estado de procesamiento."),
            ("1:10-2:00", "Despues del analisis, el sistema propone campos de contexto. El objetivo no es aceptar todo sin revisar, sino validar que la informacion sea correcta: que vende el negocio, a quien atiende, que objeciones aparecen y que datos necesita para calificar.", "Mostrar campos de contexto."),
            ("2:00-2:55", "Si aparecen faltantes, responde con informacion concreta. Por ejemplo, no escribas 'vendemos varios servicios'; es mejor decir que servicio se ofrece, para que cliente ideal, en que zona y que criterio define un lead calificado.", "Mostrar preguntas faltantes y ejemplo."),
            ("2:55-3:45", "Este contexto luego alimenta la configuracion del asistente y ayuda a que el dashboard interprete conversaciones y calidad con mayor precision. Un contexto pobre produce dudas, respuestas genericas y mas trabajo de soporte.", "Mostrar transicion hacia generacion."),
            ("3:45-4:30", "Antes de continuar, revisa nombres, productos, zonas, horarios, sedes y FAQs candidatas. Si algo no representa al negocio, corrijelo en esta etapa; es mas rapido ajustar aqui que corregir despues de activar.", "Cerrar con checklist visual."),
        ],
    },
    {
        "num": 5,
        "title": "Objetivo, agenda, sedes y campos del lead",
        "section": "Onboarding",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia, operaciones y responsables comerciales",
        "objective": "Explicar las decisiones operativas que definen citas, reuniones y captura de datos.",
        "description": "Video para configurar el objetivo del negocio y los datos que el asistente debe pedir al prospecto.",
        "screen": "Objetivo operativo, sedes, agenda, campos del lead y reglas de telefono.",
        "common": "Elegir reuniones cuando son citas presenciales; pedir demasiados datos; marcar telefono obligatorio cuando viene de WhatsApp.",
        "commercial_note": "Enfatizar que menos friccion puede mejorar conversion si la data esencial queda cubierta.",
        "script": [
            ("0:00-0:30", "Ahora vamos a revisar las decisiones operativas del onboarding: objetivo, agenda, sedes y campos del lead. Esta parte define que debe hacer el asistente cuando llega un prospecto.", "Mostrar etapa Objetivo."),
            ("0:30-1:15", "El objetivo puede orientarse a citas, reuniones u otro flujo comercial. Si el negocio atiende en una sede o necesita asignar ubicacion, se configura la parte de sedes. Si el cierre ocurre por reunion virtual, Google Calendar puede volverse necesario.", "Mostrar objetivo y sedes."),
            ("1:15-2:10", "La agenda define disponibilidad, horarios y reglas basicas. Aqui conviene ser concreto: dias de atencion, ventanas validas, duracion esperada y cualquier limitacion que el equipo realmente pueda cumplir.", "Mostrar agenda."),
            ("2:10-3:05", "Luego vienen los campos del lead: nombre, telefono, producto de interes, ciudad, presupuesto u otros datos. La recomendacion es pedir lo necesario para calificar sin convertir la conversacion en un formulario largo.", "Mostrar campos del lead."),
            ("3:05-3:45", "Una regla importante: si el lead viene de WhatsApp, normalmente ya existe numero. Por eso el sistema puede no volver a pedir telefono salvo que lo marques como estrictamente obligatorio por una razon comercial.", "Mostrar regla por canal."),
            ("3:45-4:35", "Antes de guardar, revisa que cada campo tenga un proposito: calificar, agendar, segmentar o dar seguimiento. Si un dato no se usa para tomar una decision, probablemente no debe ser obligatorio.", "Cerrar con checklist de configuracion."),
        ],
    },
    {
        "num": 6,
        "title": "Estilo del asistente y generacion",
        "section": "Onboarding",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Gerencia, marketing e implementacion",
        "objective": "Explicar como se define el tono del asistente y que significa generar la configuracion.",
        "description": "Cubre estilo, emojis, voz comercial y la transicion a revision/conexion.",
        "screen": "Estilo, preferencias de comunicacion, generacion, estado listo para revision.",
        "common": "Usar un tono demasiado informal; dejar emojis sin criterio; creer que generar significa activar automaticamente.",
        "commercial_note": "Hablar de experiencia de cliente y consistencia de marca.",
        "script": [
            ("0:00-0:25", "En este video veremos como definir el estilo del asistente y que pasa cuando se genera la configuracion final del onboarding.", "Mostrar etapa Estilo."),
            ("0:25-1:10", "El estilo controla como habla el asistente: mas comercial, mas moderado, con o sin emojis y con una forma de responder alineada al negocio. La recomendacion es elegir un tono natural, claro y profesional.", "Mostrar opciones de estilo."),
            ("1:10-1:55", "No se trata de hacerlo sonar bonito solamente. El estilo afecta confianza, claridad y conversion. Un tono excesivamente informal puede restar seriedad; uno demasiado rigido puede bajar respuesta del prospecto.", "Mostrar ejemplos de texto."),
            ("1:55-2:40", "Cuando presionas generar, el sistema combina contexto, objetivo, agenda, campos del lead y estilo para preparar la configuracion base. Esto no significa que el dashboard ya este activo; aun falta revision e integraciones.", "Mostrar generacion."),
            ("2:40-3:20", "Si eres platform admin, puedes revisar elementos tecnicos antes de activar. Si eres cliente, avanzas a la conexion del dashboard y completas las integraciones disponibles.", "Mostrar diferencia de roles si aplica."),
            ("3:20-4:00", "Antes de generar, valida que el contexto represente al negocio. Despues de generar, sigue con Meta Ads, Meta CAPI y Google Calendar si aplica. Si surge una duda, revisa la seccion Integraciones en Ayuda.", "Cerrar con siguiente paso."),
        ],
    },
    {
        "num": 7,
        "title": "Integracion Meta Ads Insights",
        "section": "Integraciones",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Gerencia, marketing o responsable de pauta",
        "objective": "Explicar que datos pide Meta Ads Insights y para que se usan.",
        "description": "Guia para guardar ID de cuenta publicitaria y token de larga duracion de Meta.",
        "screen": "Tarjeta Meta Ads Insights del ConnectStep y referencia al Administrador de Anuncios/Meta.",
        "common": "Usar un token corto; confundir cuenta publicitaria con pagina; olvidar el prefijo act_; pegar espacios.",
        "commercial_note": "No convertirlo en tutorial profundo de Meta Business; mantenerlo en lo que SimpliaLeads necesita.",
        "script": [
            ("0:00-0:25", "Este video explica la integracion Meta Ads Insights. Sirve para que SimpliaLeads pueda leer informacion de campanas y relacionarla con el comportamiento comercial del dashboard.", "Mostrar tarjeta Meta Ads Insights."),
            ("0:25-1:10", "La pantalla pide dos datos: el ID de la cuenta publicitaria y un token de larga duracion. El ID normalmente tiene formato act_ seguido de numeros. Es importante no confundirlo con el ID de pagina o de Business Manager.", "Resaltar campos."),
            ("1:10-2:00", "El token debe tener permisos suficientes y duracion adecuada. Si se usa un token temporal, la integracion puede funcionar al inicio y fallar despues. Por eso se solicita token de larga duracion.", "Mostrar campo token en password."),
            ("2:00-2:45", "Cuando guardas Meta Ads Insights, el sistema valida y conserva la configuracion en staging mientras Simplia termina la activacion de Chatwoot. El cliente no tiene que configurar Chatwoot para esto.", "Mostrar guardar y estado configurado."),
            ("2:45-3:25", "Este mismo token se reutiliza luego para Meta CAPI, por eso conviene guardar primero Meta Ads Insights y despues avanzar a CAPI. Si el token esta mal, la segunda integracion tambien puede quedar bloqueada.", "Mostrar orden de acordeones."),
            ("3:25-4:00", "Antes de contactar soporte, verifica que el ID tenga el formato correcto, que el token no tenga espacios copiados y que pertenezca a la cuenta publicitaria correcta.", "Cerrar con checklist."),
        ],
    },
    {
        "num": 8,
        "title": "Integracion Meta CAPI",
        "section": "Integraciones",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Gerencia, marketing o responsable de medicion",
        "objective": "Explicar la relacion entre Meta CAPI, eventos de conversion y configuracion previa de Meta Ads.",
        "description": "Guia para ingresar Dataset ID y entender que eventos puede enviar la plataforma.",
        "screen": "Tarjeta Meta CAPI, Dataset ID, estados de guardado y ejemplos de citas/ventas.",
        "common": "Intentar guardar antes de Meta Ads; usar ID de pixel equivocado; no tener sitio web en fuentes; esperar que CAPI arregle campanas automaticamente.",
        "commercial_note": "Enfatizar medicion y atribucion, sin prometer resultados de performance automaticos.",
        "script": [
            ("0:00-0:25", "Meta CAPI significa Meta Conversions API. En SimpliaLeads se usa para enviar eventos importantes, como citas o ventas, hacia Meta cuando la configuracion lo permite.", "Mostrar tarjeta Meta CAPI."),
            ("0:25-1:10", "Antes de guardar CAPI, Meta Ads Insights debe estar configurado porque ambos usan el token de Meta. Si el paso anterior no esta listo, esta tarjeta aparecera bloqueada o mostrara que debes guardar primero el token.", "Mostrar dependencia."),
            ("1:10-1:55", "El dato principal aqui es el Dataset ID. Este identificador viene desde Meta Events Manager. No es necesariamente el mismo ID de la cuenta publicitaria; debe corresponder al dataset donde quieres recibir eventos.", "Resaltar campo Dataset ID."),
            ("1:55-2:40", "El sistema completa automaticamente algunos valores, como la URL de origen del evento y el nombre del sistema, usando el sitio web y el nombre del proyecto. Por eso es importante que el onboarding tenga sitio web registrado.", "Mostrar event_source_url/system_name automaticos."),
            ("2:40-3:20", "CAPI no sustituye la gestion comercial ni garantiza que una campana mejore sola. Su objetivo es mejorar trazabilidad de conversiones para que marketing tenga senales mas completas.", "Mostrar ejemplo de cita/venta enviada."),
            ("3:20-4:00", "Si algo falla, revisa tres puntos: Meta Ads guardado, Dataset ID correcto y sitio web disponible en fuentes. Si todo parece correcto, contacta soporte con captura del error.", "Cerrar con checklist."),
        ],
    },
    {
        "num": 9,
        "title": "Integracion Google Calendar",
        "section": "Integraciones",
        "status": "Condicional",
        "duration": "4 min",
        "audience": "Negocios con objetivo de reuniones/Google Meet",
        "objective": "Explicar cuando aplica Google Calendar y como completar OAuth.",
        "description": "Guia condicional para clientes cuyo flujo requiere reuniones y conexion con calendario.",
        "screen": "Tarjeta Google Calendar, redirect URL, Client ID, Client Secret y boton conectar.",
        "common": "Intentar configurar Calendar sin objetivo de reuniones; no pegar redirect URI; perder refresh token por no usar consentimiento offline.",
        "commercial_note": "Explicar solo lo que el cliente debe hacer; no profundizar en Google Cloud mas de lo necesario.",
        "script": [
            ("0:00-0:25", "Este video solo aplica si tu negocio trabaja con reuniones, por ejemplo Google Meet. Si tu flujo es de citas presenciales o seguimiento manual, puede que Google Calendar no aparezca como requisito.", "Mostrar requisito condicional."),
            ("0:25-1:10", "La integracion permite conectar un calendario para gestionar disponibilidad y reuniones. La pantalla muestra una OAuth Redirect URL que debes copiar en tu configuracion de Google Cloud.", "Mostrar redirect URL."),
            ("1:10-2:00", "Despues se ingresan Client ID y Client Secret. Estos datos pertenecen al cliente OAuth de Google. Si los datos no coinciden con la redirect URL autorizada, la conexion puede fallar.", "Mostrar campos Client ID/Secret."),
            ("2:00-2:45", "Cuando guardas la credencial, falta un segundo paso: conectar con Google. Ese boton abre la autorizacion de Google para conceder permisos de calendario. La conexion termina cuando vuelves a SimpliaLeads con estado conectado.", "Mostrar boton conectar."),
            ("2:45-3:25", "El sistema solicita permisos de calendario porque necesita leer o crear eventos segun el flujo. No se usa para configurar Chatwoot ni para acceder a informacion fuera del alcance de agenda.", "Mostrar permiso de calendario."),
            ("3:25-4:00", "Si falla, revisa redirect URI, Client ID, Client Secret y que estes usando la cuenta de Google correcta. Luego contacta soporte con captura y el paso donde se detuvo.", "Cerrar con troubleshooting."),
        ],
    },
    {
        "num": 10,
        "title": "Como leer Estrategia",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia",
        "objective": "Explicar la salud comercial general y los KPIs principales.",
        "description": "Lectura de leads, calificados, citas, ventas, conversion, ganancias y datos en cero.",
        "screen": "Tab Estrategia, resumen de negocio y tarjetas KPI.",
        "common": "Comparar periodos distintos; interpretar cero como error; confundir lead total con SQL.",
        "commercial_note": "Usar preguntas ejecutivas: 'que esta pasando con mi negocio este mes?'.",
        "script": [
            ("0:00-0:25", "La seccion Estrategia responde una pregunta central: como esta funcionando mi negocio comercialmente en el periodo seleccionado.", "Mostrar tab Estrategia."),
            ("0:25-1:15", "Primero revisa filtros de fecha y canal. Los numeros de Estrategia dependen de esos filtros. Si miras julio completo veras una lectura distinta a los ultimos siete dias.", "Mostrar filtros."),
            ("1:15-2:05", "Total Leads muestra volumen de prospectos entrantes. Leads calificados o SQLs representan oportunidades que cumplen criterios comerciales. No son lo mismo: volumen alto sin calificacion puede indicar ruido o mala calidad.", "Mostrar tarjetas de leads y SQLs."),
            ("2:05-2:55", "Luego revisa citas, ventas y conversion. La conversion ayuda a entender si el volumen se transforma en avance real. Si hay muchos leads pero pocas citas, el problema puede estar en calidad, respuesta o proceso.", "Mostrar conversion a cita/venta."),
            ("2:55-3:35", "Ganancias o montos ayudan a conectar actividad con resultado economico. Si la data no esta completa, interpreta esta metrica como referencia operativa, no como contabilidad final.", "Mostrar tarjeta de ventas/ganancias si existe."),
            ("3:35-4:30", "Si ves datos en cero, revisa primero fecha, canal, integracion y si existen leads en esa etapa. Solo despues de validar esos puntos conviene pedir soporte.", "Cerrar con checklist de datos en cero."),
        ],
    },
    {
        "num": 11,
        "title": "Como leer Embudo",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia y marketing",
        "objective": "Ensenar a detectar donde se pierden oportunidades.",
        "description": "Lectura de etapas, tasas de conversion, cuellos de botella y perdida por etapa.",
        "screen": "Tab Embudo y componentes de funnel.",
        "common": "Esperar embudo lleno con pocos datos; comparar campanas sin volumen; asumir que toda perdida es culpa del equipo.",
        "commercial_note": "Traducir a decision: donde invertir, donde mejorar respuesta, donde capacitar.",
        "script": [
            ("0:00-0:25", "El Embudo responde: en que etapa se estan quedando mis leads y donde se pierden oportunidades.", "Mostrar tab Embudo."),
            ("0:25-1:10", "Igual que en Estrategia, empieza por fecha y canal. Un embudo por todos los canales muestra panorama general; un embudo por canal ayuda a detectar si una fuente trae mejor calidad.", "Mostrar filtros por canal."),
            ("1:10-2:00", "Lee el embudo por etapas: entrada, calificacion, cita, venta o las etapas configuradas. La caida entre etapas indica donde se esta perdiendo volumen.", "Mostrar funnel visual."),
            ("2:00-2:45", "Si hay muchos leads al inicio y pocos calificados, revisa segmentacion y calidad. Si hay calificados pero pocas citas, revisa respuesta, agenda o seguimiento humano.", "Mostrar ejemplo de caidas."),
            ("2:45-3:30", "Un embudo vacio puede significar que no hay datos en el periodo, que el canal seleccionado no tiene leads o que las integraciones aun no entregan informacion historica suficiente.", "Mostrar estado vacio o filtros."),
            ("3:30-4:30", "La accion esperada de Gerencia es escoger un cuello de botella y asignar una mejora concreta: cambiar pauta, ajustar criterios, capacitar al equipo o revisar seguimiento.", "Cerrar con plan de accion."),
        ],
    },
    {
        "num": 12,
        "title": "Como usar Operacion",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia y responsables operativos",
        "objective": "Controlar velocidad de respuesta, responsables y salud operativa.",
        "description": "Explica tiempos de respuesta, leads sin respuesta, asignaciones y desempeno operativo.",
        "screen": "Tab Operacion y componentes de eficiencia.",
        "common": "Ver operacion como reporte historico solamente; no actuar sobre leads sin respuesta; interpretar tiempos sin contexto de horario.",
        "commercial_note": "Enfatizar que es una pantalla para corregir operacion, no solo mirar numeros.",
        "script": [
            ("0:00-0:25", "Operacion responde una pregunta diaria: mi equipo esta respondiendo y gestionando bien los leads?", "Mostrar tab Operacion."),
            ("0:25-1:10", "El primer indicador a revisar es tiempo de respuesta. Una respuesta lenta puede reducir conversion, especialmente en canales donde el prospecto espera atencion inmediata.", "Mostrar gauge o KPI de respuesta."),
            ("1:10-1:55", "Luego mira leads sin respuesta. Estos casos deben revisarse rapido porque pueden representar oportunidades perdidas o conversaciones que necesitan intervencion humana.", "Mostrar lista o KPI de leads sin respuesta."),
            ("1:55-2:40", "Tambien revisa responsables y asignacion. Si un responsable concentra demasiados leads, la demora puede ser problema de carga, no de actitud individual.", "Mostrar responsables/desempeno."),
            ("2:40-3:25", "Interpreta los datos con contexto: horario, volumen, canal y tipo de lead. No es lo mismo un lead entrante fuera de horario que un lead ignorado durante el dia laboral.", "Mostrar filtros/periodo."),
            ("3:25-4:30", "La accion esperada es clara: reasignar, priorizar, contactar leads pendientes y revisar con el equipo los casos de demora. Si detectas error de datos, levanta soporte con modulo, periodo y captura.", "Cerrar con accion operativa."),
        ],
    },
    {
        "num": 13,
        "title": "Como usar Seguimiento",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "5 min",
        "audience": "Operacion, ventas y gerencia",
        "objective": "Explicar la cola diaria y las acciones humanas esperadas.",
        "description": "Cubre cola de trabajo, prioridades, estados, citas, seguimiento humano y venta manual.",
        "screen": "Tab Seguimiento, cola de leads, filtros, cambios de estado y venta manual.",
        "common": "Usar seguimiento como lista pasiva; cambiar estados sin revisar conversacion; registrar venta sin evidencia.",
        "commercial_note": "Convertirlo en rutina: 'esta es la lista de trabajo del dia'.",
        "script": [
            ("0:00-0:25", "Seguimiento es la pantalla mas operativa del dashboard. Responde: que leads necesitan accion humana hoy?", "Mostrar tab Seguimiento."),
            ("0:25-1:05", "La cola diaria ordena leads que requieren revision, contacto, cambio de estado o seguimiento. No es solo un reporte; es una lista de trabajo.", "Mostrar cola de leads."),
            ("1:05-1:55", "Antes de actuar, usa filtros de prioridad, estado, canal o responsable. Esto permite concentrarse en los leads mas urgentes o en los que pertenecen a un asesor especifico.", "Mostrar filtros de cola."),
            ("1:55-2:45", "Para cada lead, revisa el contexto antes de cambiar estado. Si existe historial de mensajes, primero valida que paso en la conversacion. Cambiar estados sin contexto puede contaminar el dashboard.", "Abrir detalle/historial si disponible."),
            ("2:45-3:35", "Cuando un lead avanza, registra la accion correcta: seguimiento humano, cita, venta manual u otro estado configurado. Cada cambio alimenta metricas de operacion, rendimiento y conversion.", "Mostrar cambio de estado y venta manual."),
            ("3:35-4:25", "Si una accion dispara Meta CAPI, la plataforma puede enviar eventos como cita o venta a Meta cuando la configuracion este lista. Si CAPI falla, el cambio se guarda, pero se reporta el fallo para revisar medicion.", "Mostrar mensaje o referencia CAPI."),
            ("4:25-5:00", "La recomendacion es revisar Seguimiento todos los dias. Gerencia puede usarlo para detectar carga, prioridades y oportunidades que no deben quedar sin accion.", "Cerrar con rutina diaria."),
        ],
    },
    {
        "num": 14,
        "title": "Como revisar Conversaciones",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Operacion, ventas, gerencia y soporte",
        "objective": "Auditar historial y contexto de leads.",
        "description": "Explica busqueda, listado, canal, estado, producto, URL y auditoria.",
        "screen": "Tab Conversaciones, listado, filtros, busqueda e historial.",
        "common": "Tomar decisiones sin leer historial; buscar solo por nombre exacto; confundir conversacion con ticket de soporte.",
        "commercial_note": "Enfatizar control y transparencia del historial comercial.",
        "script": [
            ("0:00-0:25", "Conversaciones sirve para auditar que paso con un lead. Responde: cual es el historial y contexto antes de tomar una decision?", "Mostrar tab Conversaciones."),
            ("0:25-1:10", "Puedes buscar por nombre, telefono, identificador u otros datos disponibles. Si no encuentras un lead, prueba con otra referencia o cambia filtros de fecha y canal.", "Mostrar busqueda."),
            ("1:10-1:55", "En el listado revisa canal, estado, producto o informacion disponible. Esto ayuda a entender de donde vino el lead y que tipo de interaccion tuvo.", "Mostrar columnas/metadata."),
            ("1:55-2:45", "Al abrir una conversacion, lee el historial antes de actualizar seguimiento o reportar un problema. La conversacion puede explicar por que un lead no avanzo o por que se descalifico.", "Abrir historial."),
            ("2:45-3:30", "Conversaciones no reemplaza el soporte interno. Si detectas un error tecnico o dato incorrecto, usa soporte indicando el modulo, lead, periodo y captura. La conversacion es evidencia para revisar.", "Mostrar ejemplo de dato para soporte."),
            ("3:30-4:30", "La rutina recomendada es usar Conversaciones para auditorias puntuales: reclamos, ventas, citas, leads de alto valor o dudas del equipo comercial.", "Cerrar con casos de uso."),
        ],
    },
    {
        "num": 15,
        "title": "Como leer Rendimiento Humano",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Gerencia y lideres comerciales",
        "objective": "Medir intervencion humana, citas, ventas y conversion por equipo.",
        "description": "Explica como evaluar desempeno humano sin aislarlo del volumen y calidad de leads.",
        "screen": "Tab Rendimiento Humano y KPIs de citas/ventas/asesores.",
        "common": "Comparar asesores con cargas distintas; juzgar conversion sin canal/calidad; mirar total vendido sin ticket promedio.",
        "commercial_note": "Cuidar tono: no es una pantalla para culpar, es para gestionar capacidad y mejora.",
        "script": [
            ("0:00-0:25", "Rendimiento Humano responde: que tan bien convierte mi equipo cuando hay intervencion humana?", "Mostrar tab Rendimiento Humano."),
            ("0:25-1:10", "Revisa citas, ventas, total vendido, ticket promedio y conversion. Estas metricas muestran resultado, pero deben leerse junto con volumen y calidad de leads.", "Mostrar KPIs."),
            ("1:10-1:55", "Si comparas responsables, valida que tengan cargas similares. Un asesor con mas leads frios puede convertir menos aunque este trabajando correctamente.", "Mostrar comparacion por responsable."),
            ("1:55-2:40", "El ticket promedio ayuda a diferenciar cantidad de ventas de valor vendido. A veces menos ventas con mayor ticket pueden ser mejor resultado comercial.", "Mostrar ticket promedio/ventas."),
            ("2:40-3:25", "Usa esta pantalla semanalmente para detectar necesidad de capacitacion, reasignacion o cambios de proceso. No la uses sola para evaluar desempeno individual sin revisar Conversaciones y Seguimiento.", "Mostrar enlaces conceptuales a otras tabs."),
            ("3:25-4:00", "La accion esperada es escoger una mejora: mejores guiones, mayor velocidad, reasignacion de leads o revision de canales que traen baja calidad.", "Cerrar con accion gerencial."),
        ],
    },
    {
        "num": 16,
        "title": "Como leer Tendencias y Calidad",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "5 min",
        "audience": "Gerencia y marketing",
        "objective": "Analizar patrones por canal, campana, tiempo y calidad de leads.",
        "description": "Une Tendencias y Calidad para una lectura compacta de patrones, scoring y calidad.",
        "screen": "Tabs Tendencias y Calidad, graficos de canal/campana/scoring.",
        "common": "Tomar decisiones con pocos datos; confundir volumen con calidad; asumir que un canal malo siempre debe apagarse.",
        "commercial_note": "Enfocar en decisiones de marketing y proceso, no en terminologia tecnica de scoring.",
        "script": [
            ("0:00-0:25", "Tendencias y Calidad responden dos preguntas conectadas: de donde vienen los mejores leads y que patrones se repiten en el tiempo?", "Mostrar tabs Tendencias y Calidad."),
            ("0:25-1:10", "En Tendencias revisa canales, campanas y picos de ingreso. El objetivo es detectar si el volumen sube o baja por fuente, periodo o accion comercial.", "Mostrar graficos de tendencia/canal."),
            ("1:10-1:55", "No confundas volumen con calidad. Un canal puede traer muchos leads, pero pocos calificados. Por eso se complementa con Calidad o Scoring.", "Cambiar a Calidad."),
            ("1:55-2:45", "Calidad muestra como se distribuyen los leads segun criterios configurados. Sirve para priorizar seguimiento, revisar campanas y detectar entradas que no cumplen perfil comercial.", "Mostrar scoring/distribucion."),
            ("2:45-3:35", "Si una campana trae leads de bajo score, no significa apagarla automaticamente. Primero revisa mensaje, segmentacion, formulario, oferta y respuesta comercial.", "Mostrar ejemplo por campana."),
            ("3:35-4:25", "La lectura correcta combina tres cosas: canal, calidad y conversion. Si un canal trae menos volumen pero convierte mejor, puede merecer mas atencion que uno mas grande y menos calificado.", "Mostrar comparativa conceptual."),
            ("4:25-5:00", "La accion esperada es llevar hallazgos a marketing y ventas: ajustar campanas, mejorar preguntas de calificacion o priorizar leads con mayor probabilidad de cierre.", "Cerrar con plan de accion."),
        ],
    },
    {
        "num": 17,
        "title": "Como descargar y usar Reportes",
        "section": "Dashboard",
        "status": "Grabable ahora",
        "duration": "4-5 min",
        "audience": "Gerencia, marketing y operaciones",
        "objective": "Explicar exportaciones, reportes gerenciales, reportes de calidad y reportes programados.",
        "description": "Guia para usar Reportes sin perder contexto de filtros y periodo.",
        "screen": "Tab Reportes, exportaciones, perfiles de reporte y programacion.",
        "common": "Descargar sin revisar periodo; enviar reporte equivocado al perfil; esperar analisis de IA sin contexto de empresa.",
        "commercial_note": "Resaltar que los reportes ayudan a tomar decisiones en menos tiempo.",
        "script": [
            ("0:00-0:25", "Reportes ayuda a convertir la informacion del dashboard en archivos y analisis compartibles para Gerencia, marketing u operacion.", "Mostrar tab Reportes."),
            ("0:25-1:10", "Antes de generar o descargar, confirma filtros: periodo, canal y modulo. El reporte refleja lo que estas mirando o el perfil configurado, por eso el contexto importa.", "Mostrar filtros."),
            ("1:10-1:55", "Los reportes manuales permiten exportar informacion para revision puntual. Utilizalos cuando necesitas enviar evidencia, analizar fuera de la plataforma o compartir con un equipo.", "Mostrar exportacion."),
            ("1:55-2:45", "Los perfiles criticos, como operaciones diarias o calidad de marketing, organizan la informacion para un objetivo. No todos los roles ven los mismos perfiles, porque algunos reportes son mas sensibles.", "Mostrar perfiles/roles."),
            ("2:45-3:35", "Si hay reportes con IA, la calidad depende del contexto de empresa y de la data disponible. Si faltan columnas o datos, el reporte debe indicarlo en vez de inventar informacion.", "Mostrar configuracion/contexto si disponible."),
            ("3:35-4:25", "Para reportes programados, revisa frecuencia, destinatarios y objetivo. Evita enviar reportes automaticos a correos que no necesitan esa informacion.", "Mostrar tabla de programados."),
            ("4:25-4:50", "La recomendacion es usar reportes para cierre semanal o mensual, siempre con periodo validado y una decision esperada.", "Cerrar con uso recomendado."),
        ],
    },
    {
        "num": 18,
        "title": "Facturacion, planes, SQLs y WhatsApp",
        "section": "Facturacion",
        "status": "Futuro / pendiente de pantalla",
        "duration": "4 min",
        "audience": "Gerencia y administracion del cliente",
        "objective": "Dejar aprobada la explicacion de consumo, plan, SQLs, WhatsApp y solicitudes, aunque la vista cliente sea futura.",
        "description": "Guion preliminar para la futura pantalla cliente de facturacion.",
        "screen": "Pantalla futura de Facturacion; por ahora, usar mockup o indicar pendiente.",
        "common": "Confundir estimado con factura final; creer que todo lead es SQL; no entender mensajes WhatsApp incluidos; pedir cambio de plan por chat sin registro.",
        "commercial_note": "Este video debe grabarse cuando la pantalla final exista; mantener como script de aprobacion.",
        "script": [
            ("0:00-0:25", "Este video corresponde al modulo futuro de Facturacion. La explicacion queda aprobada desde ahora, pero la grabacion final debe hacerse cuando la pantalla cliente este implementada.", "Mostrar badge Proximamente o mockup."),
            ("0:25-1:10", "La pantalla debe mostrar el plan actual, ciclo, estado de suscripcion y fecha de proximo corte o cobro estimado. El objetivo es que Gerencia entienda su situacion en menos de treinta segundos.", "Mostrar seccion plan/ciclo."),
            ("1:10-1:55", "SQLs son leads calificados segun criterios comerciales. No todo lead entrante es SQL. El consumo debe diferenciar incluidos, usados y extras estimados para evitar reclamos.", "Mostrar medidor SQLs."),
            ("1:55-2:35", "WhatsApp se mide por mensajes salientes no privados dentro del periodo, segun reglas del plan. Igual que SQLs, debe mostrarse incluido, usado y posible extra.", "Mostrar medidor WhatsApp."),
            ("2:35-3:20", "Los montos del periodo son estimados hasta cierre. La factura o documento final depende del cierre del ciclo y revision administrativa. Por eso el texto debe diferenciar estimado de valor final.", "Mostrar disclaimer."),
            ("3:20-4:00", "Cambios de plan, cancelacion o reclamos deben quedar registrados como solicitud. En MVP no se prometen cambios informales por WhatsApp sin validacion interna.", "Cerrar con solicitud trazable."),
        ],
    },
    {
        "num": 19,
        "title": "Equipo, permisos y ajustes",
        "section": "Ajustes",
        "status": "Parcial / futuro",
        "duration": "4 min",
        "audience": "Company owner, company admin y gerencia",
        "objective": "Explicar invitaciones, roles y ajustes futuros de cuenta.",
        "description": "Guion para modulo de equipo existente y ajustes futuros de la plataforma.",
        "screen": "Pantalla Equipo actual y futuro modulo Ajustes en sidebar.",
        "common": "Invitar usuarios con rol incorrecto; dar permisos de admin por comodidad; esperar ajustes no implementados.",
        "commercial_note": "Enfatizar seguridad y control: cada usuario con el permiso que necesita.",
        "script": [
            ("0:00-0:25", "Este video cubre Equipo y Ajustes. Equipo ya existe para usuarios con permisos administrativos; Ajustes queda contemplado como modulo futuro.", "Mostrar sidebar Equipo/Ajustes."),
            ("0:25-1:10", "Desde Equipo, un administrador puede invitar usuarios por correo y asignar rol. No todos los usuarios necesitan acceso completo; el rol debe corresponder al trabajo real de la persona.", "Mostrar /team."),
            ("1:10-2:00", "Roles como operator, marketing o viewer limitan que tabs puede ver cada usuario. Esto protege informacion y evita que personas operativas entren a configuraciones que no necesitan.", "Mostrar tabla simple de roles."),
            ("2:00-2:45", "Company owner y company admin tienen mas visibilidad. Deben usarse para responsables reales, no como rol por defecto. Platform admin corresponde a Simplia, no al cliente.", "Resaltar roles admin."),
            ("2:45-3:25", "El modulo Ajustes futuro debera concentrar configuraciones de cuenta, preferencias, posiblemente datos de empresa y otras opciones. Hasta que exista, cualquier cambio sensible se solicita a soporte.", "Mostrar badge Proximamente."),
            ("3:25-4:00", "La regla es simple: invita solo a quien corresponde, asigna el menor permiso suficiente y reporta ajustes pendientes por el canal de soporte con contexto.", "Cerrar con checklist."),
        ],
    },
    {
        "num": 20,
        "title": "Soporte y problemas comunes",
        "section": "Soporte",
        "status": "Grabable ahora",
        "duration": "4 min",
        "audience": "Todos los usuarios",
        "objective": "Explicar como usar Ayuda, FAQs y WhatsApp por empresa antes de escalar.",
        "description": "Guia para pedir soporte con contexto y entender el flujo MVP.",
        "screen": "Centro de Ayuda, FAQs, bloque soporte, WhatsApp prellenado y reglas de escalamiento.",
        "common": "Enviar 'no funciona' sin modulo ni captura; pedir cambios tecnicos por chat sin registro; usar WhatsApp como fuente oficial.",
        "commercial_note": "Mantener tono cercano: soporte ayuda mejor cuando llega informacion completa.",
        "script": [
            ("0:00-0:25", "En este video veremos como pedir soporte correctamente y como resolver dudas comunes antes de escribir al equipo.", "Mostrar Centro de Ayuda."),
            ("0:25-1:10", "El primer paso siempre es Ayuda. Busca el video del modulo o revisa FAQs. Muchas dudas de filtros, datos en cero, reportes o conceptos como SQL pueden resolverse en menos de dos minutos.", "Mostrar buscador/FAQs."),
            ("1:10-1:55", "Si la duda continua, usa Contactar soporte. El mensaje debe incluir empresa, modulo, descripcion breve, captura si aplica y urgencia. Esto evita conversaciones largas para entender el problema.", "Mostrar plantilla WhatsApp."),
            ("1:55-2:40", "Durante el MVP, los primeros clientes pueden tener un grupo de WhatsApp por empresa. WhatsApp es canal de conversacion, pero no es la fuente oficial de gestion. Los casos relevantes deben registrarse internamente como tickets.", "Mostrar reglas de soporte."),
            ("2:40-3:20", "Debes pedir soporte si hay error tecnico, datos que no cuadran despues de revisar filtros, problemas de acceso, facturacion, cambio de plan, cancelacion o configuracion. Para una duda simple, primero revisa el tutorial correspondiente.", "Mostrar categorias de casos."),
            ("3:20-4:00", "La meta es ayudarte mas rapido y mejorar la plataforma. Si una duda se repite, Simplia la convertira en FAQ, video o mejora de producto.", "Cerrar con aprendizaje continuo."),
        ],
    },
]

FAQS = {
    "Acceso y navegacion": [
        ("Donde ingreso a SimpliaLeads?", "Desde el enlace enviado por Simplia despues del registro y activacion correspondiente."),
        ("Por que cambian los numeros cuando cambio fechas?", "Porque todas las metricas se recalculan segun el periodo seleccionado."),
        ("Que hago si no veo una seccion?", "Revisa tu rol. Algunos perfiles ven solo las tabs necesarias para su trabajo."),
    ],
    "Onboarding": [
        ("Por que debo completar fuentes y contexto?", "Porque ese contexto ayuda a configurar el asistente y entender mejor el negocio."),
        ("Que pasa cuando termino el onboarding?", "Simplia recibe aviso para terminar la activacion tecnica y conectar Chatwoot desde el portal interno."),
        ("Puedo entrar al dashboard antes de terminar?", "No. El dashboard se habilita cuando las integraciones y la activacion de Simplia estan listas."),
    ],
    "Integraciones": [
        ("Que integraciones configura el cliente?", "Meta Ads Insights, Meta CAPI y Google Calendar si aplica por objetivo de reuniones."),
        ("Debo configurar Chatwoot o WhatsApp?", "No. Chatwoot y la conexion operativa de WhatsApp los gestiona Simplia."),
        ("Debo poner una API key de OpenAI?", "No en el flujo actual. Simplia asume esa configuracion globalmente."),
    ],
    "Dashboard y datos": [
        ("Por que veo datos en cero?", "Puede ser por fechas, canal, integracion pendiente, falta de leads o una etapa sin movimientos."),
        ("Que es un SQL?", "Un lead calificado que cumple criterios comerciales definidos para seguimiento o conversion."),
        ("Cada cuanto debo revisar el dashboard?", "Seguimiento y Conversaciones a diario; Estrategia, Embudo y Operacion semanalmente; Tendencias y Reportes al cierre de periodo."),
    ],
    "Reportes": [
        ("Que reporte usa Gerencia?", "El reporte gerencial o ejecutivo, con periodo y filtros validados."),
        ("Puedo exportar informacion?", "Si, desde los modulos donde existe exportacion y segun permisos del usuario."),
        ("Que pasa si falta data en un reporte?", "El reporte debe indicar la limitacion; no debe inventar informacion."),
    ],
    "Facturacion y SQLs": [
        ("Que significa consumo estimado?", "Es una lectura operativa antes del cierre final del periodo."),
        ("Que pasa si supero mis SQLs incluidos?", "Se calcula un posible extra segun el plan vigente, sujeto a cierre y revision."),
        ("Como pido cambio de plan?", "Debe quedar como solicitud trazable; no como promesa informal por chat."),
    ],
    "Equipo y ajustes": [
        ("Quien puede invitar usuarios?", "Company owner, company admin o perfiles administrativos permitidos."),
        ("Que rol debo asignar?", "El menor permiso suficiente: operator para operacion, marketing para analisis de campanas, viewer para lectura."),
        ("Donde cambio ajustes de cuenta?", "El modulo Ajustes esta contemplado como futuro; por ahora se solicita a soporte."),
    ],
    "Soporte": [
        ("Cual es el primer paso si tengo una duda?", "Revisar Ayuda: videos, FAQs y seccion del modulo correspondiente."),
        ("Que debo enviar a soporte?", "Empresa, modulo, descripcion, captura si aplica y urgencia."),
        ("WhatsApp es el sistema oficial de soporte?", "No. WhatsApp es canal de conversacion; los casos relevantes se registran internamente como tickets."),
    ],
}


def add_cover(doc: Document) -> None:
    if LOGO.exists():
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run().add_picture(str(LOGO), width=Inches(1.25))

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_before = Pt(22)
    title.paragraph_format.space_after = Pt(8)
    run = title.add_run("Plan de Centro de Ayuda, Soporte y Videos")
    set_run(run, size=24, bold=True, color=NAVY)

    subtitle = doc.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.paragraph_format.space_after = Pt(22)
    run = subtitle.add_run("SimpliaLeads MVP | Documento para aprobacion")
    set_run(run, size=14, color=MUTED)

    add_label_table(
        doc,
        [
            ("Producto", "SimpliaLeads - Control Comercial"),
            ("Proposito", "Aprobar navegacion lateral, Centro de Ayuda, catalogo de videos, FAQs y scripts de grabacion."),
            ("Version", "v1.0"),
            ("Fecha", date(2026, 7, 17).strftime("%d/%m/%Y")),
            ("Estado", "Borrador completo para revision de jefatura"),
            ("Fuente", "Roadmap MVP, documentos DOC-07/DOC-08/DOC-11/DOC-13 y estado real del repositorio."),
        ],
    )

    add_para(doc, "Decision solicitada: Aprobar el enfoque de sidebar global, la estructura de Ayuda y el contenido de videos para iniciar produccion sin dejar huecos de alcance.")
    doc.add_page_break()


def add_intro_sections(doc: Document) -> None:
    add_h1(doc, "1. Resumen ejecutivo")
    add_para(doc, "Este documento define la propuesta completa para el Centro de Ayuda de SimpliaLeads MVP. No es solamente una lista de videos: especifica donde vive la ayuda dentro del producto, que seccion explica cada parte del flujo, que videos se grabaran ahora, cuales quedan contemplados como futuros y que debe decir cada guion de inicio a fin.")
    add_para(doc, "La recomendacion es convertir el espacio izquierdo de la app autenticada en una navegacion lateral global. Esa navegacion ordena el producto como SaaS: Dashboard para metricas, Onboarding para alta, Ayuda para capacitacion y soporte, y modulos futuros como Facturacion y Ajustes marcados como Proximamente.")
    add_para(doc, "El Centro de Ayuda funcionara como primera linea de autoservicio. El usuario debe encontrar videos cortos, FAQs y rutas por modulo antes de escalar al canal humano. Durante el MVP, el soporte humano se mantiene por WhatsApp por empresa, pero los casos relevantes deben registrarse internamente para alimentar FAQs, videos y backlog.")

    add_h1(doc, "2. Mapa de navegacion lateral")
    add_status_table(
        doc,
        [
            ["Item", "Ruta", "Estado", "Comportamiento"],
            ["Dashboard", "/", "Existente", "Muestra el dashboard actual con tabs internas: Estrategia, Embudo, Operacion, Seguimiento, Rendimiento, Tendencias, Calidad, Conversaciones y Reportes."],
            ["Onboarding", "/onboarding-bre", "Existente", "Permite completar o revisar el flujo BRE. En clientes activos puede servir como referencia del alta."],
            ["Ayuda", "/ayuda", "Nuevo", "Abre el Centro de Ayuda con videos, FAQs, integraciones, soporte y guias por modulo."],
            ["Facturacion", "/facturacion", "Proximamente", "Visible como modulo futuro. El contenido se documenta en Ayuda, pero la pantalla se implementa despues."],
            ["Ajustes", "/ajustes", "Proximamente", "Visible como modulo futuro. Incluira configuraciones de cuenta, permisos y preferencias cuando existan."],
        ],
        [1.35, 1.15, 1.15, 2.85],
    )

    add_h1(doc, "3. Estructura de la pagina Ayuda")
    add_status_table(doc, HELP_SECTIONS, [1.25, 3.1, 2.15])

    add_h1(doc, "4. Catalogo completo de videos")
    add_para(doc, "El catalogo combina los 12 videos canónicos del roadmap con videos de onboarding, integraciones y modulos futuros contemplados. Los videos futuros tienen script preliminar, pero no deben grabarse con pantalla final hasta que exista la funcionalidad.")
    add_status_table(doc, VIDEO_ROWS, [0.4, 2.35, 1.45, 1.35, 0.95], LIGHT_BLUE)

    add_h1(doc, "5. Reglas de contenido")
    for item in [
        "No presentar TikTok como integracion self-service.",
        "No presentar WhatsApp ni Chatwoot como configuraciones que el cliente hace por su cuenta; Simplia las activa desde el portal interno.",
        "No incluir OpenAI como dato que el cliente deba configurar en el flujo actual.",
        "Distinguir claramente entre videos grabables ahora, videos condicionales y videos futuros.",
        "Mantener cada video por debajo de cinco minutos. Si un tema crece, se divide o se recorta.",
        "Los guiones estan escritos con tono tecnico claro para que luego puedan convertirse a tono mas comercial.",
    ]:
        add_bullet(doc, item)


def add_video_scripts(doc: Document) -> None:
    add_h1(doc, "6. Fichas y scripts completos")
    add_para(doc, "En cada ficha, la columna Voz en off contiene el texto narrado completo. La columna Pantalla / accion indica que debe grabarse o destacarse durante esa parte del video.")

    for video in VIDEOS:
        doc.add_section(WD_SECTION.NEW_PAGE)
        add_h2(doc, f"Video {video['num']}. {video['title']}")
        add_label_table(
            doc,
            [
                ("Seccion", video["section"]),
                ("Estado", video["status"]),
                ("Duracion objetivo", video["duration"]),
                ("Audiencia", video["audience"]),
                ("Objetivo", video["objective"]),
                ("Descripcion", video["description"]),
                ("Pantalla o flujo", video["screen"]),
            ],
            label_width=1.55,
        )

        add_h3(doc, "Guion con timestamps")
        rows = [["Tiempo", "Voz en off - texto narrado completo", "Pantalla / accion"]]
        rows.extend([[time, voice, action] for time, voice, action in video["script"]])
        add_status_table(doc, rows, [1.0, 3.7, 1.8], PALE_AMBER)

        add_h3(doc, "Dudas que cubre")
        add_para(doc, video["common"])
        add_h3(doc, "Nota para ajuste comercial")
        add_para(doc, video["commercial_note"])


def add_faqs_and_acceptance(doc: Document) -> None:
    doc.add_section(WD_SECTION.NEW_PAGE)
    add_h1(doc, "7. FAQs por categoria")
    add_para(doc, "Estas FAQs son la base minima del Centro de Ayuda. Cada una debe enlazar al video relacionado cuando el modulo este disponible.")
    for category, questions in FAQS.items():
        add_h2(doc, category)
        rows = [["Pregunta", "Respuesta recomendada"]]
        rows.extend([[q, a] for q, a in questions])
        add_status_table(doc, rows, [2.35, 4.15], LIGHT_GRAY)

    add_h1(doc, "8. Soporte y escalamiento")
    add_para(doc, "El flujo recomendado es: Ayuda -> video o FAQ -> contacto a soporte si la duda continua. En el MVP, el canal humano principal sera WhatsApp por empresa para los primeros clientes, con email como fallback. WhatsApp es un canal de conversacion, no la fuente oficial de trazabilidad.")
    add_label_table(
        doc,
        [
            ("Mensaje prellenado", "Hola, necesito soporte con SimpliaLeads. Empresa: [nombre empresa]. Modulo: [modulo]. Problema: [descripcion]. Urgencia: [baja/media/alta]. Adjunto captura si aplica."),
            ("Ticket interno", "Todo caso de bug, datos, pago, plan, cancelacion, configuracion o seguimiento debe registrarse internamente."),
            ("Regla de mejora", "Si una duda se repite tres veces, debe evaluarse como candidata a FAQ, video o mejora de producto."),
            ("Email fallback", "soporte@simpliaconsulting.com"),
        ],
    )

    add_h1(doc, "9. Contenido futuro contemplado")
    add_para(doc, "Facturacion y Ajustes quedan visibles como Proximamente en la navegacion lateral. Sus videos ya tienen guion preliminar para aprobacion, pero la grabacion debe esperar la pantalla final para evitar material obsoleto.")
    for item in [
        "Facturacion: plan, consumo SQL, consumo WhatsApp, extras, estimado, historial y solicitudes.",
        "Ajustes: cuenta, permisos, usuarios, preferencias y posibles configuraciones futuras.",
        "Canal general y chatbot de soporte: diferido hasta que existan base de conocimiento y tickets suficientes.",
    ]:
        add_bullet(doc, item)

    add_h1(doc, "10. Criterios de aprobacion y produccion")
    for item in [
        "Sidebar aprobado con Dashboard, Onboarding, Ayuda, Facturacion Proximamente y Ajustes Proximamente.",
        "Centro de Ayuda aprobado con secciones Empieza aqui, Onboarding, Integraciones, Dashboard, Facturacion, Ajustes y Soporte.",
        "Catalogo de 20 videos aprobado, con estado y dependencia de cada video.",
        "Scripts revisados por responsable tecnico y convertidos a tono comercial antes de grabar.",
        "Videos grabables ahora producidos en Loom privado y vinculados en Ayuda.",
        "Videos futuros no se graban hasta que exista pantalla final.",
        "FAQs cargadas por categoria y enlazadas al video correspondiente.",
        "Boton Contactar soporte abre mensaje prellenado con empresa, modulo, problema y urgencia.",
    ]:
        add_number(doc, item)

    add_h1(doc, "11. Checklist final para grabacion")
    checklist = [
        ["Item", "Criterio"],
        ["Guion", "Texto aprobado y ajustado a tono comercial."],
        ["Pantalla", "Ambiente con datos demo o reales controlados, sin informacion sensible."],
        ["Duracion", "Entre 1 y 5 minutos por video."],
        ["Narracion", "Clara, directa y sin jerga tecnica innecesaria."],
        ["Cursor", "Movimientos lentos, senalando solo lo que se explica."],
        ["Privacidad", "Ocultar tokens, correos, telefonos, IDs sensibles y datos de clientes reales."],
        ["Publicacion", "Subir a Loom privado y pegar enlace en la tabla administrable del Centro de Ayuda."],
        ["QA", "Abrir video desde Ayuda, validar audio, resolucion, enlace y reproduccion mobile/desktop."],
    ]
    add_status_table(doc, checklist, [1.55, 4.95], LIGHT_BLUE)


def build() -> None:
    doc = Document()
    configure_document(doc)
    add_cover(doc)
    add_intro_sections(doc)
    add_video_scripts(doc)
    add_faqs_and_acceptance(doc)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
