// Phonetic respelling applied ONLY to the text sent to a TTS engine — never
// to what's shown on screen or saved as the real transcript/subtitles.
//
// Spanish neural voices (both OpenAI's and Microsoft Edge's) read "Leads" by
// Spanish letter-sound rules, which comes out wrong — the brand name and the
// business term both need the English pronunciation ("leedz"/"leed"). The
// fix real dubbing/voiceover work uses for this exact problem is a phonetic
// respelling in the target language's orthography: "Lids"/"Lid" read by a
// Spanish engine lands close enough to the real English sound. Confirmed by
// ear against a Spanish TTS engine (2026-09-04): correct.
//
// Order matters: the compound brand name is handled before the generic
// word-boundary rule for standalone "lead(s)", or "SimpliaLeads" would first
// get its "Leads" tail respelled in isolation and then not match the
// compound pattern at all.

const SIMPLIALEADS_PATTERN = /simplia\s*leads/gi;

/** Preserves the matched word's case pattern (all caps / capitalized / lowercase) on its replacement. */
const applyMatchedCase = (matched, replacement) => {
    if (matched === matched.toUpperCase()) return replacement.toUpperCase();
    if (matched[0] === matched[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
    return replacement;
};

export const applyTtsPronunciationFixes = (text) => {
    let result = String(text ?? "");
    result = result.replace(SIMPLIALEADS_PATTERN, () => "Simplia Lids");
    result = result.replace(/\bleads\b/gi, (matched) => applyMatchedCase(matched, "lids"));
    result = result.replace(/\blead\b/gi, (matched) => applyMatchedCase(matched, "lid"));
    return result;
};
