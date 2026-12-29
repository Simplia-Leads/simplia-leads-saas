import { useCallback, useEffect, useState } from "react";
import type { FollowupEligibilityView } from "@/application/lead-workflow/ports";
import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";

type State = { loading: boolean; error: string | null; eligibility: (FollowupEligibilityView & { inHistory: boolean }) | null };

/**
 * ¿Se puede inscribir este lead en el seguimiento automático y por qué? Lo explica el servidor
 * (`followup_eligibility` de lead-workflow-api); aquí solo se pide y se guarda. `label` es la etiqueta con la que se
 * va a resolver cuando el lead todavía no está en el Historial. Con `enabled = false` no pide nada.
 */
export const useFollowupEligibility = (conversationId: string | null, label: string | null, enabled: boolean) => {
    const [state, setState] = useState<State>({ loading: false, error: null, eligibility: null });
    const [version, setVersion] = useState(0);

    useEffect(() => {
        if (!enabled || !conversationId) {
            setState({ loading: false, error: null, eligibility: null });
            return;
        }
        let cancelled = false;
        setState((previous) => ({ ...previous, loading: true, error: null }));
        leadWorkflowClient.getFollowupEligibility(conversationId, label ?? undefined)
            .then((eligibility) => { if (!cancelled) setState({ loading: false, error: null, eligibility }); })
            .catch((error) => {
                if (cancelled) return;
                console.error("[useFollowupEligibility]", error);
                setState({ loading: false, error: error instanceof Error ? error.message : "No se pudo leer el seguimiento automático.", eligibility: null });
            });
        return () => { cancelled = true; };
    }, [conversationId, label, enabled, version]);

    const refresh = useCallback(() => setVersion((current) => current + 1), []);
    return { ...state, refresh };
};
