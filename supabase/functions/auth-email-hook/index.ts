/**
 * Send Email Hook de Supabase Auth.
 *
 * POR QUÉ EXISTE (ver docs/email/ENTREGABILIDAD_Y_SPAM.md):
 * GoTrue arma su propio MIME y manda los correos de Auth como `text/html` a
 * secas, **sin parte de texto plano** — una señal de spam que no se puede
 * arreglar editando la plantilla. Además sus plantillas viven en la
 * configuración del proyecto, no en el repo, y eso ya provocó un incidente
 * real: tras la migración de dominio se actualizó el repo pero nunca se
 * re-desplegaron, así que durante ~7 semanas todos los correos de Auth
 * sirvieron el logo desde un dominio `*.workers.dev` y Outlook los mandó a
 * Correo no deseado.
 *
 * Con este hook, los correos de Auth pasan por el mismo renderizador que el
 * resto del producto (`renderSimpliaEmailV2`) y por el mismo transporte
 * (`sendSimpliaEmail`): heredan `multipart/alternative` con texto plano, el
 * remitente por rol y la marca, y el contenido vuelve a ser código versionado.
 *
 * SI ESTO FALLA, EL REGISTRO DE USUARIOS FALLA. Es deliberado: un error aquí
 * se le muestra a la persona y puede reintentar, mientras que responder 200 sin
 * enviar nada la dejaría esperando para siempre un correo que nunca llega.
 * Para desactivarlo: `hook_send_email_enabled = false` por la Management API,
 * y GoTrue vuelve a sus plantillas (que se mantienen actualizadas a propósito).
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { renderSimpliaEmailV2, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { authTemplateById, type AuthEmailTemplateContent } from "../_shared/auth-email-content.ts";
import {
    readStandardWebhookHeaders,
    StandardWebhookError,
    verifyStandardWebhook,
} from "../_shared/standard-webhooks.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
});

const text = (value: unknown, max = 2000) => String(value ?? "").trim().slice(0, max);

/**
 * Qué plantilla corresponde a cada acción de GoTrue. `email_change_current` y
 * `email_change_new` son las dos mitades del cambio de correo y comparten
 * plantilla; lo que cambia es cuál de los dos token_hash se usa.
 */
const TEMPLATE_BY_ACTION: Record<string, string> = {
    signup: "AUTH-CONFIRMATION",
    invite: "AUTH-INVITE",
    magiclink: "AUTH-MAGIC-LINK",
    recovery: "AUTH-RECOVERY",
    email_change: "AUTH-EMAIL-CHANGE",
    email_change_current: "AUTH-EMAIL-CHANGE",
    email_change_new: "AUTH-EMAIL-CHANGE",
    reauthentication: "AUTH-REAUTHENTICATION",
};

interface GoTrueEmailData {
    token?: string;
    token_hash?: string;
    token_new?: string;
    token_hash_new?: string;
    redirect_to?: string;
    email_action_type?: string;
    site_url?: string;
}

interface GoTrueHookPayload {
    user?: { email?: string; new_email?: string };
    email_data?: GoTrueEmailData;
}

/**
 * Reconstruye el enlace que GoTrue pondría en `{{ .ConfirmationURL }}`.
 * OJO: la base es la URL del PROYECTO Supabase (donde vive `/auth/v1/verify`),
 * no el `site_url` del negocio — confundirlas genera un enlace que no verifica.
 */
const buildConfirmationUrl = (data: GoTrueEmailData): string => {
    const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const action = text(data.email_action_type, 60);
    const tokenHash = action === "email_change_new"
        ? text(data.token_hash_new, 300) || text(data.token_hash, 300)
        : text(data.token_hash, 300);
    if (!base || !tokenHash || !action) return "";
    const redirectTo = text(data.redirect_to, 500);
    const url = new URL(`${base}/auth/v1/verify`);
    url.searchParams.set("token", tokenHash);
    url.searchParams.set("type", action);
    if (redirectTo) url.searchParams.set("redirect_to", redirectTo);
    return url.toString();
};

/**
 * Sustituye los marcadores estilo Go de las plantillas. Todo marcador que
 * quede sin resolver se borra: es preferible una frase incompleta a enseñarle
 * `{{ .Token }}` crudo a un cliente.
 */
const fillPlaceholders = (value: string, values: Record<string, string>): string => {
    let out = value;
    for (const [key, replacement] of Object.entries(values)) {
        out = out.split(`{{ .${key} }}`).join(replacement);
    }
    return out.replace(/\{\{\s*\.[A-Za-z0-9_]+\s*\}\}/g, "");
};

serve(async (req) => {
    if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

    const secret = Deno.env.get("AUTH_EMAIL_HOOK_SECRET") || "";
    if (!secret) {
        console.error("auth-email-hook: falta AUTH_EMAIL_HOOK_SECRET");
        return json({ error: { http_code: 500, message: "Hook de correo sin configurar." } }, 500);
    }

    const rawBody = await req.text();
    try {
        await verifyStandardWebhook(rawBody, readStandardWebhookHeaders(req.headers), secret);
    } catch (error) {
        const message = error instanceof StandardWebhookError ? error.message : "Firma inválida.";
        console.error("auth-email-hook: firma rechazada —", message);
        return json({ error: { http_code: 401, message } }, 401);
    }

    let payload: GoTrueHookPayload;
    try {
        payload = JSON.parse(rawBody) as GoTrueHookPayload;
    } catch {
        return json({ error: { http_code: 400, message: "Cuerpo no es JSON." } }, 400);
    }

    const recipient = text(payload.user?.email, 320);
    const data = payload.email_data || {};
    const action = text(data.email_action_type, 60);
    if (!recipient) return json({ error: { http_code: 400, message: "El payload no trae correo." } }, 400);

    const templateId = TEMPLATE_BY_ACTION[action];
    const template: AuthEmailTemplateContent | undefined = templateId ? authTemplateById(templateId) : undefined;
    if (!template) {
        // Acción desconocida: no inventamos contenido. Devolvemos error para que
        // quede registrado y GoTrue lo reporte, en vez de mandar un correo
        // genérico que confunda a la persona.
        console.error(`auth-email-hook: email_action_type sin plantilla: "${action}"`);
        return json({ error: { http_code: 400, message: `Acción de correo no soportada: ${action}` } }, 400);
    }

    const confirmationUrl = buildConfirmationUrl(data);
    const values: Record<string, string> = {
        Email: recipient,
        NewEmail: text(payload.user?.new_email, 320),
        OldEmail: recipient,
        Token: text(data.token, 20),
        TokenNew: text(data.token_new, 20),
        ConfirmationURL: confirmationUrl,
        SiteURL: text(data.site_url, 300),
    };

    const ctaUrl = template.cta ? fillPlaceholders(template.cta.url, values) : "";
    const cta = template.cta && ctaUrl ? { label: template.cta.label, url: ctaUrl } : undefined;

    const rendered = renderSimpliaEmailV2({
        templateId: template.templateId,
        audience: "customer",
        senderRole: "account",
        brandMode: "security",
        eyebrow: "SEGURIDAD Y ACCESO",
        preheader: fillPlaceholders(template.preheader, values),
        title: fillPlaceholders(template.title, values),
        paragraphsHtml: template.paragraphs.map((paragraph) => fillPlaceholders(paragraph, values)),
        cta,
        footnote: fillPlaceholders(template.operationalNote, values),
    });

    const result = await sendSimpliaEmail({
        role: "account",
        to: [recipient],
        subject: fillPlaceholders(template.subject, values),
        html: rendered.html,
        text: rendered.text,
    });

    console.log(`auth-email-hook: ${template.templateId} enviado (${action}) id=${result.id}`);
    return json({});
});
