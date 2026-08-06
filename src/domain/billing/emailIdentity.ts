/**
 * Anti-abuse email identity normalization — pure domain, no React/Supabase.
 *
 * Replaces the RUC as the free trial's uniqueness key (see docs/business/
 * SL-PMO-012). The goal is a single canonical string per real inbox, so the
 * HMAC fingerprint derived from it (supabase/functions/_shared/trial-identity.ts)
 * cannot be bypassed by trivial address variants.
 *
 * Rules:
 * - Lowercase + trim the whole address.
 * - Split on the LAST "@" (local parts may legally contain "@" when quoted;
 *   splitting on the first one would corrupt those — rare in practice, but
 *   free to get right).
 * - gmail.com AND googlemail.com are the SAME mailbox provider and are
 *   canonicalised to "gmail.com" BEFORE alias-stripping. Skipping this lets
 *   `a@gmail.com` / `a@googlemail.com` register two different fingerprints —
 *   the entire anti-abuse key defeated by one keystroke.
 * - On gmail: dots in the local part are insignificant, and everything from
 *   the first "+" onward is a discardable subaddress tag. Both are stripped.
 * - On every other domain: only the "+tag" suffix is stripped (dots are
 *   significant almost everywhere else — stripping them would create false
 *   collisions between unrelated real mailboxes).
 *
 * Mirrored in Deno at supabase/functions/_shared/anti-abuse-email.ts — keep
 * both in sync (enforced by tests/features/antiAbuseParity.test.mjs).
 */

export interface NormalizedEmailIdentity {
  /** Canonical string used as the antifraude uniqueness key. */
  normalized: string;
  /** Local part AFTER alias-stripping (dots/plus removed per provider rule). */
  localPart: string;
  /** Domain, lowercased, with googlemail.com folded into gmail.com. */
  domain: string;
  /** Domain as originally typed (lowercased, no folding) — used for the disposable-domain check. */
  originalDomain: string;
}

const GMAIL_ALIASES = new Set(["gmail.com", "googlemail.com"]);

/**
 * Normalizes a free-form email address into its anti-abuse canonical form.
 * Returns `null` when the input has no `@` or an empty local/domain part —
 * callers should treat that as "invalid email", not silently fingerprint it.
 */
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

/** Convenience: just the canonical string, or `null` for an unparseable address. */
export function normalizeAntiAbuseEmailString(raw: string): string | null {
  return normalizeAntiAbuseEmail(raw)?.normalized ?? null;
}
