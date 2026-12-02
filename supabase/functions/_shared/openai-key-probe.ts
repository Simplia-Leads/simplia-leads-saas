import { interpretOpenAiKeyProbe, type OpenAiKeyCheck } from "./openai-account-failure.ts";

/**
 * Prueba la clave de OpenAI del negocio al guardarla (2026-12-02). Antes solo se miraba que empezara con «sk-», así
 * que una cuenta sin saldo se aceptaba y el problema aparecía recién cuando un cliente escribía.
 *
 * Por qué embeddings y no chat: listar modelos (`GET /v1/models`) no gasta, y por eso responde 200 aunque la cuenta no
 * tenga saldo. Hace falta una llamada facturable, y esta es la más barata (un token de text-embedding-3-small,
 * ~US$0,00000002, a la cuenta del propio negocio), no depende del modelo del asistente y es el mismo endpoint que usa
 * el asistente con esta clave para el catálogo. Si OpenAI no contesta algo concluyente, `unverified`: se guarda igual.
 */
export const probeOpenAiKey = async (apiKey: string, fetchImpl: typeof fetch = fetch): Promise<OpenAiKeyCheck> => {
    try {
        const response = await fetchImpl("https://api.openai.com/v1/embeddings", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model: "text-embedding-3-small", input: "ok" }),
            signal: AbortSignal.timeout(8000),
        });
        const body: unknown = await response.json().catch(() => null);
        return interpretOpenAiKeyProbe(response.status, body);
    } catch (_error) {
        return "unverified";
    }
};
