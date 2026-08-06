// Deno mirror of src/domain/billing/emailIdentity.ts + disposableEmailDomains.ts.
// Keep both in sync — enforced by tests/features/antiAbuseParity.test.mjs,
// which jiti-imports BOTH this file and the frontend one and asserts
// identical output over ~40 fixtures.
//
// No Deno.* references at module scope (only inside function bodies that the
// parity test never calls) so this file stays importable from a plain Node
// test via jiti, same trick as _shared/support-sla.ts.

export interface NormalizedEmailIdentity {
  normalized: string;
  localPart: string;
  domain: string;
  originalDomain: string;
}

const GMAIL_ALIASES = new Set(["gmail.com", "googlemail.com"]);

export function normalizeAntiAbuseEmail(raw: string): NormalizedEmailIdentity | null {
  const trimmed = raw.trim().toLowerCase();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return null;

  const rawLocal = trimmed.slice(0, atIndex);
  const rawDomain = trimmed.slice(atIndex + 1);
  if (!rawLocal || !rawDomain) return null;

  const isGmail = GMAIL_ALIASES.has(rawDomain);
  const domain = isGmail ? "gmail.com" : rawDomain;

  const plusIndex = rawLocal.indexOf("+");
  const withoutTag = plusIndex >= 0 ? rawLocal.slice(0, plusIndex) : rawLocal;
  const localPart = isGmail ? withoutTag.replace(/\./g, "") : withoutTag;

  if (!localPart) return null;

  return {
    normalized: `${localPart}@${domain}`,
    localPart,
    domain,
    originalDomain: rawDomain,
  };
}

export function normalizeAntiAbuseEmailString(raw: string): string | null {
  return normalizeAntiAbuseEmail(raw)?.normalized ?? null;
}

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
  blocked?: readonly string[];
  allowed?: readonly string[];
  blockSubdomains?: boolean;
}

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
