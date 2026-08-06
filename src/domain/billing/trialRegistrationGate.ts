/**
 * Free-trial anti-abuse gate — pure composition of the three layers, so the
 * Edge Function's branch logic (create_trial_registration in
 * payments-onboarding-api) is unit-testable without Deno.
 *
 * Layer order matters and is deliberate:
 *   1. Email already reserved a trial (identity registry lookup — done by the
 *      caller, passed in as `alreadyReserved`, since it needs a DB read).
 *   2. Disposable email domain.
 *   3. IP rate limit (hour + day windows).
 *   4. Turnstile (only enforced when `config.turnstileRequired` is true — the
 *      feature ships OFF for a 24h soak before being turned on).
 *
 * See docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md
 * for why these thresholds and this order.
 */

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
  /** Whether the identity registry already has a non-reusable reservation for this email. */
  alreadyReserved: boolean;
  /** Whether the email's domain matched the disposable-domain blocklist. */
  domainBlocked: boolean;
  /** Attempts from this IP in the last rolling hour, BEFORE this attempt. */
  ipAttemptsLastHour: number;
  /** Attempts from this IP in the last rolling 24h, BEFORE this attempt. */
  ipAttemptsLastDay: number;
  /** Whether the Turnstile token was verified server-side (irrelevant when turnstileRequired is false). */
  turnstileVerified: boolean;
}

export interface TrialRegistrationGateResult {
  allowed: boolean;
  outcome: TrialRegistrationOutcome;
  /** Spanish, user-facing. */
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
