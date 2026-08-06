/**
 * Paridad entre src/domain/billing/invoice.ts (consumido por el diálogo React
 * en el portal del cliente) y supabase/functions/_shared/invoice-model.ts
 * (consumido por el renderizador de PDF y el correo, ambos server-side). Las
 * dos implementaciones deben producir EXACTAMENTE el mismo view model a
 * partir de la misma entrada — si divergen, la pantalla y el PDF descargado
 * mostrarían números distintos para el mismo comprobante.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/billing/invoice.ts");
const backend = jiti("../../supabase/functions/_shared/invoice-model.ts");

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

const SELLER = {
    legalName: "SIMPLIA SERVICIOS S.A.S.",
    taxId: "1793224254001",
    taxIdCountry: "EC",
    address: "Av. 10 de Agosto N19-86, Quito",
    email: "gerencia@simpliaconsulting.com",
    phone: "0981494424",
};

const BASE_PERIOD = {
    planName: "Growth",
    basePriceUsd: 549,
    extraLeads: 18,
    extraLeadPriceUsd: 4,
    extraLeadsAmountUsd: 72,
    extraWhatsappMessages: 140,
    extraWhatsappMessagePriceUsd: 0.04,
    extraWhatsappAmountUsd: 5.6,
};

const buildInput = (overrides = {}) => ({
    document: {
        invoiceNumber: "INV-000042",
        issueDate: "2026-08-06",
        dueDate: "2026-08-13",
        periodStart: "2026-07-06",
        periodEnd: "2026-08-06",
        concept: "Mensualidad SimpliaLeads - Plan Growth",
        planCode: "growth",
        currency: "USD",
        totalUsd: 549 + 72 + 5.6,
        paymentStatus: "pending",
        sriDocumentNumber: null,
        sriAuthorizationNumber: null,
        ...overrides.document,
    },
    seller: SELLER,
    customer: {
        legalName: "Simplia S.A",
        taxId: "1707745913001",
        taxIdCountry: "EC",
        address: "Avenida Simon Bolivar",
        email: "justin.gomezcoello@simpliaconsulting.com",
        ...overrides.customer,
    },
    period: BASE_PERIOD,
    ...overrides,
});

const CASES = [
    { label: "EC, receipt stage, pending payment", input: buildInput() },
    {
        label: "EC, invoice stage (SRI numbers present), paid",
        input: buildInput({
            document: { sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: "2609ABC", paymentStatus: "paid" },
        }),
    },
    {
        label: "non-EC customer (Colombia) — no IVA line",
        input: buildInput({ customer: { taxIdCountry: "CO", taxId: "900123456-7" } }),
    },
    {
        label: "waived payment — amountDueUsd is zero",
        input: buildInput({ document: { paymentStatus: "waived" } }),
    },
];

for (const { label, input } of CASES) {
    test(`buildInvoiceViewModel paridad: ${label}`, () => {
        const a = frontend.buildInvoiceViewModel(input);
        const b = backend.buildInvoiceViewModel(input);
        assert.deepEqual(a, b, `frontend=${JSON.stringify(a)}\nbackend=${JSON.stringify(b)}`);
    });
}

test("resolveInvoiceStage paridad", () => {
    const cases = [{}, { sriDocumentNumber: "x" }, { sriAuthorizationNumber: "y" }, { sriDocumentNumber: "  " }];
    for (const doc of cases) {
        assert.equal(frontend.resolveInvoiceStage(doc), backend.resolveInvoiceStage(doc));
    }
});

test("INVOICE_TITLES / INVOICE_AMOUNT_LABELS son idénticos", () => {
    assert.deepEqual(frontend.INVOICE_TITLES, backend.INVOICE_TITLES);
    assert.deepEqual(frontend.INVOICE_AMOUNT_LABELS, backend.INVOICE_AMOUNT_LABELS);
    assert.equal(frontend.INVOICE_RECEIPT_LEGAL_NOTICE, backend.INVOICE_RECEIPT_LEGAL_NOTICE);
});
