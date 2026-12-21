import { formatCatalogAmount, type CatalogItem } from "@/domain/bre/catalog";

export type CatalogPreviewMessage = { from: "bot" | "client"; text: string };

const EXAMPLE_ITEMS: CatalogItem[] = [
    {
        name: "Seguro vehicular",
        kind: "servicio",
        description: "Protección para tu vehículo ante accidentes y robo, según las condiciones de la póliza.",
        priceAmount: 25,
        priceCurrency: "USD",
        priceNote: "desde",
    },
    {
        name: "Seguro de vida",
        kind: "servicio",
        description: "Cobertura para proteger económicamente a tu familia.",
        priceAmount: 18,
        priceCurrency: "USD",
        priceNote: "desde",
    },
];

const clean = (value: string | null | undefined): string => (value || "").trim().replace(/\s+/g, " ");

const previewPrice = (item: CatalogItem): string => {
    const note = clean(item.priceNote);
    const amount = typeof item.priceAmount === "number" && Number.isFinite(item.priceAmount) ? item.priceAmount : null;
    const maximum = typeof item.priceAmountMax === "number" && Number.isFinite(item.priceAmountMax) ? item.priceAmountMax : null;
    if (amount === null) return note;
    const currency = clean(item.priceCurrency).toUpperCase();
    const money = (value: number) => `${currency ? `${currency} ` : ""}${formatCatalogAmount(value)}`;
    const value = maximum === null ? money(amount) : `${money(amount)}–${money(maximum)}`;
    return note && /^(desde|a partir de)$/i.test(note) ? `${note} ${value}` : note ? `${value} · ${note}` : value;
};

/**
 * Builds the catalog preview only from the user's current cards. It never
 * calls a model and uses fictitious insurance data solely when the list is
 * empty, so the screen can explain itself before the first card is created.
 */
export const buildCatalogConversationPreview = (
    items: CatalogItem[],
): { messages: CatalogPreviewMessage[]; isExample: boolean } => {
    const activeItems = items.filter((item) => item.isActive !== false && clean(item.name));
    const isExample = activeItems.length === 0;
    const shownItems = isExample ? EXAMPLE_ITEMS : activeItems;
    const first = shownItems[0];
    const list = shownItems
        .map((item) => {
            const price = previewPrice(item);
            return `• ${clean(item.name)}${price ? ` — ${price}` : ""}`;
        })
        .join("\n");
    const description = clean(first.description);
    const price = previewPrice(first);
    const detail = [
        description || `Sí, ofrecemos ${clean(first.name)}.`,
        price ? `Precio: ${price}.` : "El precio está disponible por consulta.",
    ].join("\n");

    return {
        isExample,
        messages: [
            { from: "client", text: "Hola, ¿qué productos o servicios ofrecen?" },
            { from: "bot", text: `Tenemos estas opciones:\n${list}\n\n¿Cuál te interesa conocer?` },
            { from: "client", text: `¿Qué incluye ${clean(first.name)}?` },
            { from: "bot", text: detail },
        ],
    };
};
