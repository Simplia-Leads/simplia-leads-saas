import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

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

/** Sin projectId se usa el asistente del negocio de la sesión (app ya activa). */
export async function getBotCostEstimate(projectId?: string): Promise<BotCostEstimate | null> {
    const data = await invokeAuthenticatedFunction<{ estimate?: BotCostEstimate | null; error?: string }>(
        "onboarding-bre-api",
        { action: "estimate_bot_cost", ...(projectId ? { projectId } : {}) },
    );
    if (data?.error) throw new Error(data.error);
    return data?.estimate ?? null;
}
