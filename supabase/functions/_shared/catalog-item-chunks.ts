// Hand-written catalog fichas into the RAG (2026-10-14).
//
// The schema always allowed `bre.catalog_chunks.source_kind = 'catalog_item'`
// and `bre_search_catalog` already joins `catalog_items`, but nothing ever wrote
// those chunks: only uploaded documents were indexed, so the description typed
// in Productos never reached the assistant (Prodeseg Test: 6 fichas, 0 chunks).
// Items are saved delete-then-insert, so their chunks are cascade-deleted on
// every save and rebuilt here in full (≤ 60 items, one embeddings call).
// Pure apart from `fetch`, so it runs in Deno and, through jiti, in Node scripts.

import { formatCatalogPrice } from "./catalog-summary.ts";
import { encodeUtf8 } from "./encoding.ts";

export const CATALOG_ITEM_EMBEDDING_MODEL = "text-embedding-3-small";

export type CatalogItemRow = {
    id: string;
    name: string;
    kind?: string | null;
    category?: string | null;
    description?: string | null;
    price_amount?: number | string | null;
    price_amount_max?: number | string | null;
    price_currency?: string | null;
    price_note?: string | null;
    attributes?: unknown;
};

const toNumber = (value: unknown): number | null => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
};

/** Text indexed for one ficha: everything the business wrote, nothing invented. */
export const buildCatalogItemChunkContent = (item: CatalogItemRow): string => {
    const kind = item.kind === "servicio" ? "Servicio" : "Producto";
    const lines = [`${String(item.name || "").trim()} (${kind}${item.category ? `, ${String(item.category).trim()}` : ""})`];
    const price = formatCatalogPrice({
        name: item.name, kind: item.kind === "servicio" ? "servicio" : "producto",
        priceAmount: toNumber(item.price_amount), priceAmountMax: toNumber(item.price_amount_max),
        priceCurrency: item.price_currency ?? null, priceNote: item.price_note ?? null,
    });
    if (price) lines.push(`Precio: ${price}`);
    const description = String(item.description || "").trim();
    if (description) lines.push(`Descripción: ${description}`);
    if (item.attributes && typeof item.attributes === "object" && !Array.isArray(item.attributes)) {
        for (const [key, value] of Object.entries(item.attributes as Record<string, unknown>)) {
            if (value === null || value === undefined || String(value).trim() === "") continue;
            lines.push(`${key}: ${String(value).trim()}`);
        }
    }
    return lines.join("\n");
};

export const sha256Hex = async (text: string): Promise<string> => {
    const digest = await crypto.subtle.digest("SHA-256", encodeUtf8(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** One embeddings call for every ficha of the project. */
export const embedTexts = async (apiKey: string, texts: string[], model = CATALOG_ITEM_EMBEDDING_MODEL): Promise<number[][]> => {
    if (!texts.length) return [];
    const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ model, input: texts }),
    });
    if (!response.ok) throw new Error(`embeddings HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const payload = await response.json() as { data?: { index: number; embedding: number[] }[] };
    const vectors = (payload.data || []).sort((a, b) => a.index - b.index).map((row) => row.embedding);
    if (vectors.length !== texts.length) throw new Error("embeddings: respuesta incompleta");
    return vectors;
};

/** Rows ready to insert into bre.catalog_chunks (source_kind = 'catalog_item'). */
export const buildCatalogItemChunkRows = async (
    projectId: string, items: CatalogItemRow[], embeddings: number[][], model = CATALOG_ITEM_EMBEDDING_MODEL,
) => {
    const seen = new Set<string>();
    const rows = [];
    for (const [index, item] of items.entries()) {
        const content = buildCatalogItemChunkContent(item);
        const contentHash = await sha256Hex(`catalog_item:${content}`);
        if (seen.has(contentHash) || !embeddings[index]) continue;
        seen.add(contentHash);
        rows.push({
            project_id: projectId, catalog_item_id: item.id, source_kind: "catalog_item", chunk_index: 0,
            heading: String(item.name || "").trim() || null, content, content_hash: contentHash,
            char_count: content.length, embedding: `[${embeddings[index].join(",")}]`, embedding_model: model,
        });
    }
    return rows;
};
