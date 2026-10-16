import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import type { WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import {
    DRAFT_VERSION,
    draftKeyPrefix,
    draftStorageKey,
    fingerprint,
    resolveDraft,
    sameValue,
} from "@/features/onboarding-bre/model/stepDraft";

// Browser storage can be missing or throw (private mode, blocked site data):
// a draft is a convenience, so every access fails soft.
const read = (key: string): unknown => {
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};
const write = (key: string, value: unknown) => {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Quota or blocked storage: the step still works, it just cannot keep a draft.
    }
};
const remove = (key: string) => {
    try {
        window.localStorage.removeItem(key);
    } catch {
        // Ignored for the same reason.
    }
};

/** Whether a step has unsaved local edits (used by the step list to flag it). */
export const hasStoredDraft = (projectId: string, stage: WizardStage): boolean => {
    try {
        const prefix = draftKeyPrefix(projectId, stage);
        for (let index = 0; index < window.localStorage.length; index += 1) {
            if (window.localStorage.key(index)?.startsWith(prefix)) return true;
        }
    } catch {
        return false;
    }
    return false;
};

/**
 * useState for an onboarding step's form value that survives leaving the step
 * (or reloading) until the user saves. Call `markSaved()` in the save's
 * onSuccess. See model/stepDraft.ts for the rules.
 */
export const useStepDraft = <T,>(projectId: string, stage: WizardStage, serverValue: T, slot = "main") => {
    const key = draftStorageKey(projectId, stage, slot);
    const savedRef = useRef<T>(serverValue);
    const baselineRef = useRef<string>(fingerprint(serverValue));
    const pendingWriteRef = useRef<{ key: string; value: unknown } | null>(null);
    const [state, setState] = useState<{ value: T; restored: boolean; discardedStale: boolean }>(() => {
        const resolution = resolveDraft(read(key), serverValue);
        if (resolution.kind === "stale") remove(key);
        return { value: resolution.value, restored: resolution.kind === "restored", discardedStale: resolution.kind === "stale" };
    });

    // Persist non-secret form drafts after a short quiet period. The cleanup
    // below also flushes the latest value when the person closes or leaves the
    // step before those 300 ms elapse.
    useEffect(() => () => {
        const pending = pendingWriteRef.current;
        if (pending) write(pending.key, pending.value);
    }, []);

    useEffect(() => {
        if (sameValue(state.value, savedRef.current)) {
            pendingWriteRef.current = null;
            remove(key);
            return;
        }
        const payload = { v: DRAFT_VERSION, baseline: baselineRef.current, value: state.value, updatedAt: Date.now() };
        pendingWriteRef.current = { key, value: payload };
        const timer = window.setTimeout(() => {
            write(key, payload);
            if (pendingWriteRef.current?.value === payload) pendingWriteRef.current = null;
        }, 300);
        return () => window.clearTimeout(timer);
    }, [key, state.value]);

    const setValue = useCallback((next: SetStateAction<T>) => {
        setState((current) => ({
            ...current,
            value: typeof next === "function" ? (next as (previous: T) => T)(current.value) : next,
        }));
    }, []);

    /** The value was just saved to the server: it becomes the new baseline. */
    const markSaved = useCallback((saved?: T) => {
        setState((current) => {
            const value = saved === undefined ? current.value : saved;
            savedRef.current = value;
            baselineRef.current = fingerprint(value);
            pendingWriteRef.current = null;
            remove(key);
            return { value, restored: false, discardedStale: false };
        });
    }, [key]);

    /** Throws away the local draft and goes back to what is saved. */
    const discardDraft = useCallback(() => {
        pendingWriteRef.current = null;
        remove(key);
        setState({ value: savedRef.current, restored: false, discardedStale: false });
    }, [key]);

    return {
        value: state.value,
        setValue,
        markSaved,
        discardDraft,
        dirty: !sameValue(state.value, savedRef.current),
        restored: state.restored,
        discardedStale: state.discardedStale,
    };
};
