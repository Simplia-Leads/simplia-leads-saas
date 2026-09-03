// Shared Resend sender and canonical Brand V2 renderer for SimpliaLeads.
//
// The markup intentionally uses presentation tables and inline CSS so the
// message remains readable in Gmail, Outlook and mobile clients. Product
// logic stays in each caller; this module only owns presentation, sender
// identity, plain-text parity and provider metadata.

const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_SUPPORT_EMAIL = "soporte@simpliaconsulting.com";
const DEFAULT_ASSET_BASE_URL = "https://leads.simpliaconsulting.com";

export type EmailAudience = "customer" | "lead" | "internal";
export type EmailSenderRole = "default" | "billing" | "support" | "report" | "operations" | "marketing";
export type EmailBrandMode = "customer" | "internal" | "billing" | "support" | "report" | "security" | "cobrand";

export interface ResendEnv {
    apiKey: string;
    from: string;
}

export interface ResendTag {
    name: string;
    value: string;
}

export interface ResendSendResult {
    id: string;
    [key: string]: unknown;
}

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

const senderNames: Record<EmailSenderRole, string> = {
    default: "SimpliaLeads",
    billing: "SimpliaLeads Facturación",
    support: "SimpliaLeads Soporte",
    report: "SimpliaLeads Reportes",
    operations: "SimpliaLeads Operación",
    // Nunca se lee en la práctica: normalizeSenderIdentity corta antes para
    // "marketing" y usa el nombre real del remitente. Existe solo porque el
    // Record exige las 6 claves; es el único fallback si algún día un
    // remitente de marketing llegara sin nombre visible parseable.
    marketing: "SimpliaLeads",
};

export const normalizeSenderIdentity = (from: string, role: EmailSenderRole = "default") => {
    const trimmed = cleanText(from);
    const angleAddress = trimmed.match(/<([^<>]+)>\s*$/)?.[1]?.trim();
    const address = angleAddress || (trimmed.includes("@") ? trimmed : "");
    if (!address) return trimmed;
    // `marketing` es la UNICA excepcion a la marca fija por rol: el nombre
    // visible de un correo de campana lo elige el admin al crear el
    // remitente (`mkt_sender_domains.display_name`), verificado antes de
    // poder enviarse -- forzarlo a "SimpliaLeads" aqui lo volvia decorativo
    // sin que nadie lo notara, porque el envio igual salia y se entregaba.
    // Los demas roles SI deben forzarse: son branding interno fijo
    // (facturacion, soporte, reportes...) que no depende de config de negocio.
    if (role === "marketing") {
        const displayName = trimmed.match(/^(.*?)\s*<[^<>]+>\s*$/)?.[1]?.trim();
        return displayName ? `${displayName} <${address}>` : `SimpliaLeads <${address}>`;
    }
    return `${senderNames[role]} <${address}>`;
};

export const getResendEnv = (): ResendEnv | null => {
    const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
    if (!apiKey) return null;
    return {
        apiKey,
        from: Deno.env.get("RESEND_FROM_EMAIL") || "SimpliaLeads <onboarding@resend.dev>",
    };
};

/** Dedicated billing address; it does not change report/support domains. */
export const getBillingResendEnv = (): ResendEnv | null => {
    const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
    if (!apiKey) return null;
    return {
        apiKey,
        from: Deno.env.get("BILLING_FROM_EMAIL")
            || "SimpliaLeads Facturación <facturacion@notificaciones.simpliaconsulting.com>",
    };
};

const wordmarkUrl = () => {
    const configured = typeof Deno === "undefined" ? "" : Deno.env.get("EMAIL_ASSET_BASE_URL");
    return `${(configured || DEFAULT_ASSET_BASE_URL).replace(/\/$/, "")}/brand/simplia-email-wordmark.png`;
};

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

/** Compatibility wrapper for existing call sites during the Brand V2 migration. */
export const renderSimpliaEmail = (content: SimpliaEmailContent): string => renderSimpliaEmailV2(content).html;

const normalizeTags = (params: {
    tags?: ResendTag[];
    templateId?: string;
    audience?: EmailAudience;
    brandMode?: EmailBrandMode;
}) => {
    const values = new Map<string, string>();
    for (const tag of params.tags ?? []) {
        if (["organization_id", "recipient", "email"].includes(tag.name)) continue;
        values.set(tag.name, tag.value);
    }
    if (params.templateId) {
        values.set("template_id", params.templateId);
        values.set("family", familyFromTemplateId(params.templateId));
    }
    if (params.audience) values.set("audience", params.audience);
    if (params.brandMode) values.set("brand_mode", params.brandMode);
    return Array.from(values, ([name, value]) => ({ name, value: cleanText(value).slice(0, 256) }));
};

export const sendResendEmail = async (params: {
    apiKey: string;
    from: string;
    to: string[];
    subject: string;
    html: string;
    text?: string;
    templateId?: string;
    audience?: EmailAudience;
    senderRole?: EmailSenderRole;
    brandMode?: EmailBrandMode;
    attachments?: Array<{ filename: string; content: string }>;
    replyTo?: string | string[];
    tags?: ResendTag[];
    idempotencyKey?: string;
    headers?: Record<string, string>;
}): Promise<ResendSendResult> => {
    const tags = normalizeTags(params);
    const response = await fetch(RESEND_API_URL, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${params.apiKey}`,
            "Content-Type": "application/json",
            ...(params.idempotencyKey ? { "Idempotency-Key": params.idempotencyKey } : {}),
        },
        body: JSON.stringify({
            from: normalizeSenderIdentity(params.from, params.senderRole),
            to: params.to,
            subject: params.subject,
            html: params.html,
            text: params.text || htmlToPlainText(params.html),
            ...(params.attachments ? { attachments: params.attachments } : {}),
            ...(params.replyTo ? { reply_to: params.replyTo } : {}),
            ...(tags.length ? { tags } : {}),
            ...(params.headers ? { headers: params.headers } : {}),
        }),
    });

    const body = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) throw new Error(`Resend ${response.status}: ${JSON.stringify(body)}`);
    const id = typeof body.id === "string" ? body.id : "";
    if (!id) throw new Error("Resend no devolvió el identificador del correo.");
    return { ...body, id };
};
