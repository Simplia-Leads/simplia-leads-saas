/**
 * Paridad entre src/domain/payments/leadSaleDocument.ts y
 * supabase/functions/_shared/lead-sale-document-model.ts — el comprobante de
 * cobro / factura que el negocio le entrega a su cliente final (SL-PMO-016
 * §15). Mismo patrón que invoiceModelParity.test.mjs, dirección de dinero
 * opuesta.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/payments/leadSaleDocument.ts");
const backend = jiti("../../supabase/functions/_shared/lead-sale-document-model.ts");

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

test("buildLeadSaleDocumentNumber: deriva de la referencia corta, quitando el prefijo P propio", () => {
    assert.equal(frontend.buildLeadSaleDocumentNumber("PZ3K"), "COB-Z3K");
    assert.equal(backend.buildLeadSaleDocumentNumber("PZ3K"), "COB-Z3K");
    assert.equal(frontend.buildLeadSaleDocumentNumber("PZ3K"), backend.buildLeadSaleDocumentNumber("PZ3K"));
});

test("resolveLeadSaleDocumentStage: sin número SRI es receipt, con número es invoice, en ambos lados", () => {
    assert.equal(frontend.resolveLeadSaleDocumentStage({ sriDocumentNumber: null, sriAuthorizationNumber: null }), "receipt");
    assert.equal(backend.resolveLeadSaleDocumentStage({ sriDocumentNumber: null, sriAuthorizationNumber: null }), "receipt");
    assert.equal(frontend.resolveLeadSaleDocumentStage({ sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: null }), "invoice");
    assert.equal(backend.resolveLeadSaleDocumentStage({ sriDocumentNumber: "001-001-000000123", sriAuthorizationNumber: null }), "invoice");
});

test("LEAD_SALE_DOCUMENT_TITLES y el texto legal coinciden byte a byte con el que ya usa /ajustes/facturacion", () => {
    assert.equal(frontend.LEAD_SALE_DOCUMENT_TITLES.receipt, "Comprobante de cobro");
    assert.equal(backend.LEAD_SALE_DOCUMENT_TITLES.receipt, "Comprobante de cobro");
    assert.equal(frontend.LEAD_SALE_DOCUMENT_TITLES.invoice, "Factura");
    assert.equal(backend.LEAD_SALE_DOCUMENT_TITLES.invoice, "Factura");
    assert.equal(
        frontend.LEAD_SALE_RECEIPT_LEGAL_NOTICE,
        "Este documento no constituye un comprobante de venta autorizado por el SRI.",
    );
    assert.equal(frontend.LEAD_SALE_RECEIPT_LEGAL_NOTICE, backend.LEAD_SALE_RECEIPT_LEGAL_NOTICE);
});

test("resolveLeadSaleTaxTreatment: EC parte el IVA del total incluido, subtotal+tax reconstruye el total", () => {
    const totalCentsCases = [1000, 4550, 12345, 99999];
    for (const totalCents of totalCentsCases) {
        const front = frontend.resolveLeadSaleTaxTreatment("EC", totalCents);
        const back = backend.resolveLeadSaleTaxTreatment("EC", totalCents);
        assert.deepEqual(front, back, `divergencia con totalCents=${totalCents}`);
        assert.equal(front.subtotalCents + front.taxCents, totalCents, "subtotal+tax debe reconstruir el total exacto");
        assert.equal(front.showsTaxLine, true);
        assert.equal(front.ivaRatePercent, 15);
    }
});

test("resolveLeadSaleTaxTreatment: fuera de Ecuador no hay línea de impuesto", () => {
    for (const country of ["CO", "MX", "US", "OTHER"]) {
        const front = frontend.resolveLeadSaleTaxTreatment(country, 10000);
        const back = backend.resolveLeadSaleTaxTreatment(country, 10000);
        assert.deepEqual(front, back);
        assert.equal(front.showsTaxLine, false);
        assert.equal(front.subtotalCents, 10000);
        assert.equal(front.taxCents, 0);
    }
});

test("buildLeadSaleLineItems: un concepto, un monto — coincide en ambos lados", () => {
    const front = frontend.buildLeadSaleLineItems("Anticipo consulta legal", 5000);
    const back = backend.buildLeadSaleLineItems("Anticipo consulta legal", 5000);
    assert.deepEqual(front, back);
    assert.equal(front.length, 1);
    assert.equal(front[0].amountCents, 5000);
});

test("resolveLeadSaleCustomerIdentity: sin tax id y el país exige uno => null (no bloquea el servicio, sí el documento)", () => {
    const input = {
        legalName: "Juan Pérez",
        providedTaxId: null,
        taxIdCountry: "EC",
        countryAllowsConsumerFinalWithoutTaxId: false,
    };
    assert.equal(frontend.resolveLeadSaleCustomerIdentity(input), null);
    assert.equal(backend.resolveLeadSaleCustomerIdentity(input), null);
});

test("resolveLeadSaleCustomerIdentity: sin tax id pero el país admite consumidor final => identidad válida marcada isConsumerFinal", () => {
    const input = {
        legalName: "Juan Pérez",
        providedTaxId: null,
        taxIdCountry: "EC",
        countryAllowsConsumerFinalWithoutTaxId: true,
    };
    const front = frontend.resolveLeadSaleCustomerIdentity(input);
    const back = backend.resolveLeadSaleCustomerIdentity(input);
    assert.deepEqual(front, back);
    assert.equal(front.isConsumerFinal, true);
    assert.equal(front.taxId, null);
});

test("resolveLeadSaleCustomerIdentity: con tax id, isConsumerFinal es false sin importar la regla de país", () => {
    const input = {
        legalName: "Comercial ACME S.A.",
        providedTaxId: "1793224254001",
        taxIdCountry: "EC",
        countryAllowsConsumerFinalWithoutTaxId: false,
    };
    const front = frontend.resolveLeadSaleCustomerIdentity(input);
    const back = backend.resolveLeadSaleCustomerIdentity(input);
    assert.deepEqual(front, back);
    assert.equal(front.isConsumerFinal, false);
    assert.equal(front.taxId, "1793224254001");
    assert.equal(front.taxIdLabel, "RUC");
});

test("buildLeadSaleDocumentViewModel: modelo completo idéntico en ambos lados, título refleja el estado", () => {
    const customer = frontend.resolveLeadSaleCustomerIdentity({
        legalName: "Juan Pérez",
        providedTaxId: null,
        taxIdCountry: "EC",
        countryAllowsConsumerFinalWithoutTaxId: true,
    });

    const input = {
        document: {
            documentNumber: "COB-000042",
            issuedAt: "2026-09-09",
            concept: "Anticipo — Consulta legal",
            currency: "USD",
            totalCents: 5000,
            sriDocumentNumber: null,
            sriAuthorizationNumber: null,
        },
        seller: {
            legalName: "Coriesgos Cía. Ltda.",
            taxId: "1793224254001",
            taxIdCountry: "EC",
            email: "contacto@coriesgos.example",
        },
        customer,
    };

    const front = frontend.buildLeadSaleDocumentViewModel(input);
    const back = backend.buildLeadSaleDocumentViewModel(input);
    assert.deepEqual(front, back);
    assert.equal(front.stage, "receipt");
    assert.equal(front.title, "Comprobante de cobro");
    assert.ok(front.receiptLegalNotice);
    assert.equal(front.seller.legalName, "Coriesgos Cía. Ltda.", "el emisor es el negocio, nunca Simplia");

    const invoiced = frontend.buildLeadSaleDocumentViewModel({
        ...input,
        document: { ...input.document, sriDocumentNumber: "001-001-000000123" },
    });
    assert.equal(invoiced.stage, "invoice");
    assert.equal(invoiced.title, "Factura");
    assert.equal(invoiced.receiptLegalNotice, null);
});
