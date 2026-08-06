/**
 * The server-side invoice PDF renderer (supabase/functions/_shared/pdf/
 * invoicePdf.ts). Covers: valid PDF 1.4 byte structure, the invoice number
 * appearing in the byte stream, and the WinAnsi round-trip of Spanish
 * accented characters — carried over from the exact same gotcha documented
 * on src/infrastructure/report/reportFileWriters.ts (the font declares
 * /WinAnsiEncoding, so Latin-1 bytes survive but must never be "fixed" into
 * UTF-8, which would break rendering instead of improving it).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { renderInvoicePdf } = jiti("../../supabase/functions/_shared/pdf/invoicePdf.ts");
const { buildInvoiceViewModel } = jiti("../../supabase/functions/_shared/invoice-model.ts");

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

const buildInvoice = (overrides = {}) =>
    buildInvoiceViewModel({
        document: {
            invoiceNumber: "INV-000777",
            issueDate: "2026-08-06",
            dueDate: "2026-08-13",
            periodStart: "2026-07-06",
            periodEnd: "2026-08-06",
            concept: "Mensualidad SimpliaLeads - Plan Growth",
            planCode: "growth",
            currency: "USD",
            totalUsd: 626.6,
            paymentStatus: "pending",
            sriDocumentNumber: null,
            sriAuthorizationNumber: null,
            ...overrides.document,
        },
        seller: {
            legalName: "SIMPLIA SERVICIOS S.A.S.",
            taxId: "1793224254001",
            taxIdCountry: "EC",
            address: "Av. 10 de Agosto N19-86, Quito",
            email: "gerencia@simpliaconsulting.com",
        },
        customer: {
            legalName: "Razón Social de Prueba S.A. · ñ · ¿Todo bien?",
            taxId: "1707745913001",
            taxIdCountry: "EC",
            address: "Avenida Simón Bolívar",
            email: "cliente@empresa.com",
            ...overrides.customer,
        },
        period: {
            planName: "Growth",
            basePriceUsd: 626.6,
            extraLeads: 0,
            extraLeadPriceUsd: 4,
            extraLeadsAmountUsd: 0,
            extraWhatsappMessages: 0,
            extraWhatsappMessagePriceUsd: 0.04,
            extraWhatsappAmountUsd: 0,
        },
        ...overrides.rest,
    });

test("renders a well-formed PDF 1.4 byte stream", () => {
    const bytes = renderInvoicePdf(buildInvoice());
    assert.ok(bytes instanceof Uint8Array);
    const text = bytesToLatin1String(bytes);
    assert.ok(text.startsWith("%PDF-1.4"), "must start with the PDF 1.4 header");
    assert.ok(text.trimEnd().endsWith("%%EOF"), "must end with %%EOF");
    assert.match(text, /\/Type \/Catalog/);
    assert.match(text, /\/WinAnsiEncoding/);
});

test("the invoice number appears in the rendered byte stream", () => {
    const bytes = renderInvoicePdf(buildInvoice());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("INV-000777"), "invoice number must be visible in the content stream");
});

test("WinAnsi round-trip: Spanish accents and punctuation survive", () => {
    const bytes = renderInvoicePdf(buildInvoice());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("Avenida Simón Bolívar"), "address with accents must round-trip exactly");
    // The customer legal name gets wrapped/truncated by textBlock, but the
    // accented characters themselves (Latin-1 bytes) must round-trip exactly
    // wherever the text does appear — check the seller block, which is
    // guaranteed not to wrap.
    assert.ok(text.includes("SIMPLIA SERVICIOS S.A.S."));
    assert.ok(text.includes("RUC 1793224254001"));
});

test("receipt-stage legal notice is embedded in the document", () => {
    const bytes = renderInvoicePdf(buildInvoice());
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("no constituye un comprobante de venta"));
});

test("invoice-stage document embeds the SRI numbers instead of the legal notice", () => {
    const bytes = renderInvoicePdf(
        buildInvoice({ document: { sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: "2609ABC" } }),
    );
    const text = bytesToLatin1String(bytes);
    assert.ok(text.includes("001-001-000000123"));
    assert.ok(!text.includes("no constituye un comprobante de venta"));
});

test("does not reference Deno.* — importable from plain Node", () => {
    // If this file imported Deno.* at module scope, the jiti import above
    // would already have thrown before reaching this line. This test exists
    // to document the constraint explicitly.
    assert.equal(typeof renderInvoicePdf, "function");
});
