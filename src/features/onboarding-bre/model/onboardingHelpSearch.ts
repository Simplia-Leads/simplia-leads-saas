/**
 * "¿Te ayudo?" search — local, deterministic, and free: no LLM call, no
 * embeddings (a query embedding would need a model call, or a ~20 MB local
 * model). Answers only come from the curated knowledge base; when nothing
 * matches well enough the panel says so and sends the person to `/ayuda`
 * instead of guessing or duplicating a support channel here.
 */
export type HelpEntry = {
    id: string;
    question: string;
    answer: string;
    /** Steps where this answer is most relevant (boosted while the user is there). */
    stages: string[];
    keywords: string[];
};

export type HelpMatch = { entry: HelpEntry; score: number };

const STOPWORDS = new Set([
    "a", "al", "algo", "como", "con", "cual", "cuales", "de", "del", "el", "en", "es", "esta", "este", "esto", "ha", "hay",
    "la", "las", "le", "lo", "los", "me", "mi", "mis", "no", "o", "para", "pero", "por", "puedo", "que", "se", "si", "sin",
    "su", "sus", "te", "tengo", "tu", "tus", "un", "una", "uno", "y", "ya", "yo", "debo", "hago", "pongo", "aqui", "esa", "ese",
]);

export const normalizeHelpText = (value: string): string =>
    value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ\s]/g, " ").replace(/\s+/g, " ").trim();

export const helpTokens = (value: string): string[] =>
    normalizeHelpText(value).split(" ").filter((token) => token.length > 1 && !STOPWORDS.has(token));

/** A token matches when equal, or when one is a prefix (≥4 chars) of the other: "agendar" ~ "agenda". */
const matches = (a: string, b: string) => a === b || (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a)));

export const MIN_HELP_SCORE = 3;

export const searchOnboardingHelp = (entries: HelpEntry[], query: string, stage?: string, limit = 3): HelpMatch[] => {
    const queryTokens = helpTokens(query);
    if (queryTokens.length === 0) return [];
    return entries
        .map((entry) => {
            const keywordTokens = entry.keywords.flatMap(helpTokens);
            const questionTokens = helpTokens(entry.question);
            const answerTokens = helpTokens(entry.answer);
            let score = 0;
            for (const token of queryTokens) {
                if (keywordTokens.some((candidate) => matches(token, candidate))) score += 3;
                else if (questionTokens.some((candidate) => matches(token, candidate))) score += 2;
                else if (answerTokens.some((candidate) => matches(token, candidate))) score += 0.5;
            }
            if (score > 0 && stage && entry.stages.includes(stage)) score *= 1.5;
            return { entry, score };
        })
        .filter((match) => match.score >= MIN_HELP_SCORE)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
};
