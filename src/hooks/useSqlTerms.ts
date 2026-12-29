import { useQuery } from "@tanstack/react-query";
import { getSqlTerms } from "@/infrastructure/supabase/SqlTermsClient";

/** SL-LEGAL-002 vigente. El mismo dato para el onboarding y para Configuración del asistente. */
export const useSqlTerms = () => useQuery({
    queryKey: ["bre", "sql-terms"],
    queryFn: getSqlTerms,
    staleTime: 5 * 60 * 1000,
});
