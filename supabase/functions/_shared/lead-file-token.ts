export interface LeadFileLinkPayload {
    requestId: string;
    organizationId: string;
    fieldKey: string;
    expiresAt: number;
}

const encode = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (value: string): Uint8Array => {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), (char) => char.charCodeAt(0));
};
const hmacKey = (secret: string) => crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"],
);

export const signLeadFileLink = async (payload: LeadFileLinkPayload, secret: string): Promise<string> => {
    const data = encode(new TextEncoder().encode(JSON.stringify(payload)));
    const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(data)));
    return `${data}.${encode(signature)}`;
};

export const verifyLeadFileLink = async (token: string, secret: string): Promise<LeadFileLinkPayload | null> => {
    try {
        const [data, signature, extra] = token.split(".");
        if (!data || !signature || extra) return null;
        const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret),
            new Uint8Array(decode(signature)), new TextEncoder().encode(data));
        if (!valid) return null;
        const payload = JSON.parse(new TextDecoder().decode(decode(data))) as LeadFileLinkPayload;
        if (!payload.requestId || !payload.organizationId || !payload.fieldKey || payload.expiresAt < Date.now()) return null;
        return payload;
    } catch { return null; }
};
