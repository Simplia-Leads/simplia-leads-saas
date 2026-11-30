import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { fetchMyLeadAvailability, setMyLeadAvailability } from '@/infrastructure/supabase/LeadAvailabilityClient';

/**
 * ¿Estoy recibiendo leads? El asesor se marca disponible o ausente desde Seguimiento; el reparto
 * (`assign_lead_to_advisor`) deja de darle leads nuevos mientras esté ausente.
 *
 * Vive en `src/hooks/` y no en la feature porque es del usuario, no de una pantalla: mañana puede ir también
 * en el menú de la cuenta sin importar de `features/followup`.
 */
export const useMyLeadAvailability = (enabled: boolean) => {
    const { organizationId, user } = useAuth();
    const userId = user?.id ?? null;
    const queryClient = useQueryClient();
    const queryKey = ['lead-availability', organizationId, userId];

    const query = useQuery({
        queryKey,
        queryFn: () => fetchMyLeadAvailability(organizationId as string, userId as string),
        enabled: enabled && Boolean(organizationId && userId),
        staleTime: 60 * 1000,
    });

    const mutation = useMutation({
        mutationFn: (available: boolean) => setMyLeadAvailability(organizationId as string, available),
        onSuccess: (available) => {
            queryClient.setQueryData(queryKey, available);
            // Ajustes → Equipo muestra la misma bandera.
            void queryClient.invalidateQueries({ queryKey: ['team'] });
        },
    });

    return {
        available: query.data ?? true,
        loading: query.isLoading,
        saving: mutation.isPending,
        error: mutation.error instanceof Error ? mutation.error.message : null,
        setAvailable: (available: boolean) => mutation.mutate(available),
    };
};
