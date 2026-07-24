// Shared Resend email sender + SimpliaLeads branded template for Edge Functions.
//
// Uses the global Simplia Resend account (envs RESEND_API_KEY /
// RESEND_FROM_EMAIL, set once via `supabase secrets set` — see .env.example).
// The same visual language as the auth pages: navy #152252 header with the
// SimpliaLeads wordmark ("Leads" in Simplia yellow), white card, Simplia
// blue CTA. Table layout + inline styles for email-client compatibility.

const RESEND_API_URL = "https://api.resend.com/emails";

export interface ResendEnv {
    apiKey: string;
    from: string;
}

export const getResendEnv = (): ResendEnv | null => {
    const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
    if (!apiKey) return null;
    return {
        apiKey,
        from: Deno.env.get("RESEND_FROM_EMAIL") || "Simplia Reportes <onboarding@resend.dev>",
    };
};

export interface SimpliaEmailContent {
    /** Big heading inside the card. */
    title: string;
    /** Body paragraphs; may contain safe inline HTML (<strong>, <a>). */
    paragraphsHtml: string[];
    /** Optional call-to-action button. */
    cta?: { label: string; url: string };
    /** Small gray line under the body (e.g. "Si no lo pediste, ignora este correo."). */
    footnote?: string;
    /** Address displayed in the footer. */
    supportEmail?: string;
}

export const renderSimpliaEmail = ({ title, paragraphsHtml, cta, footnote, supportEmail = "soporte@simpliaconsulting.com" }: SimpliaEmailContent): string => {
    const paragraphs = paragraphsHtml
        .map((html) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#475569;">${html}</p>`)
        .join("");

    const ctaBlock = cta
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;"><tr>`
            + `<td style="border-radius:8px;background-color:#203885;">`
            + `<a href="${cta.url}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${cta.label}</a>`
            + `</td></tr></table>`
        : "";

    const footnoteBlock = footnote
        ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#94a3b8;">${footnote}</p>`
        : "";

    return `<!doctype html><html lang="es"><body style="margin:0;padding:0;background-color:#eef1f7;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#eef1f7;padding:32px 16px;"><tr><td align="center">`
        + `<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:14px;overflow:hidden;max-width:520px;width:100%;">`
        + `<tr><td style="background-color:#152252;padding:26px 32px;">`
        + `<span style="font-size:20px;font-weight:700;letter-spacing:-0.3px;color:#ffffff;">Simplia<span style="color:#f8c630;">Leads</span></span>`
        + `</td></tr>`
        + `<tr><td style="padding:36px 32px 32px;">`
        + `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#0f172a;">${title}</h1>`
        + paragraphs
        + ctaBlock
        + footnoteBlock
        + `</td></tr>`
        + `<tr><td style="padding:20px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">`
        + `<p style="margin:0 0 4px;font-size:12px;color:#94a3b8;">SimpliaLeads · Simplia Consulting</p>`
        + `<p style="margin:0;font-size:12px;color:#94a3b8;">¿Dudas? Escríbenos a <a href="mailto:${supportEmail}" style="color:#203885;text-decoration:none;">${supportEmail}</a></p>`
        + `</td></tr>`
        + `</table></td></tr></table></body></html>`;
};

export const sendResendEmail = async (params: {
    apiKey: string;
    from: string;
    to: string[];
    subject: string;
    html: string;
    attachments?: Array<{ filename: string; content: string }>;
}) => {
    const response = await fetch(RESEND_API_URL, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${params.apiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: params.from,
            to: params.to,
            subject: params.subject,
            html: params.html,
            ...(params.attachments ? { attachments: params.attachments } : {}),
        }),
    });

    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(`Resend ${response.status}: ${JSON.stringify(body)}`);
    }
    return body;
};
