/**
 * Costo estimado del asistente conversacional (2026-10-26).
 *
 * El negocio paga a OpenAI cada mensaje de su bot (clave `openai_api_key_bot`).
 * Este módulo estima, sin llamar a ningún modelo:
 * - el costo de UN mensaje: todo el prompt del negocio se envía en cada turno
 *   (la mayor parte desde la caché de OpenAI), más la memoria de la
 *   conversación, el contexto del catálogo cuando aplica y la respuesta;
 * - el costo por lead hasta agendar: (flujo más corto + flujo más largo) / 2 ×
 *   un margen (1,5 por defecto) × costo por mensaje.
 *
 * Precios y supuestos son PARAMETRIZABLES: `billing_settings.bot_cost_estimate`
 * (jsonb) sobrescribe cualquier valor de DEFAULT_BOT_COST_PRICING. Si se cambia
 * el modelo del bot en n8n, basta con actualizar esa fila: la fórmula no cambia.
 * Al cliente solo se le muestran los resultados, nunca la fórmula.
 * Pruebas: tests/features/botCostEstimate.test.mjs.
 */
import type { QualifyingTree } from "./qualifying-tree.ts";

export type BotCostPricing = {
    model: string;
    inputUsdPerMillion: number;
    cachedInputUsdPerMillion: number;
    outputUsdPerMillion: number;
    /** Fracción del prompt fijo que OpenAI sirve desde caché después del primer turno. */
    cacheHitRatio: number;
    charsPerToken: number;
    /** Tokens promedio de la respuesta del asistente. */
    outputTokensPerMessage: number;
    /** Tokens promedio de memoria de la conversación enviados con cada turno. */
    historyTokensPerMessage: number;
    /** Tokens del contexto del catálogo (RAG) cuando el negocio tiene catálogo. */
    catalogContextTokensPerMessage: number;
    /** Margen sobre el promedio de mensajes (repreguntas, dudas, correcciones). */
    leadMultiplier: number;
    /** Unidades de cada moneda por 1 USD, para mostrar el costo en la moneda que elija el negocio. */
    exchangeRates: Record<string, number>;
};

/** Tasas aproximadas por defecto; se actualizan en billing_settings.bot_cost_estimate.exchangeRates. */
export const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
    USD: 1, EUR: 0.92, MXN: 18.5, COP: 4000, PEN: 3.75, CLP: 950, ARS: 1000, GTQ: 7.7, DOP: 60, BOB: 6.9,
};

export const DEFAULT_BOT_COST_PRICING: BotCostPricing = {
    model: "gpt-4.1-mini",
    inputUsdPerMillion: 0.4,
    cachedInputUsdPerMillion: 0.1,
    outputUsdPerMillion: 1.6,
    cacheHitRatio: 0.9,
    charsPerToken: 4,
    outputTokensPerMessage: 180,
    historyTokensPerMessage: 700,
    catalogContextTokensPerMessage: 500,
    leadMultiplier: 1.5,
    exchangeRates: DEFAULT_EXCHANGE_RATES,
};

/** Solo números finitos y no negativos sobrescriben los valores por defecto. */
export const resolveBotCostPricing = (raw: unknown): BotCostPricing => {
    const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const pricing = { ...DEFAULT_BOT_COST_PRICING };
    for (const key of Object.keys(DEFAULT_BOT_COST_PRICING) as Array<keyof BotCostPricing>) {
        const value = source[key];
        if (key === "exchangeRates") {
            const rates: Record<string, number> = { ...DEFAULT_EXCHANGE_RATES };
            if (value && typeof value === "object") {
                for (const [code, rate] of Object.entries(value as Record<string, unknown>)) {
                    if (/^[A-Z]{3}$/.test(code) && typeof rate === "number" && Number.isFinite(rate) && rate > 0) rates[code] = rate;
                }
            }
            rates.USD = 1;
            pricing.exchangeRates = rates;
        } else if (key === "model") {
            if (typeof value === "string" && value.trim()) pricing.model = value.trim();
        } else if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
            (pricing as unknown as Record<string, number | string>)[key] = value;
        }
    }
    pricing.cacheHitRatio = Math.min(1, pricing.cacheHitRatio);
    pricing.charsPerToken = Math.max(1, pricing.charsPerToken);
    return pricing;
};

/**
 * Preguntas filtro en el camino más corto y en el más largo desde P1 hasta una
 * salida que lleva a la agenda. Sin árbol activo (o sin salida a la agenda): 0 y 0.
 */
export const qualifyingPathLengths = (tree: QualifyingTree | null | undefined): { shortest: number; longest: number } => {
    if (!tree?.config?.enabled) return { shortest: 0, longest: 0 };
    const byKey = new Map(tree.questions.map((question) => [question.nodeKey, question]));
    const root = tree.questions.find((question) => question.isRoot);
    if (!root) return { shortest: 0, longest: 0 };
    const lengths: number[] = [];
    const walk = (key: string, depth: number, seen: Set<string>) => {
        const question = byKey.get(key);
        if (!question || seen.has(key) || lengths.length > 500) return;
        const nextSeen = new Set(seen).add(key);
        const exits: Array<{ outcome: string | null | undefined; next: string | null | undefined }> = question.answerKind === "free_text"
            ? [{ outcome: question.nextQuestionKey ? "continue" : question.completionOutcome, next: question.nextQuestionKey }]
            : question.options.map((option) => ({ outcome: option.outcome, next: option.nextQuestionKey }));
        if (!question.isRequired && question.fallbackOutcome) {
            exits.push({ outcome: question.fallbackOutcome, next: question.fallbackQuestionKey });
        }
        for (const exit of exits) {
            if (exit.outcome === "continue" && exit.next) walk(exit.next, depth + 1, nextSeen);
            else if (exit.outcome === "qualify") lengths.push(depth);
        }
    };
    walk(root.nodeKey, 1, new Set());
    if (!lengths.length) return { shortest: 0, longest: 0 };
    return { shortest: Math.min(...lengths), longest: Math.max(...lengths) };
};

export type BotCostInput = {
    /** Largo (caracteres) del prompt compilado más reciente del negocio. */
    promptChars: number;
    hasCatalog: boolean;
    catalogItems: number;
    tree: QualifyingTree | null | undefined;
};

export type BotCostEstimate = {
    model: string;
    costPerMessageUsd: number;
    costPerLeadUsd: number;
    shortestMessages: number;
    longestMessages: number;
    promptTokens: number;
    qualifyingQuestions: { shortest: number; longest: number };
    hasCatalog: boolean;
    recommendations: string[];
    exchangeRates: Record<string, number>;
};

/**
 * Mensajes del asistente desde el primer mensaje del cliente hasta «su cita /
 * reunión quedó agendada»: bienvenida, preguntas filtro, el pedido de datos (un
 * solo mensaje), la propuesta de horario, el resumen «¿Confirmo?» y la
 * confirmación. El más largo suma una duda sobre el catálogo y volver a pedir
 * un dato obligatorio que faltó.
 */
const flowMessages = (questions: number, extra: number) => 5 + questions + extra;

export const estimateBotCost = (input: BotCostInput, pricing: BotCostPricing = DEFAULT_BOT_COST_PRICING): BotCostEstimate => {
    const promptTokens = Math.round(Math.max(0, input.promptChars) / pricing.charsPerToken);
    const catalogTokens = input.hasCatalog ? pricing.catalogContextTokensPerMessage : 0;
    const cachedTokens = promptTokens * pricing.cacheHitRatio;
    const freshTokens = promptTokens - cachedTokens + pricing.historyTokensPerMessage + catalogTokens;
    const costPerMessageUsd = (cachedTokens * pricing.cachedInputUsdPerMillion
        + freshTokens * pricing.inputUsdPerMillion
        + pricing.outputTokensPerMessage * pricing.outputUsdPerMillion) / 1_000_000;
    const qualifyingQuestions = qualifyingPathLengths(input.tree);
    const shortestMessages = flowMessages(qualifyingQuestions.shortest, 0);
    const longestMessages = flowMessages(qualifyingQuestions.longest, (input.hasCatalog ? 1 : 0) + 1);
    const costPerLeadUsd = ((shortestMessages + longestMessages) / 2) * pricing.leadMultiplier * costPerMessageUsd;

    const recommendations: string[] = [];
    if (promptTokens > 15_000) {
        recommendations.push("Tu asistente lee toda su configuración en cada mensaje: acortar preguntas frecuentes, plantillas o textos largos baja el costo de cada mensaje.");
    }
    if (input.hasCatalog && input.catalogItems > 30) {
        recommendations.push("Tienes muchos productos: deja solo los que vendes de verdad y descripciones breves; cada consulta de catálogo agrega contexto al mensaje.");
    }
    if (qualifyingQuestions.longest >= 4) {
        recommendations.push("Tu ruta más larga tiene varias preguntas filtro: quitar las que no cambian la decisión acorta la conversación y baja el costo por lead.");
    }
    if (!recommendations.length) {
        recommendations.push("Tu configuración ya es liviana. Si agregas productos o preguntas filtro, el costo sube un poco porque la conversación se alarga.");
    }
    return {
        model: pricing.model,
        costPerMessageUsd,
        costPerLeadUsd,
        shortestMessages,
        longestMessages,
        promptTokens,
        qualifyingQuestions,
        hasCatalog: input.hasCatalog,
        recommendations,
        exchangeRates: pricing.exchangeRates,
    };
};
