// Direct Deno mirror of src/domain/billing/trialRegistrationGate.ts — same
// four branches, same precedence order, same messages. It is pure and has no
// Deno-only dependencies, so this file is byte-for-byte the same logic as the
// frontend one (which is exhaustively covered by
// tests/domain/trialRegistrationGate.test.mjs); no separate parity test is
// needed for something with zero external dependencies to drift through.
export type TrialRegistrationOutcome =
    | "accepted"
    | "already_reserved"
    | "disposable_domain"
    | "ip_rate_limited"
    | "turnstile_failed";

export interface TrialRegistrationGateConfig {
    turnstileRequired: boolean;
    ipMaxPerHour: number;
    ipMaxPerDay: number;
}

export interface TrialRegistrationGateInput {
    alreadyReserved: boolean;
    domainBlocked: boolean;
    ipAttemptsLastHour: number;
    ipAttemptsLastDay: number;
    turnstileVerified: boolean;
}

export interface TrialRegistrationGateResult {
    allowed: boolean;
    outcome: TrialRegistrationOutcome;
    message: string;
}

const MESSAGES: Record<Exclude<TrialRegistrationOutcome, "accepted">, string> = {
    already_reserved: "Este correo ya reservó o utilizó una prueba. Contacta a Simplia para reactivarlo.",
    disposable_domain: "No aceptamos correos de servicios de mensajería temporal para la prueba gratuita.",
    ip_rate_limited: "Demasiados intentos de registro desde esta conexión. Espera un momento o contáctanos.",
    turnstile_failed: "No pudimos verificar que eres una persona. Recarga la página e inténtalo de nuevo.",
};

export function evaluateTrialRegistrationGate(
    input: TrialRegistrationGateInput,
    config: TrialRegistrationGateConfig,
): TrialRegistrationGateResult {
    if (input.alreadyReserved) {
        return { allowed: false, outcome: "already_reserved", message: MESSAGES.already_reserved };
    }
    if (input.domainBlocked) {
        return { allowed: false, outcome: "disposable_domain", message: MESSAGES.disposable_domain };
    }
    if (input.ipAttemptsLastHour >= config.ipMaxPerHour || input.ipAttemptsLastDay >= config.ipMaxPerDay) {
        return { allowed: false, outcome: "ip_rate_limited", message: MESSAGES.ip_rate_limited };
    }
    if (config.turnstileRequired && !input.turnstileVerified) {
        return { allowed: false, outcome: "turnstile_failed", message: MESSAGES.turnstile_failed };
    }
    return { allowed: true, outcome: "accepted", message: "" };
}
