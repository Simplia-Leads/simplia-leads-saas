// Renders an InvoiceViewModel (see ../invoice-model.ts) into PDF bytes,
// server-side, ONCE — the browser only ever downloads the stored artifact via
// a signed URL (see docs/billing/FACTURACION_AL_CLIENTE.md for why: the PDF
// must be attachable to a cron-sent email, where there is no browser, and a
// second browser-side renderer would let the emailed and downloaded PDFs
// drift apart).
//
// Layout mirrors the OpenAI invoice this feature is modeled on: brand band →
// De/Para two-column blocks → amount headline → line items table → totals
// ladder → footer (period + SRI numbers once issued) → receipt-stage legal
// notice.
import { PdfDocument, PDF_PAGE, PDF_COLORS, wrapText, charsForWidth, textWidth } from "./pdfPrimitives.ts";
import type { InvoiceViewModel } from "../invoice-model.ts";

const money = (value: number): string =>
    `${value < 0 ? "-" : ""}USD ${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (iso: string | null): string => {
    if (!iso) return "—";
    const date = new Date(iso.length <= 10 ? `${iso}T12:00:00Z` : iso);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("es-EC", { dateStyle: "long", timeZone: "America/Guayaquil" }).format(date);
};

export function renderInvoicePdf(invoice: InvoiceViewModel): Uint8Array {
    const doc = new PdfDocument();
    const contentWidth = PDF_PAGE.width - PDF_PAGE.margin * 2;

    // --- Header band ---
    // Wordmark only — the legal seller name/RUC belong in the "De" block below (invoice.seller),
    // never hardcoded here. A hardcoded literal here previously drifted from the real seller.
    doc.rect(0, PDF_PAGE.height - 64, PDF_PAGE.width, 64, PDF_COLORS.navyDark);
    const wordmarkSize = 20;
    const wordmarkY = PDF_PAGE.height - 40;
    doc.text("Simplia", PDF_PAGE.margin, wordmarkY, wordmarkSize, true, PDF_COLORS.white);
    // Positioned right after "Simplia"'s measured width (not a fixed offset) — a hardcoded gap
    // drifts out of sync with the font size/weight and the two words visibly collide.
    doc.text("Leads", PDF_PAGE.margin + textWidth("Simplia", wordmarkSize), wordmarkY, wordmarkSize, true, PDF_COLORS.violet);

    const rightX = PDF_PAGE.width - PDF_PAGE.margin;
    doc.textRight(invoice.title, rightX, PDF_PAGE.height - 30, 16, true, PDF_COLORS.white);
    doc.textRight(invoice.invoiceNumber, rightX, PDF_PAGE.height - 46, 10, false, PDF_COLORS.white);

    doc.moveTo(PDF_PAGE.height - 90);
    doc.textRight(`Fecha de emisión: ${formatDate(invoice.issueDate)}`, rightX, doc.cursorY, 8, false, PDF_COLORS.muted);
    doc.moveBy(-12);
    doc.textRight(`Fecha de vencimiento: ${formatDate(invoice.dueDate)}`, rightX, doc.cursorY, 8, false, PDF_COLORS.muted);
    doc.moveBy(-24);

    // --- De / Para blocks ---
    const colWidth = (contentWidth - 20) / 2;
    const blockTop = doc.cursorY;

    doc.text("De", PDF_PAGE.margin, blockTop, 8, true, PDF_COLORS.muted);
    doc.moveTo(blockTop - 14);
    doc.textBlock(invoice.seller.legalName, PDF_PAGE.margin, 10, true, PDF_COLORS.text, colWidth);
    doc.textBlock(`RUC ${invoice.seller.taxId}`, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    if (invoice.seller.address) doc.textBlock(invoice.seller.address, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    if (invoice.seller.email) doc.textBlock(invoice.seller.email, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    const sellerBottom = doc.cursorY;

    const paraX = PDF_PAGE.margin + colWidth + 20;
    doc.moveTo(blockTop);
    doc.text("Para", paraX, doc.cursorY, 8, true, PDF_COLORS.muted);
    doc.moveTo(blockTop - 14);
    doc.textBlock(invoice.customer.legalName, paraX, 10, true, PDF_COLORS.text, colWidth);
    doc.textBlock(`${invoice.customer.taxIdLabel} ${invoice.customer.taxId}`, paraX, 8, false, PDF_COLORS.muted, colWidth);
    if (invoice.customer.address) doc.textBlock(invoice.customer.address, paraX, 8, false, PDF_COLORS.muted, colWidth);
    if (invoice.customer.email) doc.textBlock(invoice.customer.email, paraX, 8, false, PDF_COLORS.muted, colWidth);
    const customerBottom = doc.cursorY;

    doc.moveTo(Math.min(sellerBottom, customerBottom) - 16);

    // --- Amount headline --- headlineLabel/headlineAmountUsd (not amountLabel/amountDueUsd):
    // once the document is paid, this shows "Monto pagado" + the total instead of a confusing
    // "$0.00" — the totals-ladder row below still correctly shows amountDueUsd=0.
    doc.rect(PDF_PAGE.margin, doc.cursorY - 46, contentWidth, 46, PDF_COLORS.background);
    doc.text(invoice.headlineLabel, PDF_PAGE.margin + 14, doc.cursorY - 18, 8, false, PDF_COLORS.muted);
    doc.text(money(invoice.headlineAmountUsd), PDF_PAGE.margin + 14, doc.cursorY - 36, 20, true, PDF_COLORS.navy);
    if (invoice.dueDate && invoice.amountDueUsd > 0) {
        doc.textRight(`Vence el ${formatDate(invoice.dueDate)}`, rightX - 14, doc.cursorY - 26, 8, false, PDF_COLORS.muted);
    }
    doc.moveBy(-64);

    // --- Line items table ---
    const columns = [
        { header: "Descripción", width: 0.5 },
        { header: "Cant.", width: 0.12 },
        { header: "Precio unitario", width: 0.19 },
        { header: "Importe", width: 0.19 },
    ];
    doc.ensure(28);
    const headerHeight = 20;
    doc.rect(PDF_PAGE.margin, doc.cursorY - headerHeight + 4, contentWidth, headerHeight, PDF_COLORS.navyDark);
    let colX = PDF_PAGE.margin;
    columns.forEach((column) => {
        const colW = column.width * contentWidth;
        if (column.header === "Descripción") {
            doc.text(column.header, colX + 8, doc.cursorY - 13, 8, true, PDF_COLORS.white);
        } else {
            doc.textRight(column.header, colX + colW - 8, doc.cursorY - 13, 8, true, PDF_COLORS.white);
        }
        colX += colW;
    });
    doc.moveBy(-headerHeight);

    invoice.lineItems.forEach((item, index) => {
        const rowHeight = 20;
        doc.ensure(rowHeight + 4);
        if (index % 2 === 0) doc.rect(PDF_PAGE.margin, doc.cursorY - rowHeight + 4, contentWidth, rowHeight, PDF_COLORS.background);
        doc.rect(PDF_PAGE.margin, doc.cursorY - rowHeight + 4, contentWidth, rowHeight, undefined, PDF_COLORS.border);
        colX = PDF_PAGE.margin;
        const descWidth = columns[0].width * contentWidth;
        // Descuento (2026-10-26): línea negativa en verde, así se lee el ahorro sobre el precio real.
        const lineColor = item.kind === "discount" ? PDF_COLORS.success : PDF_COLORS.text;
        doc.text(wrapText(item.description, charsForWidth(descWidth - 16, 8))[0] ?? "", colX + 8, doc.cursorY - 13, 8, item.kind === "discount", lineColor);
        colX += descWidth;
        const qtyWidth = columns[1].width * contentWidth;
        doc.textRight(String(item.quantity), colX + qtyWidth - 8, doc.cursorY - 13, 8, false, PDF_COLORS.text);
        colX += qtyWidth;
        const priceWidth = columns[2].width * contentWidth;
        doc.textRight(money(item.unitPriceUsd), colX + priceWidth - 8, doc.cursorY - 13, 8, false, lineColor);
        colX += priceWidth;
        const amountWidth = columns[3].width * contentWidth;
        doc.textRight(money(item.amountUsd), colX + amountWidth - 8, doc.cursorY - 13, 8, true, lineColor);
        doc.moveBy(-rowHeight);
    });
    doc.moveBy(-8);

    // --- Totals ladder (right-aligned) ---
    const totalsLabelX = rightX - 160;
    doc.ensure(80);
    doc.textRight("Subtotal", totalsLabelX, doc.cursorY, 9, false, PDF_COLORS.muted);
    doc.textRight(money(invoice.subtotalUsd), rightX, doc.cursorY, 9, false, PDF_COLORS.text);
    doc.moveBy(-16);
    if (invoice.showsTaxLine) {
        doc.textRight(`IVA ${invoice.ivaRatePercent}%`, totalsLabelX, doc.cursorY, 9, false, PDF_COLORS.muted);
        doc.textRight(money(invoice.taxUsd), rightX, doc.cursorY, 9, false, PDF_COLORS.text);
        doc.moveBy(-16);
    } else if (invoice.taxNote) {
        doc.textBlock(invoice.taxNote, PDF_PAGE.margin, 7, false, PDF_COLORS.muted, contentWidth);
    }
    doc.rect(totalsLabelX - 10, doc.cursorY + 4, rightX - totalsLabelX + 10, 0.75, PDF_COLORS.border);
    doc.moveBy(-6);
    doc.textRight("Total", totalsLabelX, doc.cursorY, 10, true, PDF_COLORS.text);
    doc.textRight(money(invoice.totalUsd), rightX, doc.cursorY, 10, true, PDF_COLORS.navy);
    doc.moveBy(-18);
    doc.textRight("Monto adeudado", totalsLabelX, doc.cursorY, 9, false, PDF_COLORS.muted);
    doc.textRight(money(invoice.amountDueUsd), rightX, doc.cursorY, 9, true, PDF_COLORS.text);
    doc.moveBy(-24);

    // --- Footer: period, plan, SRI numbers when issued ---
    doc.textBlock(
        `Período: ${formatDate(invoice.periodStart)} – ${formatDate(invoice.periodEnd)} · Plan: ${invoice.planCode} · ${invoice.concept}`,
        PDF_PAGE.margin,
        8,
        false,
        PDF_COLORS.muted,
        contentWidth,
    );
    if (invoice.stage === "invoice") {
        const sriLine = [
            invoice.sriDocumentNumber ? `Factura SRI Nº ${invoice.sriDocumentNumber}` : null,
            invoice.sriAuthorizationNumber ? `Autorización ${invoice.sriAuthorizationNumber}` : null,
        ]
            .filter(Boolean)
            .join(" · ");
        if (sriLine) doc.textBlock(sriLine, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, contentWidth);
    }

    if (invoice.receiptLegalNotice) {
        doc.moveBy(-8);
        doc.textBlock(invoice.receiptLegalNotice, PDF_PAGE.margin, 8, true, PDF_COLORS.muted, contentWidth);
    }

    return doc.finish();
}
