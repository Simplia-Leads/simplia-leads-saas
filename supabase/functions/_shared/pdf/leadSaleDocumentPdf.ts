// Renders a LeadSaleDocumentViewModel (see ../lead-sale-document-model.ts)
// into PDF bytes, server-side, ONCE — same reason as invoicePdf.ts: the PDF
// must be attachable to a message sent from the chat, where there is no
// browser, and a second renderer would let the sent and stored copies drift.
//
// Layout deliberately mirrors invoicePdf.ts (brand band → De/Para → amount
// headline → line items → totals ladder → footer + legal notice) so a reader
// who has seen a SimpliaLeads billing invoice recognizes this instantly —
// but the brand band shows the NEGOCIO's name, never "Simplia Leads": this
// document's emisor is the business, not Simplia (SL-PMO-016 §15.3/§15.12).
// Two real differences from invoicePdf.ts: no due date/period (a lead
// payment is due immediately, not on a billing cycle), and line items carry
// no quantity/unit price — a Cobros charge is one concept, one amount.
import { PdfDocument, PDF_PAGE, PDF_COLORS, wrapText, charsForWidth } from "./pdfPrimitives.ts";
import type { LeadSaleDocumentViewModel } from "../lead-sale-document-model.ts";

const money = (cents: number, currency: string): string =>
    `${currency} ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDate = (iso: string | null): string => {
    if (!iso) return "—";
    const date = new Date(iso.length <= 10 ? `${iso}T12:00:00Z` : iso);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("es-EC", { dateStyle: "long", timeZone: "America/Guayaquil" }).format(date);
};

export function renderLeadSaleDocumentPdf(doc_: LeadSaleDocumentViewModel): Uint8Array {
    const doc = new PdfDocument();
    const contentWidth = PDF_PAGE.width - PDF_PAGE.margin * 2;
    const currency = doc_.currency;

    // --- Header band: el NEGOCIO, no Simplia. Nombre truncado a lo que cabe
    // en el ancho disponible en vez de desbordar el rótulo del documento. ---
    doc.rect(0, PDF_PAGE.height - 64, PDF_PAGE.width, 64, PDF_COLORS.navyDark);
    const sellerNameSize = 16;
    const maxSellerChars = charsForWidth(contentWidth * 0.55, sellerNameSize);
    const sellerLabel = doc_.seller.legalName.length > maxSellerChars
        ? `${doc_.seller.legalName.slice(0, maxSellerChars - 1)}…`
        : doc_.seller.legalName;
    doc.text(sellerLabel, PDF_PAGE.margin, PDF_PAGE.height - 34, sellerNameSize, true, PDF_COLORS.white);

    const rightX = PDF_PAGE.width - PDF_PAGE.margin;
    doc.textRight(doc_.title, rightX, PDF_PAGE.height - 30, 16, true, PDF_COLORS.white);
    doc.textRight(doc_.documentNumber, rightX, PDF_PAGE.height - 46, 10, false, PDF_COLORS.white);

    doc.moveTo(PDF_PAGE.height - 90);
    doc.textRight(`Fecha de emisión: ${formatDate(doc_.issuedAt)}`, rightX, doc.cursorY, 8, false, PDF_COLORS.muted);
    doc.moveBy(-24);

    // --- De / Para blocks ---
    const colWidth = (contentWidth - 20) / 2;
    const blockTop = doc.cursorY;

    doc.text("De", PDF_PAGE.margin, blockTop, 8, true, PDF_COLORS.muted);
    doc.moveTo(blockTop - 14);
    doc.textBlock(doc_.seller.legalName, PDF_PAGE.margin, 10, true, PDF_COLORS.text, colWidth);
    if (doc_.seller.taxId) doc.textBlock(doc_.seller.taxId, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    if (doc_.seller.address) doc.textBlock(doc_.seller.address, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    if (doc_.seller.email) doc.textBlock(doc_.seller.email, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, colWidth);
    const sellerBottom = doc.cursorY;

    const paraX = PDF_PAGE.margin + colWidth + 20;
    doc.moveTo(blockTop);
    doc.text("Para", paraX, doc.cursorY, 8, true, PDF_COLORS.muted);
    doc.moveTo(blockTop - 14);
    doc.textBlock(doc_.customer.legalName, paraX, 10, true, PDF_COLORS.text, colWidth);
    doc.textBlock(
        doc_.customer.isConsumerFinal ? "Consumidor final" : `${doc_.customer.taxIdLabel} ${doc_.customer.taxId}`,
        paraX,
        8,
        false,
        PDF_COLORS.muted,
        colWidth,
    );
    const customerBottom = doc.cursorY;

    doc.moveTo(Math.min(sellerBottom, customerBottom) - 16);

    // --- Amount headline ---
    doc.rect(PDF_PAGE.margin, doc.cursorY - 46, contentWidth, 46, PDF_COLORS.background);
    doc.text("Total cobrado", PDF_PAGE.margin + 14, doc.cursorY - 18, 8, false, PDF_COLORS.muted);
    doc.text(money(doc_.totalCents, currency), PDF_PAGE.margin + 14, doc.cursorY - 36, 20, true, PDF_COLORS.navy);
    doc.moveBy(-64);

    // --- Line items table (2 columnas: sin cantidad/precio unitario) ---
    doc.ensure(28);
    const headerHeight = 20;
    doc.rect(PDF_PAGE.margin, doc.cursorY - headerHeight + 4, contentWidth, headerHeight, PDF_COLORS.navyDark);
    const descWidth = contentWidth * 0.7;
    doc.text("Concepto", PDF_PAGE.margin + 8, doc.cursorY - 13, 8, true, PDF_COLORS.white);
    doc.textRight("Importe", rightX - 8, doc.cursorY - 13, 8, true, PDF_COLORS.white);
    doc.moveBy(-headerHeight);

    doc_.lineItems.forEach((item, index) => {
        const rowHeight = 20;
        doc.ensure(rowHeight + 4);
        if (index % 2 === 0) doc.rect(PDF_PAGE.margin, doc.cursorY - rowHeight + 4, contentWidth, rowHeight, PDF_COLORS.background);
        doc.rect(PDF_PAGE.margin, doc.cursorY - rowHeight + 4, contentWidth, rowHeight, undefined, PDF_COLORS.border);
        doc.text(wrapText(item.description, charsForWidth(descWidth - 16, 8))[0] ?? "", PDF_PAGE.margin + 8, doc.cursorY - 13, 8, false, PDF_COLORS.text);
        doc.textRight(money(item.amountCents, currency), rightX - 8, doc.cursorY - 13, 8, true, PDF_COLORS.text);
        doc.moveBy(-rowHeight);
    });
    doc.moveBy(-8);

    // --- Totals ladder ---
    const totalsLabelX = rightX - 160;
    doc.ensure(60);
    doc.textRight("Subtotal", totalsLabelX, doc.cursorY, 9, false, PDF_COLORS.muted);
    doc.textRight(money(doc_.subtotalCents, currency), rightX, doc.cursorY, 9, false, PDF_COLORS.text);
    doc.moveBy(-16);
    if (doc_.showsTaxLine) {
        doc.textRight(`IVA ${doc_.ivaRatePercent}%`, totalsLabelX, doc.cursorY, 9, false, PDF_COLORS.muted);
        doc.textRight(money(doc_.taxCents, currency), rightX, doc.cursorY, 9, false, PDF_COLORS.text);
        doc.moveBy(-16);
    } else if (doc_.taxNote) {
        doc.textBlock(doc_.taxNote, PDF_PAGE.margin, 7, false, PDF_COLORS.muted, contentWidth);
    }
    doc.rect(totalsLabelX - 10, doc.cursorY + 4, rightX - totalsLabelX + 10, 0.75, PDF_COLORS.border);
    doc.moveBy(-6);
    doc.textRight("Total", totalsLabelX, doc.cursorY, 10, true, PDF_COLORS.text);
    doc.textRight(money(doc_.totalCents, currency), rightX, doc.cursorY, 10, true, PDF_COLORS.navy);
    doc.moveBy(-24);

    // --- Footer ---
    doc.textBlock(doc_.concept, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, contentWidth);
    if (doc_.stage === "invoice") {
        const sriLine = [
            doc_.sriDocumentNumber ? `Factura SRI Nº ${doc_.sriDocumentNumber}` : null,
            doc_.sriAuthorizationNumber ? `Autorización ${doc_.sriAuthorizationNumber}` : null,
        ]
            .filter(Boolean)
            .join(" · ");
        if (sriLine) doc.textBlock(sriLine, PDF_PAGE.margin, 8, false, PDF_COLORS.muted, contentWidth);
    }

    if (doc_.receiptLegalNotice) {
        doc.moveBy(-8);
        doc.textBlock(doc_.receiptLegalNotice, PDF_PAGE.margin, 8, true, PDF_COLORS.muted, contentWidth);
    }

    return doc.finish();
}
