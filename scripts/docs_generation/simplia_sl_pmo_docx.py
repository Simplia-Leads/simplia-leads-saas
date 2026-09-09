"""Shared Markdown-to-.docx renderer for the SL-PMO document series.

Why this module exists: nine scripts under scripts/docs_generation/ each carry
their own copy of add_inline/set_font/finalize_tables/add_markdown. That is ~420
duplicated lines per document, and the copies have already drifted. Every new
SL-PMO document from 016 onward renders through here instead, so a fix to the
table geometry or the inline parser lands everywhere at once.

The Markdown alongside the output is the canonical source: edit it, then re-run
the thin per-document script.

Palette is Brand V2 (docs/brand/BRAND_UI_V2.md), not the #152252/#203885/#f8c630
of the 002-015 generators. Those older documents keep their look; new ones adopt
the current brand.

Supported Markdown subset (matches what the series actually uses):
  ## / ### / ####      headings (the H1 on line 1 is consumed by the cover)
  | tables |           with a --- separator row
  ```code```           fenced blocks, rendered monospace
  > quote              rendered as a tinted callout box
  - bullet / 1. item   lists
  **bold**  *italic*  `code`  [label](url)   inline spans
  ---                  ignored (the cover and headings carry the structure)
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

# Brand V2 palette.
NAVY = RGBColor(0x07, 0x1D, 0x4F)
NAVY_DEEP = RGBColor(0x00, 0x0B, 0x3A)
VIOLET = RGBColor(0x77, 0x3A, 0xFB)
VIOLET_SOFT = RGBColor(0x8F, 0x64, 0xF4)
INK = RGBColor(0x0F, 0x17, 0x2A)
MUTED = RGBColor(0x5F, 0x6F, 0x8C)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

FILL_NAVY = "071D4F"
FILL_VIOLET = "773AFB"
FILL_HEADER = "EEEAFD"   # violet tint for table headers
FILL_CALLOUT = "F5F5F8"  # Brand V2 page background, used for quote/code boxes

BODY_FONT = "Aptos"
MONO_FONT = "Consolas"


@dataclass
class CoverSpec:
    """Everything that differs between documents in the series."""

    code: str                      # "SL-PMO-016"
    version: str                   # "v1.0"
    kicker: str                    # small caps line above the title
    title: str                     # big title
    subtitle: str                  # one paragraph under the title
    date_label: str                # "8 de septiembre de 2026"
    status: str
    audience: str
    header_label: str              # running header text
    footer_label: str              # running footer text
    callout: str = ""              # optional highlighted box on the cover
    meta_extra: list[tuple[str, str]] = field(default_factory=list)
    control_rows: list[tuple[str, str]] = field(default_factory=list)


# --------------------------------------------------------------------------
# Low-level OOXML helpers
# --------------------------------------------------------------------------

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
    row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))


def set_font(run, size: float | None = None, bold: bool | None = None,
             color: RGBColor | None = None, mono: bool = False) -> None:
    name = MONO_FONT if mono else BODY_FONT
    run.font.name = name
    r_pr = run._element.get_or_add_rPr()
    r_pr.rFonts.set(qn("w:ascii"), name)
    r_pr.rFonts.set(qn("w:hAnsi"), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


INLINE = re.compile(r"(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def add_inline(paragraph, text: str, color: RGBColor = INK, size: float | None = None) -> None:
    cursor = 0
    for match in INLINE.finditer(text):
        if match.start() > cursor:
            set_font(paragraph.add_run(text[cursor:match.start()]), size=size, color=color)
        token = match.group(0)
        if token.startswith("**"):
            set_font(paragraph.add_run(token[2:-2]), size=size, bold=True, color=color)
        elif token.startswith("`"):
            set_font(paragraph.add_run(token[1:-1]),
                     size=(size or 9.7) - 0.4, color=VIOLET, mono=True)
        elif token.startswith("*"):
            run = paragraph.add_run(token[1:-1])
            set_font(run, size=size, color=color)
            run.italic = True
        else:
            label, url = re.match(r"\[([^\]]+)\]\(([^)]+)\)", token).groups()
            run = paragraph.add_run(f"{label} ({url})")
            set_font(run, size=size, color=VIOLET)
            run.underline = True
        cursor = match.end()
    if cursor < len(text):
        set_font(paragraph.add_run(text[cursor:]), size=size, color=color)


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


# --------------------------------------------------------------------------
# Document chrome
# --------------------------------------------------------------------------

def configure(doc: Document, spec: CoverSpec) -> None:
    section = doc.sections[0]
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    for attr in ("top_margin", "bottom_margin", "left_margin", "right_margin"):
        setattr(section, attr, Inches(0.82))
    section.header_distance = Inches(0.35)
    section.footer_distance = Inches(0.35)

    normal = doc.styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = Pt(9.7)
    normal.font.color.rgb = INK
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.line_spacing = 1.06

    for name, size, color in (
        ("Heading 1", 15, NAVY),
        ("Heading 2", 12, VIOLET),
        ("Heading 3", 10.5, NAVY_DEEP),
    ):
        style = doc.styles[name]
        style.font.name = BODY_FONT
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.paragraph_format.space_before = Pt(10)
        style.paragraph_format.space_after = Pt(5)
        style.paragraph_format.keep_with_next = True

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    set_font(header.add_run(spec.header_label), size=8.2, color=MUTED)

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(footer.add_run(f"{spec.footer_label}  |  "), size=8, color=MUTED)
    field_el = OxmlElement("w:fldSimple")
    field_el.set(qn("w:instr"), "PAGE")
    footer._p.append(field_el)


def add_cover(doc: Document, spec: CoverSpec) -> None:
    band = doc.add_table(rows=1, cols=1)
    band.alignment = WD_TABLE_ALIGNMENT.CENTER
    band.autofit = False
    cell = band.cell(0, 0)
    cell.width = Inches(6.85)
    shade(cell, FILL_NAVY)
    cell_margins(cell, 320)
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.add_run("Simplia"), size=22, bold=True, color=WHITE)
    set_font(p.add_run("Leads"), size=22, bold=True, color=VIOLET_SOFT)
    set_font(p.add_run("\nCONTROL COMERCIAL"), size=9, bold=True, color=WHITE)

    doc.add_paragraph()
    kicker = doc.add_paragraph()
    set_font(kicker.add_run(spec.kicker), size=9, bold=True, color=VIOLET)

    title = doc.add_paragraph()
    title.paragraph_format.space_before = Pt(8)
    title.paragraph_format.space_after = Pt(10)
    set_font(title.add_run(spec.title), size=28, bold=True, color=NAVY)

    subtitle = doc.add_paragraph()
    set_font(subtitle.add_run(spec.subtitle), size=13, color=MUTED)

    rule = doc.add_table(rows=1, cols=1)
    shade(rule.cell(0, 0), FILL_VIOLET)
    cell_margins(rule.cell(0, 0), 120)
    rule.cell(0, 0).height = Pt(4)

    doc.add_paragraph()
    rows = [
        ("Código / versión", f"{spec.code} · {spec.version}"),
        ("Fecha", spec.date_label),
        ("Estado", spec.status),
        ("Audiencia", spec.audience),
        ("Fuente canónica", "Markdown homónimo en docs/business"),
        *spec.meta_extra,
    ]
    meta = doc.add_table(rows=len(rows), cols=2)
    meta.style = "Table Grid"
    for index, (label, value) in enumerate(rows):
        meta.cell(index, 0).text = ""
        meta.cell(index, 1).text = ""
        shade(meta.cell(index, 0), FILL_HEADER)
        set_font(meta.cell(index, 0).paragraphs[0].add_run(label), bold=True, color=NAVY)
        add_inline(meta.cell(index, 1).paragraphs[0], value)
        keep_table_row(meta.rows[index])
        for item in meta.rows[index].cells:
            cell_margins(item)
            item.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

    if spec.callout:
        doc.add_paragraph()
        callout = doc.add_table(rows=1, cols=1)
        shade(callout.cell(0, 0), FILL_CALLOUT)
        cell_margins(callout.cell(0, 0), 180)
        add_inline(callout.cell(0, 0).paragraphs[0], spec.callout)

    doc.add_page_break()


# --------------------------------------------------------------------------
# Markdown rendering
# --------------------------------------------------------------------------

def split_table_row(line: str) -> list[str]:
    return [part.strip().replace("\\|", "|") for part in line.strip().strip("|").split("|")]


def is_separator(row: list[str]) -> bool:
    return all(re.fullmatch(r":?-{3,}:?", item.replace(" ", "")) for item in row)


def add_table(doc: Document, rows: list[list[str]]) -> None:
    if not rows:
        return
    width = max(len(row) for row in rows)
    rows = [row + [""] * (width - len(row)) for row in rows]
    font_size = 8.3 if width <= 4 else 7.4  # wider matrices need the extra room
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
                shade(cell, FILL_HEADER)
            add_inline(cell.paragraphs[0], value,
                       color=NAVY if row_index == 0 else INK, size=font_size)
            if row_index == 0:
                for run in cell.paragraphs[0].runs:
                    run.bold = True
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def add_code_block(doc: Document, lines: list[str]) -> None:
    box = doc.add_table(rows=1, cols=1)
    shade(box.cell(0, 0), FILL_CALLOUT)
    cell_margins(box.cell(0, 0), 140)
    paragraph = box.cell(0, 0).paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    set_font(paragraph.add_run("\n".join(lines)), size=8.0, color=NAVY_DEEP, mono=True)
    doc.add_paragraph().paragraph_format.space_after = Pt(1)


def add_markdown(doc: Document, markdown: str) -> None:
    lines = markdown.splitlines()
    index = 1  # the cover already renders the H1 title
    in_code = False
    code_lines: list[str] = []

    while index < len(lines):
        line = lines[index].rstrip()

        if line.startswith("```"):
            if in_code:
                add_code_block(doc, code_lines)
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
            add_inline(paragraph, heading.group(2),
                       color=(NAVY, VIOLET, NAVY_DEEP)[level - 1])
            keep_with_next(paragraph)
            index += 1
            continue

        if line.startswith("> "):
            quote_lines = []
            while index < len(lines) and lines[index].startswith("> "):
                quote_lines.append(lines[index][2:])
                index += 1
            box = doc.add_table(rows=1, cols=1)
            shade(box.cell(0, 0), FILL_CALLOUT)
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


# --------------------------------------------------------------------------
# Entry point used by the thin per-document scripts
# --------------------------------------------------------------------------

def render(source: Path, output: Path, spec: CoverSpec, generator_name: str) -> Path:
    markdown = source.read_text(encoding="utf-8")
    document = Document()
    configure(document, spec)
    add_cover(document, spec)
    add_markdown(document, markdown)

    final_section = document.add_section(WD_SECTION.NEW_PAGE)
    final_section.header.is_linked_to_previous = True
    final_section.footer.is_linked_to_previous = True
    heading = document.add_heading(level=1)
    add_inline(heading, "Control del documento", color=NAVY)
    keep_with_next(heading)
    add_table(document, [
        ["Control", "Valor"],
        ["Fuente canónica", source.name],
        ["Generador", generator_name],
        ["Renderizador", Path(__file__).name],
        ["Clasificación", "Documento interno controlado"],
        *[list(row) for row in spec.control_rows],
    ])

    finalize_tables(document)
    output.parent.mkdir(parents=True, exist_ok=True)
    document.save(output)
    return output
