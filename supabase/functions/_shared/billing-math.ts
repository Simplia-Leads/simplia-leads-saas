// Deno mirror of src/domain/billing/invoice.ts's splitIvaFromTotal /
// resolveTaxTreatment. Consolidates what used to be two independent
// `ivaSplit` copies (payments-onboarding-api and billing-email-webhook) —
// both computed the same thing, drifting duplication rather than a real
// divergence, but a single source is one less place to get it wrong.
//
// tax = total - subtotal (never subtotal * rate) is deliberate: it is what
// keeps subtotal + tax within tax_documents_total_identity_check's
// half-cent tolerance for every input.

const DEFAULT_IVA_RATE = 0.15;

const money = (value: number): number => Math.round(value * 100) / 100;

export interface IvaSplit {
    subtotalUsd: number;
    taxUsd: number;
}

export function splitIvaFromTotal(totalUsd: number, ivaRate: number = DEFAULT_IVA_RATE): IvaSplit {
    const subtotal = money(totalUsd / (1 + ivaRate));
    const tax = money(totalUsd - subtotal);
    return { subtotalUsd: subtotal, taxUsd: tax };
}

export interface TaxTreatment {
    subtotalUsd: number;
    taxUsd: number;
    totalUsd: number;
    showsTaxLine: boolean;
    ivaRatePercent: number | null;
    taxNote: string | null;
}

export const INVOICE_NON_EC_TAX_NOTE =
    "Exportación de servicios — operación no gravada con IVA en Ecuador.";

export function resolveTaxTreatment(
    country: string | null | undefined,
    totalUsd: number,
    ivaRate: number = DEFAULT_IVA_RATE,
): TaxTreatment {
    const normalizedCountry = (country ?? "").toString().trim().toUpperCase();
    const total = money(totalUsd);

    if (normalizedCountry === "EC") {
        const { subtotalUsd, taxUsd } = splitIvaFromTotal(total, ivaRate);
        return {
            subtotalUsd,
            taxUsd,
            totalUsd: total,
            showsTaxLine: true,
            ivaRatePercent: Math.round(ivaRate * 100),
            taxNote: null,
        };
    }

    return {
        subtotalUsd: total,
        taxUsd: 0,
        totalUsd: total,
        showsTaxLine: false,
        ivaRatePercent: null,
        taxNote: INVOICE_NON_EC_TAX_NOTE,
    };
}
