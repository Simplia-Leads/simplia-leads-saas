/**
 * Orden de las plantillas en Ajustes: primero las que los negocios cambian más (decisión del dueño, 2026-12-21),
 * después el resto y, al final y aparte, una por cada FAQ (aparece y desaparece con ella).
 */
export const PRIORITY_TEMPLATE_NAMES = [
    'PLANTILLA_LOPDP',
    'PLANTILLA_BIENVENIDA',
    'PLANTILLA_NO_APLICA',
    'PLANTILLA_NO_INTERES',
    'PLANTILLA_CLIENTE_TIENE_DUDAS',
    'PLANTILLA_LENGUAJE_OFENSIVO_CIERRE',
    'PLANTILLA_EQUIVOCACION_CHAT',
    'PLANTILLA_AGRADECIMIENTO_UTIL',
    'PLANTILLA_AGRADECIMIENTO_LIMITADO',
] as const;

export type OrderableTemplate = { name: string; group: 'universal' | 'objective' | 'faq' };

export type TemplateSections<T extends OrderableTemplate> = {
    priority: T[];
    others: T[];
    faqs: T[];
};

export const sectionTemplates = <T extends OrderableTemplate>(templates: ReadonlyArray<T>): TemplateSections<T> => {
    const faqs = templates.filter((template) => template.group === 'faq');
    const rest = templates.filter((template) => template.group !== 'faq');
    const priority = PRIORITY_TEMPLATE_NAMES
        .map((name) => rest.find((template) => template.name === name))
        .filter((template): template is T => Boolean(template));
    const taken = new Set(priority.map((template) => template.name));
    return { priority, others: rest.filter((template) => !taken.has(template.name)), faqs };
};
