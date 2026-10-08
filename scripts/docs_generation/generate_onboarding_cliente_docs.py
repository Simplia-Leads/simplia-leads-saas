"""Render the two docs/onboarding-cliente documents to .docx.

The markdown alongside each output is the canonical source: edit it, then re-run
this script. Both documents are produced in one pass so the kit handed to the
customer and the internal script always share the same build.

Layout follows generate_sl_pmo_00{7,8,9}.py, with one deliberate difference: the
palette is **Brand V2** (docs/brand/BRAND_UI_V2.md). Those older generators still
hardcode #152252 / #203885 / #F8C630, the three colors Brand V2 explicitly bans,
so their color constants must not be copied into new documents.

Typography stays on Aptos / Aptos Display rather than the web stack
(Montserrat + Inter): Brand V2 governs screen surfaces, and these Word files must
render on machines that only have the Office defaults installed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs" / "onboarding-cliente"

# Brand V2 — docs/brand/BRAND_UI_V2.md
NAVY = RGBColor(7, 29, 79)          # #071D4F
NAVY_DEEP = RGBColor(0, 11, 58)     # #000B3A
VIOLET = RGBColor(119, 58, 251)     # #773AFB
INK = RGBColor(15, 23, 42)
MUTED = RGBColor(95, 111, 140)      # #5F6F8C
WHITE = RGBColor(255, 255, 255)
LIGHT_VIOLET = "EFE9FE"             # header fill, tinted from #773AFB
PALE_SURFACE = "F5F5F8"             # #F5F5F8, the brand background
BORDER = "DFDDED"


@dataclass
class DocSpec:
    source: Path
    output: Path
    kicker: str
    title: str
    subtitle: str
    header: str
    footer: str
    meta: list[tuple[str, str]]
    callout: str
    control: list[list[str]] = field(default_factory=list)


def shade(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def cell_margins(cell, value: int = 100) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for name in ("top", "start", "bottom", "end"):
        node = tc_mar.find(qn(f"w:{name}"))
        if node is None:
            node = OxmlElement(f"w:{name}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def keep_with_next(paragraph) -> None:
    paragraph.paragraph_format.keep_with_next = True


def keep_table_row(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))


def finalize_tables(doc: Document) -> None:
    """Give every table deterministic geometry and a repeating header row."""
    total_width = 9878  # 6.86 in: page width minus configured margins.
    for table in doc.tables:
        column_count = len(table.rows[0].cells)
        base = total_width // column_count
        widths = [base] * column_count
        widths[-1] += total_width - sum(widths)

        tbl_pr = table._tbl.tblPr
        tbl_w = tbl_pr.find(qn("w:tblW"))
        if tbl_w is None:
            tbl_w = OxmlElement("w:tblW")
            tbl_pr.append(tbl_w)
        tbl_w.set(qn("w:w"), str(total_width))
        tbl_w.set(qn("w:type"), "dxa")

        tbl_ind = tbl_pr.find(qn("w:tblInd"))
        if tbl_ind is None:
            tbl_ind = OxmlElement("w:tblInd")
            tbl_pr.append(tbl_ind)
        first_tc_mar = table.rows[0].cells[0]._tc.get_or_add_tcPr().find(qn("w:tcMar"))
        first_start = first_tc_mar.find(qn("w:start")) if first_tc_mar is not None else None
        tbl_ind.set(qn("w:w"), first_start.get(qn("w:w")) if first_start is not None else "0")
        tbl_ind.set(qn("w:type"), "dxa")

        grid = table._tbl.tblGrid
        for item in list(grid):
            grid.remove(item)
        for width in widths:
            grid_col = OxmlElement("w:gridCol")
            grid_col.set(qn("w:w"), str(width))
            grid.append(grid_col)

        for row_index, row in enumerate(table.rows):
            keep_table_row(row)
            if row_index == 0:
                header = OxmlElement("w:tblHeader")
                header.set(qn("w:val"), "true")
                row._tr.get_or_add_trPr().append(header)
            for cell, width in zip(row.cells, widths):
                tc_pr = cell._tc.get_or_add_tcPr()
                tc_w = tc_pr.find(qn("w:tcW"))
                if tc_w is None:
                    tc_w = OxmlElement("w:tcW")
                    tc_pr.append(tc_w)
                tc_w.set(qn("w:w"), str(width))
                tc_w.set(qn("w:type"), "dxa")


def set_font(run, size: float | None = None, bold: bool | None = None, color: RGBColor | None = None) -> None:
    run.font.name = "Aptos"
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), "Aptos")
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), "Aptos")
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


INLINE = re.compile(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def add_inline(paragraph, text: str, color: RGBColor = INK) -> None:
    cursor = 0
    for match in INLINE.finditer(text):
        if match.start() > cursor:
            set_font(paragraph.add_run(text[cursor:match.start()]), color=color)
        token = match.group(0)
        if token.startswith("**"):
            set_font(paragraph.add_run(token[2:-2]), bold=True, color=color)
        elif token.startswith("*"):
            run = paragraph.add_run(token[1:-1])
            set_font(run, color=color)
            run.italic = True
        elif token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            set_font(run, size=9.5, color=VIOLET)
            run.font.name = "Consolas"
        else:
            label, url = re.match(r"\[([^\]]+)\]\(([^)]+)\)", token).groups()
            run = paragraph.add_run(f"{label} ({url})")
            set_font(run, color=VIOLET)
            run.underline = True
        cursor = match.end()
    if cursor < len(text):
        set_font(paragraph.add_run(text[cursor:]), color=color)


def configure(doc: Document, spec: DocSpec) -> None:
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(0.82)
    section.bottom_margin = Inches(0.78)
    section.left_margin = Inches(0.82)
    section.right_margin = Inches(0.82)
    section.header_distance = Inches(0.35)
    section.footer_distance = Inches(0.35)

    normal = doc.styles["Normal"]
    normal.font.name = "Aptos"
    normal.font.size = Pt(9.7)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.line_spacing = 1.06

    for name, size, color in (
        ("Heading 1", 15, NAVY),
        ("Heading 2", 12, VIOLET),
        ("Heading 3", 10.5, NAVY),
    ):
        style = doc.styles[name]
        style.font.name = "Aptos Display"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(5)
        style.paragraph_format.keep_with_next = True

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    add_inline(header, spec.header, MUTED)
    for run in header.runs:
        set_font(run, size=8.2, color=MUTED)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(footer.add_run(f"{spec.footer}  |  "), size=8, color=MUTED)
    field_element = OxmlElement("w:fldSimple")
    field_element.set(qn("w:instr"), "PAGE")
    footer._p.append(field_element)


def add_cover(doc: Document, spec: DocSpec) -> None:
    band = doc.add_table(rows=1, cols=1)
    band.alignment = WD_TABLE_ALIGNMENT.CENTER
    band.autofit = False
    cell = band.cell(0, 0)
    cell.width = Inches(6.85)
    shade(cell, "071D4F")
    cell_margins(cell, 320)
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.add_run("Simplia"), size=22, bold=True, color=WHITE)
    set_font(p.add_run("Leads"), size=22, bold=True, color=RGBColor(143, 100, 244))
    set_font(p.add_run("\nCONTROL COMERCIAL"), size=9, bold=True, color=WHITE)

    doc.add_paragraph()
    kicker = doc.add_paragraph()
    set_font(kicker.add_run(spec.kicker), size=9, bold=True, color=VIOLET)
    title = doc.add_paragraph()
    title.paragraph_format.space_before = Pt(8)
    title.paragraph_format.space_after = Pt(10)
    set_font(title.add_run(spec.title), size=28, bold=True, color=NAVY_DEEP)
    subtitle = doc.add_paragraph()
    set_font(subtitle.add_run(spec.subtitle), size=13, color=MUTED)

    line = doc.add_table(rows=1, cols=1)
    shade(line.cell(0, 0), "773AFB")
    cell_margins(line.cell(0, 0), 120)
    line.cell(0, 0).height = Pt(4)

    doc.add_paragraph()
    meta = doc.add_table(rows=len(spec.meta), cols=2)
    meta.style = "Table Grid"
    for index, (label, value) in enumerate(spec.meta):
        meta.cell(index, 0).text = label
        meta.cell(index, 1).text = value
        shade(meta.cell(index, 0), LIGHT_VIOLET)
        for run in meta.cell(index, 0).paragraphs[0].runs:
            set_font(run, bold=True, color=NAVY)
        for run in meta.cell(index, 1).paragraphs[0].runs:
            set_font(run, color=INK)
        keep_table_row(meta.rows[index])
        for item in meta.rows[index].cells:
            cell_margins(item)
            item.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

    doc.add_paragraph()
    callout = doc.add_table(rows=1, cols=1)
    shade(callout.cell(0, 0), PALE_SURFACE)
    cell_margins(callout.cell(0, 0), 180)
    add_inline(callout.cell(0, 0).paragraphs[0], spec.callout)
    doc.add_page_break()


def split_table_row(line: str) -> list[str]:
    return [part.strip().replace("\\|", "|") for part in line.strip().strip("|").split("|")]


def is_separator(row: list[str]) -> bool:
    return all(re.fullmatch(r":?-{3,}:?", item.replace(" ", "")) for item in row)


def add_table(doc: Document, rows: list[list[str]]) -> None:
    if not rows:
        return
    width = max(len(row) for row in rows)
    rows = [row + [""] * (width - len(row)) for row in rows]
    font_size = 8.3 if width <= 5 else 7.3  # wider matrices need the extra room.
    table = doc.add_table(rows=len(rows), cols=width)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.autofit = True
    for row_index, values in enumerate(rows):
        row = table.rows[row_index]
        keep_table_row(row)
        if row_index == 0:
            row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
        for column_index, value in enumerate(values):
            cell = row.cells[column_index]
            cell.text = ""
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            cell_margins(cell, 80)
            if row_index == 0:
                shade(cell, LIGHT_VIOLET)
            paragraph = cell.paragraphs[0]
            add_inline(paragraph, value)
            for run in paragraph.runs:
                set_font(
                    run,
                    size=font_size,
                    bold=True if row_index == 0 else None,
                    color=NAVY if row_index == 0 else INK,
                )
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def add_markdown(doc: Document, markdown: str) -> None:
    lines = markdown.splitlines()
    index = 1  # cover already renders the H1 title
    in_code = False
    code_lines: list[str] = []
    while index < len(lines):
        line = lines[index].rstrip()

        if line.startswith("```"):
            if in_code:
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Inches(0.18)
                p.paragraph_format.space_after = Pt(6)
                run = p.add_run("\n".join(code_lines))
                run.font.name = "Consolas"
                run.font.size = Pt(8.5)
                run.font.color.rgb = NAVY
                code_lines = []
                in_code = False
            else:
                in_code = True
            index += 1
            continue
        if in_code:
            code_lines.append(line)
            index += 1
            continue
        if not line.strip() or line.strip() == "---":
            index += 1
            continue

        if line.startswith("|"):
            table_rows: list[list[str]] = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                parsed = split_table_row(lines[index])
                if not is_separator(parsed):
                    table_rows.append(parsed)
                index += 1
            add_table(doc, table_rows)
            continue

        heading = re.match(r"^(#{2,4})\s+(.+)$", line)
        if heading:
            level = min(len(heading.group(1)) - 1, 3)
            paragraph = doc.add_heading(level=level)
            add_inline(paragraph, heading.group(2))
            keep_with_next(paragraph)
            index += 1
            continue

        if line.startswith("> "):
            quote_lines = []
            while index < len(lines) and lines[index].startswith("> "):
                quote_lines.append(lines[index][2:])
                index += 1
            box = doc.add_table(rows=1, cols=1)
            shade(box.cell(0, 0), PALE_SURFACE)
            cell_margins(box.cell(0, 0), 140)
            add_inline(box.cell(0, 0).paragraphs[0], " ".join(quote_lines))
            doc.add_paragraph().paragraph_format.space_after = Pt(1)
            continue

        bullet = re.match(r"^-\s+(.+)$", line)
        numbered = re.match(r"^\d+\.\s+(.+)$", line)
        if bullet or numbered:
            paragraph = doc.add_paragraph(style="List Bullet" if bullet else "List Number")
            paragraph.paragraph_format.space_after = Pt(2)
            add_inline(paragraph, (bullet or numbered).group(1))
            index += 1
            continue

        paragraph = doc.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(4)
        add_inline(paragraph, line)
        index += 1


def build(spec: DocSpec) -> None:
    markdown = spec.source.read_text(encoding="utf-8")
    document = Document()
    configure(document, spec)
    add_cover(document, spec)
    add_markdown(document, markdown)

    final_section = document.add_section(WD_SECTION.NEW_PAGE)
    final_section.header.is_linked_to_previous = True
    final_section.footer.is_linked_to_previous = True
    heading = document.add_heading("Control del documento", level=1)
    keep_with_next(heading)
    add_table(document, [["Control", "Valor"], *spec.control])

    finalize_tables(document)
    spec.output.parent.mkdir(parents=True, exist_ok=True)
    document.save(spec.output)
    print(f"Generated {spec.output}")


SPECS = [
    DocSpec(
        source=DOCS / "KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md",
        output=DOCS / "KIT_DATOS_PREVIOS_ONBOARDING_v1.0.docx",
        kicker="GUÍA DE PREPARACIÓN PARA EL CLIENTE",
        title="Kit de datos previos",
        subtitle=(
            "Todo lo que tu negocio debe tener listo antes de la sesión de configuración inicial, "
            "para que en dos horas tu asistente quede funcionando"
        ),
        header="SL-ONB-001  |  Kit de datos previos  |  v1.3",
        footer="SimpliaLeads · Documento para el cliente · Octubre 2026",
        meta=[
            ("Código / versión", "SL-ONB-001 · v1.3"),
            ("Fecha", "7 de octubre de 2026"),
            ("Estado", "Vigente"),
            ("Audiencia", "Negocio que acaba de contratar SimpliaLeads"),
            ("Archivo adjunto", "Plantilla_Catalogo_SimpliaLeads.xlsx"),
        ],
        callout=(
            "Devuelve este kit lleno 3 días antes de tu sesión. Lo que más se atrasa no son los datos de "
            "tu negocio, sino las cuentas: tu correo/calendario (Google o Microsoft 365), OpenAI y tus "
            "canales de Meta (sección 11). Empieza por ahí y por los videos 1 a 3 del Anexo B; el resto "
            "se llena en una tarde."
        ),
        control=[
            ["Fuente canónica", "KIT_DATOS_PREVIOS_ONBOARDING_v1.0.md"],
            ["Generador", Path(__file__).name],
            ["Clasificación", "Documento entregable al cliente"],
            ["Documento hermano", "GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0 (uso interno)"],
            ["Próxima revisión", "Tras las primeras 5 sesiones de configuración, con las actas en mano"],
        ],
    ),
    DocSpec(
        source=DOCS / "GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md",
        output=DOCS / "GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.docx",
        kicker="GUION DE CONDUCCIÓN Y ACTA · USO INTERNO",
        title="Reunión de configuración inicial",
        subtitle=(
            "Cómo se conducen los 120 minutos en los que el negocio configura su asistente, "
            "qué se registra en cada sesión y cómo eso corrige el proceso"
        ),
        header="SL-ONB-002  |  Guion y acta de configuración inicial  |  v1.1",
        footer="SimpliaLeads · Documento interno controlado · Agosto 2026",
        meta=[
            ("Código / versión", "SL-ONB-002 · v1.1"),
            ("Fecha", "20 de agosto de 2026"),
            ("Estado", "Vigente"),
            ("Audiencia", "Implementación, Account Management, Soporte"),
            ("Modalidad", "Una sesión de 120 minutos; el cliente llena, Simplia guía"),
        ],
        callout=(
            "El acta de la sección 6 se llena durante la reunión, no después. Es la única evidencia con la "
            "que este proceso se corrige: sin ella, cada sesión repite los errores de la anterior."
        ),
        control=[
            ["Fuente canónica", "GUION_Y_ACTA_REUNION_CONFIGURACION_INICIAL_v1.0.md"],
            ["Generador", Path(__file__).name],
            ["Clasificación", "Documento interno controlado"],
            ["Supersede", "docs/journey/SIMPLIALEADS CUSTOMER EXPERIENCE ALTA CLIENTE.md §7 (histórico)"],
            ["Próxima revisión", "Mensual, con las actas del período (sección 9.2)"],
        ],
    ),
]


def main() -> None:
    for spec in SPECS:
        build(spec)


if __name__ == "__main__":
    main()
