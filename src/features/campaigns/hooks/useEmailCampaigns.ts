import { useQuery } from '@tanstack/react-query';
import {
    addEmailCampaignImportRows,
    addEmailSuppression,
    archiveEmailTemplate,
    type CampaignAudienceFilters,
    createEmailTemplate,
    duplicateEmailTemplate,
    type EmailImportChunkPayload,
    type EmailTestPayload,
    fetchEmailAudienceCandidates,
    fetchEmailAudienceStats,
    fetchEmailCampaignReadiness,
    fetchEmailTemplates,
    fetchEmailVariableCoverage,
    removeEmailSuppression,
    sendEmailTest,
    updateEmailTemplate,
    uploadEmailAsset,
} from '@/infrastructure/supabase/CampaignsClient';
import type { CampaignVariableMapping } from '@/domain/campaigns/campaignModel';
import type { EmailTemplateDraft } from '@/domain/campaigns/emailTemplate';
import { campaignKeys, useCampaignMutation } from './useCampaigns';

/**
 * Datos y acciones de Campañas por correo (docs/campaigns/CAMPANAS_POR_CORREO.md).
 * Mismas reglas que useCampaigns: lecturas por PostgREST, escrituras por
 * `campaigns-api`, y toda acción invalida el prefijo `['campaigns', orgId]`.
 */

const READINESS_REFRESH_MS = 60_000;

export const emailCampaignKeys = {
    readiness: (orgId: string) => [...campaignKeys.all(orgId), 'email-readiness'] as const,
    templates: (orgId: string) => [...campaignKeys.all(orgId), 'email-templates'] as const,
};

/** Requisitos y cupo del buzón. Se refresca cada minuto: el cupo de 24 h se mueve solo. */
export const useEmailCampaignReadiness = (orgId: string, enabled = true) =>
    useQuery({
        queryKey: emailCampaignKeys.readiness(orgId),
        queryFn: () => fetchEmailCampaignReadiness(orgId),
        enabled: Boolean(orgId) && enabled,
        refetchInterval: READINESS_REFRESH_MS,
    });

export const useEmailTemplates = (orgId: string, enabled = true) =>
    useQuery({
        queryKey: emailCampaignKeys.templates(orgId),
        queryFn: () => fetchEmailTemplates(orgId),
        enabled: Boolean(orgId) && enabled,
    });

export const useEmailAudienceStats = (orgId: string, filters: CampaignAudienceFilters, enabled: boolean) =>
    useQuery({
        queryKey: [...campaignKeys.all(orgId), 'email-audience-stats', filters],
        queryFn: () => fetchEmailAudienceStats(orgId, filters),
        enabled: Boolean(orgId) && enabled,
    });

export const useEmailAudienceCandidates = (
    orgId: string,
    input: { filters: CampaignAudienceFilters; search: string; page: number },
    enabled: boolean,
) =>
    useQuery({
        queryKey: [...campaignKeys.all(orgId), 'email-audience-candidates', { ...input.filters, excludeConversationIds: [] }, input.search, input.page],
        queryFn: () => fetchEmailAudienceCandidates({ organizationId: orgId, ...input }),
        enabled: Boolean(orgId) && enabled,
        placeholderData: (previous) => previous,
    });

export const useEmailVariableCoverage = (
    orgId: string,
    input: { campaignId: string | null; filters: CampaignAudienceFilters; mapping: CampaignVariableMapping; keys: string[] },
    enabled: boolean,
) =>
    useQuery({
        queryKey: [...campaignKeys.all(orgId), 'email-variable-coverage', input],
        queryFn: () => fetchEmailVariableCoverage({ organizationId: orgId, ...input }),
        enabled: Boolean(orgId) && enabled && input.keys.length > 0,
        staleTime: 30_000,
        placeholderData: (previous) => previous,
    });

export const useEmailCampaignActions = (orgId: string) => ({
    createTemplate: useCampaignMutation(orgId, (template: EmailTemplateDraft) => createEmailTemplate(template), 'Plantilla de correo guardada.'),
    updateTemplate: useCampaignMutation(
        orgId,
        (input: { templateId: string; template: EmailTemplateDraft }) => updateEmailTemplate(input.templateId, input.template),
        'Plantilla de correo actualizada. Las campañas ya lanzadas siguen con la versión que tenían.',
    ),
    duplicateTemplate: useCampaignMutation(orgId, (templateId: string) => duplicateEmailTemplate(templateId), 'Plantilla duplicada.'),
    archiveTemplate: useCampaignMutation(orgId, (templateId: string) => archiveEmailTemplate(templateId), 'Plantilla eliminada.'),
    uploadAsset: useCampaignMutation(orgId, (dataBase64: string) => uploadEmailAsset(dataBase64)),
    sendTest: useCampaignMutation(orgId, (payload: EmailTestPayload) => sendEmailTest(payload), (result) =>
        `Prueba enviada a ${result.to}. Revisa también la carpeta de spam.`),
    importRows: useCampaignMutation(orgId, (payload: EmailImportChunkPayload) => addEmailCampaignImportRows(payload)),
    addSuppression: useCampaignMutation(orgId, (input: { email: string; reason: string }) =>
        addEmailSuppression(input.email, input.reason), 'Correo excluido de las campañas.'),
    removeSuppression: useCampaignMutation(orgId, (email: string) => removeEmailSuppression(email), 'Correo quitado de la exclusión.'),
});

export type EmailCampaignActions = ReturnType<typeof useEmailCampaignActions>;
