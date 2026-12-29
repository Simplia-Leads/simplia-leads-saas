/**
 * Costo estimado de las respuestas del asistente, calculado en
 * onboarding-bre-api (`estimate_bot_cost`) con los precios de
 * billing_settings.bot_cost_estimate. La UI solo muestra el resultado.
 */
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
    /** Unidades de cada moneda por 1 USD (billing_settings.bot_cost_estimate.exchangeRates). */
    exchangeRates?: Record<string, number>;
};
