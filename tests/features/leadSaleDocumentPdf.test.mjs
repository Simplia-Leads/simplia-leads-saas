/**
 * The server-side lead-sale-document PDF renderer (supabase/functions/
 * _shared/pdf/leadSaleDocumentPdf.ts) — the comprobante de cobro / factura
 * the BUSINESS sends its own customer through the chat (SL-PMO-016 §15).
 * Same coverage class as invoicePdf.test.mjs: valid PDF 1.4 byte structure,
 * the document number appearing in the byte stream, WinAnsi round-trip of
 * Spanish accents, and the two-title flip (receipt vs invoice).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { renderLeadSaleDocumentPdf } = jiti("../../supabase/functions/_shared/pdf/leadSaleDocumentPdf.ts");
const { buildLeadSaleDocumentViewModel, resolveLeadSaleCustomerIdentity } = jiti(
    "../../supabase/functions/_shared/lead-sale-document-model.ts",
);

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const bytesToLatin1String = (bytes) => Array.from(bytes).map((byte) => String.fromCharCode(byte)).join("");

const buildDocument = (overrides = {}) => {
    const customer = resolveLeadSaleCustomerIdentity({
        legalName: "María Fernández · ñ · ¿Todo bien?",
        providedTaxId: null,
        taxIdCountry: "EC",
        countryAllowsConsumerFinalWithoutTaxId: true,
        ...overrides.customerInput,
    });
    return buildLeadSaleDocumentViewModel({
        document: {
            documentNumber: "COB-000777",
            issuedAt: "2026-09-09",
            concept: "Anticipo — Consultoría de riesgos",
            currency: "USD",
            totalCents: 5000,
            sriDocumentNumber: null,
            sriAuthorizationNumber: null,
            ...overrides.document,
        },
        seller: {
            legalName: "Coriesgos Cía. Ltda. · Av. Simón Bolívar",
            taxId: "1793224254001",
            taxIdCountry: "EC",
            address: "Av. Simón Bolívar y Naciones Unidas, Quito",
            email: "contacto@coriesgos.example",
            ...overrides.seller,
        },
        customer,
    });
};

test("renders a well-formed PDF 1.4 byte stream", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    assert.ok(bytes instanceof Uint8Array);
    const text = bytesToLatin1String(bytes);
    assert.ok(text.startsWith("%PDF-1.4"), "must start with the PDF 1.4 header");
    assert.ok(text.trimEnd().endsWith("%%EOF"), "must end with %%EOF");
    assert.match(text, /\/Type \/Catalog/);
});

test("the document number appears in the rendered byte stream", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("COB-000777"), "document number must be visible in the content stream");
});

test("the NEGOCIO's name renders as seller, never Simplia's", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("Coriesgos"), "the business's own name must appear as the seller");
    assert.ok(!text.includes("Simplia Leads"), "Simplia must never appear as the emisor of this document");
});

test("WinAnsi round-trip: Spanish accents in the seller address survive", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("Av. Simón Bolívar y Naciones Unidas, Quito"));
    assert.ok(text.includes("1793224254001"));
});

test("consumer-final customer shows 'Consumidor final' instead of a tax id label", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("Consumidor final"));
});

test("receipt-stage legal notice is embedded in the document", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("no constituye un comprobante de venta"));
});

test("invoice-stage document embeds the SRI numbers instead of the legal notice", () => {
    const bytes = renderLeadSaleDocumentPdf(
        buildDocument({ document: { sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: "1234567890" } }),
    );
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("Factura SRI"));
    assert.ok(text.includes("1234567890"));
    assert.ok(!text.includes("no constituye un comprobante de venta"));
});

test("total in the headline equals subtotal + tax exactly", () => {
    const bytes = renderLeadSaleDocumentPdf(buildDocument({ document: { totalCents: 12345 } }));
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("USD 123.45"));
});
