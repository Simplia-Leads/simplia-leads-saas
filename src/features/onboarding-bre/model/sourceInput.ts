const INSTAGRAM_USERNAME_PATTERN = /^[a-zA-Z0-9._]{1,30}$/;

/**
 * Turns the short Instagram input people normally know (`@miempresa`) into
 * the public URL expected by the scraper. Full links keep working unchanged.
 */
export const normalizeOnboardingSourceInput = (sourceType: string, value: unknown): string => {
    const raw = String(value ?? "").trim();
    if (sourceType !== "instagram" || !raw) return raw;
    if (/^(?:www\.)?instagram\.com(?:\/|$)/i.test(raw)) return raw;

    const username = raw.startsWith("@") ? raw.slice(1) : raw;
    return INSTAGRAM_USERNAME_PATTERN.test(username)
        ? `https://www.instagram.com/${username}/`
        : raw;
};
