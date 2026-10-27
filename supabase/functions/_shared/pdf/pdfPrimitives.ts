// Minimal, dependency-free PDF 1.4 writer — the same low-level technique as
// src/infrastructure/report/reportFileWriters.ts (raw object/xref/trailer
// assembly, WinAnsi-encoded text streams, Helvetica/Helvetica-Bold only),
// PORTED rather than reimplemented so the proven byte-assembly logic isn't
// duplicated with a chance to diverge subtly. That file stays browser-only
// (Blob, document, URL.createObjectURL) and untouched; this one has NO
// Deno.*/Blob/DOM references at all, so it's usable both from the Edge
// Function (Deno) and from a plain Node test via jiti.
//
// Deliberately NOT report-section-shaped: reportFileWriters.ts's `table()`
// takes a ReportSection; this module exposes generic rect/text/table
// primitives so invoicePdf.ts can lay out an invoice-specific document
// (two-column seller/customer blocks, a totals ladder) that doesn't fit the
// report-section shape at all.
//
// WinAnsi gotcha (carried over verbatim): `toWinAnsiText`'s final filter
// `[^\x20-\x7E\xA0-\xFF]` KEEPS Latin-1 — "á é í ó ú ñ ¿ ¡ ·" survive because
// the font objects declare `/WinAnsiEncoding`. Do NOT "fix" this by moving to
// UTF-8; the font declaration would then lie about the byte encoding and
// every accented character would render as garbage.

export const PDF_PAGE = { width: 595, height: 842, margin: 42 } as const;

export type PdfColor = readonly [number, number, number];

// Brand V2 palette — same hex values as supabase/functions/_shared/resend.ts (the email
// renderer), converted to the 0-1 RGB fractions the raw PDF `rg`/`RG` operators expect
// (component / 255). Old colors #152252/#203885/#f8c630 are prohibited (CLAUDE.md) — do not
// reintroduce them here.
export const PDF_COLORS = {
    background: [0.961, 0.961, 0.973] as PdfColor, // #F5F5F8 — soft surface (alt rows, amount box)
    white: [1, 1, 1] as PdfColor,
    navyDark: [0, 0.043, 0.227] as PdfColor, // #000B3A — header/table-header band
    navy: [0.027, 0.114, 0.31] as PdfColor, // #071D4F — brand headings/emphasis
    violet: [0.467, 0.227, 0.984] as PdfColor, // #773AFB — "Leads" wordmark accent
    text: [0.06, 0.09, 0.16] as PdfColor, // neutral body text (not a brand-restricted color)
    muted: [0.373, 0.435, 0.549] as PdfColor, // #5F6F8C
    border: [0.875, 0.867, 0.929] as PdfColor, // #DFDDED
    success: [0.016, 0.471, 0.341] as PdfColor, // #047857 — línea de descuento
};

const colorOp = (color: PdfColor) => `${color[0]} ${color[1]} ${color[2]}`;

const removePdfControlChars = (value: string): string =>
    Array.from(value)
        .map((char) => {
            const code = char.charCodeAt(0);
            return code < 32 && code !== 9 && code !== 10 && code !== 13 ? " " : char;
        })
        .join("");

const stringifyValue = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return String(value);
};

export const toWinAnsiText = (value: unknown): string =>
    removePdfControlChars(stringifyValue(value))
        .replace(/\s+/g, " ")
        .replace(/[“”]/g, '"')
        .replace(/[‘’]/g, "'")
        .replace(/[–—]/g, "-")
        .replace(/…/g, "...")
        .replace(/•/g, "-")
        .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

const pdfTextLiteral = (value: unknown): string => {
    const text = toWinAnsiText(value).slice(0, 1600);
    return `(${text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
};

export const charsForWidth = (width: number, size: number): number =>
    Math.max(12, Math.floor(width / (size * 0.52)));

/** Same rough per-character width heuristic `textRight` uses to right-align text — exposed so
 * callers that need to place text AFTER a preceding run (e.g. the two-color "Simplia"+"Leads"
 * wordmark) can compute where it ends instead of hardcoding a fixed offset that drifts out of
 * sync with the font size and collides with the next run. */
export const textWidth = (value: unknown, size: number): number => toWinAnsiText(value).length * size * 0.52;

export function wrapText(value: unknown, maxChars: number): string[] {
    const text = toWinAnsiText(value);
    if (text.length <= maxChars) return [text];
    const chunks: string[] = [];
    let remaining = text;
    while (remaining.length > maxChars) {
        const splitAt = remaining.lastIndexOf(" ", maxChars);
        const index = splitAt > 16 ? splitAt : maxChars;
        chunks.push(remaining.slice(0, index));
        remaining = remaining.slice(index).trim();
    }
    if (remaining) chunks.push(remaining);
    return chunks;
}

const winAnsiBytes = (value: string): Uint8Array => {
    const bytes = new Uint8Array(value.length);
    for (let index = 0; index < value.length; index += 1) {
        bytes[index] = value.charCodeAt(index) & 0xff;
    }
    return bytes;
};

export interface PdfTableColumn {
    header: string;
    /** Fraction of the table width (should sum to ~1 across columns). */
    width: number;
    align?: "left" | "right";
}

/**
 * A single-page-aware PDF document builder. Deliberately simple (no
 * multi-section report structure) — invoicePdf.ts drives it directly.
 */
export class PdfDocument {
    private pages: string[][] = [];
    private ops: string[] = [];
    private y = PDF_PAGE.height - PDF_PAGE.margin;
    private pageCount = 0;

    get cursorY(): number {
        return this.y;
    }

    moveTo(y: number): void {
        this.y = y;
    }

    moveBy(deltaY: number): void {
        this.y += deltaY;
    }

    private addOp(op: string): void {
        this.ops.push(op);
    }

    /** Ensures at least `height` points remain before the bottom margin; starts a new page otherwise. */
    ensure(height: number): void {
        if (this.y - height < PDF_PAGE.margin + 20) this.newPage();
    }

    newPage(): void {
        if (this.ops.length > 0) this.pages.push(this.ops);
        this.ops = [];
        this.y = PDF_PAGE.height - PDF_PAGE.margin;
        this.pageCount += 1;
    }

    rect(x: number, bottom: number, width: number, height: number, fill?: PdfColor, stroke?: PdfColor): void {
        if (fill) this.addOp(`${colorOp(fill)} rg ${x} ${bottom} ${width} ${height} re f`);
        if (stroke) this.addOp(`${colorOp(stroke)} RG ${x} ${bottom} ${width} ${height} re S`);
    }

    text(value: unknown, x: number, baseline: number, size = 9, bold = false, color: PdfColor = PDF_COLORS.text): void {
        const font = bold ? "F2" : "F1";
        this.addOp(`${colorOp(color)} rg BT /${font} ${size} Tf ${x} ${baseline} Td ${pdfTextLiteral(value)} Tj ET`);
    }

    /** Right-aligned text at `rightX` — used for the totals ladder. */
    textRight(value: unknown, rightX: number, baseline: number, size = 9, bold = false, color: PdfColor = PDF_COLORS.text): void {
        this.text(value, rightX - textWidth(value, size), baseline, size, bold, color);
    }

    /** Wraps and writes a text block at `x`, advancing the cursor. Returns the ending y. */
    textBlock(value: unknown, x: number, size = 9, bold = false, color: PdfColor = PDF_COLORS.text, maxWidth = PDF_PAGE.width - PDF_PAGE.margin * 2, lineHeight = Math.ceil(size * 1.4)): void {
        const lines = wrapText(value, charsForWidth(maxWidth, size));
        lines.forEach((line) => {
            this.ensure(lineHeight + 4);
            this.text(line, x, this.y, size, bold, color);
            this.y -= lineHeight;
        });
    }

    finish(): Uint8Array {
        if (this.ops.length > 0) this.pages.push(this.ops);

        const objects: string[] = [];
        const addObject = (body: string): number => {
            objects.push(body);
            return objects.length;
        };
        const catalogId = addObject("<< /Type /Catalog /Pages 2 0 R >>");
        const pagesId = addObject("__PAGES__");
        const fontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
        const boldFontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
        const pageIds: number[] = [];

        this.pages.forEach((pageOps) => {
            const stream = pageOps.join("\n");
            const contentId = addObject(`<< /Length ${winAnsiBytes(stream).length} >>\nstream\n${stream}\nendstream`);
            const pageId = addObject(
                `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PDF_PAGE.width} ${PDF_PAGE.height}] /Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
            );
            pageIds.push(pageId);
        });

        objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

        let pdf = "%PDF-1.4\n";
        const offsets = [0];
        objects.forEach((body, index) => {
            offsets.push(winAnsiBytes(pdf).length);
            pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
        });
        const xrefOffset = winAnsiBytes(pdf).length;
        pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
        offsets.slice(1).forEach((offset) => {
            pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
        });
        pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

        return winAnsiBytes(pdf);
    }
}
