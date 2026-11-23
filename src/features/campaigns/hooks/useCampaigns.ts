import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
    addCampaignImportRows,
    addCampaignSuppression,
    type CampaignAudienceFilters,
    type CampaignInput,
    type CampaignLifecycleAction,
    clearCampaignImport,
    countConversationAudience,
    type CostSummaryFilters,
    createCampaign,
    fetchBusinessPricingCountry,
    fetchCampaignCostEstimate,
    fetchCampaignCostSummary,
    fetchPricingTable,
    fetchVariableCoverage,
    fetchAudienceCandidates,
    createWhatsappTemplate,
    deleteWhatsappTemplate,
    fetchCampaignImports,
    fetchCampaignLimits,
    fetchCampaignRecipients,
    fetchCampaigns,
    fetchCampaignStats,
    fetchCampaignSuppressions,
    fetchLabelCatalog,
    fetchWhatsappCloudAccount,
    fetchWhatsappTemplates,
    fetchWindowAudience,
    type ImportChunkPayload,
    type RecipientFilter,
    refreshWhatsappTemplate,
    removeCampaignSuppression,
    runCampaignAction,
    saveWhatsappCloudAccount,
    syncWhatsappTemplates,
    testWhatsappCloudAccount,
    updateCampaign,
    updateWhatsappTemplate,
} from '@/infrastructure/supabase/CampaignsClient';
import { type CampaignKind, type CampaignVariableMapping, DEFAULT_CAMPAIGN_LIMITS } from '@/domain/campaigns/campaignModel';
import type { WhatsappTemplateDraft } from '@/domain/campaigns/whatsappTemplate';

/**
 * Datos y acciones de Campañas puntuales. Lecturas por PostgREST con TanStack
 * Query; acciones por `campaigns-api`. Toda acción invalida el prefijo
 * `['campaigns', orgId]` para que lista, conteos y detalle se refresquen juntos.
 */

const LIVE_REFRESH_MS = 30_000;

export const campaignKeys = {
    all: (orgId: string) => ['campaigns', orgId] as const,
    account: (orgId: string) => ['campaigns', orgId, 'whatsapp-account'] as const,
    templates: (orgId: string) => ['campaigns', orgId, 'templates'] as const,
    list: (orgId: string) => ['campaigns', orgId, 'list'] as const,
    stats: (orgId: string) => ['campaigns', orgId, 'stats'] as const,
    window: (orgId: string, filters: CampaignAudienceFilters) => ['campaigns', orgId, 'window', filters] as const,
    audienceCount: (orgId: string, mode: string, filters: CampaignAudienceFilters) =>
        ['campaigns', orgId, 'audience-count', mode, filters] as const,
    recipients: (orgId: string, campaignId: string, filter: RecipientFilter, page: number) =>
        ['campaigns', orgId, 'recipients', campaignId, filter, page] as const,
    imports: (orgId: string, campaignId: string) => ['campaigns', orgId, 'imports', campaignId] as const,
    suppressions: (orgId: string) => ['campaigns', orgId, 'suppressions'] as const,
};

export const useWhatsappCloudAccount = (orgId: string) =>
    useQuery({ queryKey: campaignKeys.account(orgId), queryFn: () => fetchWhatsappCloudAccount(orgId), enabled: Boolean(orgId) });

export const useWhatsappTemplates = (orgId: string) =>
    useQuery({
        queryKey: campaignKeys.templates(orgId),
        queryFn: () => fetchWhatsappTemplates(orgId),
        enabled: Boolean(orgId),
        // Mientras alguna esté en revisión se vuelve a mirar: el cron la actualiza cada 10 min.
        refetchInterval: (query) =>
            (query.state.data ?? []).some((template) => template.status === 'PENDING' || template.status === 'IN_APPEAL')
                ? 60_000
                : false,
    });

export const useCampaignList = (orgId: string) =>
    useQuery({ queryKey: campaignKeys.list(orgId), queryFn: () => fetchCampaigns(orgId), enabled: Boolean(orgId), refetchInterval: LIVE_REFRESH_MS });

export const useCampaignStats = (orgId: string) =>
    useQuery({ queryKey: campaignKeys.stats(orgId), queryFn: () => fetchCampaignStats(orgId), enabled: Boolean(orgId), refetchInterval: LIVE_REFRESH_MS });

export const useCampaignLimits = (enabled: boolean) =>
    useQuery({
        queryKey: ['campaigns', 'limits'],
        queryFn: fetchCampaignLimits,
        enabled,
        staleTime: 10 * 60_000,
        placeholderData: DEFAULT_CAMPAIGN_LIMITS,
    });

export const useWindowAudience = (orgId: string, filters: CampaignAudienceFilters) =>
    useQuery({
        queryKey: campaignKeys.window(orgId, filters),
        queryFn: () => fetchWindowAudience(orgId, filters),
        enabled: Boolean(orgId),
        refetchInterval: LIVE_REFRESH_MS,
    });

export const useAudienceCount = (orgId: string, mode: 'open' | 'closed', filters: CampaignAudienceFilters, enabled: boolean) =>
    useQuery({
        queryKey: campaignKeys.audienceCount(orgId, mode, filters),
        queryFn: () => countConversationAudience(orgId, mode, filters),
        enabled: Boolean(orgId) && enabled,
    });

export const useCampaignRecipients = (orgId: string, campaignId: string, filter: RecipientFilter, page: number, live: boolean) =>
    useQuery({
        queryKey: campaignKeys.recipients(orgId, campaignId, filter, page),
        queryFn: () => fetchCampaignRecipients(campaignId, filter, page),
        enabled: Boolean(orgId && campaignId),
        refetchInterval: live ? LIVE_REFRESH_MS : false,
    });

export const useCampaignImports = (orgId: string, campaignId: string | null) =>
    useQuery({
        queryKey: campaignKeys.imports(orgId, campaignId ?? ''),
        queryFn: () => fetchCampaignImports(campaignId as string),
        enabled: Boolean(orgId && campaignId),
    });

export const useCampaignSuppressions = (orgId: string) =>
    useQuery({ queryKey: campaignKeys.suppressions(orgId), queryFn: () => fetchCampaignSuppressions(orgId), enabled: Boolean(orgId) });

export const useLabelCatalog = (enabled: boolean) =>
    useQuery({ queryKey: ['campaigns', 'labels'], queryFn: fetchLabelCatalog, enabled, staleTime: 5 * 60_000 });

/** Candidatos para revisar y quitar a mano (paginado, con búsqueda por nombre o celular). */
export const useAudienceCandidates = (
    orgId: string,
    input: { mode: 'open' | 'closed'; filters: CampaignAudienceFilters; search: string; page: number },
    enabled: boolean,
) =>
    useQuery({
        queryKey: ['campaigns', orgId, 'audience-candidates', input.mode, { ...input.filters, excludeConversationIds: [] }, input.search, input.page],
        queryFn: () => fetchAudienceCandidates({ organizationId: orgId, ...input }),
        enabled: Boolean(orgId) && enabled,
        placeholderData: (previous) => previous,
    });

/** Cuántos destinatarios no tienen cada dato de la plantilla, con la fuente elegida. */
export const useVariableCoverage = (
    orgId: string,
    input: { kind: CampaignKind; campaignId: string | null; filters: CampaignAudienceFilters; mapping: CampaignVariableMapping; keys: string[] },
    enabled: boolean,
) =>
    useQuery({
        queryKey: ['campaigns', orgId, 'variable-coverage', input],
        queryFn: () => fetchVariableCoverage({ organizationId: orgId, ...input }),
        enabled: Boolean(orgId) && enabled && input.keys.length > 0,
        staleTime: 30_000,
        placeholderData: (previous) => previous,
    });

// --- Costos de WhatsApp -------------------------------------------------------

/** Tarifas vigentes: datos de referencia comunes a todos los negocios. */
export const usePricingTable = (enabled = true) =>
    useQuery({ queryKey: ['whatsapp-pricing', 'table'], queryFn: fetchPricingTable, enabled, staleTime: 10 * 60_000 });

export const useBusinessPricingCountry = (orgId: string) =>
    useQuery({
        queryKey: ['campaigns', orgId, 'pricing-country'],
        queryFn: () => fetchBusinessPricingCountry(orgId),
        enabled: Boolean(orgId),
        staleTime: 30 * 60_000,
    });

export const useCampaignCostEstimate = (
    orgId: string,
    input: { kind: CampaignKind; templateId: string | null; campaignId: string | null; filters: CampaignAudienceFilters },
    enabled: boolean,
) =>
    useQuery({
        queryKey: ['campaigns', orgId, 'cost-estimate', input],
        queryFn: () => fetchCampaignCostEstimate({ organizationId: orgId, ...input }),
        enabled: Boolean(orgId) && enabled,
        staleTime: 30_000,
    });

export const useCampaignCostSummary = (
    orgId: string,
    range: { from: Date | null; to: Date | null },
    filters: CostSummaryFilters,
    enabled = true,
) =>
    useQuery({
        queryKey: ['campaigns', orgId, 'cost-summary', range.from?.toISOString() ?? null, range.to?.toISOString() ?? null, filters],
        queryFn: () => fetchCampaignCostSummary({ organizationId: orgId, from: range.from, to: range.to, filters }),
        enabled: Boolean(orgId) && enabled,
        refetchInterval: LIVE_REFRESH_MS,
    });

const errorText = (error: unknown) => (error instanceof Error ? error.message : 'No se pudo completar la acción.');

/** Mutación que refresca todo Campañas al terminar y avisa con un toast. */
export const useCampaignMutation =<TInput, TResult>(
    orgId: string,
    fn: (input: TInput) => Promise<TResult>,
    success?: string | ((result: TResult) => string),
) => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: fn,
        onSuccess: async (result: TResult) => {
            await queryClient.invalidateQueries({ queryKey: campaignKeys.all(orgId) });
            if (success) toast.success(typeof success === 'function' ? success(result) : success);
        },
        onError: (error: unknown) => {
            toast.error(errorText(error));
        },
    });
};

const lifecycleMessage = (result: { campaign: Record<string, unknown>; recipients?: number }) => {
    const status = String(result.campaign?.status ?? '');
    if (result.recipients !== undefined) {
        return status === 'scheduled'
            ? `Campaña programada para ${result.recipients} destinatarios.`
            : `Campaña lanzada: ${result.recipients} destinatarios en cola.`;
    }
    if (result.campaign?.deleted_at) return 'Campaña eliminada. Sigue visible en el historial.';
    if (status === 'paused') return 'Campaña pausada.';
    if (status === 'cancelled') return 'Campaña cancelada. Lo que estaba en cola ya no sale.';
    if (status === 'sending') return 'Campaña reanudada.';
    return 'Campaña actualizada.';
};

export const useCampaignActions = (orgId: string) => ({
    saveAccount: useCampaignMutation(orgId, saveWhatsappCloudAccount, 'WhatsApp Cloud conectado. Ya puedes crear plantillas.'),
    testAccount: useCampaignMutation(orgId, (_: void) => testWhatsappCloudAccount(), (result) =>
        result.status === 'connected' ? 'La conexión con Meta funciona.' : `Meta respondió con un problema: ${result.error ?? result.status}`),
    syncTemplates: useCampaignMutation(orgId, (_: void) => syncWhatsappTemplates(), (result) =>
        `Plantillas sincronizadas: ${result.created} nuevas, ${result.updated} actualizadas.`),
    createTemplate: useCampaignMutation(orgId, (draft: WhatsappTemplateDraft) => createWhatsappTemplate(draft),
        'Plantilla enviada a Meta. Queda en revisión.'),
    updateTemplate: useCampaignMutation(
        orgId,
        (input: { templateId: string; draft: WhatsappTemplateDraft }) => updateWhatsappTemplate(input.templateId, input.draft),
        'Cambios enviados a Meta. La plantilla vuelve a revisión.',
    ),
    deleteTemplate: useCampaignMutation(orgId, (templateId: string) => deleteWhatsappTemplate(templateId), 'Plantilla eliminada.'),
    refreshTemplate: useCampaignMutation(orgId, (templateId: string | undefined) => refreshWhatsappTemplate(templateId), 'Estado actualizado.'),
    createCampaign: useCampaignMutation(orgId, (input: CampaignInput) => createCampaign(input)),
    updateCampaign: useCampaignMutation(orgId, (input: { campaignId: string; input: CampaignInput }) =>
        updateCampaign(input.campaignId, input.input)),
    importRows: useCampaignMutation(orgId, (payload: ImportChunkPayload) => addCampaignImportRows(payload)),
    clearImport: useCampaignMutation(orgId, (campaignId: string) => clearCampaignImport(campaignId), 'Lista vaciada.'),
    lifecycle: useCampaignMutation(
        orgId,
        (input: { campaignId: string; action: CampaignLifecycleAction }) => runCampaignAction(input.campaignId, input.action),
        lifecycleMessage,
    ),
    addSuppression: useCampaignMutation(orgId, (input: { phone: string; reason: string }) =>
        addCampaignSuppression(input.phone, input.reason), 'Número excluido de las campañas.'),
    removeSuppression: useCampaignMutation(orgId, (phone: string) => removeCampaignSuppression(phone), 'Número quitado de la exclusión.'),
});

export type CampaignActions = ReturnType<typeof useCampaignActions>;
