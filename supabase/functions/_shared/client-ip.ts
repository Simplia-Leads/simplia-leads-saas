// Resolves the caller's real IP for anti-abuse rate limiting.
//
// Bug fixed here: the old inline pattern (`x-forwarded-for || cf-connecting-
// ip`) stored the ENTIRE `x-forwarded-for` chain — a comma-separated list of
// every hop the request passed through (`"1.2.3.4, 10.0.0.1, 172.16.0.1"`) —
// as if it were a single IP. Any rate limit keyed on that column was
// trivially bypassed because the stored value varied per request even from
// the same real client. Prefer `cf-connecting-ip` (Cloudflare's own header,
// not attacker-controlled at the edge); fall back to the FIRST hop of
// `x-forwarded-for` only when it's absent (e.g. local dev).
export function resolveClientIp(req: Request): string | null {
    const cfConnectingIp = req.headers.get("cf-connecting-ip");
    if (cfConnectingIp?.trim()) return cfConnectingIp.trim();

    const forwardedFor = req.headers.get("x-forwarded-for");
    if (forwardedFor?.trim()) {
        const firstHop = forwardedFor.split(",")[0]?.trim();
        if (firstHop) return firstHop;
    }

    return null;
}
