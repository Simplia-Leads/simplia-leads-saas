import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { metaCapiClient } from "@/infrastructure/supabase/MetaCapiClient";
import type {
    SaveMetaCapiConfigParams,
    SaveMetaCredentialParams,
    TestMetaCapiEventParams,
} from "@/domain/meta/metaCapiConfig";

export const META_CAPI_CONFIG_QUERY_KEY = ["meta-capi-config"];

export const useMetaCapiConfig = (enabled: boolean) => {
    const queryClient = useQueryClient();

    const configQuery = useQuery({
        queryKey: META_CAPI_CONFIG_QUERY_KEY,
        enabled,
        staleTime: 60 * 1000,
        queryFn: () => metaCapiClient.fetchConfig(),
    });

    const saveConfigMutation = useMutation({
        mutationFn: (params: SaveMetaCapiConfigParams) =>
            metaCapiClient.saveConfig(params),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: META_CAPI_CONFIG_QUERY_KEY });
        },
    });

    const testEventMutation = useMutation({
        mutationFn: (params: TestMetaCapiEventParams) =>
            metaCapiClient.testEvent(params),
    });

    const revokeTokenMutation = useMutation({
        mutationFn: () => metaCapiClient.revokeToken(),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: META_CAPI_CONFIG_QUERY_KEY });
        },
    });

    // La credencial es compartida con Meta Ads Insights: al guardarla hay que refrescar también la
    // configuración de esa tarjeta, o seguiría mostrando el token anterior.
    const invalidateBoth = () => {
        queryClient.invalidateQueries({ queryKey: META_CAPI_CONFIG_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ["meta-ads-campaign-config"] });
    };

    const saveCredentialMutation = useMutation({
        mutationFn: (params: SaveMetaCredentialParams) => metaCapiClient.saveCredential(params),
        onSuccess: invalidateBoth,
    });

    const verifyCredentialMutation = useMutation({
        mutationFn: () => metaCapiClient.verifyCredential(),
    });

    const verifyAssignmentMutation = useMutation({
        mutationFn: () => metaCapiClient.verifyDatasetAssignment(),
    });

    return {
        config: configQuery.data?.config,
        credential: configQuery.data?.credential,
        configLoading: configQuery.isLoading || configQuery.isFetching,
        configError: configQuery.error,
        refetchConfig: configQuery.refetch,
        saveConfig: saveConfigMutation.mutateAsync,
        saveConfigError: saveConfigMutation.error,
        resetSaveConfig: saveConfigMutation.reset,
        savingConfig: saveConfigMutation.isPending,
        testEvent: testEventMutation.mutateAsync,
        testEventError: testEventMutation.error,
        resetTestEvent: testEventMutation.reset,
        testingEvent: testEventMutation.isPending,
        revokeToken: revokeTokenMutation.mutateAsync,
        revokingToken: revokeTokenMutation.isPending,
        saveCredential: saveCredentialMutation.mutateAsync,
        saveCredentialError: saveCredentialMutation.error,
        resetSaveCredential: saveCredentialMutation.reset,
        savingCredential: saveCredentialMutation.isPending,
        verifyCredential: verifyCredentialMutation.mutateAsync,
        verifyCredentialResult: verifyCredentialMutation.data,
        verifyCredentialError: verifyCredentialMutation.error,
        verifyingCredential: verifyCredentialMutation.isPending,
        verifyAssignment: verifyAssignmentMutation.mutateAsync,
        assignmentResult: verifyAssignmentMutation.data,
        assignmentError: verifyAssignmentMutation.error,
        verifyingAssignment: verifyAssignmentMutation.isPending,
    };
};
