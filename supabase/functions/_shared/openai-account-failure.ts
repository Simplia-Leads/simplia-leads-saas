/**
 * La cuenta de OpenAI del negocio falló (2026-12-02). Copia exacta en src/domain/lead/openAiAccountFailure.ts y
 * supabase/functions/_shared/openai-account-failure.ts (openAiAccountFailureParity): la app elige el aviso urgente,
 * el servidor decide si Simplia recibe la alerta de n8n y qué dice el correo al negocio, y el guardado de la clave
 * interpreta el sondeo con la misma regla.
 *
 * Solo dos causas, y las dos las arregla el dueño de esa cuenta de OpenAI, no Simplia:
 *  - no_credit: sin saldo, o por encima del tope de gasto que puso.
 *  - invalid_key: la clave no existe, fue revocada o la cuenta está desactivada.
 * Los patrones son los textos literales de OpenAI. Nunca un código HTTP suelto: un 401 de Chatwoot no es la clave de
 * OpenAI, y confundirlos silenciaría una alerta que sí es de Simplia.
 */
export type OpenAiAccountFailure = "no_credit" | "invalid_key";

const NO_CREDIT = /insufficient_quota|exceeded your current quota|no credits remaining|add credits to continue|billing_hard_limit|billing hard limit/;
const INVALID_KEY = /incorrect api key|invalid_api_key|invalid api key|account_deactivated|associated with this api key has been deactivated/;

export const classifyOpenAiAccountFailure = (detail: string | null | undefined): OpenAiAccountFailure | null => {
    const text = String(detail ?? "").toLowerCase();
    if (NO_CREDIT.test(text)) return "no_credit";
    if (INVALID_KEY.test(text)) return "invalid_key";
    return null;
};

/**
 * Si la falla es de la cuenta de OpenAI DEL NEGOCIO. Solo entonces Simplia no recibe la alerta: con la clave de
 * Simplia (prueba gratuita, negocios de QA o sin registro de quién la puso) sí es nuestra, y avisa como siempre.
 * `fromOpenAi` lo pone n8n según el nodo que falló: la clasificación sola no basta.
 */
export const businessOwnedOpenAiFailure = (input: {
    fromOpenAi: boolean;
    detail: string | null | undefined;
    keySource: string | null | undefined;
}): OpenAiAccountFailure | null =>
    input.fromOpenAi && input.keySource === "customer" ? classifyOpenAiAccountFailure(input.detail) : null;

/** Cómo viaja la causa en `public.lead_team_notices.detail`, del registro del incidente al correo del negocio. */
export const accountFailureNoticeDetail = (failure: OpenAiAccountFailure): string => `openai_account:${failure}`;

export const accountFailureFromNoticeDetail = (detail: string | null | undefined): OpenAiAccountFailure | null => {
    const match = /^openai_account:(no_credit|invalid_key)$/.exec(String(detail ?? "").trim());
    return match ? (match[1] as OpenAiAccountFailure) : null;
};

/** Resultado de probar la clave al guardarla. `unverified`: OpenAI no respondió algo concluyente; se guarda igual. */
export type OpenAiKeyCheck = "ok" | OpenAiAccountFailure | "unverified";

export const interpretOpenAiKeyProbe = (status: number, body: unknown): OpenAiKeyCheck => {
    if (status >= 200 && status < 300) return "ok";
    const error = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
    const detail = error && typeof error === "object"
        ? ["code", "type", "message"].map((field) => String((error as Record<string, unknown>)[field] ?? "")).join(" ")
        : typeof body === "string" ? body : "";
    const failure = classifyOpenAiAccountFailure(detail);
    if (failure) return failure;
    // A esta llamada solo le contesta 401 la propia clave.
    if (status === 401) return "invalid_key";
    return "unverified";
};
