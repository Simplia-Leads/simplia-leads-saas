// Amazon SES SMTP transport for Supabase Edge Functions (Deno).
//
// SES SMTP credentials are not AWS API credentials — there is no SigV4 here,
// just RFC 5321 SMTP over TLS. Port 587 starts in plaintext and is upgraded
// with STARTTLS (`Deno.startTls`) before AUTH or message data is sent, mirroring
// the implementation already proven in production for the Cloudflare side of
// this product (simpliaconsultingcom's `functions/_shared/ses-smtp.js`, same
// wire protocol, same AWS SES endpoint family — ported here because Supabase
// Edge Functions run on Deno, which exposes `Deno.connect`/`Deno.startTls`
// instead of `cloudflare:sockets`).
//
// This module only speaks SMTP. Sender identity defaults, the Brand V2
// renderer and role-based "from" resolution live in `ses-email.ts`.

export interface SesSmtpCredentials {
    host: string;
    port: number;
    username: string;
    password: string;
    /** EHLO/HELO hostname announced to SES. Cosmetic only. */
    helo?: string;
    /** Per-phase timeout in ms (connect, greeting, EHLO, STARTTLS, AUTH, DATA). Default 15000. */
    timeoutMs?: number;
}

export interface SesEmailAttachment {
    filename: string;
    /** Base64-encoded content. */
    content: string;
    contentType?: string;
}

export interface SesEmailInput {
    from: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
    attachments?: SesEmailAttachment[];
    /** Extra MIME headers beyond From/To/Subject/Reply-To/Message-ID/Date — e.g. List-Unsubscribe. */
    extraHeaders?: Record<string, string>;
}

export interface SesSmtpSendResult {
    /** SES's own Message ID, parsed from the `250 Ok <id>` response when present, else our generated one. */
    id: string;
    smtpResponse: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const DEFAULT_TIMEOUT_MS = 15_000;

export function missingSmtpCredentials(creds: Partial<SesSmtpCredentials>): string[] {
    return (["host", "port", "username", "password"] as const).filter((key) => !String(creds[key] ?? "").trim());
}

/** `Deno.Conn`/`Deno.TlsConn.close()` is synchronous (`void`), not a Promise — never `.catch()` it. It can also throw if the peer already closed the connection, which is harmless here. */
function safeClose(conn: { close(): void } | null): void {
    if (!conn) return;
    try { conn.close(); } catch { /* already closed */ }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: number | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`SMTP timeout (${label}) tras ${ms}ms`)), ms) as unknown as number;
    });
    return Promise.race([promise, timeout]).finally(() => {
        if (timer !== undefined) clearTimeout(timer);
    });
}

/**
 * Sends a single email over a fresh SMTP session (connect → STARTTLS → AUTH →
 * MAIL FROM/RCPT TO → DATA → QUIT). The connection is always closed, even on
 * failure. Never retries internally — callers own retry/claim semantics.
 */
export async function sendSesSmtpEmail(
    creds: SesSmtpCredentials,
    email: SesEmailInput,
): Promise<SesSmtpSendResult> {
    const missing = missingSmtpCredentials(creds);
    if (missing.length) throw new Error(`Faltan credenciales SMTP: ${missing.join(", ")}`);
    if (!email.to.length) throw new Error("El correo SMTP requiere al menos un destinatario.");

    const timeoutMs = creds.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const normalized = normalizeEmail(email);
    const helo = sanitizeHeader(creds.helo || "simpliaconsulting.com") || "simpliaconsulting.com";

    let plainConn: Deno.TcpConn | null = null;
    let tlsConn: Deno.TlsConn | null = null;
    try {
        plainConn = await withTimeout(Deno.connect({ hostname: creds.host, port: creds.port }), timeoutMs, "connect");

        let session = createSession(plainConn, timeoutMs);
        await session.expect(220, "SMTP greeting");
        await session.command(`EHLO ${helo}`, 250, "EHLO");
        await session.command("STARTTLS", 220, "STARTTLS");
        session.release();

        tlsConn = await withTimeout(Deno.startTls(plainConn, { hostname: creds.host }), timeoutMs, "STARTTLS upgrade");
        plainConn = null; // ownership moved into tlsConn; don't double-close
        session = createSession(tlsConn, timeoutMs);

        await session.command(`EHLO ${helo}`, 250, "EHLO after STARTTLS");
        await session.command("AUTH LOGIN", 334, "AUTH LOGIN");
        await session.command(base64Utf8(creds.username), 334, "SMTP username");
        await session.command(base64Utf8(creds.password), 235, "SMTP authentication");
        await session.command(`MAIL FROM:<${extractAddress(normalized.from)}>`, 250, "MAIL FROM");

        for (const recipient of normalized.to) {
            await session.command(`RCPT TO:<${extractAddress(recipient)}>`, [250, 251], "RCPT TO");
        }

        await session.command("DATA", 354, "DATA");
        const rawMessage = buildMimeMessage(normalized);
        const accepted = await session.data(`${dotStuff(rawMessage)}\r\n.\r\n`, 250, "message delivery");
        const messageId = extractSesMessageId(accepted.text) || normalized.messageId;
        try { await session.command("QUIT", 221, "QUIT"); } catch { /* best-effort */ }
        session.release();
        safeClose(tlsConn);
        tlsConn = null;
        return { id: messageId, smtpResponse: accepted.text.slice(0, 1200) };
    } finally {
        safeClose(tlsConn);
        safeClose(plainConn);
    }
}

/**
 * Connects, authenticates and issues `MAIL FROM` for `fromAddress`, then
 * disconnects without ever sending `DATA` — so it never delivers an email.
 * SES rejects `MAIL FROM` with `5xx` for an identity the account isn't
 * authorized to send as (unverified, or missing from the IAM policy's
 * `Resource` array), which is exactly the signal this probe exists for: a
 * cheap, side-effect-free check of "can we actually send as this address
 * right now" before trusting a stored sender record.
 */
export async function probeSesSenderIdentity(
    creds: SesSmtpCredentials,
    fromAddress: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
    const missing = missingSmtpCredentials(creds);
    if (missing.length) return { ok: false, reason: `Faltan credenciales SMTP: ${missing.join(", ")}` };
    const timeoutMs = creds.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const helo = sanitizeHeader(creds.helo || "simpliaconsulting.com") || "simpliaconsulting.com";
    let plainConn: Deno.TcpConn | null = null;
    let tlsConn: Deno.TlsConn | null = null;
    try {
        plainConn = await withTimeout(Deno.connect({ hostname: creds.host, port: creds.port }), timeoutMs, "connect");
        let session = createSession(plainConn, timeoutMs);
        await session.expect(220, "SMTP greeting");
        await session.command(`EHLO ${helo}`, 250, "EHLO");
        await session.command("STARTTLS", 220, "STARTTLS");
        session.release();

        tlsConn = await withTimeout(Deno.startTls(plainConn, { hostname: creds.host }), timeoutMs, "STARTTLS upgrade");
        plainConn = null;
        session = createSession(tlsConn, timeoutMs);
        await session.command(`EHLO ${helo}`, 250, "EHLO after STARTTLS");
        await session.command("AUTH LOGIN", 334, "AUTH LOGIN");
        await session.command(base64Utf8(creds.username), 334, "SMTP username");
        await session.command(base64Utf8(creds.password), 235, "SMTP authentication");
        await session.command(`MAIL FROM:<${extractAddress(fromAddress)}>`, 250, "MAIL FROM probe");
        try { await session.command("RSET", 250, "RSET"); } catch { /* best-effort */ }
        try { await session.command("QUIT", 221, "QUIT"); } catch { /* best-effort */ }
        session.release();
        safeClose(tlsConn);
        tlsConn = null;
        return { ok: true };
    } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    } finally {
        safeClose(tlsConn);
        safeClose(plainConn);
    }
}

interface NormalizedEmail {
    from: string;
    to: string[];
    replyTo?: string;
    subject: string;
    html: string;
    text: string;
    attachments: SesEmailAttachment[];
    extraHeaders: Record<string, string>;
    messageId: string;
}

function normalizeEmail(email: SesEmailInput): NormalizedEmail {
    const recipients = email.to.map((value) => String(value || "").trim()).filter(Boolean);
    if (!recipients.length) throw new Error("SMTP email requires at least one recipient");
    const from = String(email.from || "").trim();
    if (!from) throw new Error("SMTP email requires a from address");
    const fromAddress = extractAddress(from);
    recipients.forEach(extractAddress);

    return {
        from,
        to: recipients,
        replyTo: email.replyTo ? String(email.replyTo).trim() : undefined,
        subject: sanitizeHeader(email.subject || ""),
        html: String(email.html || ""),
        text: String(email.text || ""),
        attachments: email.attachments ?? [],
        extraHeaders: email.extraHeaders ?? {},
        messageId: `<${crypto.randomUUID()}@${fromAddress.split("@")[1].toLowerCase()}>`,
    };
}

function createSession(conn: Deno.Conn, timeoutMs: number) {
    const reader = conn.readable.getReader();
    const writer = conn.writable.getWriter();
    let buffered = "";

    async function readLine(): Promise<string> {
        while (!buffered.includes("\r\n")) {
            const { value, done } = await withTimeout(reader.read(), timeoutMs, "read");
            if (done) throw new Error("SMTP connection closed before a complete response");
            buffered += decoder.decode(value, { stream: true });
        }
        const boundary = buffered.indexOf("\r\n");
        const line = buffered.slice(0, boundary);
        buffered = buffered.slice(boundary + 2);
        return line;
    }

    async function expect(expected: number | number[], label: string) {
        const accepted = Array.isArray(expected) ? expected : [expected];
        const lines: string[] = [];
        let code = 0;
        while (true) {
            const line = await readLine();
            lines.push(line);
            const match = /^(\d{3})([ -])/.exec(line);
            if (!match) continue;
            code = Number(match[1]);
            if (match[2] === " ") break;
        }
        const text = lines.join("\n");
        if (!accepted.includes(code)) throw new Error(`${label} failed (${code}): ${text.slice(0, 700)}`);
        return { code, text };
    }

    async function write(value: string) {
        await withTimeout(writer.write(encoder.encode(value)), timeoutMs, "write");
    }

    return {
        expect,
        async command(command: string, expected: number | number[], label: string) {
            await write(`${command}\r\n`);
            return expect(expected, label);
        },
        async data(raw: string, expected: number | number[], label: string) {
            await write(raw);
            return expect(expected, label);
        },
        release() {
            reader.releaseLock();
            writer.releaseLock();
        },
    };
}

function buildMimeMessage(email: NormalizedEmail): string {
    const mixedBoundary = `mixed_${crypto.randomUUID().replaceAll("-", "")}`;
    const alternativeBoundary = `alt_${crypto.randomUUID().replaceAll("-", "")}`;
    const headers = [
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: ${email.messageId}`,
        `From: ${formatMailbox(email.from)}`,
        `To: ${email.to.map(formatMailbox).join(", ")}`,
        ...(email.replyTo ? [`Reply-To: ${formatMailbox(email.replyTo)}`] : []),
        `Subject: ${encodeHeader(email.subject)}`,
        ...Object.entries(email.extraHeaders).map(([name, value]) => `${sanitizeHeaderName(name)}: ${sanitizeHeader(value)}`),
        "MIME-Version: 1.0",
    ];
    const alternative = [
        `--${alternativeBoundary}`,
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(base64Utf8(email.text)),
        `--${alternativeBoundary}`,
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: base64",
        "",
        wrapBase64(base64Utf8(email.html)),
        `--${alternativeBoundary}--`,
    ].join("\r\n");

    if (!email.attachments.length) {
        return [...headers, `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`, "", alternative].join("\r\n");
    }

    const parts = [
        `--${mixedBoundary}`,
        `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
        "",
        alternative,
    ];
    for (const attachment of email.attachments) {
        const filename = sanitizeFilename(attachment.filename || "archivo");
        parts.push(
            `--${mixedBoundary}`,
            `Content-Type: ${sanitizeHeader(attachment.contentType || "application/octet-stream")}; name="${filename}"`,
            "Content-Transfer-Encoding: base64",
            `Content-Disposition: attachment; filename="${filename}"`,
            "",
            wrapBase64(String(attachment.content || "")),
        );
    }
    parts.push(`--${mixedBoundary}--`);
    return [...headers, `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`, "", ...parts].join("\r\n");
}

function formatMailbox(value: string): string {
    const cleaned = sanitizeHeader(value);
    const match = /^(.*?)\s*<([^<>]+)>$/.exec(cleaned);
    if (!match) return extractAddress(cleaned);
    const name = match[1].trim().replace(/^"|"$/g, "");
    return name ? `${encodeHeader(name)} <${extractAddress(match[2])}>` : extractAddress(match[2]);
}

function extractAddress(value: string): string {
    const cleaned = sanitizeHeader(value);
    const match = /<([^<>]+)>$/.exec(cleaned);
    const address = (match ? match[1] : cleaned).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error(`Invalid SMTP email address: ${address}`);
    return address;
}

function encodeHeader(value: string): string {
    const cleaned = sanitizeHeader(value);
    return /^[\x20-\x7E]*$/.test(cleaned) ? cleaned : `=?UTF-8?B?${base64Utf8(cleaned)}?=`;
}

// Strips CR/LF (header injection) from a header VALUE. Never used on header NAMES.
function sanitizeHeader(value: unknown): string {
    return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

// A header name must stay a plain token — no colon, no CR/LF, no spaces.
function sanitizeHeaderName(name: unknown): string {
    const cleaned = String(name ?? "").replace(/[^A-Za-z0-9-]/g, "");
    if (!cleaned) throw new Error("Invalid SMTP header name");
    return cleaned;
}

function sanitizeFilename(value: string): string {
    return sanitizeHeader(value).replace(/["\\]/g, "_").slice(0, 180) || "archivo";
}

function base64Utf8(value: string): string {
    const bytes = encoder.encode(String(value));
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    }
    return btoa(binary);
}

function wrapBase64(value: string): string {
    return value.match(/.{1,76}/g)?.join("\r\n") || "";
}

function dotStuff(raw: string): string {
    const canonical = raw.replace(/\r?\n/g, "\r\n").replace(/\r\r\n/g, "\r\n");
    return canonical.replace(/(^|\r\n)\./g, "$1..").replace(/\r\n$/, "");
}

function extractSesMessageId(response: string): string | null {
    return /250\s+Ok\s+([^\s]+)/i.exec(response)?.[1] || null;
}
