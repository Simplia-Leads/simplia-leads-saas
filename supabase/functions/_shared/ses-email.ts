// Shared Amazon SES sender and canonical Brand V2 renderer for SimpliaLeads.
// Replaces the former `resend.ts` (Resend API-based sender) — same renderer,
// same role-based sender-identity model, different transport underneath
// (Amazon SES over SMTP, via `ses-smtp.ts`, instead of `https://api.resend.com`).
//
// The markup intentionally uses presentation tables and inline CSS so the
// message remains readable in Gmail, Outlook and mobile clients. Product
// logic stays in each caller; this module only owns presentation, sender
// identity, plain-text parity and the SMTP send itself.
//
// Sender identity model: each role has its OWN fixed mailbox, overridable via
// an `EMAIL_FROM_<ROLE>` secret. There is deliberately NO cross-role fallback
// (a flow that can't resolve its role's address fails loudly) and NO fallback
// to a provider sandbox/placeholder address — both existed in the old Resend
// module and are exactly the kind of silent misconfiguration this rewrite
// closes. See docs/email/MIGRACION_RESEND_A_SES.md.
import {
    missingSmtpCredentials,
    probeSesSenderIdentity,
    sendSesSmtpEmail,
    type SesEmailAttachment,
    type SesSmtpCredentials,
} from "./ses-smtp.ts";
import { resolveEmailAssetBaseUrl } from "./environment.ts";
import { blockedInStagingId, guardOutgoingEmail } from "./staging-email-guard.ts";
import { loadStagingTeamRecipients } from "./staging-team-recipients.ts";

const DEFAULT_SUPPORT_EMAIL = "soporte@simplialeads.com";
const DEFAULT_SMTP_HOST = "email-smtp.us-east-2.amazonaws.com";
const DEFAULT_SMTP_PORT = 587;

export type EmailAudience = "customer" | "lead" | "internal";
/**
 * `default` and `operations` intentionally stay separate (same mailbox,
 * different display name) — `default` is used for customer/external mail
 * with no specific department, `operations` for purely internal/staff
 * alerts. `partners` is new (2026-10, Resend→SES migration): partner-facing
 * mail used to fall back to `default`'s reportes@ address by omission.
 */
export type EmailSenderRole = "default" | "account" | "billing" | "support" | "report" | "operations" | "partners" | "marketing";
export type EmailBrandMode = "customer" | "internal" | "billing" | "support" | "report" | "security" | "cobrand";

export interface SimpliaEmailContent {
    /** Stable catalog identifier, for example COB-01 or SUP-CUSTOMER-CREATED. */
    templateId?: string;
    audience?: EmailAudience;
    preheader?: string;
    eyebrow?: string;
    senderRole?: EmailSenderRole;
    brandMode?: EmailBrandMode;
    /** Big heading inside the card. */
    title: string;
    /** Body paragraphs; may contain safe inline HTML (<strong>, <a>, tables). */
    paragraphsHtml: string[];
    /** Optional call-to-action button. */
    cta?: { label: string; url: string };
    /** Small operational note under the main body. */
    footnote?: string;
    /** Address displayed in the footer. */
    supportEmail?: string;
    /** Business-first identity for assistant communications. */
    businessName?: string;
}

export interface RenderedSimpliaEmail {
    html: string;
    text: string;
}

const cleanText = (value: unknown) => String(value ?? "").trim();
const escapeHtml = (value: unknown) => cleanText(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const decodeEntities = (value: string) => value
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)));

export const htmlToPlainText = (html: string): string => decodeEntities(html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<\/?(?:p|div|h[1-6]|tr|table|section|br)\b[^>]*>/gi, "\n")
    .replace(/<\/td>/gi, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim());

const ROLE_DISPLAY_NAMES: Record<EmailSenderRole, string> = {
    default: "SimpliaLeads",
    account: "SimpliaLeads",
    billing: "SimpliaLeads Facturación",
    support: "SimpliaLeads Soporte",
    report: "SimpliaLeads Reportes",
    operations: "SimpliaLeads Operación",
    partners: "SimpliaLeads Partners",
    // Nunca se lee en la práctica: normalizeSenderIdentity corta antes para
    // "marketing" y usa el nombre real del remitente de la campaña. Existe
    // solo porque el Record exige las 7 claves.
    marketing: "SimpliaLeads",
};

/** Fixed per-role mailbox. Overridable via `EMAIL_FROM_<ROLE>` — never falls back to another role's address. */
const ROLE_DEFAULT_ADDRESS: Record<Exclude<EmailSenderRole, "marketing">, string> = {
    default: "reportes@simplialeads.com",
    // `account` es el remitente de los correos de Supabase Auth (confirmar
    // cuenta, recuperar contraseña) que envía la Edge Function `auth-email-hook`.
    account: "cuentas@simplialeads.com",
    billing: "facturacion@simplialeads.com",
    support: "soporte@simplialeads.com",
    report: "reportes@simplialeads.com",
    operations: "reportes@simplialeads.com",
    partners: "partners@simplialeads.com",
};

export const normalizeSenderIdentity = (from: string, role: EmailSenderRole = "default") => {
    const trimmed = cleanText(from);
    const angleAddress = trimmed.match(/<([^<>]+)>\s*$/)?.[1]?.trim();
    const address = angleAddress || (trimmed.includes("@") ? trimmed : "");
    if (!address) return trimmed;
    // `marketing` es la ÚNICA excepción a la marca fija por rol: el nombre
    // visible de un correo de campaña lo elige el admin al crear el
    // remitente (`mkt_sender_domains.display_name`). Los demás roles SÍ se
    // fuerzan: son branding interno fijo que no depende de config de negocio.
    if (role === "marketing") {
        const displayName = trimmed.match(/^(.*?)\s*<[^<>]+>\s*$/)?.[1]?.trim();
        return displayName ? `${displayName} <${address}>` : `SimpliaLeads <${address}>`;
    }
    return `${ROLE_DISPLAY_NAMES[role]} <${address}>`;
};

/** Resolves a role's "from" address: `EMAIL_FROM_<ROLE>` secret if set, else its fixed default. Never for "marketing" — that role always requires an explicit `from`. */
export const resolveRoleFromAddress = (role: Exclude<EmailSenderRole, "marketing">): string => {
    const envKey = `EMAIL_FROM_${role.toUpperCase()}`;
    const override = typeof Deno === "undefined" ? "" : cleanText(Deno.env.get(envKey));
    return override || ROLE_DEFAULT_ADDRESS[role];
};

const wordmarkUrl = () => `${resolveEmailAssetBaseUrl()}/brand/simplia-email-wordmark.png`;

const familyFromTemplateId = (templateId: string) => cleanText(templateId).split("-")[0]?.toLowerCase() || "general";

export const renderSimpliaEmailV2 = (content: SimpliaEmailContent): RenderedSimpliaEmail => {
    const {
        templateId = "GEN-GENERIC",
        audience = "customer",
        preheader = content.title,
        eyebrow = audience === "internal" ? "OPERACIÓN SIMPLIALEADS" : "SIMPLIALEADS",
        brandMode = audience === "internal" ? "internal" : "customer",
        title,
        paragraphsHtml,
        cta,
        footnote,
        supportEmail = DEFAULT_SUPPORT_EMAIL,
        businessName,
    } = content;
    const isCobrand = brandMode === "cobrand" && cleanText(businessName);
    const visibleBrand = isCobrand ? cleanText(businessName) : "SimpliaLeads";
    const paragraphs = paragraphsHtml
        .filter(Boolean)
        .map((html) => `<p style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.65;color:#5F6F8C;">${html}</p>`)
        .join("");
    const ctaBlock = cta
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 8px;"><tr>`
            + `<td style="border-radius:12px;background:#773AFB;background-image:linear-gradient(135deg,#773AFB,#8F64F4);">`
            + `<a href="${escapeHtml(cta.url)}" style="display:inline-block;min-height:44px;box-sizing:border-box;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:16px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:12px;">${escapeHtml(cta.label)}</a>`
            + `</td></tr></table>`
        : "";
    const footnoteBlock = footnote
        ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td style="padding:14px 16px;border:1px solid #DFDDED;border-radius:10px;background-color:#FBFAFF;">`
            + `<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.55;color:#5F6F8C;">${escapeHtml(footnote)}</p>`
            + `</td></tr></table>`
        : "";
    const brandBlock = isCobrand
        ? `<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:1.2;font-weight:800;color:#071D4F;">${escapeHtml(visibleBrand)}</p>`
        : `<img src="${escapeHtml(wordmarkUrl())}" width="156" height="50" alt="Simplia" style="display:block;width:156px;max-width:100%;height:auto;border:0;color:#071D4F;font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:800;">`;
    const footerBrand = isCobrand ? "Gestionado con SimpliaLeads" : "SimpliaLeads · Agentes IA para empresas";
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>`
        + `<style>@media only screen and (max-width:620px){.sl-shell{padding:16px 10px!important}.sl-card{border-radius:16px!important}.sl-pad{padding:26px 20px!important}.sl-head{padding:22px 20px!important}}@media (prefers-color-scheme:dark){.sl-bg{background:#F5F5F8!important}.sl-card{background:#FFFFFF!important}.sl-title{color:#071D4F!important}}</style></head>`
        + `<body class="sl-bg" style="margin:0;padding:0;background-color:#F5F5F8;font-family:Arial,Helvetica,sans-serif;">`
        + `<div style="display:none!important;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>`
        + `<table class="sl-shell sl-bg" role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;background-color:#F5F5F8;padding:32px 16px;"><tr><td align="center">`
        + `<table class="sl-card" role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid #DFDDED;border-radius:20px;overflow:hidden;box-shadow:0 18px 50px rgba(7,29,79,.10);">`
        + `<tr><td class="sl-head" style="padding:26px 32px;border-bottom:1px solid #DFDDED;background-color:#FFFFFF;">${brandBlock}</td></tr>`
        + `<tr><td class="sl-pad" style="padding:34px 32px 32px;">`
        + `<p style="margin:0 0 10px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.3;font-weight:800;letter-spacing:1.4px;color:#773AFB;">${escapeHtml(eyebrow)}</p>`
        + `<h1 class="sl-title" style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:27px;line-height:1.25;letter-spacing:-.4px;color:#071D4F;">${escapeHtml(title)}</h1>`
        + paragraphs + ctaBlock + footnoteBlock
        + `</td></tr>`
        + `<tr><td style="padding:20px 32px;background-color:#FBFAFF;border-top:1px solid #DFDDED;">`
        + `<p style="margin:0 0 5px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;font-weight:700;color:#071D4F;">${escapeHtml(footerBrand)}</p>`
        + `<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#5F6F8C;">¿Necesitas ayuda? Escríbenos a <a href="mailto:${escapeHtml(supportEmail)}" style="color:#773AFB;text-decoration:underline;">${escapeHtml(supportEmail)}</a></p>`
        + `<p style="margin:8px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.4;color:#5F6F8C;">Referencia ${escapeHtml(templateId)} · ${escapeHtml(familyFromTemplateId(templateId))}</p>`
        + `</td></tr></table></td></tr></table></body></html>`;

    const textParts = [
        visibleBrand,
        eyebrow,
        title,
        ...paragraphsHtml.map(htmlToPlainText).filter(Boolean),
        cta ? `${cta.label}: ${cta.url}` : "",
        footnote || "",
        footerBrand,
        `Ayuda: ${supportEmail}`,
        `Referencia: ${templateId}`,
    ].filter(Boolean);
    return { html, text: textParts.join("\n\n") };
};

/** Compatibility wrapper kept for call sites that only need the HTML body. */
export const renderSimpliaEmail = (content: SimpliaEmailContent): string => renderSimpliaEmailV2(content).html;

function getSmtpCredentialsFromEnv(): SesSmtpCredentials {
    return {
        host: cleanText(Deno.env.get("SMTP_HOST")) || DEFAULT_SMTP_HOST,
        port: Number(cleanText(Deno.env.get("SMTP_PORT")) || String(DEFAULT_SMTP_PORT)),
        username: cleanText(Deno.env.get("SMTP_USERNAME")),
        password: cleanText(Deno.env.get("SMTP_PASSWORD")),
        helo: "simplialeads.com",
    };
}

/** True once SMTP_USERNAME/SMTP_PASSWORD are configured. Mirrors the old `getResendEnv() !== null` check used to gate optional notifications. */
export function hasEmailCredentials(): boolean {
    return missingSmtpCredentials(getSmtpCredentialsFromEnv()).length === 0;
}

export interface SendSimpliaEmailParams {
    /** Which fixed identity sends this — resolves the "from" address and the enforced display name. */
    role: EmailSenderRole;
    to: string[];
    subject: string;
    html: string;
    text?: string;
    replyTo?: string;
    attachments?: SesEmailAttachment[];
    /** Required when role is "marketing" (per-campaign sender); optional override for any other role. */
    from?: string;
    /** Extra MIME headers, e.g. `{ "List-Unsubscribe": "<...>" }`. */
    headers?: Record<string, string>;
}

export interface SendSimpliaEmailResult {
    /** Amazon SES's own Message ID. Stored historically in columns still named `resend_email_id`/`resend_domain_id` — see docs/email/MIGRACION_RESEND_A_SES.md. */
    id: string;
}

/**
 * Sends one email through Amazon SES SMTP using a role's fixed sender
 * identity. Throws if SMTP credentials are missing or the SMTP session
 * fails — callers that want "skip quietly if unconfigured" semantics should
 * check `hasEmailCredentials()` first (several already do, to match the
 * previous Resend-based behavior of degrading alerts without breaking the
 * caller's main flow).
 */
export async function sendSimpliaEmail(params: SendSimpliaEmailParams): Promise<SendSimpliaEmailResult> {
    if (params.role === "marketing" && !cleanText(params.from)) {
        throw new Error("sendSimpliaEmail: el rol 'marketing' requiere un `from` explícito (remitente de la campaña).");
    }
    // En pruebas solo sale a EMAIL_ALLOWED_RECIPIENTS, o a quien un administrador agregó a su equipo
    // (staging-team-recipients.ts), y con «[PRUEBAS]» (staging-email-guard.ts). En producción no retiene a
    // nadie ni lee la lista del equipo, así que un `to` vacío sigue fallando como antes.
    const teamRecipients = await loadStagingTeamRecipients(params.to);
    const guarded = guardOutgoingEmail(params.to, params.subject, `correo (${params.role})`, teamRecipients);
    if (guarded.blocked.length && !guarded.allowed.length) return { id: blockedInStagingId() };
    const creds = getSmtpCredentialsFromEnv();
    const missing = missingSmtpCredentials(creds);
    if (missing.length) throw new Error(`Faltan credenciales SMTP (${missing.join(", ")}).`);

    const rawFrom = cleanText(params.from) || resolveRoleFromAddress(params.role as Exclude<EmailSenderRole, "marketing">);
    const from = normalizeSenderIdentity(rawFrom, params.role);
    const result = await sendSesSmtpEmail(creds, {
        from,
        to: guarded.allowed,
        subject: guarded.subject,
        html: params.html,
        text: params.text || htmlToPlainText(params.html),
        replyTo: params.replyTo,
        attachments: params.attachments,
        extraHeaders: params.headers,
    });
    return { id: result.id };
}

/**
 * Side-effect-free check of whether SES will currently accept `address` as a
 * sender (verified identity + authorized in the SMTP user's IAM policy),
 * without sending an email. Used by Marketing's manual sender-domain flow
 * (an admin verifies the domain by hand in AWS, per
 * docs/email/MIGRACION_RESEND_A_SES.md) to confirm the identity really works
 * before letting a campaign send from it.
 */
export async function probeEmailSenderIdentity(address: string): Promise<{ ok: true } | { ok: false; reason: string }> {
    const creds = getSmtpCredentialsFromEnv();
    return probeSesSenderIdentity(creds, address);
}
