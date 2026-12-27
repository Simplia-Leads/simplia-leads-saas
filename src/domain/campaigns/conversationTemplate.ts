import { extractTemplateVariableKeys, renderTemplateText } from "./whatsappTemplate";
import { firstName } from "./campaignModel";

/**
 * «Enviar plantilla» desde la conversación (decisión del dueño, 2026-12-26): cuando la ventana de 24 h de WhatsApp
 * cerró, una plantilla aprobada es la única forma de escribirle al cliente. El servidor (`campaigns-api`,
 * `conversation-template.ts`) valida y envía; esto arma la vista previa y lo que se le pide a quien envía.
 */
export interface ConversationTemplate {
    id: string;
    name: string;
    language: string;
    category: string | null;
    headerText: string;
    bodyText: string;
    footerText: string;
    /** Las variables, en el orden en que aparecen. */
    keys: string[];
    /** Ejemplos que el negocio puso al crear la plantilla, por variable. */
    examples: Record<string, string>;
    /** Lo que cuesta este envío según el país del número y la categoría; null si no hay tarifa. */
    estimatedPriceUsd: number | null;
}

/** Variables que se llenan solas con el nombre del cliente. El resto lo escribe quien envía. */
const NAME_KEYS = new Set(["nombre", "name", "cliente", "first_name", "primer_nombre"]);

export const templateKeys = (headerText: string, bodyText: string): string[] =>
    [...new Set([...extractTemplateVariableKeys(headerText), ...extractTemplateVariableKeys(bodyText)])];

/** Valores iniciales: el primer nombre del cliente en las variables de nombre; lo demás vacío. */
export const prefillTemplateValues = (keys: string[], contactName: string): Record<string, string> => {
    const name = firstName(contactName);
    return Object.fromEntries(keys.map((key) => [key, NAME_KEYS.has(key.toLowerCase()) ? name : ""]));
};

export const missingTemplateValues = (keys: string[], values: Record<string, string>): string[] =>
    keys.filter((key) => !String(values[key] ?? "").trim());

/** Lo que verá el cliente; una variable vacía se ve como «[clave]». */
export const renderTemplatePreview = (
    template: Pick<ConversationTemplate, "headerText" | "bodyText" | "footerText">,
    values: Record<string, string>,
): string =>
    [
        template.headerText ? renderTemplateText(template.headerText, values) : "",
        renderTemplateText(template.bodyText, values),
        template.footerText,
    ].filter((part) => part.trim()).join("\n\n");

/**
 * Qué decirle a quien envía. Una solicitud repetida (doble clic, o volver a pulsar tras un error) nunca manda otra
 * plantilla ni reintenta sola: si la anterior falló sin confirmar, pudo haber llegado y reenviarla la cobraría dos
 * veces (revisión de Codex, PR #153). Solo un rechazo confirmado de Meta deja reintentar, y eso lo decide el hook
 * con otra solicitud.
 */
export interface TemplateSendNotice {
    tone: "success" | "info";
    text: string;
    /** false = la ventana queda abierta con el aviso, para que la persona revise antes de volver a enviar. */
    close: boolean;
}

export const describeTemplateSendOutcome = (result: {
    duplicate: boolean;
    previousStatus: string | null;
    costUsd: number | null;
}): TemplateSendNotice => {
    if (!result.duplicate) {
        const price = formatTemplatePrice(result.costUsd);
        return { tone: "success", close: true, text: price ? `Plantilla enviada. Costo de Meta: ${price}` : "Plantilla enviada." };
    }
    if (result.previousStatus === "sent") return { tone: "info", close: true, text: "Esa plantilla ya se había enviado." };
    if (result.previousStatus === "claimed") {
        return { tone: "info", close: true, text: "Esa plantilla se está enviando: en unos segundos aparece en la conversación." };
    }
    return {
        tone: "info",
        close: false,
        text: "No pudimos confirmar ese envío. Revisa la conversación: si no llegó, cierra esta ventana y vuelve a abrir «Enviar plantilla».",
    };
};

/** «US$ 0,0250 aprox.» o null si no hay tarifa para ese país. */
export const formatTemplatePrice = (priceUsd: number | null): string | null =>
    priceUsd === null || !Number.isFinite(priceUsd)
        ? null
        : `US$ ${priceUsd.toLocaleString("es-EC", { minimumFractionDigits: 4, maximumFractionDigits: 4 })} aprox.`;

export const TEMPLATE_CATEGORY_TEXT: Record<string, string> = {
    MARKETING: "Marketing",
    UTILITY: "Utilidad",
    AUTHENTICATION: "Autenticación",
};
