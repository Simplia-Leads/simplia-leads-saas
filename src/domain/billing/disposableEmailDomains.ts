/**
 * Disposable / burner email domain detection — pure domain, no React/Supabase.
 *
 * Layer 2 of the free-trial anti-abuse gate (layer 1 is email-identity
 * uniqueness, layer 3 is the IP rate limit + Turnstile). See
 * docs/business/SL-PMO-012_Antiabuso_Prueba_Gratuita_Sin_Identificacion_Fiscal_v1.0.md.
 *
 * The authoritative, EDITABLE list lives in `billing_settings.trial_email_blocklist`
 * (private — publishing it would hand an abuser the map of what still works).
 * `DISPOSABLE_DOMAIN_SEED` here is the bootstrap default merged with it.
 *
 * Deliberately NOT blocked: real, free mailbox providers (Gmail, Hotmail,
 * Outlook, Yahoo, iCloud, ...) — most Ecuadorian SMBs sign up with Gmail, and
 * blocking those would kill the funnel, not stop abuse.
 *
 * Mirrored in Deno at supabase/functions/_shared/anti-abuse-email.ts — keep
 * both in sync (enforced by tests/features/antiAbuseParity.test.mjs).
 */

export const DISPOSABLE_DOMAIN_SEED: readonly string[] = [
  "mailinator.com",
  "yopmail.com",
  "guerrillamail.com",
  "10minutemail.com",
  "temp-mail.org",
  "tempmail.com",
  "throwawaymail.com",
  "sharklasers.com",
  "getnada.com",
  "trashmail.com",
  "dispostable.com",
  "maildrop.cc",
  "fakeinbox.com",
  "mohmal.com",
  "moakt.com",
  "emailondeck.com",
  "tempr.email",
  "spamgourmet.com",
  "mytemp.email",
  "1secmail.com",
  "inboxkitten.com",
  "burnermail.io",
  "anonaddy.me",
  "simplelogin.io",
  "duck.com",
  "33mail.com",
  "spam4.me",
  "grr.la",
  "mailnesia.com",
  "tmpmail.net",
];

export interface DisposableDomainConfig {
  /** Extra domains to block, merged with the seed. */
  blocked?: readonly string[];
  /** Domains that must NEVER be blocked, even if present in `blocked`. Wins over blocklist. */
  allowed?: readonly string[];
  /** When true (default), a subdomain of a blocked domain is also blocked (mail.yopmail.com). */
  blockSubdomains?: boolean;
}

/** Right-to-left label match: `mail.yopmail.com` matches `yopmail.com`, but `notyopmail.com` does not. */
const domainMatches = (domain: string, pattern: string, allowSubdomains: boolean): boolean => {
  if (domain === pattern) return true;
  if (!allowSubdomains) return false;
  return domain.endsWith(`.${pattern}`);
};

export function isDisposableEmailDomain(domain: string, config: DisposableDomainConfig = {}): boolean {
  const normalized = domain.trim().toLowerCase();
  if (!normalized) return false;

  const blockSubdomains = config.blockSubdomains ?? true;
  const allowed = config.allowed ?? [];
  const blocked = [...DISPOSABLE_DOMAIN_SEED, ...(config.blocked ?? [])];

  if (allowed.some((pattern) => domainMatches(normalized, pattern.trim().toLowerCase(), blockSubdomains))) {
    return false;
  }
  return blocked.some((pattern) => domainMatches(normalized, pattern.trim().toLowerCase(), blockSubdomains));
}
