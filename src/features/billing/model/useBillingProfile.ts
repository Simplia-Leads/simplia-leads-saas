import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { billingProfileClient } from '@/infrastructure/supabase/BillingProfileClient';
import type { BillingProfileUpdate } from '@/features/billing/domain/types';

const profileKey = (organizationId: string) => ['billing-profile', organizationId] as const;

export const useBillingProfile = (organizationId: string | null) => {
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: profileKey(organizationId ?? ''),
        queryFn: () => billingProfileClient.get(organizationId as string),
        enabled: Boolean(organizationId),
    });
    const updateMutation = useMutation({
        mutationFn: (input: BillingProfileUpdate) => billingProfileClient.update(organizationId as string, input),
        onSuccess: (profile) => queryClient.setQueryData(profileKey(profile.organizationId), profile),
    });
    return { query, updateMutation };
};

