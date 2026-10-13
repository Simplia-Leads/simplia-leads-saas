import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/useAuth";
import { qualificationHumanClient } from "@/infrastructure/supabase/QualificationHumanClient";

export const useHumanQualification = (conversationId: number | null, open: boolean) => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();
    const queryKey = ["human-qualification", organizationId, conversationId] as const;
    const eligibility = useQuery({
        queryKey,
        enabled: open && Boolean(organizationId && conversationId),
        queryFn: () => qualificationHumanClient.eligibility(organizationId!, conversationId!),
        staleTime: 30_000,
    });
    const mutation = useMutation({
        mutationFn: (reason: string) => {
            if (!organizationId || !conversationId) throw new Error("No se pudo identificar el lead.");
            return qualificationHumanClient.mark(organizationId, conversationId, reason);
        },
        onSettled: () => { void queryClient.invalidateQueries({ queryKey }); },
    });
    return {
        available: eligibility.data?.eligible === true,
        checking: eligibility.isLoading,
        marking: mutation.isPending,
        mark: mutation.mutateAsync,
    };
};
