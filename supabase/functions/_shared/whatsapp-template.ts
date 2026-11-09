// Copia exacta de src/domain/campaigns/whatsappTemplate.ts (paridad: tests/features/campaignsParity.test.mjs).
/**
 * Plantillas de WhatsApp (mensajes de plantilla de Meta) para campañas fuera de
 * la ventana de 24 h.
 *
 * Copia exacta en `supabase/functions/_shared/whatsapp-template.ts` (paridad:
 * `tests/features/campaignsParity.test.mjs`). El editor valida y pinta
 * la vista previa con esta lógica; el servidor vuelve a validar y arma con ella
 * lo que se manda a la Graph API.
 *
 * Variables con nombre (`parameter_format: NAMED`): el negocio escribe
 * `{{nombre_cliente}}` en vez de `{{1}}`, y cada variable lleva un ejemplo,
 * que Meta exige para revisar la plantilla. Las plantillas creadas fuera de
 * SimpliaLeads con variables numeradas (`{{1}}`) se leen igual: la clave es
 * «1» y el formato queda POSITIONAL.
 */

export type WhatsappTemplateCategory = "MARKETING" | "UTILITY" | "AUTHENTICATION";
export type WhatsappTemplateStatus =
    | "PENDING"
    | "APPROVED"
    | "REJECTED"
    | "PAUSED"
    | "DISABLED"
    | "IN_APPEAL"
    | "PENDING_DELETION"
    | "DELETED"
    | "LIMIT_EXCEEDED";
export type WhatsappParameterFormat = "NAMED" | "POSITIONAL";

export interface WhatsappTemplateButton {
    type: "QUICK_REPLY" | "URL";
    text: string;
    url?: string;
}

export interface WhatsappTemplateVariable {
    key: string;
    example: string;
}

export interface WhatsappTemplateDraft {
    name: string;
    language: string;
    category: WhatsappTemplateCategory;
    headerText: string;
    bodyText: string;
    footerText: string;
    buttons: WhatsappTemplateButton[];
    variables: WhatsappTemplateVariable[];
}

export interface WhatsappTemplateIssue {
    field: "name" | "language" | "category" | "header" | "body" | "footer" | "buttons" | "variables";
    message: string;
}

export const TEMPLATE_LIMITS = {
    nameMax: 512,
    headerMax: 60,
    bodyMax: 1024,
    footerMax: 60,
    buttonsMax: 3,
    buttonTextMax: 25,
    exampleMax: 200,
} as const;

export const TEMPLATE_LANGUAGES: Array<{ code: string; label: string }> = [
    { code: "es", label: "Español" },
    { code: "es_MX", label: "Español (México)" },
    { code: "es_AR", label: "Español (Argentina)" },
    { code: "es_ES", label: "Español (España)" },
    { code: "en", label: "Inglés" },
    { code: "en_US", label: "Inglés (EE. UU.)" },
    { code: "pt_BR", label: "Portugués (Brasil)" },
];

export const TEMPLATE_CATEGORY_LABELS: Record<WhatsappTemplateCategory, string> = {
    MARKETING: "Marketing",
    UTILITY: "Utilidad",
    AUTHENTICATION: "Autenticación",
};

export const TEMPLATE_CATEGORY_HELP: Record<"MARKETING" | "UTILITY", string> = {
    MARKETING: "Promociones, ofertas, novedades o invitaciones a volver a escribir. Es la más cara y Meta la limita más.",
    UTILITY: "Avisos sobre algo que el cliente ya pidió: una cita, un pedido, un pago. Si Meta ve publicidad, la cambia a Marketing.",
};

export const TEMPLATE_STATUS_LABELS: Record<WhatsappTemplateStatus, string> = {
    PENDING: "En revisión",
    APPROVED: "Aprobada",
    REJECTED: "Rechazada",
    PAUSED: "Pausada por Meta",
    DISABLED: "Desactivada por Meta",
    IN_APPEAL: "En apelación",
    PENDING_DELETION: "Eliminándose",
    DELETED: "Eliminada",
    LIMIT_EXCEEDED: "Límite excedido",
};

/** Motivos de rechazo que devuelve Meta (`rejected_reason`). */
export const TEMPLATE_REJECTION_LABELS: Record<string, string> = {
    ABUSIVE_CONTENT: "Meta lo consideró contenido abusivo.",
    INCORRECT_CATEGORY: "La categoría no corresponde al contenido.",
    INVALID_FORMAT: "El formato no es válido (variables, longitud o caracteres).",
    SCAM: "Meta lo consideró un posible fraude.",
    TAG_CONTENT_MISMATCH: "El contenido no coincide con la categoría elegida.",
    PROMOTIONAL: "Tiene contenido promocional en una categoría que no lo permite.",
    NONE: "Meta no indicó el motivo.",
};

const VARIABLE_PATTERN = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;
const ANY_BRACES_PATTERN = /\{\{([^}]*)\}\}/g;

const clean = (value: unknown) => String(value ?? "").trim();

/** Claves de variable en orden de aparición, sin repetir. */
export const extractTemplateVariableKeys = (text: string): string[] => {
    const keys: string[] = [];
    for (const match of String(text ?? "").matchAll(VARIABLE_PATTERN)) {
        if (!keys.includes(match[1])) keys.push(match[1]);
    }
    return keys;
};

export const resolveParameterFormat = (draft: Pick<WhatsappTemplateDraft, "headerText" | "bodyText">): WhatsappParameterFormat => {
    const keys = [...extractTemplateVariableKeys(draft.headerText), ...extractTemplateVariableKeys(draft.bodyText)];
    return keys.length > 0 && keys.every((key) => /^\d+$/.test(key)) ? "POSITIONAL" : "NAMED";
};

/** Convierte «Recordatorio de cita» en «recordatorio_de_cita», el formato que Meta acepta como nombre. */
export const slugifyTemplateName = (value: string): string =>
    String(value ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, TEMPLATE_LIMITS.nameMax);

/** Convierte una etiqueta libre («Nombre del cliente») en clave de variable («nombre_del_cliente»). */
export const slugifyVariableKey = (value: string): string => slugifyTemplateName(value).slice(0, 40);

export const validateTemplateDraft = (draft: WhatsappTemplateDraft): WhatsappTemplateIssue[] => {
    const issues: WhatsappTemplateIssue[] = [];
    const name = clean(draft.name);
    const body = String(draft.bodyText ?? "");
    const header = String(draft.headerText ?? "");
    const footer = String(draft.footerText ?? "");

    if (!name) issues.push({ field: "name", message: "Ponle un nombre a la plantilla." });
    else if (!/^[a-z0-9_]+$/.test(name)) {
        issues.push({ field: "name", message: "El nombre solo admite minúsculas, números y guiones bajos (por ejemplo recordatorio_cita)." });
    } else if (name.length > TEMPLATE_LIMITS.nameMax) {
        issues.push({ field: "name", message: `El nombre no puede pasar de ${TEMPLATE_LIMITS.nameMax} caracteres.` });
    }

    if (!TEMPLATE_LANGUAGES.some((language) => language.code === draft.language)) {
        issues.push({ field: "language", message: "Elige un idioma de la lista." });
    }
    if (draft.category !== "MARKETING" && draft.category !== "UTILITY") {
        issues.push({ field: "category", message: "Elige Marketing o Utilidad." });
    }

    if (!clean(body)) issues.push({ field: "body", message: "El cuerpo del mensaje es obligatorio." });
    if (body.length > TEMPLATE_LIMITS.bodyMax) {
        issues.push({ field: "body", message: `El cuerpo no puede pasar de ${TEMPLATE_LIMITS.bodyMax} caracteres.` });
    }
    for (const match of body.matchAll(ANY_BRACES_PATTERN)) {
        if (!/^\s*[a-z0-9_]+\s*$/.test(match[1])) {
            issues.push({ field: "body", message: `La variable «{{${match[1]}}}» no es válida: usa minúsculas, números y guiones bajos.` });
        }
    }
    const trimmedBody = body.trim();
    if (/^\{\{[^}]*\}\}/.test(trimmedBody)) {
        issues.push({ field: "body", message: "El mensaje no puede empezar con una variable: escribe algo antes (por ejemplo «Hola {{nombre}}»)." });
    }
    if (/\{\{[^}]*\}\}[.!?¡¿\s]*$/.test(trimmedBody)) {
        issues.push({ field: "body", message: "El mensaje no puede terminar con una variable: agrega texto después." });
    }
    if (/\}\}\s*\{\{/.test(body)) {
        issues.push({ field: "body", message: "Dos variables no pueden ir seguidas: sepáralas con texto." });
    }

    if (header.length > TEMPLATE_LIMITS.headerMax) {
        issues.push({ field: "header", message: `El encabezado no puede pasar de ${TEMPLATE_LIMITS.headerMax} caracteres.` });
    }
    if (extractTemplateVariableKeys(header).length > 1) {
        issues.push({ field: "header", message: "El encabezado admite como máximo una variable." });
    }
    if (/\n/.test(header)) issues.push({ field: "header", message: "El encabezado debe ir en una sola línea." });

    if (footer.length > TEMPLATE_LIMITS.footerMax) {
        issues.push({ field: "footer", message: `El pie no puede pasar de ${TEMPLATE_LIMITS.footerMax} caracteres.` });
    }
    if (/\{\{/.test(footer)) issues.push({ field: "footer", message: "El pie no admite variables." });

    const buttons = Array.isArray(draft.buttons) ? draft.buttons : [];
    if (buttons.length > TEMPLATE_LIMITS.buttonsMax) {
        issues.push({ field: "buttons", message: `Máximo ${TEMPLATE_LIMITS.buttonsMax} botones.` });
    }
    buttons.forEach((button, index) => {
        const text = clean(button.text);
        if (!text) issues.push({ field: "buttons", message: `El botón ${index + 1} necesita un texto.` });
        if (text.length > TEMPLATE_LIMITS.buttonTextMax) {
            issues.push({ field: "buttons", message: `El texto del botón ${index + 1} no puede pasar de ${TEMPLATE_LIMITS.buttonTextMax} caracteres.` });
        }
        if (button.type === "URL" && !/^https:\/\/[^\s{}]+$/.test(clean(button.url))) {
            issues.push({ field: "buttons", message: `El botón ${index + 1} necesita un enlace que empiece con https:// (sin variables).` });
        }
    });

    const keys = [...extractTemplateVariableKeys(header), ...extractTemplateVariableKeys(body)];
    const variables = Array.isArray(draft.variables) ? draft.variables : [];
    for (const key of keys) {
        const example = clean(variables.find((variable) => variable.key === key)?.example);
        if (!example) {
            issues.push({ field: "variables", message: `Escribe un ejemplo para {{${key}}}: Meta lo usa para revisar la plantilla.` });
        } else if (example.length > TEMPLATE_LIMITS.exampleMax) {
            issues.push({ field: "variables", message: `El ejemplo de {{${key}}} es demasiado largo.` });
        } else if (/[{}]/.test(example)) {
            issues.push({ field: "variables", message: `El ejemplo de {{${key}}} no puede llevar llaves.` });
        }
    }
    const positional = keys.filter((key) => /^\d+$/.test(key));
    if (positional.length > 0 && positional.length !== keys.length) {
        issues.push({ field: "variables", message: "No mezcles variables numeradas ({{1}}) con variables con nombre." });
    }

    return issues;
};

/** Reemplaza cada variable por su valor; las que faltan quedan como «[clave]» para que se note. */
export const renderTemplateText = (text: string, values: Record<string, string>): string =>
    String(text ?? "").replace(VARIABLE_PATTERN, (_match, key: string) => {
        const value = clean(values[key]);
        return value || `[${key}]`;
    });

export const exampleValues = (variables: WhatsappTemplateVariable[]): Record<string, string> =>
    Object.fromEntries((variables || []).map((variable) => [variable.key, clean(variable.example)]));

type MetaNamedExample = { param_name: string; example: string };

/** Cuerpo de `POST /{waba_id}/message_templates` (o `components` para editar). */
export const buildMetaTemplateDefinition = (draft: WhatsappTemplateDraft) => {
    const format = resolveParameterFormat(draft);
    const examples = exampleValues(draft.variables);
    const components: Array<Record<string, unknown>> = [];

    const header = clean(draft.headerText);
    if (header) {
        const keys = extractTemplateVariableKeys(header);
        const component: Record<string, unknown> = { type: "HEADER", format: "TEXT", text: header };
        if (keys.length > 0) {
            component.example = format === "NAMED"
                ? { header_text_named_params: keys.map((key): MetaNamedExample => ({ param_name: key, example: examples[key] })) }
                : { header_text: keys.map((key) => examples[key]) };
        }
        components.push(component);
    }

    const body = String(draft.bodyText ?? "").trim();
    const bodyKeys = extractTemplateVariableKeys(body);
    const bodyComponent: Record<string, unknown> = { type: "BODY", text: body };
    if (bodyKeys.length > 0) {
        bodyComponent.example = format === "NAMED"
            ? { body_text_named_params: bodyKeys.map((key): MetaNamedExample => ({ param_name: key, example: examples[key] })) }
            : { body_text: [bodyKeys.map((key) => examples[key])] };
    }
    components.push(bodyComponent);

    const footer = clean(draft.footerText);
    if (footer) components.push({ type: "FOOTER", text: footer });

    const buttons = (draft.buttons || []).filter((button) => clean(button.text));
    if (buttons.length > 0) {
        components.push({
            type: "BUTTONS",
            buttons: buttons.map((button) =>
                button.type === "URL"
                    ? { type: "URL", text: clean(button.text), url: clean(button.url) }
                    : { type: "QUICK_REPLY", text: clean(button.text) }
            ),
        });
    }

    return {
        name: clean(draft.name),
        language: draft.language,
        category: draft.category,
        parameter_format: format,
        components,
    };
};

/** `components` de `POST /{phone_number_id}/messages` con `type: template`. */
export const buildTemplateSendComponents = (
    draft: Pick<WhatsappTemplateDraft, "headerText" | "bodyText">,
    values: Record<string, string>,
) => {
    const format = resolveParameterFormat(draft);
    const toParameter = (key: string) => {
        const text = clean(values[key]) || "-";
        return format === "NAMED" ? { type: "text", parameter_name: key, text } : { type: "text", text };
    };
    const components: Array<Record<string, unknown>> = [];
    const headerKeys = extractTemplateVariableKeys(draft.headerText);
    if (headerKeys.length > 0) components.push({ type: "header", parameters: headerKeys.map(toParameter) });
    const bodyKeys = extractTemplateVariableKeys(draft.bodyText);
    if (bodyKeys.length > 0) components.push({ type: "body", parameters: bodyKeys.map(toParameter) });
    return components;
};

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** Lee una plantilla tal como la devuelve `GET /{waba_id}/message_templates`. */
export const parseMetaTemplate = (raw: unknown): WhatsappTemplateDraft => {
    const template = asRecord(raw);
    const components = Array.isArray(template.components) ? template.components.map(asRecord) : [];
    const byType = (type: string) => components.find((component) => clean(component.type).toUpperCase() === type);
    const header = byType("HEADER");
    const body = byType("BODY");
    const footer = byType("FOOTER");
    const buttonsComponent = byType("BUTTONS");

    const headerText = header && clean(header.format).toUpperCase() === "TEXT" ? String(header.text ?? "") : "";
    const bodyText = String(body?.text ?? "");
    const examples: Record<string, string> = {};
    const collectNamed = (list: unknown) => {
        if (!Array.isArray(list)) return;
        for (const entry of list.map(asRecord)) examples[clean(entry.param_name)] = clean(entry.example);
    };
    const collectPositional = (text: string, list: unknown) => {
        const flat: unknown[] = Array.isArray(list) ? (Array.isArray(list[0]) ? list[0] : list) : [];
        extractTemplateVariableKeys(text).forEach((key, index) => {
            if (examples[key] === undefined && flat[index] !== undefined) examples[key] = clean(flat[index]);
        });
    };
    const headerExample = asRecord(header?.example);
    const bodyExample = asRecord(body?.example);
    collectNamed(headerExample.header_text_named_params);
    collectNamed(bodyExample.body_text_named_params);
    collectPositional(headerText, headerExample.header_text);
    collectPositional(bodyText, bodyExample.body_text);

    const rawButtons = buttonsComponent && Array.isArray(buttonsComponent.buttons) ? buttonsComponent.buttons : [];
    const buttons = rawButtons
        .map(asRecord)
        .filter((button) => ["QUICK_REPLY", "URL"].includes(clean(button.type).toUpperCase()))
        .map((button): WhatsappTemplateButton =>
            clean(button.type).toUpperCase() === "URL"
                ? { type: "URL", text: clean(button.text), url: clean(button.url) }
                : { type: "QUICK_REPLY", text: clean(button.text) }
        );

    const keys = [...extractTemplateVariableKeys(headerText), ...extractTemplateVariableKeys(bodyText)];
    const category = clean(template.category).toUpperCase();
    return {
        name: clean(template.name),
        language: clean(template.language) || "es",
        category: (category === "UTILITY" || category === "AUTHENTICATION" ? category : "MARKETING") as WhatsappTemplateCategory,
        headerText,
        bodyText,
        footerText: String(footer?.text ?? ""),
        buttons,
        variables: keys.map((key) => ({ key, example: examples[key] ?? "" })),
    };
};

export const normalizeTemplateStatus = (value: unknown): WhatsappTemplateStatus => {
    const status = clean(value).toUpperCase();
    return (Object.prototype.hasOwnProperty.call(TEMPLATE_STATUS_LABELS, status) ? status : "PENDING") as WhatsappTemplateStatus;
};

export const isTemplateSendable = (status: WhatsappTemplateStatus) => status === "APPROVED";
