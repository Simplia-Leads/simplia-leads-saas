// Which OpenAI model the conversational bot uses (2026-11-04). It lives in data so changing it for
// every business is an UPDATE and reverting it another, with no redeploy of n8n or the functions:
//   billing_settings.bot_model = {"model": "<id>"}                 global
//   qualification_runtime_rollouts.bot_model                        one business, wins over global
// The bot's key is the business's own (openai_api_key_bot), so a model has to be cheap enough to
// be imposed on them. Comparison and decision: docs/qualification/COMPARATIVA_MODELOS_2026-11-04.md.
export const DEFAULT_BOT_MODEL = "gpt-4.1-mini";

const MODEL_ID = /^[a-z0-9][a-z0-9._-]{2,59}$/i;

const validModel = (value: unknown): string | null => {
    const candidate = typeof value === "string" ? value.trim() : "";
    return MODEL_ID.test(candidate) ? candidate : null;
};

export const resolveBotModel = (businessModel: unknown, globalSetting: unknown): string =>
    validModel(businessModel)
    ?? validModel((globalSetting as { model?: unknown } | null | undefined)?.model)
    ?? DEFAULT_BOT_MODEL;

// Reasoning models reject `temperature` and take an effort instead. Mirrored in n8n (BOT_BUILD_REQUEST).
// gpt-6 does not accept "minimal"; "none" got the same score as "low", faster and cheaper.
const REASONING_MODEL = /^(?:o\d|gpt-5|gpt-6)/i;

export const isReasoningModel = (model: string): boolean => REASONING_MODEL.test(model);

export const reasoningEffortFor = (model: string): "none" | "low" => (/^gpt-6/i.test(model) ? "none" : "low");

export const chatModelParams = (model: string, temperature: number): Record<string, unknown> =>
    isReasoningModel(model) ? { model, reasoning_effort: reasoningEffortFor(model) } : { model, temperature };
