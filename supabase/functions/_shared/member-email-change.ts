// Cambio de correo de una persona del equipo pedido por un administrador (2026-12-23).
//
// Decisión del dueño (2026-12-22): el correo **no cambia hasta que la persona abre el enlace que le llega al correo
// nuevo** y confirma; mientras tanto entra con el actual. No se usa el cambio de correo de Supabase porque con
// `mailer_secure_email_change_enabled` pediría confirmar también desde el correo viejo.
//
// Lo usan `invite-organization-member` (pedir, reenviar, cancelar) y `member-email-change-confirm` (la página pública
// /confirmar-correo). Doc: docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter.
import { renderSimpliaEmailV2, type RenderedSimpliaEmail } from "./ses-email.ts";

/** Cuánto vive el enlace. */
export const MEMBER_EMAIL_CHANGE_TTL_HOURS = 48;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const toBase64Url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Solo se guarda el hash: quien lea la tabla no puede confirmar un cambio. */
export const hashEmailChangeToken = async (token: string): Promise<string> =>
    toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));

/** 32 bytes aleatorios: imposible de adivinar, así que la función pública no necesita otra defensa. */
export const newEmailChangeToken = async (): Promise<{ token: string; tokenHash: string }> => {
    const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    return { token, tokenHash: await hashEmailChangeToken(token) };
};

export const emailChangeExpiresAt = (now = new Date()): string =>
    new Date(now.getTime() + MEMBER_EMAIL_CHANGE_TTL_HOURS * 60 * 60 * 1000).toISOString();

export const isEmailChangeExpired = (expiresAt: string | null | undefined, now = new Date()): boolean => {
    const time = Date.parse(String(expiresAt ?? ""));
    return Number.isNaN(time) || time <= now.getTime();
};

/** La página pública que pide confirmar con un botón (un GET nunca cambia nada). */
export const emailChangeConfirmLink = (appBaseUrl: string, token: string): string =>
    `${appBaseUrl.replace(/\/+$/, "")}/confirmar-correo?token=${encodeURIComponent(token)}`;

const escapeHtml = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Al correo NUEVO: «confirma tu nuevo correo de acceso». */
export const renderEmailChangeRequestEmail = (input: {
    businessName: string;
    link: string;
}): RenderedSimpliaEmail & { subject: string } => ({
    subject: "Confirma tu nuevo correo de acceso a SimpliaLeads",
    ...renderSimpliaEmailV2({
        templateId: "TEAM-EMAIL-CHANGE-CONFIRM",
        audience: "customer",
        senderRole: "account",
        brandMode: "customer",
        eyebrow: "Tu cuenta",
        preheader: "Confirma este correo para entrar con él a SimpliaLeads.",
        title: "Confirma tu nuevo correo de acceso",
        paragraphsHtml: [
            `Un administrador de <strong>${escapeHtml(input.businessName)}</strong> cambió el correo con el que entras a SimpliaLeads por este.`,
            "El cambio se aplica solo cuando lo confirmes. Hasta entonces sigues entrando con tu correo actual.",
        ],
        cta: { label: "Confirmar mi nuevo correo", url: input.link },
        footnote: `El enlace vence en ${MEMBER_EMAIL_CHANGE_TTL_HOURS} horas. Si no esperabas este correo, ignóralo: nada cambiará.`,
    }),
});

/** Al correo VIEJO, ya confirmado el cambio: que sepa que dejó de servir para entrar. */
export const renderEmailChangedNoticeEmail = (input: {
    businessName: string;
    maskedNewEmail: string;
}): RenderedSimpliaEmail & { subject: string } => ({
    subject: "Tu correo de acceso a SimpliaLeads cambió",
    ...renderSimpliaEmailV2({
        templateId: "TEAM-EMAIL-CHANGED",
        audience: "customer",
        senderRole: "account",
        brandMode: "security",
        eyebrow: "Tu cuenta",
        preheader: "Desde ahora entras a SimpliaLeads con otro correo.",
        title: "Tu correo de acceso cambió",
        paragraphsHtml: [
            `Desde ahora entras a SimpliaLeads (${escapeHtml(input.businessName)}) con <strong>${escapeHtml(input.maskedNewEmail)}</strong>. Este correo ya no sirve para entrar.`,
            "Si no reconoces este cambio, avísale al administrador de tu negocio o escríbenos a soporte.",
        ],
    }),
});
