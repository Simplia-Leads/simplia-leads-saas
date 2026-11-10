import { useState } from 'react';
import { Ban, Eye, Loader2, Megaphone, MessageSquareText, Pause, Pencil, Play, Rocket, Trash2 } from 'lucide-react';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, StatusBadge } from '@/shared/ui/brand';
import { formatDateTime } from '@/lib/leadDisplay';
import {
    CAMPAIGN_AUDIENCE_LABELS,
    CAMPAIGN_KIND_LABELS,
    CAMPAIGN_RECIPIENT_STATUS_LABELS,
    CAMPAIGN_SKIP_REASON_LABELS,
    CAMPAIGN_STATUS_LABELS,
    type CampaignHistoryFilter,
    type CampaignRecipientStatus,
    type CampaignStatus,
    canApplyCampaignAction,
    matchesHistoryFilter,
} from '@/domain/campaigns/campaignModel';
import { CAMPAIGN_CHANNEL_RULES, isCampaignChannelKind } from '@/domain/campaigns/channelWindows';
import {
    type Campaign,
    type CampaignLifecycleAction,
    type CampaignRecipient,
    type CampaignStats,
    EMPTY_CAMPAIGN_STATS,
    EMPTY_COST_FILTERS,
    RECIPIENTS_PAGE_SIZE,
    type RecipientFilter,
    type WhatsappTemplate,
} from '@/infrastructure/supabase/CampaignsClient';
import { formatUnitUsd, formatUsd, PRICING_CATEGORY_LABELS } from '@/domain/campaigns/campaignCosts';
import { type CampaignActions, useCampaignCostSummary, useCampaignRecipients } from '../hooks/useCampaigns';
import { CampaignConversationDialog } from './CampaignConversationDialog';

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'brand' | 'info';

const STATUS_TONE: Record<CampaignStatus, Tone> = {
    draft: 'neutral',
    scheduled: 'info',
    sending: 'brand',
    paused: 'warning',
    completed: 'success',
    cancelled: 'neutral',
};

const RECIPIENT_TONE: Record<CampaignRecipientStatus, Tone> = {
    pending: 'neutral',
    claimed: 'info',
    sent: 'success',
    failed: 'danger',
    skipped: 'warning',
};

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

const CONFIRM_COPY: Partial<Record<CampaignLifecycleAction, { title: string; description: string; cta: string }>> = {
    launch: {
        title: '¿Lanzar la campaña?',
        description: 'Se toma la lista de destinatarios ahora y las tandas empiezan a salir en los próximos minutos.',
        cta: 'Lanzar',
    },
    cancel: {
        title: '¿Cancelar la campaña?',
        description: 'Lo que ya salió queda en el historial; lo que estaba en cola ya no se envía. No se puede reanudar.',
        cta: 'Cancelar campaña',
    },
    delete: {
        title: '¿Eliminar la campaña?',
        description: 'Deja de verse en las listas de trabajo, pero queda en el historial como «Eliminada» con todo lo que se envió.',
        cta: 'Eliminar',
    },
};

// ---------------------------------------------------------------------------
// Tarjeta de campaña
// ---------------------------------------------------------------------------

interface CampaignCardProps {
    campaign: Campaign;
    stats: CampaignStats;
    template: WhatsappTemplate | null;
    locked: boolean;
    actions: CampaignActions;
    onOpen: (campaign: Campaign) => void;
    onEdit: (campaign: Campaign) => void;
}

const CampaignCard = ({ campaign, stats, template, locked, actions, onOpen, onEdit }: CampaignCardProps) => {
    const [confirm, setConfirm] = useState<CampaignLifecycleAction | null>(null);
    const processed = stats.sent + stats.failed + stats.skipped;
    const deleted = Boolean(campaign.deletedAt);
    const can = (action: Parameters<typeof canApplyCampaignAction>[1]) => !deleted && !locked && canApplyCampaignAction(campaign.status, action);
    const run = (action: CampaignLifecycleAction) => actions.lifecycle.mutate({ campaignId: campaign.id, action });
    const ask = (action: CampaignLifecycleAction) => (CONFIRM_COPY[action] ? setConfirm(action) : run(action));
    const templateBlocked = campaign.kind === 'template' && template && template.status !== 'APPROVED' && campaign.status === 'sending';

    return (
        <Card>
            <CardContent className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                        <p className="truncate font-semibold text-[#071D4F]">{campaign.name}</p>
                        <p className="text-xs text-muted-foreground">
                            {CAMPAIGN_KIND_LABELS[campaign.kind]} · {CAMPAIGN_AUDIENCE_LABELS[campaign.audienceSource]}
                            {template ? ` · ${template.name}` : ''}
                        </p>
                    </div>
                    <StatusBadge tone={deleted ? 'neutral' : STATUS_TONE[campaign.status]}>
                        {deleted ? 'Eliminada' : CAMPAIGN_STATUS_LABELS[campaign.status]}
                    </StatusBadge>
                </div>

                {stats.total > 0 && (
                    <div className="space-y-1.5">
                        <Progress value={percent(processed, stats.total)} />
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5F6F8C]">
                            <span><strong className="text-[#071D4F]">{stats.sent}</strong> enviados</span>
                            <span><strong className="text-emerald-700">{stats.replied}</strong> respondieron ({percent(stats.replied, stats.sent)}%)</span>
                            {stats.pending > 0 && <span>{stats.pending} en cola</span>}
                            {stats.failed > 0 && <span className="text-destructive">{stats.failed} fallaron</span>}
                            {stats.skipped > 0 && <span>{stats.skipped} omitidos</span>}
                        </div>
                    </div>
                )}

                <p className="text-xs text-muted-foreground">
                    {campaign.status === 'scheduled' && campaign.scheduledAt && `Empieza ${formatDateTime(campaign.scheduledAt)} · `}
                    {campaign.status === 'sending' && stats.nextBatchAt && `Próxima tanda ${formatDateTime(stats.nextBatchAt)} · `}
                    Tandas de {campaign.batchSize} cada {campaign.batchIntervalMinutes} min · creada {formatDateTime(campaign.createdAt)}
                </p>
                {templateBlocked && (
                    <p className="text-xs text-destructive">La plantilla dejó de estar aprobada: la campaña está detenida hasta que Meta la apruebe.</p>
                )}

                <div className="flex flex-wrap gap-1.5">
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpen(campaign)}>
                        <Eye className="mr-1.5 h-4 w-4" /> Ver detalle
                    </Button>
                    {can('edit') && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => onEdit(campaign)}>
                            <Pencil className="mr-1.5 h-4 w-4" /> Editar
                        </Button>
                    )}
                    {can('launch') && (
                        <Button type="button" size="sm" onClick={() => ask('launch')}>
                            <Rocket className="mr-1.5 h-4 w-4" /> Lanzar
                        </Button>
                    )}
                    {can('pause') && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => ask('pause')}>
                            <Pause className="mr-1.5 h-4 w-4" /> Pausar
                        </Button>
                    )}
                    {can('resume') && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => ask('resume')}>
                            <Play className="mr-1.5 h-4 w-4" /> Reanudar
                        </Button>
                    )}
                    {can('cancel') && campaign.status !== 'draft' && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => ask('cancel')}>
                            <Ban className="mr-1.5 h-4 w-4" /> Cancelar
                        </Button>
                    )}
                    {can('delete') && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => ask('delete')} aria-label="Eliminar campaña">
                            <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                    )}
                    {actions.lifecycle.isPending && <Loader2 className="h-4 w-4 animate-spin self-center text-muted-foreground" />}
                </div>
            </CardContent>

            <AlertDialog open={Boolean(confirm)} onOpenChange={(open) => !open && setConfirm(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{confirm ? CONFIRM_COPY[confirm]?.title : ''}</AlertDialogTitle>
                        <AlertDialogDescription>{confirm ? CONFIRM_COPY[confirm]?.description : ''}</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Volver</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                            if (confirm) run(confirm);
                            setConfirm(null);
                        }}>
                            {confirm ? CONFIRM_COPY[confirm]?.cta : ''}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Card>
    );
};

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

interface CampaignListProps {
    campaigns: Campaign[];
    stats: Record<string, CampaignStats>;
    templates: WhatsappTemplate[];
    locked: boolean;
    actions: CampaignActions;
    emptyTitle: string;
    emptyDescription: string;
    onOpen: (campaign: Campaign) => void;
    onEdit: (campaign: Campaign) => void;
}

export const CampaignList = ({ campaigns, stats, templates, locked, actions, emptyTitle, emptyDescription, onOpen, onEdit }: CampaignListProps) => {
    if (campaigns.length === 0) return <EmptyState icon={Megaphone} title={emptyTitle} description={emptyDescription} />;
    return (
        <div className="grid gap-3 lg:grid-cols-2">
            {campaigns.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} stats={stats[campaign.id] ?? EMPTY_CAMPAIGN_STATS}
                    template={templates.find((template) => template.id === campaign.templateId) ?? null}
                    locked={locked} actions={actions} onOpen={onOpen} onEdit={onEdit} />
            ))}
        </div>
    );
};

const HISTORY_FILTERS: Array<{ value: CampaignHistoryFilter; label: string }> = [
    { value: 'active', label: 'Activas' },
    { value: 'paused', label: 'Pausadas' },
    { value: 'drafts', label: 'Borradores' },
    { value: 'finished', label: 'Terminadas' },
    { value: 'deleted', label: 'Eliminadas' },
];

interface CampaignHistoryProps extends Omit<CampaignListProps, 'emptyTitle' | 'emptyDescription'> {
    initialFilter?: CampaignHistoryFilter;
}

export const CampaignHistory = ({ campaigns, initialFilter = 'active', ...rest }: CampaignHistoryProps) => {
    const [filter, setFilter] = useState<CampaignHistoryFilter>(initialFilter);
    const visible = campaigns.filter((campaign) => matchesHistoryFilter(campaign, filter));
    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                {HISTORY_FILTERS.map((option) => {
                    const count = campaigns.filter((campaign) => matchesHistoryFilter(campaign, option.value)).length;
                    return (
                        <Button key={option.value} type="button" size="sm" variant={filter === option.value ? 'default' : 'outline'}
                            className="rounded-full" onClick={() => setFilter(option.value)}>
                            {option.label} <span className="ml-1.5 opacity-70">{count}</span>
                        </Button>
                    );
                })}
            </div>
            <CampaignList campaigns={visible} {...rest}
                emptyTitle="No hay campañas aquí"
                emptyDescription="Cuando crees o termines una campaña aparecerá en esta lista, con todo lo que se envió." />
        </div>
    );
};

// ---------------------------------------------------------------------------
// Detalle
// ---------------------------------------------------------------------------

const RECIPIENT_FILTERS: Array<{ value: RecipientFilter; label: string }> = [
    { value: 'all', label: 'Todos' },
    { value: 'replied', label: 'Respondieron' },
    { value: 'no_reply', label: 'No respondieron' },
    { value: 'pending', label: 'En cola' },
    { value: 'failed', label: 'Fallaron' },
    { value: 'skipped', label: 'Omitidos' },
];

interface CampaignDetailDialogProps {
    organizationId: string;
    campaign: Campaign | null;
    stats: CampaignStats;
    onOpenChange: (open: boolean) => void;
}

export const CampaignDetailDialog = ({ organizationId, campaign, stats, onOpenChange }: CampaignDetailDialogProps) => {
    const [filter, setFilter] = useState<RecipientFilter>('all');
    const [page, setPage] = useState(0);
    const [conversationFor, setConversationFor] = useState<CampaignRecipient | null>(null);
    const live = campaign?.status === 'sending' || campaign?.status === 'scheduled';
    const recipients = useCampaignRecipients(organizationId, campaign?.id ?? '', filter, page, Boolean(live));
    const totalPages = Math.max(1, Math.ceil((recipients.data?.total ?? 0) / RECIPIENTS_PAGE_SIZE));
    const costFilters = { ...EMPTY_COST_FILTERS, campaignIds: campaign ? [campaign.id] : [] };
    const cost = useCampaignCostSummary(organizationId, { from: null, to: null }, costFilters, Boolean(campaign));
    const costRow = cost.data?.byCampaign.find((row) => row.campaignId === campaign?.id);

    const tiles: Array<{ label: string; value: string | number; hint?: string }> = [
        { label: 'Destinatarios', value: stats.total },
        { label: 'Enviados', value: stats.sent },
        { label: 'Respondieron', value: stats.replied, hint: `${percent(stats.replied, stats.sent)}% de los enviados` },
        { label: 'No respondieron', value: Math.max(0, stats.sent - stats.replied) },
        { label: 'Fallaron', value: stats.failed },
        { label: 'Omitidos', value: stats.skipped },
        { label: 'Gastado (Meta)', value: formatUsd(costRow?.spentUsd ?? 0), hint: `${costRow?.billableMessages ?? 0} mensajes cobrables` },
        { label: 'Por gastar', value: formatUsd(costRow?.pendingUsd ?? 0), hint: `${costRow?.pendingMessages ?? 0} en cola, tarifa de hoy` },
    ];

    return (
        <>
            <Dialog open={Boolean(campaign)} onOpenChange={onOpenChange}>
                <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col">
                    <DialogHeader>
                        <DialogTitle>{campaign?.name}</DialogTitle>
                        <DialogDescription>
                            {campaign ? `${CAMPAIGN_KIND_LABELS[campaign.kind]} · ${CAMPAIGN_AUDIENCE_LABELS[campaign.audienceSource]} · ` : ''}
                            {campaign?.deletedAt ? 'Eliminada' : campaign ? CAMPAIGN_STATUS_LABELS[campaign.status] : ''}
                            {campaign?.startedAt ? ` · empezó ${formatDateTime(campaign.startedAt)}` : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {tiles.map((tile) => (
                            <div key={tile.label} className="rounded-xl border border-border p-3">
                                <p className="text-xs text-muted-foreground">{tile.label}</p>
                                <p className="text-xl font-bold text-[#071D4F]">{tile.value}</p>
                                {tile.hint && <p className="text-[11px] text-muted-foreground">{tile.hint}</p>}
                            </div>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        «Respondió» se calcula cruzando su celular o su conversación con los mensajes que llegan después del envío
                        (revisión cada 5 min, durante 30 días). El gasto es una estimación con la tarifa de lista de Meta para el país
                        de cada número; Meta te lo factura directamente.
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <Select value={filter} onValueChange={(value) => {
                            setFilter(value as RecipientFilter);
                            setPage(0);
                        }}>
                            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {RECIPIENT_FILTERS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <div className="flex items-center gap-2 text-sm">
                            <Button type="button" size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
                            <span>{page + 1} / {totalPages}</span>
                            <Button type="button" size="sm" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((current) => current + 1)}>Siguiente</Button>
                        </div>
                    </div>

                    <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Destinatario</TableHead>
                                    <TableHead>Canal</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead>Enviado</TableHead>
                                    <TableHead>Costo</TableHead>
                                    <TableHead>Respuesta</TableHead>
                                    <TableHead className="w-12" />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {recipients.isLoading && (
                                    <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Cargando…</TableCell></TableRow>
                                )}
                                {!recipients.isLoading && (recipients.data?.rows.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={7} className="text-center text-sm text-muted-foreground">Sin destinatarios en este filtro.</TableCell></TableRow>
                                )}
                                {(recipients.data?.rows ?? []).map((recipient) => (
                                    <TableRow key={recipient.id}>
                                        <TableCell>
                                            <p className="font-medium">{recipient.displayName || 'Sin nombre'}</p>
                                            <p className="text-xs text-muted-foreground">{recipient.phoneE164 ?? `Conversación #${recipient.chatwootConversationId}`}</p>
                                        </TableCell>
                                        <TableCell className="text-sm">
                                            {isCampaignChannelKind(recipient.channel) ? CAMPAIGN_CHANNEL_RULES[recipient.channel].label : recipient.channel}
                                        </TableCell>
                                        <TableCell>
                                            <StatusBadge tone={RECIPIENT_TONE[recipient.status]}>{CAMPAIGN_RECIPIENT_STATUS_LABELS[recipient.status]}</StatusBadge>
                                            {recipient.skipReason && (
                                                <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">
                                                    {CAMPAIGN_SKIP_REASON_LABELS[recipient.skipReason] ?? recipient.skipReason}
                                                </p>
                                            )}
                                            {recipient.status === 'failed' && recipient.errorMessage && (
                                                <p className="mt-1 max-w-[220px] text-xs text-destructive">{recipient.errorMessage}</p>
                                            )}
                                            {recipient.status === 'pending' && recipient.scheduledFor && (
                                                <p className="mt-1 text-xs text-muted-foreground">Tanda {recipient.batchNumber + 1} · {formatDateTime(recipient.scheduledFor)}</p>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-sm">{recipient.sentAt ? formatDateTime(recipient.sentAt) : '—'}</TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">
                                            {recipient.status === 'sent' && recipient.costCategory ? (
                                                <>
                                                    {formatUnitUsd(recipient.costUsd ?? 0)}
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {PRICING_CATEGORY_LABELS[recipient.costCategory]}{recipient.costCountryCode ? ` · ${recipient.costCountryCode}` : ''}
                                                    </p>
                                                </>
                                            ) : recipient.status === 'sent' ? (
                                                <span className="text-xs text-muted-foreground">Sin costo de Meta</span>
                                            ) : '—'}
                                        </TableCell>
                                        <TableCell className="max-w-[260px] text-sm">
                                            {recipient.repliedAt ? (
                                                <>
                                                    <StatusBadge tone="success">Respondió</StatusBadge>
                                                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{recipient.firstReplyPreview}</p>
                                                </>
                                            ) : recipient.status === 'sent' ? (
                                                <span className="text-xs text-muted-foreground">No respondió</span>
                                            ) : '—'}
                                        </TableCell>
                                        <TableCell>
                                            {(recipient.replyConversationId || recipient.chatwootConversationId || recipient.renderedText) && (
                                                <Button type="button" size="icon" variant="ghost" aria-label="Ver conversación"
                                                    onClick={() => setConversationFor(recipient)}>
                                                    <MessageSquareText className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </DialogContent>
            </Dialog>
            <CampaignConversationDialog organizationId={organizationId} recipient={conversationFor}
                onOpenChange={(open) => !open && setConversationFor(null)} />
        </>
    );
};
