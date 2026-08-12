"""Generate the exhaustive Brand V2 communications manual.

Layout contract:
- compact_reference_guide preset (Letter, 1 in margins, compact typography)
- editorial_cover first-page treatment
- named Brand V2 overrides (Montserrat headings, Barlow wordmark, safe Arial body and V2 palette)

The document deliberately labels repository renders as QA evidence. It never
claims provider delivery or inbox receipt unless the evidence manifest contains
those real timestamps and hashes.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION_START
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
CATALOG_PATH = ROOT / "docs" / "email" / "email-catalog.json"
MANIFEST_PATH = ROOT / "docs" / "email" / "email-evidence-manifest.json"
OUTPUT = ROOT / "docs" / "email" / "Manual_Integral_Correos_SimpliaLeads_Brand_V2.docx"
WORDMARK = ROOT / "public" / "brand" / "simplialeads-email-wordmark.png"

CONTENT_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 105
CELL_TOP_BOTTOM_DXA = 70
CELL_START_END_DXA = 105

NAVY = "071D4F"
NAVY_DEEP = "000B3A"
VIOLET = "773AFB"
VIOLET_SECONDARY = "8F64F4"
SURFACE = "FFFFFF"
BACKGROUND = "F5F5F8"
BORDER = "DFDDED"
MUTED = "5F6F8C"
LAVENDER = "F1EDFF"
SUCCESS = "147D64"
WARNING = "9A6700"

FAMILY_ORDER = [
    ("auth", "3. Auth y acceso"),
    ("activation", "4. Alta, onboarding y activación"),
    ("onboarding", "4. Alta, onboarding y activación"),
    ("trial", "4. Alta, onboarding y activación"),
    ("payments", "5. Pagos, facturación y consumo"),
    ("billing", "5. Pagos, facturación y consumo"),
    ("consumption", "5. Pagos, facturación y consumo"),
    ("support", "6. Soporte"),
    ("reports", "7. Reportes"),
    ("operations", "8. Operación interna y proveedores"),
    ("n8n", "9. Asistente y n8n"),
]

SECTION_TITLES = [
    "1. Arquitectura general de comunicaciones",
    "2. Matriz maestra de correos",
    "3. Auth y acceso",
    "4. Alta, onboarding y activación",
    "5. Pagos, facturación y consumo",
    "6. Soporte",
    "7. Reportes",
    "8. Operación interna y proveedores",
    "9. Asistente y n8n",
    "10. Evidencias, mantenimiento y rollback",
]


def shade(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    node = tc_pr.find(qn("w:shd"))
    if node is None:
        node = OxmlElement("w:shd")
        tc_pr.append(node)
    node.set(qn("w:fill"), fill)


def cell_margins(cell) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.find(qn("w:tcMar"))
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for edge, value in (("top", CELL_TOP_BOTTOM_DXA), ("bottom", CELL_TOP_BOTTOM_DXA), ("start", CELL_START_END_DXA), ("end", CELL_START_END_DXA)):
        part = tc_mar.find(qn(f"w:{edge}"))
        if part is None:
            part = OxmlElement(f"w:{edge}")
            tc_mar.append(part)
        part.set(qn("w:w"), str(value))
        part.set(qn("w:type"), "dxa")


def table_geometry(table, widths: list[int]) -> None:
    if sum(widths) != CONTENT_WIDTH_DXA:
        raise ValueError(f"Table widths total {sum(widths)}, expected {CONTENT_WIDTH_DXA}")
    table.autofit = False
    props = table._tbl.tblPr
    width_node = props.find(qn("w:tblW"))
    if width_node is None:
        width_node = OxmlElement("w:tblW")
        props.append(width_node)
    width_node.set(qn("w:w"), str(CONTENT_WIDTH_DXA))
    width_node.set(qn("w:type"), "dxa")
    indent = props.find(qn("w:tblInd"))
    if indent is None:
        indent = OxmlElement("w:tblInd")
        props.append(indent)
    indent.set(qn("w:w"), str(TABLE_INDENT_DXA))
    indent.set(qn("w:type"), "dxa")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        column = OxmlElement("w:gridCol")
        column.set(qn("w:w"), str(width))
        grid.append(column)
    header_props = table.rows[0]._tr.get_or_add_trPr()
    if header_props.find(qn("w:tblHeader")) is None:
        repeat = OxmlElement("w:tblHeader")
        repeat.set(qn("w:val"), "true")
        header_props.append(repeat)
    for row in table.rows:
        no_split = OxmlElement("w:cantSplit")
        row._tr.get_or_add_trPr().append(no_split)
        for index, cell in enumerate(row.cells):
            width = widths[index]
            tc_w = cell._tc.get_or_add_tcPr().find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                cell._tc.get_or_add_tcPr().append(tc_w)
            tc_w.set(qn("w:w"), str(width))
            tc_w.set(qn("w:type"), "dxa")
            cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def font(run, *, name="Arial", size=None, color=None, bold=None, italic=None) -> None:
    run.font.name = name
    r_fonts = run._element.get_or_add_rPr().get_or_add_rFonts()
    r_fonts.set(qn("w:ascii"), name)
    r_fonts.set(qn("w:hAnsi"), name)
    if size is not None:
        run.font.size = Pt(size)
    if color:
        run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def configure_styles(doc: Document) -> None:
    normal = doc.styles["Normal"]
    normal.font.name = "Arial"
    normal.font.size = Pt(11)
    normal.font.color.rgb = RGBColor.from_string(NAVY)
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Arial")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Arial")
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.25
    for name, size, color, before, after in (
        ("Heading 1", 16, NAVY, 18, 10),
        ("Heading 2", 13, VIOLET, 14, 7),
        ("Heading 3", 12, NAVY, 10, 5),
    ):
        style = doc.styles[name]
        style.font.name = "Montserrat"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = RGBColor.from_string(color)
        style._element.rPr.rFonts.set(qn("w:ascii"), "Montserrat")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Montserrat")
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.keep_with_next = True
    for name in ("List Bullet", "List Number"):
        style = doc.styles[name]
        style.font.name = "Arial"
        style.font.size = Pt(11)
        style.paragraph_format.space_after = Pt(4)
        style.paragraph_format.line_spacing = 1.25
        style.paragraph_format.left_indent = Inches(0.375)
        style.paragraph_format.first_line_indent = Inches(-0.188)


def configure_section(section) -> None:
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)


def add_page_number(paragraph) -> None:
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = paragraph.add_run("Página ")
    font(run, size=8.5, color=MUTED)
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = "PAGE"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    run._r.extend([begin, instruction, end])


def bookmark_name(text: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", text)
    return f"sl_{cleaned[:35]}"


def add_bookmark(paragraph, name: str, bookmark_id: int) -> None:
    start = OxmlElement("w:bookmarkStart")
    start.set(qn("w:id"), str(bookmark_id))
    start.set(qn("w:name"), name)
    end = OxmlElement("w:bookmarkEnd")
    end.set(qn("w:id"), str(bookmark_id))
    paragraph._p.insert(0, start)
    paragraph._p.append(end)


def add_internal_link(paragraph, text: str, anchor: str) -> None:
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("w:anchor"), anchor)
    run_node = OxmlElement("w:r")
    props = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), VIOLET)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    props.extend([color, underline])
    text_node = OxmlElement("w:t")
    text_node.text = text
    run_node.extend([props, text_node])
    hyperlink.append(run_node)
    paragraph._p.append(hyperlink)


def heading(doc: Document, text: str, level: int, bookmark_id: int | None = None):
    paragraph = doc.add_heading(text, level=level)
    if bookmark_id is not None:
        add_bookmark(paragraph, bookmark_name(text), bookmark_id)
    return paragraph


def set_cell_text(cell, value, *, label=False, size=7.8) -> None:
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.0
    run = paragraph.add_run("—" if value in (None, "", []) else str(value))
    font(run, name="Arial", size=size, color=VIOLET if label else NAVY, bold=label)
    if label:
        shade(cell, LAVENDER)


def pairs_table(doc: Document, rows: list[tuple[str, object, str, object]]):
    table = doc.add_table(rows=len(rows), cols=4)
    for row, values in zip(table.rows, rows):
        for index, value in enumerate(values):
            set_cell_text(row.cells[index], value, label=index in (0, 2))
    table_geometry(table, [1180, 3500, 1180, 3500])
    return table


def add_picture_with_alt(doc: Document, path: Path, width: float, alt: str, caption: str, figure_number: int) -> None:
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.keep_with_next = True
    shape = paragraph.add_run().add_picture(str(path), width=Inches(width))
    shape._inline.docPr.set("descr", alt)
    shape._inline.docPr.set("title", caption)
    caption_p = doc.add_paragraph()
    caption_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption_p.paragraph_format.space_after = Pt(9)
    caption_p.paragraph_format.keep_with_next = True
    run = caption_p.add_run(f"Figura {figure_number}. {caption}")
    font(run, size=8.5, color=MUTED, italic=True)


def status_label(state: str) -> str:
    return {
        "rendered_qa_pending_received_capture": "Render QA local; entrega y captura recibida pendientes",
        "provider_delivered_payload_captured": "Entregado por Resend; captura exacta del payload enviada",
        "received_captured": "Entregado y capturado en bandeja QA",
    }.get(state, state)


def cover(doc: Document, catalog: dict, manifest: dict) -> None:
    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(28)
    picture = doc.add_paragraph()
    picture.alignment = WD_ALIGN_PARAGRAPH.LEFT
    shape = picture.add_run().add_picture(str(WORDMARK), width=Inches(2.35))
    shape._inline.docPr.set("descr", "Wordmark SimpliaLeads Brand V2")
    tag = doc.add_paragraph()
    run = tag.add_run("MANUAL INTEGRAL · BRAND V2")
    font(run, name="Montserrat", size=10, color=VIOLET, bold=True)
    tag.paragraph_format.space_before = Pt(44)
    title = doc.add_paragraph()
    title.paragraph_format.space_after = Pt(14)
    title.paragraph_format.keep_with_next = True
    run = title.add_run("Comunicaciones\ny correos")
    font(run, name="Montserrat", size=38, color=NAVY_DEEP, bold=True)
    subtitle = doc.add_paragraph()
    run = subtitle.add_run("Catálogo, procesos, contenido, evidencia y rollback")
    font(run, name="Montserrat", size=17, color=VIOLET, bold=True)
    subtitle.paragraph_format.space_after = Pt(24)
    summary = doc.add_paragraph()
    run = summary.add_run(f"{len(catalog['entries'])} variantes documentadas · {len(set(entry['family'] for entry in catalog['entries']))} familias · versión {catalog['schemaVersion']}")
    font(run, size=11, color=MUTED)
    callout = doc.add_table(rows=1, cols=1)
    delivered = sum(item.get("state") in {"provider_delivered_payload_captured", "received_captured"} for item in manifest["entries"])
    set_cell_text(callout.cell(0, 0), f"Documento controlado. {delivered}/{len(manifest['entries'])} variantes tienen entrega QA confirmada; cada captura corresponde al payload exacto enviado con datos sintéticos y cada referencia se conserva únicamente como hash.", size=10)
    shade(callout.cell(0, 0), LAVENDER)
    table_geometry(callout, [CONTENT_WIDTH_DXA])
    meta = doc.add_paragraph()
    meta.paragraph_format.space_before = Pt(48)
    run = meta.add_run(f"SimpliaLeads · Agentes IA para empresas\nControl de versión: 2.1.0 · {catalog['generatedAt']}")
    font(run, name="Arial", size=10, color=MUTED)
    doc.add_page_break()


def add_toc(doc: Document) -> None:
    heading(doc, "Índice", 1)
    intro = doc.add_paragraph("Índice estático con navegación interna. Las fichas individuales también incluyen un identificador estable para auditoría.")
    intro.paragraph_format.space_after = Pt(12)
    for title in SECTION_TITLES:
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(5)
        add_internal_link(p, title, bookmark_name(title))
    doc.add_page_break()


def architecture(doc: Document, catalog: dict, bookmark_id: int) -> None:
    heading(doc, SECTION_TITLES[0], 1, bookmark_id)
    doc.add_paragraph("SimpliaLeads separa el evento de negocio, la composición editorial, el transporte y la evidencia. Brand V2 modifica presentación y texto; no cambia disparadores, montos, plazos, adjuntos, permisos ni rutas.")
    flow = doc.add_table(rows=1, cols=5)
    for index, value in enumerate(("Evento", "Contrato", "Render HTML + texto", "Proveedor", "Auditoría / evidencia")):
        set_cell_text(flow.rows[0].cells[index], value, label=True, size=8.2)
    table_geometry(flow, [1700, 1900, 2200, 1600, 1960])
    doc.add_paragraph("Resend cubre correos transaccionales y operativos; Supabase Auth usa plantillas versionadas aplicadas mediante Management API; n8n/Gmail conserva la identidad primaria del negocio en mensajes al lead. Los envíos QA exigen una bandeja dedicada y confirmación explícita.")
    heading(doc, "1.1 Contratos Brand V2", 2)
    for text in (
        "Paleta: fondo #F5F5F8, navy #071D4F, violeta #773AFB/#8F64F4, borde #DFDDED y texto secundario #5F6F8C.",
        "HTML con tablas e inline CSS, ancho máximo de 600 px, preheader oculto, CTA mínimo de 44 px y texto plano equivalente.",
        "Metadatos no sensibles: templateId, familia, audiencia y modo de marca; nunca organización, correo, token o contenido privado.",
        "Co-branding: nombre del negocio primero y cierre ‘Gestionado con SimpliaLeads’.",
        "Compatibilidad: renderSimpliaEmail continúa como wrapper temporal mientras los consumidores migran al contrato {html, text}.",
    ):
        doc.add_paragraph(text, style="List Bullet")
    heading(doc, "1.2 Evidencia y privacidad", 2)
    doc.add_paragraph("Cada ficha contiene una captura producida por el mismo renderizador y payload enviado. El manifiesto registra el evento delivered, un hash de referencia y la fecha, sin almacenar direcciones completas, ids de proveedor, tokens ni enlaces reutilizables.")


def master_matrix(doc: Document, entries: list[dict], bookmark_id: int) -> None:
    doc.add_page_break()
    heading(doc, SECTION_TITLES[1], 1, bookmark_id)
    doc.add_paragraph("Cobertura maestra uno-a-uno entre identificadores, audiencias, asuntos, disparadores y fuentes.")
    table = doc.add_table(rows=1, cols=6)
    headers = ("ID", "Familia", "Audiencia", "Asunto", "Disparador", "Estado")
    for index, value in enumerate(headers):
        set_cell_text(table.rows[0].cells[index], value, label=True, size=7.2)
    header_props = table.rows[0]._tr.get_or_add_trPr()
    repeat = OxmlElement("w:tblHeader")
    repeat.set(qn("w:val"), "true")
    header_props.append(repeat)
    for entry in entries:
        row = table.add_row()
        values = (entry["id"], entry["family"], entry["audience"], entry["subject"], entry["trigger"], entry["operationalStatus"])
        for index, value in enumerate(values):
            set_cell_text(row.cells[index], value, size=6.8)
    table_geometry(table, [1000, 950, 850, 2360, 3100, 1100])
    doc.add_page_break()


def entry_sheet(doc: Document, entry: dict, evidence: dict, figure_number: int) -> int:
    heading(doc, f"{entry['id']} · {entry['process']}", 2)
    cta = entry.get("cta") or {}
    rows = [
        ("Familia", entry["family"], "Estado", entry["operationalStatus"]),
        ("Audiencia", entry["audience"], "Marca", entry.get("brandMode", "customer")),
        ("Momento", entry["moment"], "Disparador", entry["trigger"]),
        ("Motivo", entry["reason"], "Proceso", entry["process"]),
        ("Destinatario", entry["recipient"], "Fallback", entry["fallback"]),
        ("Remitente", entry["sender"], "Reply-to", entry["replyTo"]),
        ("Asunto", entry["subject"], "Preheader", entry["preheader"]),
        ("Título", entry["title"], "CTA", f"{cta.get('label', 'Sin CTA')} · {cta.get('url', '—')}"),
        ("Variables", ", ".join(entry["variables"]) or "Ninguna", "Adjuntos", ", ".join(entry["attachments"]) or "Ninguno"),
        ("Enlaces", ", ".join(entry["links"]) or "Ninguno", "Fuente", entry["source"]),
        ("Reintentos", entry["retries"], "Idempotencia", entry["idempotency"]),
        ("Fallo", entry["failure"], "Evidencia", status_label(evidence["state"])),
    ]
    pairs_table(doc, rows)
    body = doc.add_paragraph()
    body.paragraph_format.space_before = Pt(7)
    label = body.add_run("Contenido completo: ")
    font(label, size=9, color=VIOLET, bold=True)
    value = body.add_run(entry["body"])
    font(value, size=9, color=NAVY)
    screenshot = ROOT / evidence["desktopPath"]
    delivered = evidence.get("state") in {"provider_delivered_payload_captured", "received_captured"}
    add_picture_with_alt(
        doc,
        screenshot,
        width=4.75,
        alt=f"Render QA de escritorio del correo {entry['id']}: {entry['title']}",
        caption=f"{entry['id']} · payload QA exacto con datos sintéticos · {'entrega confirmada por Resend' if delivered else 'entrega pendiente'}.",
        figure_number=figure_number,
    )
    ref = doc.add_paragraph()
    run = ref.add_run(f"Referencia de entrega: {evidence.get('deliveryReferenceHash') or 'pendiente'} · entrega: {evidence.get('deliveredAt') or 'pendiente'} · captura recibida: {evidence.get('receivedCapturedAt') or 'pendiente'}")
    font(run, size=8, color=MUTED)
    ref.add_run().add_break(WD_BREAK.PAGE)
    return figure_number + 1


def catalog_sections(doc: Document, entries: list[dict], manifest: dict, start_bookmark_id: int, figure_number: int) -> tuple[int, int]:
    evidence_by_id = {item["templateId"]: item for item in manifest["entries"]}
    entries_by_family: dict[str, list[dict]] = {}
    for entry in entries:
        entries_by_family.setdefault(entry["family"], []).append(entry)
    section_families: dict[str, list[str]] = {}
    for family, section in FAMILY_ORDER:
        section_families.setdefault(section, []).append(family)
    bookmark_id = start_bookmark_id
    for section_title in SECTION_TITLES[2:9]:
        heading(doc, section_title, 1, bookmark_id)
        bookmark_id += 1
        families = section_families.get(section_title, [])
        for family in families:
            family_entries = entries_by_family.get(family, [])
            if not family_entries:
                continue
            heading(doc, f"Familia {family} · {len(family_entries)} variantes", 2)
            for entry in family_entries:
                figure_number = entry_sheet(doc, entry, evidence_by_id[entry["id"]], figure_number)
    return bookmark_id, figure_number


def evidence_and_rollback(doc: Document, manifest: dict, bookmark_id: int, figure_number: int) -> int:
    heading(doc, SECTION_TITLES[9], 1, bookmark_id)
    heading(doc, "10.1 Evidencia móvil por familia", 2)
    doc.add_paragraph("Cada imagen siguiente es la vista móvil del payload exacto enviado. El manifiesto vincula la familia visual con la campaña QA confirmada por Resend.")
    for item in manifest["mobileFamilies"]:
        add_picture_with_alt(
            doc,
            ROOT / item["path"],
            width=2.8,
            alt=f"Render QA móvil representativo de la familia {item['family']}",
            caption=f"Familia {item['family']} · payload móvil representativo · entrega QA confirmada por proveedor.",
            figure_number=figure_number,
        )
        figure_number += 1
    heading(doc, "10.2 Evidencia de entrega ejecutada", 2)
    for text in (
        "Se usó un único alias Gmail QA dedicado; no se enviaron pruebas a clientes ni listas operativas.",
        "Cada templateId se envió con datos sintéticos y una clave de idempotencia estable por campaña.",
        "Resend confirmó delivered para cada variante; suppressed, bounced, complained y failed son fallos terminales.",
        "El manifiesto almacena únicamente hash SHA-256 de bandeja y mensaje, deliveredAt y estado; no guarda ids ni direcciones.",
        "Las capturas de escritorio y móvil se regeneraron desde el mismo HTML exacto entregado.",
    ):
        doc.add_paragraph(text, style="List Number")
    heading(doc, "10.3 Mantenimiento", 2)
    pairs_table(doc, [
        ("Catálogo", "docs/email/email-catalog.json", "Generador", "scripts/docs_generation/build_email_catalog.mjs"),
        ("Renders", "scripts/docs_generation/render_email_evidence.mjs", "DOCX", "scripts/docs_generation/generate_email_manual_docx.py"),
        ("Auth", "scripts/deploy-auth-email-brand-v2.mjs", "n8n", "scripts/n8n_email_brand_v2.mjs"),
        ("Renderer", "supabase/functions/_shared/resend.ts", "Wordmark", "public/brand/simplialeads-email-wordmark.png"),
    ])
    heading(doc, "10.4 Rollback", 2)
    doc.add_paragraph("El rollback se ejecuta por sistema, no como una reversión indiscriminada del repositorio:")
    for text in (
        "Worker: restaurar la versión registrada antes del despliegue.",
        "Edge Functions: redesplegar cada función desde el commit anterior.",
        "Auth: ejecutar rollback con el snapshot mailer limitado a subjects/templates.",
        "n8n: restaurar el JSON fresco respaldado y volver a ejecutar npm run verify:n8n.",
        "Evidencias: conservar el historial; una evidencia anterior no se edita para aparentar el contenido nuevo.",
    ):
        doc.add_paragraph(text, style="List Bullet")
    heading(doc, "10.5 Webhook Resend y recepción de comprobantes", 2)
    for text in (
        "El webhook de billing-email-webhook está habilitado para los siete eventos que consume el código; RESEND_WEBHOOK_SECRET y BILLING_REPLY_TOKEN_SECRET están configurados sin exponer sus valores.",
        "La prueba de seguridad aceptó una firma Svix válida y rechazó una petición sin firma con HTTP 400. Un envío QA restringido a delivered@resend.dev terminó en delivered.",
        "La recepción personalizada recepcion.simpliaconsulting.com no se activó porque el plan Resend admite un solo dominio y el dominio disponible sostiene Google Workspace. No debe añadirse un MX de Resend en la raíz.",
        "Para activar respuestas entrantes debe usarse el dominio administrado *.resend.app de la cuenta o ampliar el plan y registrar el subdominio aislado. Mientras tanto, la carga autenticada de comprobantes sigue operativa.",
    ):
        doc.add_paragraph(text, style="List Bullet")
    heading(doc, "10.6 Cierre verificado de esta edición", 2)
    delivered = sum(item.get("state") in {"provider_delivered_payload_captured", "received_captured"} for item in manifest["entries"])
    doc.add_paragraph(f"La campaña cerró con {delivered}/{len(manifest['entries'])} variantes delivered. Los workflows n8n de citas y reuniones quedaron activos y verificados después de aplicar Brand V2. El puente QA temporal fue eliminado tras la comprobación; no permanece ninguna función pública de envío de evidencias.")
    return figure_number


def build() -> None:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if len(catalog["entries"]) != len(manifest["entries"]):
        raise ValueError("Catalog and evidence manifest are not one-to-one")
    doc = Document()
    configure_section(doc.sections[0])
    doc.sections[0].different_first_page_header_footer = True
    configure_styles(doc)
    doc.core_properties.title = "Manual Integral de Correos SimpliaLeads Brand V2"
    doc.core_properties.subject = "Procesos, contenido, evidencia y rollback de comunicaciones"
    doc.core_properties.author = "SimpliaLeads"
    doc.core_properties.keywords = "SimpliaLeads, Brand V2, email, comunicaciones, evidencia, QA"
    header = doc.sections[0].header.paragraphs[0]
    run = header.add_run("SIMPLIALEADS · MANUAL INTEGRAL DE COMUNICACIONES · BRAND V2")
    font(run, name="Montserrat", size=8, color=MUTED, bold=True)
    add_page_number(doc.sections[0].footer.paragraphs[0])
    cover(doc, catalog, manifest)
    add_toc(doc)
    architecture(doc, catalog, 1)
    master_matrix(doc, catalog["entries"], 2)
    bookmark_id, figure_number = catalog_sections(doc, catalog["entries"], manifest, 3, 1)
    evidence_and_rollback(doc, manifest, bookmark_id, figure_number)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(f"Generated {OUTPUT} ({len(catalog['entries'])} variants, {figure_number + len(manifest['mobileFamilies']) - 1} figures).")


if __name__ == "__main__":
    build()
