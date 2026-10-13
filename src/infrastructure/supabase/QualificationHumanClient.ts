import { supabase } from "@/lib/supabase";

type Eligibility = { eligible: boolean; reason?: string; requestId?: string };
type MarkResult = { recorded: boolean; alreadyRecorded?: boolean };

const invoke = async <T>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await supabase.functions.invoke("qualification-runtime-api", { body });
    if (error) throw new Error("No se pudo consultar la calificación humana.");
    if (!data || typeof data !== "object") throw new Error("Respuesta de calificación inválida.");
    return data as T;
};

export const qualificationHumanClient = {
    eligibility: (organizationId: string, conversationId: number) => invoke<Eligibility>({
        action: "human_eligibility", organizationId, conversationId,
    }),
    mark: (organizationId: string, conversationId: number, reason: string) => invoke<MarkResult>({
        action: "mark_human_sql", organizationId, conversationId, reason,
    }),
};
