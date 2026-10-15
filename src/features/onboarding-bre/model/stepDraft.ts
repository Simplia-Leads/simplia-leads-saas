/**
 * Local drafts for onboarding steps: what the user typed but has not saved
 * yet survives moving to another step, a reload, or closing the tab.
 *
 * The server stays the only source of truth for saved data. A draft is kept
 * together with a fingerprint of the server value it started from; if the
 * saved value changed since (saved from another tab, or the step's own save
 * succeeded), the draft is discarded instead of silently overwriting newer
 * data with an older copy.
 *
 * There is deliberately no auto-save to the server: several step actions
 * have side effects (save_sources starts scraping, save_operational_objective
 * resets dependent steps), so writing to the server stays an explicit click.
 */
export const DRAFT_VERSION = 1;

export type StoredDraft<T> = { v: number; baseline: string; value: T; updatedAt: number };

export const draftStorageKey = (projectId: string, stage: string, slot = "main") =>
    `sl-onb-draft:${projectId}:${stage}:${slot}`;

export const draftKeyPrefix = (projectId: string, stage: string) => `sl-onb-draft:${projectId}:${stage}:`;

/** Stable JSON: object keys sorted, so equal values always serialize equally. */
export const stableStringify = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
        .join(",")}}`;
};

/** Small, fast string hash (djb2) — only used to compare two values locally. */
export const fingerprint = (value: unknown): string => {
    const text = stableStringify(value);
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
    return `${text.length}:${(hash >>> 0).toString(36)}`;
};

export const sameValue = (a: unknown, b: unknown) => stableStringify(a) === stableStringify(b);

export type DraftResolution<T> =
    | { kind: "none"; value: T }
    | { kind: "restored"; value: T }
    | { kind: "stale"; value: T };

/**
 * Decides what a step shows when it opens: the restored draft, or the saved
 * server value (no draft, an unreadable draft, or a draft that started from a
 * server value that has since changed).
 */
export const resolveDraft = <T>(stored: unknown, serverValue: T): DraftResolution<T> => {
    if (!stored || typeof stored !== "object") return { kind: "none", value: serverValue };
    const draft = stored as Partial<StoredDraft<T>>;
    if (draft.v !== DRAFT_VERSION || typeof draft.baseline !== "string" || !("value" in draft)) {
        return { kind: "none", value: serverValue };
    }
    if (draft.baseline !== fingerprint(serverValue)) return { kind: "stale", value: serverValue };
    if (sameValue(draft.value, serverValue)) return { kind: "none", value: serverValue };
    return { kind: "restored", value: draft.value as T };
};
