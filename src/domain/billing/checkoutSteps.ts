/**
 * Pure step model for the public checkout (`/checkout`) and the trial conversion
 * (`/ajustes/elegir-plan`). The form is rendered as a 4-step accordion, so the
 * "is this step done?" question drives three different things at once: the green
 * check on the header, the "Continuar" button that opens the next step, and the
 * final submit gate.
 *
 * It lives in `domain/` (no React, no Supabase) on purpose: the browser's own
 * `required` validation can NOT be used here, because a required input inside a
 * collapsed (display:none) step makes the browser block submit with
 * "An invalid form control is not focusable" and no visible message at all.
 * The page validates with these helpers and opens the offending step instead.
 */

export type CheckoutStepId = "plan" | "billing" | "terms" | "payment";

export type CheckoutPaymentMethod = "manual_bank" | "payphone";

export interface CheckoutStepState {
    planCode: string;
    onboardingFeeCode: string;
    businessName: string;
    /** Result of `validateTaxId(taxId, taxIdCountry)` — country rules stay in `taxId.ts`. */
    taxIdValid: boolean;
    razonSocial: string;
    telefono: string;
    direccion: string;
    adminEmail: string;
    acceptedTerms: boolean;
    paymentMethod: CheckoutPaymentMethod;
    proofFileCount: number;
    /** Total $0 por un código de descuento: no hay pago ni comprobante que pedir. */
    zeroTotal?: boolean;
}

/** A single unmet requirement, with the step the customer has to go back to. */
export interface CheckoutRequirement {
    step: CheckoutStepId;
    label: string;
}

export const CHECKOUT_STEP_ORDER: readonly CheckoutStepId[] = ["plan", "billing", "terms", "payment"];

export const MAX_CHECKOUT_PROOF_FILES = 3;

const filled = (value: string) => value.trim().length > 0;

const isEmail = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.includes(" ")) return false;
    const at = trimmed.indexOf("@");
    if (at <= 0 || at !== trimmed.lastIndexOf("@")) return false;
    const domain = trimmed.slice(at + 1);
    const dot = domain.indexOf(".");
    return dot > 0 && dot < domain.length - 1;
};

/** Everything still missing, in the order the customer walks the form. */
export const missingCheckoutRequirements = (state: CheckoutStepState): CheckoutRequirement[] => {
    const missing: CheckoutRequirement[] = [];

    if (!filled(state.planCode)) missing.push({ step: "plan", label: "Elige un plan" });
    if (!filled(state.onboardingFeeCode)) missing.push({ step: "plan", label: "Elige la modalidad de onboarding" });

    if (!filled(state.businessName)) missing.push({ step: "billing", label: "Nombre comercial" });
    if (!state.taxIdValid) missing.push({ step: "billing", label: "Número de identificación del negocio válido" });
    if (!filled(state.razonSocial)) missing.push({ step: "billing", label: "Razón social" });
    if (!filled(state.telefono)) missing.push({ step: "billing", label: "Teléfono de contacto" });
    if (!filled(state.direccion)) missing.push({ step: "billing", label: "Dirección fiscal" });
    if (!isEmail(state.adminEmail)) missing.push({ step: "billing", label: "Correo administrativo válido" });

    if (!state.acceptedTerms) missing.push({ step: "terms", label: "Aceptar los Términos y Condiciones" });

    if (!state.zeroTotal && state.paymentMethod === "manual_bank" && state.proofFileCount < 1) {
        missing.push({ step: "payment", label: "Sube al menos un comprobante de la transferencia" });
    }
    if (state.proofFileCount > MAX_CHECKOUT_PROOF_FILES) {
        missing.push({ step: "payment", label: `Sube máximo ${MAX_CHECKOUT_PROOF_FILES} comprobantes` });
    }

    return missing;
};

export const isCheckoutStepComplete = (step: CheckoutStepId, state: CheckoutStepState): boolean =>
    !missingCheckoutRequirements(state).some((requirement) => requirement.step === step);

/** First step the customer still has to fix, or `null` when the form is ready to submit. */
export const firstIncompleteCheckoutStep = (state: CheckoutStepState): CheckoutStepId | null =>
    CHECKOUT_STEP_ORDER.find((step) => !isCheckoutStepComplete(step, state)) ?? null;

/** Next step in the accordion, or `null` when `step` is the last one. */
export const nextCheckoutStep = (step: CheckoutStepId): CheckoutStepId | null => {
    const index = CHECKOUT_STEP_ORDER.indexOf(step);
    if (index < 0 || index === CHECKOUT_STEP_ORDER.length - 1) return null;
    return CHECKOUT_STEP_ORDER[index + 1];
};
