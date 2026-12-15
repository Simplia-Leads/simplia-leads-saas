import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { metaCapiClient } from "@/infrastructure/supabase/MetaCapiClient";
import type { AdClickListParams } from "@/domain/meta/adClickPicker";
import type {
    MetaDatasetAssignmentKey,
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

    // Tras asociar se vuelve a leer de Meta: lo que se muestra es lo que Meta dice, no lo que
    // creemos haber hecho.
    const assignDatasetMutation = useMutation({
        mutationFn: (key: MetaDatasetAssignmentKey) => metaCapiClient.assignDatasetToAdAccount(key),
        onSettled: () => verifyAssignmentMutation.mutateAsync().catch(() => undefined),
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
        assignDataset: assignDatasetMutation.mutateAsync,
        assignDatasetError: assignDatasetMutation.error,
        resetAssignDataset: assignDatasetMutation.reset,
        assigningDataset: assignDatasetMutation.isPending,
        assigningDatasetKey: assignDatasetMutation.isPending ? assignDatasetMutation.variables : undefined,
    };
};

/**
 * Los clics de anuncio (`ctwa_clid`) del selector de la prueba de Meta CAPI. Solo consulta con el
 * diálogo abierto: leerlos recorre los mensajes del negocio. Se conserva la página anterior
 * mientras llega la siguiente, para que la lista no parpadee al paginar o filtrar.
 */
export const useAdClickList = (params: AdClickListParams, enabled: boolean) =>
    useQuery({
        queryKey: ["meta-capi-ad-clicks", params.search, params.sinceDays, params.from, params.to, params.page],
        enabled,
        staleTime: 30 * 1000,
        placeholderData: keepPreviousData,
        queryFn: () => metaCapiClient.listAdClicks(params),
    });
