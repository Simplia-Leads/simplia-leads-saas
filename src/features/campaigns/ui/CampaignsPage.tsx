import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Megaphone, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/useAuth';
import { PlanLockedOverlay } from '@/shared/ui/PlanLockedOverlay';
import { PageHeader } from '@/shared/ui/brand';
import { isFeatureLockedForTier } from '@/domain/billing/planTier';
import type { FollowUpCampaignSettings } from '@/domain/campaigns/followUpCampaign';
import type { CampaignKind } from '@/domain/campaigns/campaignModel';
import {
    fetchCampaignSettings,
    fetchFollowUpDeliveries,
    saveCampaignSettings,
} from '@/infrastructure/supabase/CampaignSettingsClient';
import { type Campaign, EMPTY_CAMPAIGN_STATS } from '@/infrastructure/supabase/CampaignsClient';
import {
    useCampaignActions,
    useCampaignLimits,
    useCampaignList,
    useCampaignStats,
    useLabelCatalog,
    useWhatsappCloudAccount,
    useWhatsappTemplates,
} from '../hooks/useCampaigns';
import { FollowUpCampaignForm } from './FollowUpCampaignForm';
import { FollowUpHistoryTable } from './FollowUpHistoryTable';
import { LiveWindowPanel, SuppressionsCard } from './CampaignAudiencePanels';
import { CampaignDetailDialog, CampaignHistory, CampaignList } from './CampaignBoard';
import { CampaignCostsTab } from './CampaignCostsTab';
import { CampaignEditorDialog } from './CampaignEditorDialog';
import { WhatsappTemplatesTab } from './WhatsappTemplatesTab';
import { useEmailCampaignActions, useEmailCampaignReadiness, useEmailTemplates } from '../hooks/useEmailCampaigns';
import { EmailCampaignEditorDialog } from './EmailCampaignEditorDialog';
import { EmailCampaignsTab } from './EmailCampaignsTab';
import { EmailTemplatesTab } from './EmailTemplateStudio';

/**
 * /campanas — módulo Campañas. Pestañas en `?tab=`:
 *
 * - `seguimiento` — Seguimiento automático: vuelve a escribirle al lead que dejó
 *   de responder y, si sigue sin contestar, lo pasa a seguimiento humano
 *   (docs/campaigns/CAMPANAS_DE_SEGUIMIENTO.md).
 * - `ventana` — campañas con ventana abierta (‑24 h): texto libre por Chatwoot a
 *   quien escribió hace poco, con el contador en vivo.
 * - `plantilla` — campañas fuera de ventana (+24 h): plantilla aprobada de
 *   WhatsApp a leads que ya escribieron o a una lista de Excel.
 * - `plantillas` — cuenta de WhatsApp Cloud y plantillas de Meta.
 * - `correo` — campañas por correo desde el Gmail o Microsoft 365 del negocio:
 *   requisitos, límites del buzón, campañas y «No contactar» por correo
 *   (docs/campaigns/CAMPANAS_POR_CORREO.md).
 * - `plantillas-correo` — plantillas de correo por bloques, con vista previa.
 * - `historial` — todas las campañas: activas, pausadas, terminadas y eliminadas.
 * - `costos` — gasto estimado de WhatsApp: lo gastado y lo que falta por salir,
 *   con filtros de fechas, país, categoría, tipo y campaña
 *   (docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md).
 *
 * Doc: docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md
 */
const TABS = ['seguimiento', 'ventana', 'plantilla', 'plantillas', 'correo', 'plantillas-correo', 'historial', 'costos'] as const;
type CampaignsTab = (typeof TABS)[number];
const isTab = (value: string | null): value is CampaignsTab => TABS.includes(value as CampaignsTab);

type EditorState = { open: boolean; kind: CampaignKind; campaign: Campaign | null; key: number };

const CampaignsPage = () => {
    const { organizationId, planTier } = useAuth();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const requestedTab = searchParams.get('tab');
    const tab: CampaignsTab = isTab(requestedTab) ? requestedTab : 'seguimiento';
    const isTrial = planTier === 'trial';
    const locked = isFeatureLockedForTier(planTier, 'campaigns');
    const orgId = organizationId ?? '';

    const settingsQuery = useQuery({
        queryKey: ['campaigns', 'settings', organizationId],
        queryFn: () => fetchCampaignSettings(organizationId as string),
        enabled: Boolean(organizationId),
    });
    const deliveriesQuery = useQuery({
        queryKey: ['campaigns', 'deliveries', organizationId],
        queryFn: () => fetchFollowUpDeliveries(organizationId as string),
        enabled: Boolean(organizationId),
    });
    const saveMutation = useMutation({
        mutationFn: (settings: FollowUpCampaignSettings) => saveCampaignSettings(organizationId as string, settings),
        onSuccess: (saved) => {
            queryClient.setQueryData(['campaigns', 'settings', organizationId], saved);
        },
    });

    const account = useWhatsappCloudAccount(orgId);
    const templates = useWhatsappTemplates(orgId);
    const campaigns = useCampaignList(orgId);
    const stats = useCampaignStats(orgId);
    const labels = useLabelCatalog(Boolean(organizationId));
    const limits = useCampaignLimits(Boolean(organizationId) && !locked);
    const actions = useCampaignActions(orgId);
    const emailReadiness = useEmailCampaignReadiness(orgId);
    const emailTemplates = useEmailTemplates(orgId, !locked);
    const emailActions = useEmailCampaignActions(orgId);

    const [editor, setEditor] = useState<EditorState>({ open: false, kind: 'window', campaign: null, key: 0 });
    const [detail, setDetail] = useState<Campaign | null>(null);
    // Las campañas por correo tienen su propio editor (plantilla de correo, remitente, cupo del buzón).
    const openEditor = (kind: CampaignKind, campaign: Campaign | null) =>
        setEditor((current) => ({ open: true, kind, campaign, key: current.key + 1 }));

    if (!organizationId) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Megaphone className="h-5 w-5 text-[#071D4F]" />
                        <CardTitle>Campañas</CardTitle>
                    </div>
                    <CardDescription>No encontramos tu negocio en esta sesión. Vuelve a entrar e inténtalo de nuevo.</CardDescription>
                </CardHeader>
            </Card>
        );
    }

    if (settingsQuery.isLoading) {
        return (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-card">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando campañas...
            </div>
        );
    }

    if (settingsQuery.isError || !settingsQuery.data) {
        return (
            <p className="text-sm text-destructive">
                {settingsQuery.error instanceof Error ? settingsQuery.error.message : 'No se pudieron cargar las campañas.'}
            </p>
        );
    }

    const settings = settingsQuery.data;
    const allCampaigns = campaigns.data ?? [];
    const allTemplates = templates.data ?? [];
    const statsById = stats.data ?? {};
    const inProgress = (kind: CampaignKind) => allCampaigns.filter((campaign) => campaign.kind === kind && !campaign.deletedAt
        && campaign.status !== 'completed' && campaign.status !== 'cancelled');
    const allEmailTemplates = emailTemplates.data ?? [];
    const listProps = {
        stats: statsById,
        templates: allTemplates,
        emailTemplates: allEmailTemplates,
        locked,
        actions,
        onOpen: setDetail,
        onEdit: (campaign: Campaign) => openEditor(campaign.kind, campaign),
    };
    const lockWrap = (title: string, content: ReactNode) => (locked ? (
        <PlanLockedOverlay title={title} description="Las campañas a tus leads se habilitan en el plan completo.">
            {content}
        </PlanLockedOverlay>
    ) : content);

    const followUpSection = (
        <div className="space-y-4">
            <FollowUpCampaignForm
                settings={settings}
                saving={saveMutation.isPending}
                onSave={async (next) => {
                    await saveMutation.mutateAsync(next);
                }}
            />
            <FollowUpHistoryTable deliveries={deliveriesQuery.data ?? []} />
        </div>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Recuperación de oportunidades"
                title="Campañas"
                description="Recupera leads automáticamente, escríbeles a quienes tienen la conversación abierta, llega con plantillas de WhatsApp a quien ya no la tiene y envía campañas por correo desde tu propia cuenta."
            />
            <Tabs
                value={tab}
                onValueChange={(value) => setSearchParams((params) => {
                    params.set('tab', value);
                    return params;
                }, { replace: true })}
                className="space-y-6"
            >
                <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:grid-cols-2 md:grid-cols-4 xl:w-auto xl:grid-cols-8">
                    <TabsTrigger value="seguimiento" className="gap-2">
                        <span aria-hidden className={`h-2 w-2 rounded-full ${settings.enabled ? 'bg-green-600' : 'bg-muted-foreground/40'}`} />
                        Seguimiento automático
                    </TabsTrigger>
                    <TabsTrigger value="ventana">Ventana abierta (‑24 h)</TabsTrigger>
                    <TabsTrigger value="plantilla">Fuera de ventana (+24 h)</TabsTrigger>
                    <TabsTrigger value="plantillas">Plantillas de WhatsApp</TabsTrigger>
                    <TabsTrigger value="correo">Campañas por correo</TabsTrigger>
                    <TabsTrigger value="plantillas-correo">Plantillas de correo</TabsTrigger>
                    <TabsTrigger value="historial">Historial</TabsTrigger>
                    <TabsTrigger value="costos">Costos</TabsTrigger>
                </TabsList>

                <TabsContent value="seguimiento" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                        Recupera al lead que se quedó a medias: si deja de responder, tu asistente le vuelve a escribir y, si aun así
                        no contesta, lo pasa a tu equipo.
                    </p>
                    {isTrial ? (
                        <PlanLockedOverlay
                            title="Campañas de seguimiento"
                            description="Recuperar automáticamente a los leads que no responden se habilita en el plan completo."
                        >
                            {followUpSection}
                        </PlanLockedOverlay>
                    ) : followUpSection}
                </TabsContent>

                <TabsContent value="ventana" className="space-y-4">
                    <LiveWindowPanel organizationId={orgId} />
                    {lockWrap('Campañas con ventana abierta', (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="max-w-2xl text-sm text-muted-foreground">
                                    El mensaje sale por tu bandeja de Chatwoot, como si lo escribiera un asesor. Si a alguien se le cierra
                                    la ventana antes de su tanda, se omite.
                                </p>
                                <Button type="button" disabled={locked} onClick={() => openEditor('window', null)}>
                                    <Plus className="mr-2 h-4 w-4" /> Nueva tanda
                                </Button>
                            </div>
                            <CampaignList campaigns={inProgress('window')} {...listProps}
                                emptyTitle="Sin tandas en curso"
                                emptyDescription="Crea una tanda para escribirles a los leads que tienen la ventana abierta ahora." />
                        </div>
                    ))}
                </TabsContent>

                <TabsContent value="plantilla" className="space-y-4">
                    {lockWrap('Campañas con plantilla de WhatsApp', (
                        <div className="space-y-4">
                            {!account.data && (
                                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                                    Para escribir fuera de la ventana de 24 h necesitas tu WhatsApp Cloud conectado y una plantilla
                                    aprobada. Configúralo en la pestaña «Plantillas de WhatsApp».
                                </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="max-w-2xl text-sm text-muted-foreground">
                                    Solo WhatsApp permite escribir después de 24 h, y solo con plantillas aprobadas por Meta. Instagram,
                                    Facebook y TikTok no lo permiten.
                                </p>
                                <Button type="button" disabled={locked || !account.data} onClick={() => openEditor('template', null)}>
                                    <Plus className="mr-2 h-4 w-4" /> Nueva campaña
                                </Button>
                            </div>
                            <CampaignList campaigns={inProgress('template')} {...listProps}
                                emptyTitle="Sin campañas con plantilla en curso"
                                emptyDescription="Reactiva a leads que ya no escriben o importa un Excel con celulares." />
                            <SuppressionsCard organizationId={orgId} actions={actions} locked={locked} />
                        </div>
                    ))}
                </TabsContent>

                <TabsContent value="plantillas">
                    {lockWrap('Plantillas de WhatsApp', (
                        <WhatsappTemplatesTab account={account.data ?? null} templates={allTemplates} actions={actions} locked={locked}
                            organizationId={orgId} />
                    ))}
                </TabsContent>

                <TabsContent value="correo">
                    {lockWrap('Campañas por correo', (
                        <EmailCampaignsTab organizationId={orgId} readiness={emailReadiness.data} readinessLoading={emailReadiness.isLoading}
                            locked={locked} hasTemplates={allEmailTemplates.length > 0} actions={emailActions}
                            onNewCampaign={() => openEditor('email', null)}>
                            <CampaignList campaigns={inProgress('email')} {...listProps}
                                emptyTitle="Sin campañas por correo en curso"
                                emptyDescription="Escríbeles a tus leads con correo o importa un Excel. Salen desde la cuenta de tu negocio." />
                        </EmailCampaignsTab>
                    ))}
                </TabsContent>

                <TabsContent value="plantillas-correo">
                    {lockWrap('Plantillas de correo', (
                        <EmailTemplatesTab templates={allEmailTemplates} readiness={emailReadiness.data} actions={emailActions} locked={locked} />
                    ))}
                </TabsContent>

                <TabsContent value="historial">
                    <CampaignHistory campaigns={allCampaigns} {...listProps} />
                </TabsContent>

                <TabsContent value="costos">
                    {lockWrap('Costos de WhatsApp', (
                        <div className="space-y-3">
                            <p className="max-w-3xl text-xs text-muted-foreground">
                                Las campañas por correo no aparecen aquí: salen de tu Gmail o Microsoft 365 y no tienen costo por envío.
                            </p>
                            <CampaignCostsTab organizationId={orgId} campaigns={allCampaigns.filter((campaign) => campaign.kind !== 'email')}
                                onOpenCampaign={setDetail} />
                        </div>
                    ))}
                </TabsContent>
            </Tabs>

            {editor.open && editor.kind !== 'email' && (
                <CampaignEditorDialog key={editor.key} open={editor.open} kind={editor.kind} campaign={editor.campaign}
                    organizationId={orgId} account={account.data ?? null} templates={allTemplates} labels={labels.data ?? []}
                    limits={limits.data} actions={actions}
                    onOpenChange={(open) => setEditor((current) => ({ ...current, open }))} />
            )}
            {editor.open && editor.kind === 'email' && (
                <EmailCampaignEditorDialog key={editor.key} open={editor.open} campaign={editor.campaign} organizationId={orgId}
                    templates={allEmailTemplates} readiness={emailReadiness.data} labels={labels.data ?? []} limits={limits.data}
                    actions={actions} emailActions={emailActions}
                    onOpenChange={(open) => setEditor((current) => ({ ...current, open }))} />
            )}
            <CampaignDetailDialog organizationId={orgId} campaign={detail}
                stats={(detail && statsById[detail.id]) || EMPTY_CAMPAIGN_STATS}
                onOpenChange={(open) => !open && setDetail(null)} />
        </div>
    );
};

export default CampaignsPage;
