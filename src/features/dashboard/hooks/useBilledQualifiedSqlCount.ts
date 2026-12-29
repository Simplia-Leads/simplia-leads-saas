import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { qualifiedSqlCountClient } from "@/infrastructure/supabase/QualifiedSqlCountClient";

/** Fin del día local, exclusivo: el rango del dashboard es inclusivo y el del cobro no. */
const endOfDayIso = (date: Date) => {
    const next = new Date(date);
    next.setHours(23, 59, 59, 999);
    return new Date(next.getTime() + 1).toISOString();
};

/**
 * SQL calificados que se COBRAN en el período elegido (SQL v3, SL-LEGAL-002), para la tarjeta «Leads calificados» de
 * Estrategia. No se calcula desde las etiquetas del embudo: tiene que ser el mismo número que la factura, así que sale
 * de `billing_qualified_leads`, la misma tabla que cuenta el cierre del período.
 *
 * `count === null` significa «no se pudo leer» (sin negocio resuelto, sin período o sin permiso): la tarjeta debe
 * caer a su valor anterior en vez de pintar un cero falso.
 */
export const useBilledQualifiedSqlCount = (startDate: Date | null, endDate: Date | null) => {
    const { organizationId } = useAuth();
    const from = startDate ? startDate.toISOString() : null;
    const to = endDate ? endOfDayIso(endDate) : null;

    const { data, isLoading } = useQuery({
        queryKey: ["billing", "qualified-sql-count", organizationId, from, to],
        queryFn: () => qualifiedSqlCountClient.countBilledInRange(organizationId as string, from as string, to as string),
        enabled: Boolean(organizationId && from && to),
        // Una consulta por carga y por período: el cobro se mide cada 15 minutos, no vale la pena pedirlo más seguido.
        staleTime: 5 * 60 * 1000,
    });

    return { count: data ?? null, loading: isLoading };
};
