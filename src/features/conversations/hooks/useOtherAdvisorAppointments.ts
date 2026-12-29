import { useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import {
    searchOtherAdvisorAppointments,
    type OtherAdvisorAppointment,
} from "@/infrastructure/supabase/LeadWorkflowClient";

/** Cuánto hay que escribir antes de buscar: lo mismo que exige el servidor (`search_human_appointments`). */
export const OTHER_APPOINTMENTS_MIN_QUERY = 3;
const DEBOUNCE_MS = 400;

/**
 * «Consultar citas agendadas de otro asesor»: busca mientras se escribe (con una pausa), nunca antes de tener lo
 * mínimo. Sin texto no hay lista: el asesor tiene que saber qué busca.
 */
export const useOtherAdvisorAppointments = (query: string, enabled: boolean) => {
    const { organizationId } = useAuth();
    const [results, setResults] = useState<OtherAdvisorAppointment[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const trimmed = query.trim();
    const searchable = enabled && trimmed.length >= OTHER_APPOINTMENTS_MIN_QUERY;

    useEffect(() => {
        setError(null);
        if (!organizationId || !searchable) {
            setResults([]);
            setLoading(false);
            return;
        }
        let cancelled = false;
        setLoading(true);
        const timer = window.setTimeout(() => {
            searchOtherAdvisorAppointments(organizationId, trimmed)
                .then((found) => { if (!cancelled) setResults(found); })
                .catch((searchError) => {
                    console.error("[useOtherAdvisorAppointments] No se pudo buscar:", searchError);
                    if (!cancelled) { setResults([]); setError("No se pudo buscar. Intenta de nuevo."); }
                })
                .finally(() => { if (!cancelled) setLoading(false); });
        }, DEBOUNCE_MS);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [organizationId, searchable, trimmed]);

    return { results, loading, error, searchable };
};
