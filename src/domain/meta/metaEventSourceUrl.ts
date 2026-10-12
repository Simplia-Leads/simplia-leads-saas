/** Accept a business domain with or without a protocol and store an absolute web URL. */
export const normalizeMetaEventSourceUrl = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    const raw = value.trim();
    if (!raw || raw.startsWith("//")) return null;
    const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(raw);
    if (hasScheme && !/^https?:\/\//i.test(raw)) return null;
    try {
        const url = new URL(hasScheme ? raw : `https://${raw}`);
        if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || url.username || url.password) return null;
        url.hash = "";
        return url.toString();
    } catch {
        return null;
    }
};
