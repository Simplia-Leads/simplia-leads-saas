// Envío desde el buzón del propio negocio (Gmail o Microsoft 365) para las
// Campañas por correo. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §6.
//
// Usa la MISMA conexión que el asistente (citas y reuniones): las credenciales
// OAuth del negocio en Vault y `organization_integration_providers.email_provider`.
// Mismo canje que los nodos Code de n8n (N8N_WORKFLOW.md §10) y que
// `lead-payments-api`; ninguno de los dos se tocó al crear este módulo.
//
// El refresh token rotado de Microsoft no se guarda, igual que en n8n: el
// anterior sigue sirviendo mientras se use (CORREO_Y_CALENDARIO_MICROSOFT365.md).
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import {
    base64Utf8,
    base64UrlUtf8,
    buildMimeMessage,
    classifyMailboxError,
    type MailboxErrorKind,
    type MimeMessageInput,
} from "./email-mime.ts";
import { blockedInStagingId, guardOutgoingEmail } from "./staging-email-guard.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

export type MailboxProvider = "google" | "microsoft";

export class MailboxError extends Error {
    kind: MailboxErrorKind;
    status: number;
    constructor(kind: MailboxErrorKind, message: string, status = 0) {
        super(message);
        this.kind = kind;
        this.status = status;
    }
}

export interface MailboxAccess {
    provider: MailboxProvider;
    accessToken: string;
    /** Cuenta conectada; null si Google se conectó antes de pedir `openid email`. */
    mailbox: string | null;
}

const TIMEOUT_MS = 20_000;
const MICROSOFT_SCOPE = "offline_access https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Calendars.ReadWrite "
    + "https://graph.microsoft.com/OnlineMeetings.ReadWrite https://graph.microsoft.com/User.Read";

const cleanText = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const parseJson = (text: string): UnknownRecord => {
    try {
        return asRecord(JSON.parse(text));
    } catch {
        return {};
    }
};

const fetchWithTimeout = async (url: string, init: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
        throw new MailboxError(
            "transient",
            error instanceof DOMException ? "El proveedor de correo no respondió a tiempo." : `No se pudo llegar al proveedor de correo: ${error instanceof Error ? error.message : String(error)}`,
        );
    } finally {
        clearTimeout(timer);
    }
};

const readSecret = async (supabase: SupabaseClient, organizationId: string, key: string) => {
    const { data } = await supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: key });
    return cleanText(data);
};

/** Proveedor activo del negocio y token de acceso fresco. Lanza MailboxError con su tipo. */
export const resolveBusinessMailboxAccess = async (supabase: SupabaseClient, organizationId: string): Promise<MailboxAccess> => {
    const { data: providers } = await supabase.from("organization_integration_providers")
        .select("email_provider").eq("organization_id", organizationId).maybeSingle();
    const provider: MailboxProvider = cleanText(providers?.email_provider) === "microsoft" ? "microsoft" : "google";
    const integration = provider === "microsoft" ? "microsoft_graph_oauth" : "google_calendar_oauth";
    const { data: row } = await supabase.from("integration_project_ids").select("metadata")
        .eq("organization_id", organizationId).eq("integration", integration)
        .order("updated_at", { ascending: false }).limit(1).maybeSingle();
    const metadata = asRecord(row?.metadata);
    if (cleanText(metadata.status) !== "connected") throw new MailboxError("auth", "El correo del negocio no está conectado.");
    const mailbox = cleanText(metadata.connectedMailbox).toLowerCase() || null;

    if (provider === "google") {
        const [clientId, clientSecret, refreshToken] = await Promise.all([
            readSecret(supabase, organizationId, "google_calendar_client_id"),
            readSecret(supabase, organizationId, "google_calendar_client_secret"),
            readSecret(supabase, organizationId, "google_oauth_refresh_token"),
        ]);
        if (!clientId || !clientSecret || !refreshToken) throw new MailboxError("auth", "Faltan las credenciales de Google del negocio.");
        const response = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
        });
        const body = await response.text();
        if (!response.ok) {
            throw new MailboxError(classifyMailboxError("google", response.status, body), `Google no entregó el token (HTTP ${response.status}): ${body.slice(0, 300)}`, response.status);
        }
        const accessToken = cleanText(parseJson(body).access_token);
        if (!accessToken) throw new MailboxError("auth", "Google no devolvió un token de acceso.");
        return { provider, accessToken, mailbox };
    }

    const [tenantId, clientId, clientSecret, refreshToken] = await Promise.all([
        readSecret(supabase, organizationId, "microsoft_tenant_id"),
        readSecret(supabase, organizationId, "microsoft_client_id"),
        readSecret(supabase, organizationId, "microsoft_client_secret"),
        readSecret(supabase, organizationId, "microsoft_oauth_refresh_token"),
    ]);
    if (!tenantId || !clientId || !clientSecret || !refreshToken) throw new MailboxError("auth", "Faltan las credenciales de Microsoft del negocio.");
    const response = await fetchWithTimeout(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            refresh_token: refreshToken,
            grant_type: "refresh_token",
            scope: MICROSOFT_SCOPE,
        }),
    });
    const body = await response.text();
    if (!response.ok) {
        throw new MailboxError(classifyMailboxError("microsoft", response.status, body), `Microsoft no entregó el token (HTTP ${response.status}): ${body.slice(0, 300)}`, response.status);
    }
    const accessToken = cleanText(parseJson(body).access_token);
    if (!accessToken) throw new MailboxError("auth", "Microsoft no devolvió un token de acceso.");
    return { provider, accessToken, mailbox };
};

/**
 * Envía un correo con el token del negocio. Gmail: `raw` en base64url.
 * Graph: el MIME en base64 con `Content-Type: text/plain` (responde 202 sin cuerpo).
 */
export const sendBusinessEmail = async (
    access: MailboxAccess,
    message: Omit<MimeMessageInput, "fromAddress">,
): Promise<{ providerMessageId: string | null }> => {
    // En pruebas solo sale a EMAIL_ALLOWED_RECIPIENTS y con «[PRUEBAS]» (staging-email-guard.ts).
    const guarded = guardOutgoingEmail([message.to], message.subject, "correo del negocio");
    if (guarded.blocked.length) return { providerMessageId: blockedInStagingId() };
    const mime = buildMimeMessage({ ...message, subject: guarded.subject, fromAddress: access.mailbox });
    if (access.provider === "google") {
        const response = await fetchWithTimeout("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
            method: "POST",
            headers: { Authorization: `Bearer ${access.accessToken}`, "Content-Type": "application/json" },
            body: JSON.stringify({ raw: base64UrlUtf8(mime) }),
        });
        const body = await response.text();
        if (!response.ok) {
            throw new MailboxError(classifyMailboxError("google", response.status, body), `Gmail rechazó el envío (HTTP ${response.status}): ${body.slice(0, 300)}`, response.status);
        }
        return { providerMessageId: cleanText(parseJson(body).id) || null };
    }
    const response = await fetchWithTimeout("https://graph.microsoft.com/v1.0/me/sendMail", {
        method: "POST",
        headers: { Authorization: `Bearer ${access.accessToken}`, "Content-Type": "text/plain" },
        body: base64Utf8(mime),
    });
    if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new MailboxError(classifyMailboxError("microsoft", response.status, body), `Microsoft rechazó el envío (HTTP ${response.status}): ${body.slice(0, 300)}`, response.status);
    }
    return { providerMessageId: null };
};

export const asMailboxError = (error: unknown): MailboxError =>
    error instanceof MailboxError ? error : new MailboxError("transient", error instanceof Error ? error.message : String(error));
