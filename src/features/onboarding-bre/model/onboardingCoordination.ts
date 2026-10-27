export type OnboardingCoordinationMethod = "phone" | "email";

export const ONBOARDING_PHONE_COUNTRY_CODES = [
    { value: "+593", label: "Ecuador +593" },
    { value: "+57", label: "Colombia +57" },
    { value: "+51", label: "Perú +51" },
    { value: "+52", label: "México +52" },
    { value: "+1", label: "Estados Unidos +1" },
    { value: "+34", label: "España +34" },
    { value: "+44", label: "Reino Unido +44" },
] as const;

export type OnboardingCoordinationDraft = {
    method: OnboardingCoordinationMethod;
    countryCode: string;
    phone: string;
    email: string;
    consent: boolean;
};

export type OnboardingCoordinationErrors = Partial<Record<"phone" | "email" | "consent", string>>;

export const normalizePhoneDigits = (value: string): string => value.replace(/\D/g, "");

export const validateOnboardingCoordination = (
    draft: OnboardingCoordinationDraft,
): OnboardingCoordinationErrors => {
    const errors: OnboardingCoordinationErrors = {};
    if (draft.method === "phone") {
        const digits = normalizePhoneDigits(draft.phone);
        if (!/^\+[1-9]\d{0,3}$/.test(draft.countryCode) || digits.length < 7 || digits.length > 15) {
            errors.phone = "Escribe un número de WhatsApp válido.";
        }
    } else {
        const email = draft.email.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 240) {
            errors.email = "Escribe un correo electrónico válido.";
        }
    }
    if (!draft.consent) errors.consent = "Autoriza el contacto para solicitar la coordinación.";
    return errors;
};

export const hasCoordinationErrors = (errors: OnboardingCoordinationErrors): boolean =>
    Object.keys(errors).length > 0;

