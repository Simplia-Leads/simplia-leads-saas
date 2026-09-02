// Variables de personalización de las plantillas de Marketing (Fase E).
//
// FUENTE ÚNICA. Antes la sustitución vivía como una función privada dentro de
// marketing-api/index.ts con cuatro `replaceAll` a mano, y la UI de plantillas
// ofrecía además un campo de texto libre "Variables disponibles" que NO leía
// nadie: se guardaba en `mkt_email_templates.variables` y la sustitución
// seguía siendo esos cuatro literales fijos. Es decir, escribir `nombre` ahí
// parecía configurar una variable y no configuraba nada — la misma clase de
// landmine que este repo ya documentó con `autoTagGroups` vs. los arrays
// activos y con las columnas `weekday_*` legacy: un campo que PARECE vivo
// porque tiene lectura y escritura completas, pero que nadie consume jamás.
//
// Ahora el catálogo es esta lista, el backend la refleja en
// supabase/functions/_shared/marketing/template-variables.ts (Deno no puede importar de src/)
// y tests/features/marketingTemplateVariablesParity.test.mjs falla si las dos
// se separan.
//
// REGLA QUE EL EDITOR TIENE QUE ENSEÑAR: la sustitución es un reemplazo
// LITERAL del token exacto, sensible a mayúsculas y SIN espacios interiores.
// `{{firstName}}` funciona; `{{ firstName }}`, `{{FirstName}}` y `{{nombre}}`
// se envían tal cual al cliente. Por eso existen `extractPlaceholders` y
// `findUnknownPlaceholders`: para avisarlo ANTES de enviar, no después.

/** Registro de contacto tal como sale de `public.mkt_contacts` (snake_case). */
export interface MarketingContactFields {
    email?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    company_name?: unknown;
}

export interface MarketingTemplateVariable {
    /** Nombre de la variable, tal cual se escribe dentro de las llaves. */
    key: string;
    /** Columna de `mkt_contacts` de la que sale el valor. */
    contactField: keyof MarketingContactFields;
    /** Etiqueta para la UI (español, es texto de producto). */
    label: string;
    /** Qué pasa si el contacto no tiene ese dato. */
    emptyBehaviour: string;
    /** Valor de ejemplo para la previsualización del editor. */
    sample: string;
}

export const MARKETING_TEMPLATE_VARIABLES: MarketingTemplateVariable[] = [
    {
        key: "firstName",
        contactField: "first_name",
        label: "Nombre",
        emptyBehaviour: "Se reemplaza por vacío: «Hola {{firstName}},» se envía como «Hola ,».",
        sample: "Ana",
    },
    {
        key: "lastName",
        contactField: "last_name",
        label: "Apellido",
        emptyBehaviour: "Se reemplaza por vacío.",
        sample: "Pérez",
    },
    {
        key: "companyName",
        contactField: "company_name",
        label: "Empresa",
        emptyBehaviour: "Se reemplaza por vacío.",
        sample: "Muebles Valencia",
    },
    {
        key: "email",
        contactField: "email",
        label: "Correo",
        emptyBehaviour: "Nunca está vacío: es obligatorio para que el contacto exista.",
        sample: "ana@muebles.com",
    },
];

/** El token literal que hay que escribir en el asunto o el cuerpo. */
export const variableToken = (key: string): string => `{{${key}}}`;

export const MARKETING_TEMPLATE_VARIABLE_KEYS: string[] = MARKETING_TEMPLATE_VARIABLES.map((variable) => variable.key);

const asText = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

/**
 * Sustituye cada token conocido por el dato del contacto. Reemplazo literal
 * y exacto — es deliberado: cualquier intento de ser "tolerante" (aceptar
 * espacios, ignorar mayúsculas) haría que dos plantillas visualmente
 * distintas produzcan el mismo correo, y que el aviso del editor deje de
 * corresponderse con lo que realmente se envía.
 */
export function interpolateMarketingTemplate(text: string, contact: MarketingContactFields): string {
    let output = asText(text);
    for (const variable of MARKETING_TEMPLATE_VARIABLES) {
        // `split`+`join` y no `replaceAll`: el frontend compila a ES2020
        // (`tsconfig.app.json`) y `replaceAll` es ES2021, asi que rompia
        // `npm run typecheck` y con el el gate entero. Reemplaza todas las
        // ocurrencias igual, y el token es literal (no una regex), asi que
        // no hay que escapar nada.
        output = output.split(variableToken(variable.key)).join(asText(contact[variable.contactField]));
    }
    return output;
}

/**
 * Devuelve el contenido crudo de cada `{{...}}` encontrado, sin repetidos y en
 * orden de aparición. No recorta espacios a propósito: `{{ firstName }}` tiene
 * que salir con sus espacios para poder señalarlo como error.
 */
export function extractPlaceholders(text: string): string[] {
    const matches = asText(text).match(/\{\{[^{}]*\}\}/g) ?? [];
    const seen: string[] = [];
    for (const match of matches) {
        const inner = match.slice(2, -2);
        if (!seen.includes(inner)) seen.push(inner);
    }
    return seen;
}

/**
 * Los `{{...}}` que NO se van a sustituir y por tanto viajarían literales al
 * cliente. Cubre los tres errores reales: nombre inexistente (`{{nombre}}`),
 * espacios interiores (`{{ firstName }}`) y mayúsculas distintas
 * (`{{FirstName}}`).
 */
export function findUnknownPlaceholders(text: string): string[] {
    return extractPlaceholders(text).filter((inner) => !MARKETING_TEMPLATE_VARIABLE_KEYS.includes(inner));
}

/**
 * Las variables válidas realmente usadas en asunto + cuerpo. Es lo que se
 * guarda en `mkt_email_templates.variables`, que pasa así de ser un campo
 * decorativo escrito a mano a una lista DERIVADA del contenido y por tanto
 * siempre cierta.
 */
export function detectUsedVariables(...texts: string[]): string[] {
    const joined = texts.map(asText).join("\n");
    return MARKETING_TEMPLATE_VARIABLE_KEYS.filter((key) => joined.includes(variableToken(key)));
}

/** Contacto de ejemplo para previsualizar una plantilla en el editor. */
export function sampleMarketingContact(): MarketingContactFields {
    const contact: MarketingContactFields = {};
    for (const variable of MARKETING_TEMPLATE_VARIABLES) {
        contact[variable.contactField] = variable.sample;
    }
    return contact;
}
