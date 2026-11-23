// Copia exacta de src/domain/campaigns/emailTemplate.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Plantillas de Campañas por correo: bloques, variables, validación y el HTML
 * que se envía. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §5.
 *
 * Copia exacta en `supabase/functions/_shared/email-template.ts` (paridad:
 * `tests/features/campaignsParity.test.mjs`). Es LA MISMA función para la vista
 * previa del editor y para el envío del worker: lo que el negocio ve es lo que
 * llega. Nunca se guarda HTML; se guardan los bloques y se genera al enviar.
 *
 * Seguridad: el negocio no escribe HTML. El texto admite un markdown mínimo
 * (`**negrita**`, `[texto](https://…)`) que se interpreta ANTES de poner las
 * variables, así que un dato del lead nunca puede inyectar un enlace ni HTML.
 * Todo valor se escapa. Las URL no admiten variables.
 */

export type EmailBlockType = "heading" | "paragraph" | "button" | "image" | "divider";

export type EmailBlock =
    | { id: string; type: "heading"; text: string }
    | { id: string; type: "paragraph"; text: string }
    | { id: string; type: "button"; text: string; url: string }
    | { id: string; type: "image"; url: string; alt: string; link: string }
    | { id: string; type: "divider" };

export interface EmailTemplateDesign {
    /** Color de los botones y enlaces, #RRGGBB. */
    accentColor: string;
    /** Logo arriba del correo (https). Vacío = el nombre del negocio en texto. */
    logoUrl: string;
    /** Firma: dirección, teléfono, redes. Se muestra arriba del pie legal. */
    footerText: string;
}

export interface EmailTemplateDraft {
    name: string;
    subject: string;
    /** Texto de vista previa: lo que se lee junto al asunto en la bandeja. */
    preheader: string;
    design: EmailTemplateDesign;
    blocks: EmailBlock[];
}

export interface EmailTemplateIssue {
    field: string;
    message: string;
}

export const EMAIL_BLOCK_LABELS: Record<EmailBlockType, string> = {
    heading: "Título",
    paragraph: "Párrafo",
    button: "Botón",
    image: "Imagen",
    divider: "Separador",
};

export const EMAIL_TEMPLATE_LIMITS = {
    name: 80,
    subject: 120,
    preheader: 150,
    blocks: 25,
    buttons: 3,
    images: 3,
    heading: 150,
    paragraph: 2000,
    buttonText: 40,
    url: 2000,
    alt: 150,
    footerText: 500,
} as const;

/** Azul neutro: el correo es del negocio, no de SimpliaLeads. */
export const DEFAULT_EMAIL_ACCENT_COLOR = "#2563EB";

/** Variables sugeridas en el editor. Cualquier otra `{{clave}}` también vale y se mapea en la campaña. */
export const EMAIL_VARIABLE_PRESETS: ReadonlyArray<{ key: string; label: string; example: string }> = [
    { key: "nombre", label: "Nombre del lead", example: "María" },
    { key: "producto", label: "Producto o servicio", example: "nuestro plan anual" },
    { key: "ciudad", label: "Ciudad", example: "tu ciudad" },
    { key: "fecha", label: "Fecha de su cita", example: "lunes 24" },
    { key: "hora", label: "Hora de su cita", example: "10:00" },
    { key: "sede", label: "Sede o agencia", example: "Sede Centro" },
    { key: "negocio", label: "Nombre de tu negocio", example: "Tu negocio" },
];

const VARIABLE_PATTERN = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
const ANY_BRACES_PATTERN = /\{\{([^}]*)\}\}/g;
const VALID_TOKEN = /^\{\{\s*[a-z0-9_]{1,40}\s*\}\}$/;
const LINK_PATTERN = /\[([^\]\n]{1,200})\]\(([^)\s]{1,2000})\)/g;
const BOLD_PATTERN = /\*\*([^*\n]{1,500})\*\*/g;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const SHORTENERS = /^(?:https?:\/\/)?(?:www\.)?(?:bit\.ly|tinyurl\.com|goo\.gl|t\.co|ow\.ly|cutt\.ly|rebrand\.ly|is\.gd|shorturl\.at|rb\.gy)\//i;
const SPAM_WORDS = /\b(gratis|urgente|100\s?%|gana dinero|dinero f[aá]cil|haz clic aqu[ií]|oferta exclusiva|[uú]ltima oportunidad|act[uú]a ya)\b/i;

const clean = (value: unknown) => String(value ?? "").trim();
const text = (value: unknown) => (typeof value === "string" ? value : value === null || value === undefined ? "" : String(value));
const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Escapa sin recortar: los espacios entre trozos de un párrafo importan. */
const escapeHtml = (value: string) => value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

// ---------------------------------------------------------------------------
// Lectura y bloques
// ---------------------------------------------------------------------------

const normalizeBlock = (raw: unknown, index: number): EmailBlock | null => {
    const source = asRecord(raw);
    const id = clean(source.id).slice(0, 40) || `b${index + 1}`;
    switch (clean(source.type)) {
        case "heading":
            return { id, type: "heading", text: text(source.text).slice(0, 1000) };
        case "paragraph":
            return { id, type: "paragraph", text: text(source.text).slice(0, 10000) };
        case "button":
            return { id, type: "button", text: text(source.text).slice(0, 200), url: clean(source.url).slice(0, 4000) };
        case "image":
            return {
                id,
                type: "image",
                url: clean(source.url).slice(0, 4000),
                alt: text(source.alt).slice(0, 500),
                link: clean(source.link).slice(0, 4000),
            };
        case "divider":
            return { id, type: "divider" };
        default:
            return null;
    }
};

/** Lee una plantilla de la base, del cuerpo de una petición o de `campaigns.email_snapshot`. */
export const normalizeEmailTemplateDraft = (raw: unknown): EmailTemplateDraft => {
    const source = asRecord(raw);
    const design = asRecord(source.design);
    const blocks = Array.isArray(source.blocks) ? source.blocks : [];
    return {
        name: text(source.name).slice(0, 500),
        subject: text(source.subject).slice(0, 1000),
        preheader: text(source.preheader).slice(0, 1000),
        design: {
            accentColor: clean(design.accentColor).slice(0, 20),
            logoUrl: clean(design.logoUrl).slice(0, 4000),
            footerText: text(design.footerText).slice(0, 4000),
        },
        blocks: blocks.slice(0, 60).map(normalizeBlock).filter((block): block is EmailBlock => block !== null),
    };
};

export const createEmailBlock = (type: EmailBlockType, id: string): EmailBlock => {
    switch (type) {
        case "heading":
            return { id, type, text: "" };
        case "paragraph":
            return { id, type, text: "" };
        case "button":
            return { id, type, text: "", url: "https://" };
        case "image":
            return { id, type, url: "", alt: "", link: "" };
        case "divider":
            return { id, type };
    }
};

/** Punto de partida del editor: saludo, un párrafo y un botón. */
export const createStarterEmailTemplate = (businessName: string): EmailTemplateDraft => ({
    name: "",
    subject: "",
    preheader: "",
    design: { accentColor: DEFAULT_EMAIL_ACCENT_COLOR, logoUrl: "", footerText: clean(businessName) },
    blocks: [
        { id: "b1", type: "heading", text: "Hola {{nombre}}" },
        { id: "b2", type: "paragraph", text: "" },
        { id: "b3", type: "button", text: "Escríbenos", url: "https://" },
    ],
});

// ---------------------------------------------------------------------------
// Variables
// ---------------------------------------------------------------------------

/** Textos donde caben variables (nunca las URL). */
const variableFields = (draft: EmailTemplateDraft): Array<{ field: string; value: string }> => [
    { field: "subject", value: draft.subject },
    { field: "preheader", value: draft.preheader },
    ...draft.blocks.flatMap((block, index): Array<{ field: string; value: string }> => {
        if (block.type === "heading" || block.type === "paragraph") return [{ field: `blocks.${index}`, value: block.text }];
        if (block.type === "button") return [{ field: `blocks.${index}`, value: block.text }];
        if (block.type === "image") return [{ field: `blocks.${index}`, value: block.alt }];
        return [];
    }),
    { field: "design.footerText", value: draft.design.footerText },
];

export const extractEmailTemplateVariableKeys = (draft: EmailTemplateDraft): string[] => {
    const keys: string[] = [];
    for (const { value } of variableFields(draft)) {
        for (const match of String(value ?? "").matchAll(VARIABLE_PATTERN)) {
            if (!keys.includes(match[1])) keys.push(match[1]);
        }
    }
    return keys;
};

/** Valores de ejemplo para la vista previa «Tiene los datos». */
export const sampleEmailTemplateValues = (keys: string[], businessName = ""): Record<string, string> =>
    Object.fromEntries(keys.map((key) => {
        if (key === "negocio" && clean(businessName)) return [key, clean(businessName)];
        const preset = EMAIL_VARIABLE_PRESETS.find((item) => item.key === key);
        return [key, preset?.example ?? `(${key.replace(/_/g, " ")})`];
    }));

// ---------------------------------------------------------------------------
// Enlaces
// ---------------------------------------------------------------------------

/** Enlace aceptable en un botón o en un párrafo: http(s), mailto o tel, sin variables. */
export const isSafeEmailLink = (url: string): boolean => {
    const value = clean(url);
    if (!value || value.length > EMAIL_TEMPLATE_LIMITS.url || value.includes("{{")) return false;
    if (/^https?:\/\//i.test(value)) {
        try {
            const parsed = new URL(value);
            return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname.includes(".");
        } catch {
            return false;
        }
    }
    if (/^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(value)) return true;
    return /^tel:\+?[0-9 ()-]{3,30}$/i.test(value);
};

/** Imágenes y logo: solo https (un http se bloquea en muchos clientes de correo). */
export const isSafeImageUrl = (url: string): boolean => {
    const value = clean(url);
    if (!value || value.length > EMAIL_TEMPLATE_LIMITS.url || value.includes("{{")) return false;
    try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" && parsed.hostname.includes(".");
    } catch {
        return false;
    }
};

const paragraphLinks = (value: string) => [...value.matchAll(LINK_PATTERN)].map((match) => match[2]);

const collectLinks = (draft: EmailTemplateDraft): string[] => draft.blocks.flatMap((block) => {
    if (block.type === "button") return [block.url];
    if (block.type === "paragraph") return paragraphLinks(block.text);
    if (block.type === "image") return [block.url, block.link].filter(Boolean);
    return [];
});

// ---------------------------------------------------------------------------
// Validación y avisos
// ---------------------------------------------------------------------------

const tokenIssues = (field: string, value: string, label: string): EmailTemplateIssue[] => {
    const issues: EmailTemplateIssue[] = [];
    const bad = [...String(value ?? "").matchAll(ANY_BRACES_PATTERN)].map((match) => match[0]).filter((token) => !VALID_TOKEN.test(token));
    if (bad.length > 0) {
        issues.push({ field, message: `${label}: ${bad.join(", ")} no es una variable válida. Usa minúsculas, números y _, por ejemplo {{nombre}}.` });
    }
    const opens = (String(value ?? "").match(/\{\{/g) ?? []).length;
    const closes = (String(value ?? "").match(/\}\}/g) ?? []).length;
    if (opens !== closes) issues.push({ field, message: `${label}: hay una variable sin cerrar; escríbela como {{nombre}}.` });
    return issues;
};

export const validateEmailTemplate = (draft: EmailTemplateDraft): EmailTemplateIssue[] => {
    const issues: EmailTemplateIssue[] = [];
    const limits = EMAIL_TEMPLATE_LIMITS;
    const name = clean(draft.name);
    if (!name) issues.push({ field: "name", message: "Ponle un nombre a la plantilla (solo lo ves tú)." });
    if (name.length > limits.name) issues.push({ field: "name", message: `El nombre no puede pasar de ${limits.name} caracteres.` });

    const subject = clean(draft.subject);
    if (!subject) issues.push({ field: "subject", message: "Escribe el asunto del correo." });
    if (subject.length > limits.subject) issues.push({ field: "subject", message: `El asunto no puede pasar de ${limits.subject} caracteres.` });
    if (/[\r\n]/.test(draft.subject)) issues.push({ field: "subject", message: "El asunto va en una sola línea." });
    if (clean(draft.preheader).length > limits.preheader) {
        issues.push({ field: "preheader", message: `El texto de vista previa no puede pasar de ${limits.preheader} caracteres.` });
    }

    const accent = clean(draft.design.accentColor);
    if (accent && !HEX_COLOR.test(accent)) issues.push({ field: "design.accentColor", message: "El color debe tener la forma #RRGGBB." });
    if (clean(draft.design.logoUrl) && !isSafeImageUrl(draft.design.logoUrl)) {
        issues.push({ field: "design.logoUrl", message: "El logo debe ser una imagen con enlace https." });
    }
    if (clean(draft.design.footerText).length > limits.footerText) {
        issues.push({ field: "design.footerText", message: `La firma no puede pasar de ${limits.footerText} caracteres.` });
    }

    if (draft.blocks.length === 0) issues.push({ field: "blocks", message: "Agrega al menos un título o un párrafo." });
    if (draft.blocks.length > limits.blocks) issues.push({ field: "blocks", message: `Una plantilla admite hasta ${limits.blocks} bloques.` });
    const count = (type: EmailBlockType) => draft.blocks.filter((block) => block.type === type).length;
    if (count("button") > limits.buttons) issues.push({ field: "blocks", message: `Hasta ${limits.buttons} botones por correo.` });
    if (count("image") > limits.images) issues.push({ field: "blocks", message: `Hasta ${limits.images} imágenes por correo.` });
    const hasText = draft.blocks.some((block) => (block.type === "heading" || block.type === "paragraph") && clean(block.text));
    if (draft.blocks.length > 0 && !hasText) {
        issues.push({ field: "blocks", message: "El correo necesita texto: agrega un título o un párrafo con contenido." });
    }

    draft.blocks.forEach((block, index) => {
        const field = `blocks.${index}`;
        const position = `Bloque ${index + 1} (${EMAIL_BLOCK_LABELS[block.type].toLowerCase()})`;
        if (block.type === "heading") {
            if (!clean(block.text)) issues.push({ field, message: `${position}: escribe el título o quita el bloque.` });
            if (clean(block.text).length > limits.heading) issues.push({ field, message: `${position}: hasta ${limits.heading} caracteres.` });
        } else if (block.type === "paragraph") {
            if (!clean(block.text)) issues.push({ field, message: `${position}: escribe el texto o quita el bloque.` });
            if (clean(block.text).length > limits.paragraph) issues.push({ field, message: `${position}: hasta ${limits.paragraph} caracteres.` });
            for (const url of paragraphLinks(block.text)) {
                if (!isSafeEmailLink(url)) issues.push({ field, message: `${position}: el enlace «${url}» no es válido (usa https://…, sin variables).` });
            }
        } else if (block.type === "button") {
            if (!clean(block.text)) issues.push({ field, message: `${position}: escribe el texto del botón.` });
            if (clean(block.text).length > limits.buttonText) issues.push({ field, message: `${position}: el texto del botón admite hasta ${limits.buttonText} caracteres.` });
            if (!isSafeEmailLink(block.url)) issues.push({ field, message: `${position}: el enlace debe empezar con https:// (o mailto: / tel:) y no puede llevar variables.` });
        } else if (block.type === "image") {
            if (!isSafeImageUrl(block.url)) issues.push({ field, message: `${position}: sube la imagen o pega un enlace https.` });
            if (clean(block.alt).length > limits.alt) issues.push({ field, message: `${position}: la descripción admite hasta ${limits.alt} caracteres.` });
            if (clean(block.link) && !isSafeEmailLink(block.link)) issues.push({ field, message: `${position}: el enlace de la imagen no es válido.` });
        }
    });

    for (const { field, value } of variableFields(draft)) {
        const label = field === "subject" ? "Asunto"
            : field === "preheader" ? "Vista previa"
                : field === "design.footerText" ? "Firma"
                    : `Bloque ${Number(field.split(".")[1]) + 1}`;
        issues.push(...tokenIssues(field, value, label));
    }
    return issues;
};

/** Avisos que no bloquean: cosas que suelen mandar un correo a spam o se ven mal. */
export const assessEmailContentRisk = (draft: EmailTemplateDraft): string[] => {
    const warnings: string[] = [];
    const subject = clean(draft.subject);
    const letters = subject.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, "");
    if (letters.length >= 6 && letters === letters.toUpperCase()) {
        warnings.push("El asunto está todo en mayúsculas: muchos filtros lo marcan como spam.");
    }
    if (SPAM_WORDS.test(subject)) {
        warnings.push("El asunto tiene palabras que los filtros de spam vigilan (gratis, urgente, 100 %…). Prueba otra forma de decirlo.");
    }
    const allText = variableFields(draft).map((item) => item.value).join("\n");
    if (/!!/.test(allText) || (allText.match(/!/g) ?? []).length >= 4) {
        warnings.push("Hay muchos signos de exclamación: se leen como publicidad agresiva.");
    }
    if (collectLinks(draft).some((url) => SHORTENERS.test(clean(url)))) {
        warnings.push("Un enlace usa un acortador (bit.ly y similares): los filtros desconfían. Pega el enlace completo.");
    }
    const textLength = draft.blocks
        .map((block) => (block.type === "heading" || block.type === "paragraph" ? clean(block.text).length : 0))
        .reduce((sum, value) => sum + value, 0);
    if (draft.blocks.some((block) => block.type === "image") && textLength < 80) {
        warnings.push("El correo es casi solo imagen: agrega texto. Un correo de pura imagen suele ir a spam y no se lee si el cliente bloquea imágenes.");
    }
    if (subject.length > 60) {
        warnings.push("El asunto es largo: en el celular se corta pasados unos 40 a 60 caracteres.");
    }
    if (!clean(draft.preheader)) {
        warnings.push("Sin texto de vista previa, la bandeja muestra el comienzo del correo. Escríbelo para decidir qué se lee junto al asunto.");
    }
    return warnings;
};

// ---------------------------------------------------------------------------
// HTML y texto
// ---------------------------------------------------------------------------

export interface EmailRenderContext {
    businessName: string;
    /** Enlace visible de baja (página pública /baja?t=…). */
    unsubscribeUrl: string;
    /** Cambia la línea legal del pie: escribió al negocio, o aceptó recibir correos (Excel). */
    audienceSource: "conversations" | "import";
    /** Vista previa: un dato que falta se muestra como [clave] en vez de quedar vacío. */
    showMissingAsPlaceholder?: boolean;
}

export interface RenderedEmail {
    subject: string;
    preheader: string;
    html: string;
    text: string;
}

const fill = (raw: string, values: Record<string, string>, placeholder: boolean) =>
    String(raw ?? "").replace(VARIABLE_PATTERN, (_match: string, key: string) => {
        const value = clean(values[key]);
        return value || (placeholder ? `[${key}]` : "");
    });

const plainHtml = (raw: string, values: Record<string, string>, placeholder: boolean) =>
    escapeHtml(fill(raw, values, placeholder)).replace(/\r?\n/g, "<br>");

const boldHtml = (raw: string, values: Record<string, string>, placeholder: boolean) => {
    let html = "";
    let last = 0;
    for (const match of raw.matchAll(BOLD_PATTERN)) {
        const start = match.index ?? 0;
        html += plainHtml(raw.slice(last, start), values, placeholder);
        html += `<strong>${plainHtml(match[1], values, placeholder)}</strong>`;
        last = start + match[0].length;
    }
    return html + plainHtml(raw.slice(last), values, placeholder);
};

/** Markdown mínimo → HTML. Las variables se ponen DESPUÉS de leer el markdown. */
const inlineHtml = (raw: string, values: Record<string, string>, placeholder: boolean, accent: string) => {
    let html = "";
    let last = 0;
    for (const match of raw.matchAll(LINK_PATTERN)) {
        const start = match.index ?? 0;
        html += boldHtml(raw.slice(last, start), values, placeholder);
        const label = boldHtml(match[1], values, placeholder);
        html += isSafeEmailLink(match[2])
            ? `<a href="${escapeHtml(clean(match[2]))}" style="color:${accent};text-decoration:underline;">${label}</a>`
            : label;
        last = start + match[0].length;
    }
    return html + boldHtml(raw.slice(last), values, placeholder);
};

const inlineText = (raw: string, values: Record<string, string>, placeholder: boolean) => {
    const withoutMarkup = String(raw ?? "")
        .replace(LINK_PATTERN, (_match: string, label: string, url: string) => (isSafeEmailLink(url) ? `${label} (${clean(url)})` : label))
        .replace(BOLD_PATTERN, (_match: string, inner: string) => inner);
    return fill(withoutMarkup, values, placeholder);
};

/** Texto del botón legible sobre el color elegido. */
const readableTextOn = (hex: string): string => {
    const value = hex.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 0.6 ? "#111827" : "#FFFFFF";
};

const FONT = "font-family:Arial,Helvetica,sans-serif;";

export const renderEmailTemplate = (
    draft: EmailTemplateDraft,
    values: Record<string, string>,
    context: EmailRenderContext,
): RenderedEmail => {
    const placeholder = Boolean(context.showMissingAsPlaceholder);
    const accent = HEX_COLOR.test(clean(draft.design.accentColor)) ? clean(draft.design.accentColor) : DEFAULT_EMAIL_ACCENT_COLOR;
    const onAccent = readableTextOn(accent);
    const business = clean(context.businessName) || "Nuestro equipo";
    const subject = fill(clean(draft.subject).replace(/[\r\n]+/g, " "), values, placeholder).trim();
    const preheader = fill(clean(draft.preheader), values, placeholder).trim();

    const rows: string[] = [];
    const textParts: string[] = [];
    for (const block of draft.blocks) {
        if (block.type === "heading" && clean(block.text)) {
            rows.push(`<h2 style="margin:0 0 16px;${FONT}font-size:22px;line-height:1.3;color:#111827;">${boldHtml(clean(block.text), values, placeholder)}</h2>`);
            textParts.push(inlineText(clean(block.text), values, placeholder));
        } else if (block.type === "paragraph" && clean(block.text)) {
            rows.push(`<p style="margin:0 0 16px;${FONT}font-size:15px;line-height:1.6;color:#374151;">${inlineHtml(clean(block.text), values, placeholder, accent)}</p>`);
            textParts.push(inlineText(clean(block.text), values, placeholder));
        } else if (block.type === "button" && clean(block.text) && isSafeEmailLink(block.url)) {
            const label = escapeHtml(fill(clean(block.text), values, placeholder));
            rows.push(
                `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr>`
                + `<td style="border-radius:8px;background-color:${accent};">`
                + `<a href="${escapeHtml(clean(block.url))}" style="display:inline-block;padding:13px 24px;${FONT}font-size:15px;line-height:18px;font-weight:700;color:${onAccent};text-decoration:none;border-radius:8px;">${label}</a>`
                + `</td></tr></table>`,
            );
            textParts.push(`${fill(clean(block.text), values, placeholder)}: ${clean(block.url)}`);
        } else if (block.type === "image" && isSafeImageUrl(block.url)) {
            const alt = escapeHtml(fill(clean(block.alt), values, placeholder));
            const image = `<img src="${escapeHtml(clean(block.url))}" alt="${alt}" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:8px;">`;
            const linked = clean(block.link) && isSafeEmailLink(block.link)
                ? `<a href="${escapeHtml(clean(block.link))}" style="text-decoration:none;">${image}</a>`
                : image;
            rows.push(`<div style="margin:0 0 20px;">${linked}</div>`);
            if (clean(block.alt)) textParts.push(`[${fill(clean(block.alt), values, placeholder)}]`);
        } else if (block.type === "divider") {
            rows.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;"><tr><td style="border-top:1px solid #E5E7EB;font-size:0;line-height:0;">&nbsp;</td></tr></table>`);
            textParts.push("—");
        }
    }

    const reason = context.audienceSource === "import"
        ? `Recibes este correo porque aceptaste recibir información de ${business}.`
        : `Recibes este correo porque te comunicaste con ${business}.`;
    const footerText = clean(draft.design.footerText);
    const unsubscribe = clean(context.unsubscribeUrl);

    const header = isSafeImageUrl(draft.design.logoUrl)
        ? `<img src="${escapeHtml(clean(draft.design.logoUrl))}" alt="${escapeHtml(business)}" width="160" style="display:block;max-width:160px;height:auto;border:0;">`
        : `<p style="margin:0;${FONT}font-size:18px;line-height:1.3;font-weight:700;color:#111827;">${escapeHtml(business)}</p>`;

    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
        + `<meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>`
        + `<body style="margin:0;padding:0;background-color:#F4F4F5;">`
        + (preheader
            ? `<div style="display:none!important;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>`
            : "")
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;background-color:#F4F4F5;"><tr><td align="center" style="padding:24px 12px;">`
        + `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;">`
        + `<tr><td style="padding:24px 32px 8px;">${header}</td></tr>`
        + `<tr><td style="padding:16px 32px 12px;">${rows.join("")}</td></tr>`
        + `<tr><td style="padding:20px 32px 28px;border-top:1px solid #E5E7EB;">`
        + (footerText ? `<p style="margin:0 0 12px;${FONT}font-size:13px;line-height:1.55;color:#4B5563;">${plainHtml(footerText, values, placeholder)}</p>` : "")
        + `<p style="margin:0 0 6px;${FONT}font-size:12px;line-height:1.5;color:#6B7280;">${escapeHtml(reason)}</p>`
        + `<p style="margin:0;${FONT}font-size:12px;line-height:1.5;color:#6B7280;">Si no quieres recibir más correos de ${escapeHtml(business)}, `
        + `<a href="${escapeHtml(unsubscribe)}" style="color:#6B7280;text-decoration:underline;">date de baja aquí</a>.</p>`
        + `</td></tr></table></td></tr></table></body></html>`;

    const textBody = [
        business,
        ...textParts,
        footerText ? fill(footerText, values, placeholder) : "",
        reason,
        `Para no recibir más correos de ${business}: ${unsubscribe}`,
    ].filter(Boolean).join("\n\n");

    return { subject, preheader, html, text: textBody };
};
