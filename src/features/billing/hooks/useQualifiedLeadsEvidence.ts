import { useCallback, useEffect, useState } from "react";
import { qualifiedLeadsEvidenceClient } from "@/infrastructure/supabase/QualifiedLeadsEvidenceClient";
import type { SqlEvidenceRow } from "@/domain/billing/sqlEvidence";

export const useQualifiedLeadsEvidence = (
    organizationId: string | null,
    periodStart: string | null,
    periodEnd: string | null,
) => {
    const [rows, setRows] = useState<SqlEvidenceRow[]>([]);
    const [loading, setLoading] = useState(false);
    // Se vuelve a leer después de objetar: la fila pasa a «la estamos revisando» sin recargar la página.
    const [reloadToken, setReloadToken] = useState(0);
    const reload = useCallback(() => setReloadToken((value) => value + 1), []);

    useEffect(() => {
        if (!organizationId || !periodStart || !periodEnd) {
            setRows([]);
            return;
        }

        let cancelled = false;
        setLoading(true);
        qualifiedLeadsEvidenceClient
            .fetchForPeriod(organizationId, periodStart, periodEnd)
            .then((result) => {
                if (!cancelled) setRows(result);
            })
            .catch((error) => {
                console.error("[useQualifiedLeadsEvidence] No se pudo cargar el detalle:", error);
                if (!cancelled) setRows([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [organizationId, periodStart, periodEnd, reloadToken]);

    return { rows, loading, reload };
};
