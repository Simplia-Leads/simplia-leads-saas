"""Render the Centro de Ayuda video/soporte plan (v2) to .docx from its Markdown source.

Historically this script authored the whole document as hardcoded Python calls, which
made the Markdown and the Word file two separate sources that had to be kept in sync by
hand. Since the 29 de julio de 2026 revision (SL-PMO-009), it follows the same pattern as
the SL-PMO generators: the Markdown in docs/help-center is the single source of truth,
and this script only renders it to .docx. Edit the Markdown, then re-run this script.
"""

from __future__ import annotations

import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = ROOT / "docs" / "help-center"
SOURCE = OUTPUT_DIR / "Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md"
OUTPUT = OUTPUT_DIR / "Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.docx"

NAVY = RGBColor(21, 34, 82)
BLUE = RGBColor(32, 56, 133)
AMBER = RGBColor(248, 198, 48)
INK = RGBColor(15, 23, 42)
MUTED = RGBColor(100, 116, 139)
WHITE = RGBColor(255, 255, 255)
LIGHT_BLUE = "EAF0FF"
PALE_AMBER = "FFF8E8"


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


INLINE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def add_inline(paragraph, text: str, color: RGBColor = INK) -> None:
    cursor = 0
    for match in INLINE.finditer(text):
        if match.start() > cursor:
            set_font(paragraph.add_run(text[cursor:match.start()]), color=color)
        token = match.group(0)
        if token.startswith("**"):
            set_font(paragraph.add_run(token[2:-2]), bold=True, color=color)
        elif token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            set_font(run, size=9.5, color=BLUE)
            run.font.name = "Consolas"
        else:
            label, url = re.match(r"\[([^\]]+)\]\(([^)]+)\)", token).groups()
            run = paragraph.add_run(f"{label} ({url})")
            set_font(run, color=BLUE)
            run.underline = True
        cursor = match.end()
    if cursor < len(text):
        set_font(paragraph.add_run(text[cursor:]), color=color)


def configure(doc: Document) -> None:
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
        ("Heading 1", 15, BLUE),
        ("Heading 2", 12, BLUE),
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
    add_inline(header, "Centro de Ayuda, Soporte y Videos  |  v2.1", MUTED)
    for run in header.runs:
        set_font(run, size=8.2, color=MUTED)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(footer.add_run("SimpliaLeads · Documento interno · Julio 2026  |  "), size=8, color=MUTED)
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)


def add_cover(doc: Document) -> None:
    band = doc.add_table(rows=1, cols=1)
    band.alignment = WD_TABLE_ALIGNMENT.CENTER
    band.autofit = False
    cell = band.cell(0, 0)
    cell.width = Inches(6.85)
    shade(cell, "152252")
    cell_margins(cell, 320)
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.add_run("Simplia"), size=22, bold=True, color=WHITE)
    set_font(p.add_run("Leads"), size=22, bold=True, color=AMBER)
    set_font(p.add_run("\nCENTRO DE AYUDA Y SOPORTE"), size=9, bold=True, color=WHITE)

    doc.add_paragraph()
    kicker = doc.add_paragraph()
    set_font(kicker.add_run("PLAN DE CONTENIDO Y OPERACIÓN"), size=9, bold=True, color=BLUE)
    title = doc.add_paragraph()
    title.paragraph_format.space_before = Pt(8)
    title.paragraph_format.space_after = Pt(10)
    set_font(title.add_run("Centro de Ayuda, Soporte y Videos"), size=28, bold=True, color=NAVY)
    subtitle = doc.add_paragraph()
    set_font(
        subtitle.add_run(
            "Catálogo de 20 videos, guiones completos, FAQs y modelo de soporte híbrido "
            "(tickets + WhatsApp por empresa), versión 2"
        ),
        size=13,
        color=MUTED,
    )

    line = doc.add_table(rows=1, cols=1)
    shade(line.cell(0, 0), "F8C630")
    cell_margins(line.cell(0, 0), 120)
    line.cell(0, 0).height = Pt(4)

    doc.add_paragraph()
    meta = doc.add_table(rows=5, cols=2)
    meta.style = "Table Grid"
    rows = [
        ("Versión", "2.1"),
        ("Fecha", "29 de julio de 2026"),
        ("Estado", "Infraestructura desplegada; contenido audiovisual pendiente"),
        ("Audiencia", "Producto, Tecnología, Contenido y Operaciones"),
        ("Fuente canónica", "Markdown homónimo en docs/help-center"),
    ]
    for index, (label, value) in enumerate(rows):
        meta.cell(index, 0).text = label
        meta.cell(index, 1).text = value
        shade(meta.cell(index, 0), LIGHT_BLUE)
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
    shade(callout.cell(0, 0), PALE_AMBER)
    cell_margins(callout.cell(0, 0), 180)
    add_inline(
        callout.cell(0, 0).paragraphs[0],
        "Supera a Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP (retirado). Incorpora el guion "
        "aprobado del Video 18 (Plan, consumo, facturación y pagos), elimina el término «BRE» de todos "
        "los guiones y documenta el soporte híbrido con tickets y WhatsApp por empresa ya en producción.",
    )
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
    font_size = 8.3 if width <= 4 else 7.3  # 3-column scripts need the extra room per cell.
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
                shade(cell, LIGHT_BLUE)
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
            shade(box.cell(0, 0), PALE_AMBER)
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


def main() -> None:
    markdown = SOURCE.read_text(encoding="utf-8")
    document = Document()
    configure(document)
    add_cover(document)
    add_markdown(document, markdown)

    final_section = document.add_section(WD_SECTION.NEW_PAGE)
    final_section.header.is_linked_to_previous = True
    final_section.footer.is_linked_to_previous = True
    heading = document.add_heading("Control del documento", level=1)
    keep_with_next(heading)
    add_table(document, [
        ["Control", "Valor"],
        ["Fuente canónica", SOURCE.name],
        ["Generador", Path(__file__).name],
        ["Clasificación", "Documento interno"],
        ["Documento superado", "Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_MVP (retirado)"],
        ["Próxima revisión", "Al aprobar el catálogo y grabar la primera ola de 12 videos"],
    ])

    finalize_tables(document)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    document.save(OUTPUT)
    print(f"Generated {OUTPUT}")


if __name__ == "__main__":
    main()
