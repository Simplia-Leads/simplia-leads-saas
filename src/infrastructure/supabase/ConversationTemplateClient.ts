import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import { templateKeys, type ConversationTemplate } from '@/domain/campaigns/conversationTemplate';

/**
 * «Enviar plantilla» desde la conversación (2026-12-26): `campaigns-api` → `list_conversation_templates` y
 * `send_conversation_template`. Las dos comprueban rol, prueba gratuita y que la conversación sea de WhatsApp.
 */
type Row = Record<string, unknown>;
const record = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

export interface ConversationTemplateOptions {
    templates: ConversationTemplate[];
    whatsappConnected: boolean;
    /** El cliente pidió no recibir campañas: el servidor no deja enviar. */
    suppressed: boolean;
    contactName: string;
}

export interface ConversationTemplateSendResult {
    duplicate: boolean;
    /** Solo si `duplicate`: `sent` ya salió, `claimed` se está enviando, `failed` no salió. */
    previousStatus: string | null;
    renderedText: string | null;
    costUsd: number | null;
}

const call = async (action: string, payload: Row): Promise<Row> => {
    const result = record(await invokeAuthenticatedFunction<Row>('campaigns-api', { action, ...payload }));
    if (result.ok !== true) throw new Error(text(result.error) || 'No se pudo completar la acción.');
    return result;
};

const mapTemplate = (raw: unknown): ConversationTemplate => {
    const row = record(raw);
    const headerText = text(row.headerText);
    const bodyText = text(row.bodyText);
    const examples: Record<string, string> = {};
    for (const variable of Array.isArray(row.variables) ? row.variables : []) {
        const entry = record(variable);
        if (text(entry.key)) examples[text(entry.key)] = text(entry.example);
    }
    const price = row.estimatedPriceUsd === null || row.estimatedPriceUsd === undefined ? null : Number(row.estimatedPriceUsd);
    return {
        id: text(row.id),
        name: text(row.name),
        language: text(row.language) || 'es',
        category: text(row.category) || null,
        headerText,
        bodyText,
        footerText: text(row.footerText),
        keys: templateKeys(headerText, bodyText),
        examples,
        estimatedPriceUsd: price !== null && Number.isFinite(price) ? price : null,
    };
};

export const fetchConversationTemplates = async (conversationId: number): Promise<ConversationTemplateOptions> => {
    const result = await call('list_conversation_templates', { conversationId });
    return {
        templates: (Array.isArray(result.templates) ? result.templates : []).map(mapTemplate).filter((template) => template.id),
        whatsappConnected: result.whatsappConnected === true,
        suppressed: result.suppressed === true,
        contactName: text(result.contactName),
    };
};

export const sendConversationTemplate = async (input: {
    conversationId: number;
    templateId: string;
    values: Record<string, string>;
    requestId: string;
}): Promise<ConversationTemplateSendResult> => {
    const result = await call('send_conversation_template', input);
    const cost = result.costUsd === null || result.costUsd === undefined ? null : Number(result.costUsd);
    return {
        duplicate: result.duplicate === true,
        previousStatus: text(result.previousStatus) || null,
        renderedText: text(result.renderedText) || null,
        costUsd: cost !== null && Number.isFinite(cost) ? cost : null,
    };
};
