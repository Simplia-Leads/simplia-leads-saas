/**
 * ESPEJO EXACTO de src/domain/bre/catalog.ts.
 *
 * Existe porque Deno no puede importar de `src/`. Cualquier cambio va en LOS DOS
 * archivos; la paridad de comportamiento la comprueba tests/features/catalogParity.test.mjs.
 *
 * La documentación completa del módulo está en el original.
 */

/**
 * Catálogo de productos y servicios de un negocio: tipos, validación y el
 * ÍNDICE corto que se inserta en el prompt del bot.
 *
 * Reparto deliberado entre prompt y RAG:
 * - En el PROMPT va solo un índice (nombre, categoría y precio en una línea),
 *   con tope duro de tokens, para que el bot siempre sepa QUÉ vende y pueda
 *   decir "eso no lo ofrecemos" sin depender de una búsqueda.
 * - En el RAG va el detalle (descripciones, fichas, condiciones, documentos),
 *   que llega por `CATALOGO_RELEVANTE` solo cuando la consulta lo pide.
 *
 * El índice se construye de forma DETERMINISTA, sin IA. No es una preferencia
 * de estilo: `computeChangedBlocks` (onboarding-bre-api) decide qué bloques
 * cambiaron comparando su contenido, así que un resumen generado por un modelo
 * reportaría "el catálogo cambió" en cada guardado de Ajustes y envenenaría
 * todos los diffs de publicación.
 *
 * Espejo en supabase/functions/_shared/catalog-summary.ts (Deno no puede
 * importar de src/). La paridad la cubre tests/features/catalogParity.test.mjs.
 */

export type CatalogItemKind = "producto" | "servicio";

export interface CatalogItem {
    id?: string;
    name: string;
    kind: CatalogItemKind;
    category?: string | null;
    description?: string | null;
    priceAmount?: number | null;
    priceAmountMax?: number | null;
    priceCurrency?: string | null;
    priceNote?: string | null;
    displayOrder?: number;
    isActive?: boolean;
}

export interface CatalogDocumentStats {
    documentCount: number;
    chunkCount: number;
}

export interface CatalogLimits {
    maxFileBytes: number;
    maxFiles: number;
    maxTotalBytes: number;
    maxCatalogItems: number;
    maxChunksPerProject: number;
    allowedExtensions: string[];
}

export interface CatalogSummaryBlock {
    content: string;
    metadata: {
        itemCount: number;
        shownCount: number;
        truncated: boolean;
        estimatedTokens: number;
        documentCount: number;
        chunkCount: number;
    };
}

/** Tope del índice en el prompt. Ver la nota de arriba sobre el reparto. */
export const CATALOG_SUMMARY_TOKEN_CAP = 800;

/** Longitudes máximas por línea: un nombre kilométrico no puede comerse el presupuesto. */
export const CATALOG_NAME_MAX_CHARS = 80;
export const CATALOG_PRICE_NOTE_MAX_CHARS = 40;

export const CATALOG_DEFAULT_LIMITS: CatalogLimits = {
    maxFileBytes: 20 * 1024 * 1024,
    maxFiles: 20,
    maxTotalBytes: 50 * 1024 * 1024,
    maxCatalogItems: 60,
    maxChunksPerProject: 6000,
    allowedExtensions: ["pdf", "docx", "xlsx", "csv", "txt", "md"],
};

/**
 * Aproximación de tokens por caracteres. No hace falta un tokenizador real: el
 * tope existe para que el bloque no crezca sin control, y quedarse corto es
 * inofensivo. Un tokenizador de verdad ataría este cálculo a un modelo concreto.
 */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

const truncate = (value: string, max: number): string => {
    const clean = value.trim().replace(/\s+/g, " ");
    return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
};

/**
 * Formato de número fijo (miles con ".", decimales con ","), NO `toLocaleString`:
 * el resultado entra en un bloque cuyo contenido se compara byte a byte, y
 * `toLocaleString` depende del ICU del runtime — el mismo catálogo daría
 * bloques distintos en el navegador y en Deno.
 */
export const formatCatalogAmount = (amount: number): string => {
    const rounded = Math.round(amount * 100) / 100;
    const hasDecimals = Math.abs(rounded % 1) > 0.0001;
    const [whole, decimals] = rounded.toFixed(hasDecimals ? 2 : 0).split(".");
    const withThousands = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return decimals ? `${withThousands},${decimals}` : withThousands;
};

/** "desde USD 50", "USD 1.000 a USD 20.000", "sin costo", o cadena vacía. */
export const formatCatalogPrice = (item: CatalogItem): string => {
    const currency = (item.priceCurrency || "").trim().toUpperCase();
    const note = item.priceNote ? truncate(item.priceNote, CATALOG_PRICE_NOTE_MAX_CHARS) : "";
    const amount = typeof item.priceAmount === "number" && Number.isFinite(item.priceAmount) ? item.priceAmount : null;
    const amountMax = typeof item.priceAmountMax === "number" && Number.isFinite(item.priceAmountMax)
        ? item.priceAmountMax
        : null;

    if (amount === null) return note;

    const money = (value: number) => (currency ? `${currency} ${formatCatalogAmount(value)}` : formatCatalogAmount(value));
    const rendered = amountMax !== null ? `${money(amount)} a ${money(amountMax)}` : money(amount);
    return note ? `${note} ${rendered}` : rendered;
};

export const formatCatalogItemLine = (item: CatalogItem): string => {
    const name = truncate(item.name, CATALOG_NAME_MAX_CHARS);
    const price = formatCatalogPrice(item);
    return price ? `- ${name} — ${price}` : `- ${name}`;
};

/** Orden estable: display_order y, a igualdad, el nombre. */
const sortItems = (items: CatalogItem[]): CatalogItem[] =>
    [...items].sort((a, b) => {
        const orderA = a.displayOrder ?? 0;
        const orderB = b.displayOrder ?? 0;
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name, "es");
    });

const HEADER = [
    "CATÁLOGO DE PRODUCTOS Y SERVICIOS",
    "",
    "Este es el índice COMPLETO de lo que vende el negocio: si el usuario pregunta por algo que no está en esta lista, el negocio no lo ofrece.",
    "Usa este catálogo para responder la consulta concreta del usuario. Si pregunta qué venden u ofrecen, muestra la lista completa con el nombre y el precio de cada uno (sin descripciones) y luego invítale a preguntar por cualquiera; no interrumpas una pregunta filtro pendiente para hacer una presentación no solicitada.",
    "Los detalles (descripción, requisitos, condiciones, plazos) NO están aquí: llegan en la FICHA DEL PRODUCTO o en el bloque CATALOGO_RELEVANTE cuando la consulta del usuario los necesita.",
    "Si CATALOGO_RELEVANTE viene vacío y el usuario pide un detalle que no está confirmado en este índice, dilo con claridad y ofrece agendar. Nunca inventes precio, plazo ni condición.",
].join("\n");

/**
 * Construye el índice del catálogo, o `null` si el negocio no cargó nada — en
 * ese caso el bloque desaparece del prompt en vez de ocupar tokens diciendo que
 * no hay catálogo.
 */
export const buildCatalogSummaryBlock = (
    items: CatalogItem[],
    documents: CatalogDocumentStats = { documentCount: 0, chunkCount: 0 },
): CatalogSummaryBlock | null => {
    const active = sortItems(items.filter((item) => item.isActive !== false && item.name?.trim()));
    if (!active.length && documents.documentCount <= 0) return null;

    const productos = active.filter((item) => item.kind === "producto");
    const servicios = active.filter((item) => item.kind === "servicio");

    // La cabecera cuenta contra el presupuesto: si no, el tope sería mentira.
    let used = estimateTokens(HEADER);
    let shownCount = 0;
    let truncated = false;
    const sections: string[] = [];

    for (const [title, group] of [["PRODUCTOS", productos], ["SERVICIOS", servicios]] as const) {
        if (!group.length || truncated) continue;
        const lines: string[] = [];
        const titleCost = estimateTokens(`\n\n${title}\n`);
        if (used + titleCost > CATALOG_SUMMARY_TOKEN_CAP) {
            truncated = true;
            break;
        }
        used += titleCost;

        for (const item of group) {
            const line = formatCatalogItemLine(item);
            const cost = estimateTokens(`${line}\n`);
            if (used + cost > CATALOG_SUMMARY_TOKEN_CAP) {
                truncated = true;
                break;
            }
            used += cost;
            lines.push(line);
            shownCount += 1;
        }

        if (lines.length) sections.push(`${title}\n${lines.join("\n")}`);
    }

    const parts = [HEADER];
    if (sections.length) parts.push(sections.join("\n\n"));

    if (truncated) {
        const remaining = active.length - shownCount;
        if (remaining > 0) {
            parts.push(`… y ${remaining} más. Los detalles llegan en CATALOGO_RELEVANTE.`);
        }
    }

    // Solo los conteos: los nombres de archivo gastan presupuesto y no le dicen
    // nada al modelo que no le diga ya el índice.
    if (documents.documentCount > 0) {
        const archivos = documents.documentCount === 1 ? "1 archivo" : `${documents.documentCount} archivos`;
        const fragmentos = documents.chunkCount === 1 ? "1 fragmento" : `${documents.chunkCount} fragmentos`;
        parts.push(`Documentos indexados: ${archivos}, ${fragmentos}.`);
    }

    const content = parts.join("\n\n");
    return {
        content,
        metadata: {
            itemCount: active.length,
            shownCount,
            truncated,
            estimatedTokens: estimateTokens(content),
            documentCount: documents.documentCount,
            chunkCount: documents.chunkCount,
        },
    };
};

/** Validación de las fichas que escribe el negocio. Devuelve mensajes en español. */
export const validateCatalogItems = (
    items: CatalogItem[],
    limits: CatalogLimits = CATALOG_DEFAULT_LIMITS,
): string[] => {
    const errors: string[] = [];

    if (items.length > limits.maxCatalogItems) {
        errors.push(`Puedes registrar hasta ${limits.maxCatalogItems} productos o servicios (tienes ${items.length}).`);
    }

    const seen = new Set<string>();
    items.forEach((item, index) => {
        const position = index + 1;
        const name = (item.name || "").trim();

        if (name.length < 2 || name.length > 120) {
            errors.push(`Producto ${position}: el nombre debe tener entre 2 y 120 caracteres.`);
        }

        const key = `${item.kind}::${name.toLowerCase()}`;
        if (name && seen.has(key)) {
            errors.push(`Producto ${position}: "${name}" está repetido.`);
        }
        seen.add(key);

        if (item.kind !== "producto" && item.kind !== "servicio") {
            errors.push(`Producto ${position}: indica si es un producto o un servicio.`);
        }

        if ((item.description || "").length > 2000) {
            errors.push(`Producto ${position}: la descripción no puede pasar de 2000 caracteres.`);
        }

        const amount = item.priceAmount;
        const amountMax = item.priceAmountMax;

        if (typeof amount === "number" && (!Number.isFinite(amount) || amount < 0)) {
            errors.push(`Producto ${position}: el precio no puede ser negativo.`);
        }
        if (typeof amountMax === "number" && typeof amount !== "number") {
            errors.push(`Producto ${position}: para un rango de precio hace falta el valor mínimo.`);
        }
        if (typeof amountMax === "number" && typeof amount === "number" && amountMax < amount) {
            errors.push(`Producto ${position}: el precio máximo no puede ser menor que el mínimo.`);
        }
        if (typeof amount === "number" && !(item.priceCurrency || "").trim()) {
            errors.push(`Producto ${position}: elige la moneda del precio.`);
        }
    });

    return errors;
};
