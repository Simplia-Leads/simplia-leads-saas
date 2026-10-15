import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * The active sub-module of a step, kept in the URL (`&sub=`) so a reload
 * returns to it. It replaces the history entry on purpose: the browser's back
 * button moves between steps, not between the small tabs inside one step.
 * ProjectWizard clears `sub` whenever the step changes.
 */
export const SUB_STEP_PARAM = "sub";

export const useSubStep = <K extends string>(keys: readonly K[]) => {
    const [params, setParams] = useSearchParams();
    const raw = params.get(SUB_STEP_PARAM);
    const current: K = raw && (keys as readonly string[]).includes(raw) ? (raw as K) : keys[0];
    const go = useCallback((key: K) => {
        setParams((existing) => {
            const next = new URLSearchParams(existing);
            next.set(SUB_STEP_PARAM, key);
            return next;
        }, { replace: true });
    }, [setParams]);
    const index = keys.indexOf(current);
    return {
        current,
        index,
        go,
        next: index < keys.length - 1 ? keys[index + 1] : null,
        previous: index > 0 ? keys[index - 1] : null,
    };
};
