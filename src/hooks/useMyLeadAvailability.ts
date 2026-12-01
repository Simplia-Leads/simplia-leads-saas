import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import {
    cancelLeadUnavailabilityRequest,
    fetchMyAvailabilityStatus,
    requestLeadUnavailability,
    setMyLeadAvailableAgain,
    type MyAvailabilityStatus,
} from '@/infrastructure/supabase/LeadAvailabilityClient';

/**
 * ¿Estoy recibiendo leads? (asesor, desde Conversaciones).
 *
 * Desde el 2026-12-01 el asesor no se apaga solo: `requestOff` envía una solicitud a los administradores y sigue
 * disponible hasta que la aprueben (eligen a quién pasan sus «Leads por atender»). Prenderse (`turnOn`) sigue
 * siendo directo. `pendingRequest` / `lastDecision` dicen en qué quedó la última solicitud.
 *
 * Vive en `src/hooks/` y no en la feature porque es del usuario, no de una pantalla.
 */
export const useMyLeadAvailability = (enabled: boolean) => {
    const { organizationId, user } = useAuth();
    const userId = user?.id ?? null;
    const queryClient = useQueryClient();
    const queryKey = ['lead-availability', organizationId, userId];

    const query = useQuery({
        queryKey,
        queryFn: fetchMyAvailabilityStatus,
        enabled: enabled && Boolean(organizationId && userId),
        staleTime: 60 * 1000,
    });

    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey });
        // Ajustes → Equipo muestra la misma bandera.
        void queryClient.invalidateQueries({ queryKey: ['team'] });
    };

    const turnOn = useMutation({
        mutationFn: () => setMyLeadAvailableAgain(organizationId as string),
        onSuccess: refresh,
    });
    const requestOff = useMutation({
        mutationFn: (note: string) => requestLeadUnavailability(note),
        onSuccess: refresh,
    });
    const cancelRequest = useMutation({
        mutationFn: () => cancelLeadUnavailabilityRequest(),
        onSuccess: refresh,
    });

    const status: MyAvailabilityStatus | undefined = query.data;
    const failed = [turnOn, requestOff, cancelRequest].find((mutation) => mutation.error instanceof Error);

    return {
        available: status?.available ?? true,
        pendingRequest: status?.pendingRequest ?? null,
        lastDecision: status?.lastDecision ?? null,
        loading: query.isLoading,
        saving: turnOn.isPending || requestOff.isPending || cancelRequest.isPending,
        error: failed?.error instanceof Error ? failed.error.message : null,
        turnOn: () => turnOn.mutate(),
        requestOff: (note: string) => requestOff.mutateAsync(note),
        cancelRequest: () => cancelRequest.mutate(),
    };
};
