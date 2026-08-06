import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    resolveInvoiceStage,
    splitIvaFromTotal,
    resolveTaxTreatment,
    buildInvoiceLineItems,
    buildInvoiceViewModel,
    INVOICE_TITLES,
    INVOICE_AMOUNT_LABELS,
    INVOICE_RECEIPT_LEGAL_NOTICE,
    INVOICE_NON_EC_TAX_NOTE,
} = jiti("../../src/domain/billing/invoice.ts");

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

// --- resolveInvoiceStage: the two-titles-one-record flip ---

test("no SRI numbers -> receipt stage", () => {
    assert.equal(resolveInvoiceStage({}), "receipt");
    assert.equal(resolveInvoiceStage({ sriDocumentNumber: null, sriAuthorizationNumber: "" }), "receipt");
});

test("SRI document number present -> invoice stage", () => {
    assert.equal(resolveInvoiceStage({ sriDocumentNumber: "001-001-000000123" }), "invoice");
});

test("SRI authorization number alone also flips to invoice stage", () => {
    assert.equal(resolveInvoiceStage({ sriAuthorizationNumber: "2609...", sriDocumentNumber: null }), "invoice");
});

test("whitespace-only SRI number does not count as present", () => {
    assert.equal(resolveInvoiceStage({ sriDocumentNumber: "   " }), "receipt");
});

// --- splitIvaFromTotal: cent-exactness over many totals ---

// Deterministic PRNG (mulberry32) so failures are reproducible.
function mulberry32(seed) {
    let a = seed;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

test("splitIvaFromTotal: subtotal + tax reconstructs total within half a cent, over 200 totals", () => {
    const rand = mulberry32(42);
    for (let i = 0; i < 200; i += 1) {
        const total = Math.round((5 + rand() * 5000) * 100) / 100;
        const { subtotalUsd, taxUsd } = splitIvaFromTotal(total, 0.15);
        const reconstructed = Math.round((subtotalUsd + taxUsd) * 100) / 100;
        assert.ok(
            Math.abs(reconstructed - total) <= 0.005,
            `total=${total} subtotal=${subtotalUsd} tax=${taxUsd} reconstructed=${reconstructed}`,
        );
    }
});

test("splitIvaFromTotal: known value (plan $149 IVA-included)", () => {
    const { subtotalUsd, taxUsd } = splitIvaFromTotal(149, 0.15);
    assert.equal(subtotalUsd, 129.57);
    assert.equal(taxUsd, 19.43);
});

// --- resolveTaxTreatment ---

test("EC shows the IVA line and matches splitIvaFromTotal", () => {
    const treatment = resolveTaxTreatment("EC", 626.6, 0.15);
    assert.equal(treatment.showsTaxLine, true);
    assert.equal(treatment.ivaRatePercent, 15);
    assert.equal(treatment.taxNote, null);
    const direct = splitIvaFromTotal(626.6, 0.15);
    assert.equal(treatment.subtotalUsd, direct.subtotalUsd);
    assert.equal(treatment.taxUsd, direct.taxUsd);
});

test("non-EC: zero tax, subtotal equals total, no IVA line", () => {
    const treatment = resolveTaxTreatment("CO", 626.6, 0.15);
    assert.equal(treatment.showsTaxLine, false);
    assert.equal(treatment.taxUsd, 0);
    assert.equal(treatment.subtotalUsd, 626.6);
    assert.equal(treatment.totalUsd, 626.6);
    assert.equal(treatment.taxNote, INVOICE_NON_EC_TAX_NOTE);
});

test("resolveTaxTreatment is case-insensitive on country", () => {
    assert.equal(resolveTaxTreatment("ec", 149).showsTaxLine, true);
});

test("resolveTaxTreatment never violates the half-cent identity, EC or not", () => {
    for (const country of ["EC", "CO", "MX", "US", ""]) {
        const t = resolveTaxTreatment(country, 333.33, 0.15);
        assert.ok(Math.abs(t.totalUsd - (t.subtotalUsd + t.taxUsd)) <= 0.005, country);
    }
});

// --- buildInvoiceLineItems ---

const BASE_PERIOD = {
    planName: "Growth",
    basePriceUsd: 549,
    extraLeads: 0,
    extraLeadPriceUsd: 4,
    extraLeadsAmountUsd: 0,
    extraWhatsappMessages: 0,
    extraWhatsappMessagePriceUsd: 0.04,
    extraWhatsappAmountUsd: 0,
};

test("base-only period yields a single line item", () => {
    const items = buildInvoiceLineItems(BASE_PERIOD, 549);
    assert.equal(items.length, 1);
    assert.equal(items[0].description, "Plan Growth");
    assert.equal(items[0].amountUsd, 549);
});

test("zero-quantity extras are omitted, not shown as (0)", () => {
    const items = buildInvoiceLineItems(BASE_PERIOD, 549);
    assert.ok(!items.some((item) => item.description.includes("adicionales")));
    assert.ok(!items.some((item) => item.description.includes("adicional")));
});

test("non-zero extras produce their own line, amount taken from the precomputed DB value", () => {
    const period = {
        ...BASE_PERIOD,
        extraLeads: 18,
        extraLeadsAmountUsd: 72,
        extraWhatsappMessages: 140,
        extraWhatsappAmountUsd: 5.6,
    };
    const items = buildInvoiceLineItems(period, 549 + 72 + 5.6);
    assert.equal(items.length, 3);
    assert.equal(items[1].description, "SQLs adicionales (18)");
    assert.equal(items[1].quantity, 18);
    assert.equal(items[1].amountUsd, 72);
    assert.equal(items[2].description, "WhatsApp adicional (140)");
    assert.equal(items[2].amountUsd, 5.6);
});

test("line items always sum to the total within the DB's half-cent tolerance", () => {
    const period = { ...BASE_PERIOD, extraLeads: 3, extraLeadsAmountUsd: 12 };
    const items = buildInvoiceLineItems(period, 561);
    const sum = items.reduce((acc, item) => acc + item.amountUsd, 0);
    assert.ok(Math.abs(sum - 561) <= 0.005);
});

test("mismatched total throws — an invoice whose lines don't add up must never be built", () => {
    assert.throws(() => buildInvoiceLineItems(BASE_PERIOD, 999), /no coincide/);
});

// --- buildInvoiceViewModel: the shared view model ---

const SELLER = {
    legalName: "SIMPLIA SERVICIOS S.A.S.",
    taxId: "1793224254001",
    taxIdCountry: "EC",
    address: "Av. 10 de Agosto N19-86, Quito",
    email: "gerencia@simpliaconsulting.com",
    phone: "0981494424",
};

const buildDoc = (overrides = {}) => ({
    document: {
        invoiceNumber: "INV-000042",
        issueDate: "2026-08-06",
        dueDate: "2026-08-13",
        periodStart: "2026-07-06",
        periodEnd: "2026-08-06",
        concept: "Mensualidad SimpliaLeads - Plan Growth",
        planCode: "growth",
        currency: "USD",
        totalUsd: 549,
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
});

test("receipt-stage view model: title, amount label, legal notice", () => {
    const vm = buildInvoiceViewModel(buildDoc());
    assert.equal(vm.stage, "receipt");
    assert.equal(vm.title, INVOICE_TITLES.receipt);
    assert.equal(vm.amountLabel, INVOICE_AMOUNT_LABELS.receipt);
    assert.equal(vm.receiptLegalNotice, INVOICE_RECEIPT_LEGAL_NOTICE);
    assert.equal(vm.amountDueUsd, 549, "pending payment => full amount due");
});

test("invoice-stage view model: no legal notice, both SRI numbers surface", () => {
    const vm = buildInvoiceViewModel(
        buildDoc({ document: { sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: "2609ABC" } }),
    );
    assert.equal(vm.stage, "invoice");
    assert.equal(vm.title, INVOICE_TITLES.invoice);
    assert.equal(vm.receiptLegalNotice, null);
    assert.equal(vm.sriDocumentNumber, "001-001-000000123");
    assert.equal(vm.sriAuthorizationNumber, "2609ABC");
});

test("paid document has zero amount due even though total is unchanged", () => {
    const vm = buildInvoiceViewModel(buildDoc({ document: { paymentStatus: "paid" } }));
    assert.equal(vm.amountDueUsd, 0);
    assert.equal(vm.totalUsd, 549);
});

test("customer.taxIdLabel resolves the country-local term", () => {
    const vmEc = buildInvoiceViewModel(buildDoc());
    assert.equal(vmEc.customer.taxIdLabel, "RUC");

    const vmCo = buildInvoiceViewModel(buildDoc({ customer: { taxIdCountry: "CO", taxId: "900123456-7" } }));
    assert.equal(vmCo.customer.taxIdLabel, "NIT");
    assert.equal(vmCo.showsTaxLine, false);
    assert.equal(vmCo.subtotalUsd, vmCo.totalUsd);
});

test("view model line items always sum to totalUsd (the IVA-included amount), not subtotalUsd", () => {
    // BASE_PERIOD has no extras, so totalUsd must equal basePriceUsd for the
    // builder not to throw — align document.totalUsd with the period here.
    const period = { ...BASE_PERIOD, basePriceUsd: 626.6 };
    const vm = buildInvoiceViewModel({ ...buildDoc({ document: { totalUsd: 626.6 } }), period });
    const sum = vm.lineItems.reduce((acc, item) => acc + item.amountUsd, 0);
    assert.ok(Math.abs(sum - vm.totalUsd) <= 0.005, `line items (${sum}) must sum to totalUsd (${vm.totalUsd})`);
    assert.ok(vm.subtotalUsd < vm.totalUsd, "EC subtotal must be less than the IVA-included total");
});
