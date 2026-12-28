import type { BotCostEstimate } from "@/domain/bre/botCostEstimate";
import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export type { BotCostEstimate };

/** Sin projectId se usa el asistente del negocio de la sesión (app ya activa). */
export async function getBotCostEstimate(projectId?: string): Promise<BotCostEstimate | null> {
    const data = await invokeAuthenticatedFunction<{ estimate?: BotCostEstimate | null; error?: string }>(
        "onboarding-bre-api",
        { action: "estimate_bot_cost", ...(projectId ? { projectId } : {}) },
    );
    if (data?.error) throw new Error(data.error);
    return data?.estimate ?? null;
}
