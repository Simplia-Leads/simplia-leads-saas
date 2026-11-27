import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import type { ResponseMetricsRow } from "@/domain/followup/responseMetrics";
import { followupResponseClient } from "@/infrastructure/supabase/FollowupResponseClient";

/**
 * Los tiempos de respuesta de Seguimiento, en general y por asesor.
 *
 * Solo lo puede leer quien ve todo el negocio (la función comprueba el rol), así que `enabled` evita
 * pedirlo —y mostrar un error— a quien no corresponde.
 *
 * Si falla, Seguimiento tiene que seguir siendo usable: se registra y se devuelve lista vacía, el
 * mismo criterio que `useLeadsToAttend`.
 */
export const useFollowupResponseMetrics = (
    enabled: boolean,
    from: Date | null,
    to: Date | null,
    queueLabels: string[],
) => {
    const { organizationId } = useAuth();
    const [rows, setRows] = useState<ResponseMetricsRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Las fechas y las etiquetas llegan como objetos nuevos en cada render; sin serializarlas, el
    // efecto se repetiría indefinidamente.
    const fromKey = from ? from.toISOString() : "";
    const toKey = to ? to.toISOString() : "";
    const labelsKey = queueLabels.join("|");

    const load = useCallback(async () => {
        if (!enabled || !organizationId) {
            setRows([]);
            setError(null);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            setRows(await followupResponseClient.fetchResponseMetrics(
                organizationId,
                fromKey ? new Date(fromKey) : null,
                toKey ? new Date(toKey) : null,
                labelsKey ? labelsKey.split("|") : [],
            ));
        } catch (cause) {
            console.error("[useFollowupResponseMetrics] No se pudieron cargar los tiempos:", cause);
            setRows([]);
            setError("No se pudieron cargar los tiempos de respuesta.");
        } finally {
            setLoading(false);
        }
    }, [enabled, organizationId, fromKey, toKey, labelsKey]);

    useEffect(() => {
        void load();
    }, [load]);

    return { rows, loading, error, reload: load };
};
