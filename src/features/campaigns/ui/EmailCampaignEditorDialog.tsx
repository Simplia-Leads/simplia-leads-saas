import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Link } from 'react-router-dom';
import { Download, FileSpreadsheet, Loader2, MessageSquareText, Search, Upload, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { readLeadImportFile, type ParsedLeadImportFile } from '@/lib/leadImport';
import { formatDateTime } from '@/lib/leadDisplay';
import { CampaignAdvisorField } from '@/features/campaigns/ui/CampaignAdvisorField';
import { CAMPAIGN_CHANNEL_RULES, type CampaignChannelKind, isCampaignChannelKind } from '@/domain/campaigns/channelWindows';
import {
    type CampaignAudienceSource,
    type CampaignLimits,
    type CampaignVariableMapping,
    DEFAULT_CAMPAIGN_LIMITS,
    EMAIL_SENDER_NAME_MAX,
    findMissingRecipientValues,
    resolveRecipientVariables,
    suggestVariableSource,
    validateCampaignDraft,
} from '@/domain/campaigns/campaignModel';
import { EMAIL_VARIABLE_PRESETS } from '@/domain/campaigns/emailTemplate';
import { canCreateEmailCampaigns, type EmailCampaignReadiness, estimateEmailDelivery } from '@/domain/campaigns/emailCampaignQuota';
import { normalizeEmailAddress, suggestEmailTypo } from '@/domain/email/emailAddress';
import {
    AUDIENCE_PAGE_SIZE,
    type Campaign,
    type CampaignAudienceFilters,
    type CampaignInput,
    DEFAULT_AUDIENCE_FILTERS,
    type EmailTemplate,
} from '@/infrastructure/supabase/CampaignsClient';
import { type CampaignActions, useCampaignImports } from '../hooks/useCampaigns';
import {
    type EmailCampaignActions,
    useEmailAudienceCandidates,
    useEmailAudienceStats,
    useEmailVariableCoverage,
} from '../hooks/useEmailCampaigns';
import { VariableMappingEditor } from './CampaignEditorDialog';
import { EmailPreview } from './EmailTemplateStudio';

/**
 * Editor de una campaña por correo. Mismo recorrido que las de WhatsApp: a quién
 * (leads del dashboard de cualquier canal, o un Excel), qué plantilla y de dónde
 * sale cada dato, quién firma y cuándo empieza. El ritmo lo pone el cupo del
 * buzón del negocio, no las tandas. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §4.
 */

const IMPORT_CHUNK = 500;
const ALL_CHANNELS = Object.keys(CAMPAIGN_CHANNEL_RULES) as CampaignChannelKind[];
const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
const channelLabel = (channel: string) => (isCampaignChannelKind(channel) ? CAMPAIGN_CHANNEL_RULES[channel].label : channel);

const toLocalInput = (iso: string | null) => {
    if (!iso) return '';
    const date = new Date(iso);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

// ---------------------------------------------------------------------------
// Leads del dashboard
// ---------------------------------------------------------------------------

const EmailAudiencePicker = ({ organizationId, filters, onOpenChange, onApply }: {
    organizationId: string;
    filters: CampaignAudienceFilters;
    onOpenChange: (open: boolean) => void;
    onApply: (excluded: number[]) => void;
}) => {
    const [excluded, setExcluded] = useState<Set<number>>(() => new Set(filters.excludeConversationIds));
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const candidates = useEmailAudienceCandidates(organizationId, { filters, search, page }, true);
    const rows = candidates.data?.rows ?? [];
    const total = candidates.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / AUDIENCE_PAGE_SIZE));
    const setIncluded = (ids: number[], include: boolean) => setExcluded((current) => {
        const next = new Set(current);
        for (const id of ids) {
            if (include) next.delete(id);
            else next.add(id);
        }
        return next;
    });
    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col">
                <DialogHeader>
                    <DialogTitle>Leads con correo de esta campaña</DialogTitle>
                    <DialogDescription>
                        Son los que cumplen tus filtros ahora y tienen correo. Desmarca a quien no quieras escribirle. Si un correo aparece en
                        varias conversaciones, recibe un solo correo.
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[220px] flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input className="pl-9" value={search} placeholder="Buscar por nombre o correo"
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setPage(0);
                            }} />
                    </div>
                    {excluded.size > 0 && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => setExcluded(new Set())}>Volver a incluir a todos</Button>
                    )}
                </div>
                <p className="text-sm text-[#071D4F]">
                    {candidates.isLoading ? 'Cargando…' : <><strong>{Math.max(0, total - excluded.size)}</strong> de {total} incluidos{excluded.size ? ` · ${excluded.size} quitados a mano` : ''}.</>}
                </p>
                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-10" />
                                <TableHead>Lead</TableHead>
                                <TableHead>Canal</TableHead>
                                <TableHead>Etiquetas</TableHead>
                                <TableHead>Último mensaje suyo</TableHead>
                                <TableHead>Conversación</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {!candidates.isLoading && rows.length === 0 && (
                                <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">Ningún lead con correo cumple los filtros.</TableCell></TableRow>
                            )}
                            {rows.map((row) => {
                                const included = !excluded.has(row.conversationId);
                                return (
                                    <TableRow key={row.conversationId} className={included ? '' : 'opacity-60'}>
                                        <TableCell>
                                            <Checkbox checked={included} aria-label={`Incluir a ${row.name || row.email}`}
                                                onCheckedChange={(checked) => setIncluded([row.conversationId], checked === true)} />
                                        </TableCell>
                                        <TableCell>
                                            <p className="font-medium">{row.name || 'Sin nombre'}</p>
                                            <p className="text-xs text-muted-foreground">{row.email}</p>
                                        </TableCell>
                                        <TableCell className="text-sm">{channelLabel(row.channel)}</TableCell>
                                        <TableCell className="max-w-[200px] text-xs text-muted-foreground">{row.labels.join(', ') || '—'}</TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">{formatDateTime(row.lastIncomingAt)}</TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">
                                            <Link to={`/?tab=chats&conversation=${row.conversationId}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                                                #{row.conversationId} <MessageSquareText className="h-3 w-3" />
                                            </Link>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
                <DialogFooter className="flex-wrap items-center gap-2 sm:justify-between">
                    <div className="flex items-center gap-2 text-sm">
                        <Button type="button" size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
                        <span>{page + 1} / {totalPages}</span>
                        <Button type="button" size="sm" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((current) => current + 1)}>Siguiente</Button>
                    </div>
                    <div className="flex gap-2">
                        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                        <Button type="button" onClick={() => {
                            onApply([...excluded]);
                            onOpenChange(false);
                        }}>Aplicar</Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

const EmailAudienceFilters = ({ organizationId, filters, labels, onChange }: {
    organizationId: string;
    filters: CampaignAudienceFilters;
    labels: string[];
    onChange: (filters: CampaignAudienceFilters) => void;
}) => {
    const stats = useEmailAudienceStats(organizationId, filters, true);
    const [pickerOpen, setPickerOpen] = useState(false);
    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <Label>Canal por el que escribieron</Label>
                <p className="text-xs text-muted-foreground">Sin marcar ninguno, se incluyen todos. El correo no tiene ventana de 24 horas.</p>
                <div className="flex flex-wrap gap-3">
                    {ALL_CHANNELS.map((kind) => (
                        <label key={kind} className="flex items-center gap-2 text-sm">
                            <Checkbox checked={filters.channels.includes(kind)}
                                onCheckedChange={() => onChange({ ...filters, channels: toggle(filters.channels, kind) })} />
                            {CAMPAIGN_CHANNEL_RULES[kind].label}
                        </label>
                    ))}
                </div>
            </div>
            {labels.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                    {([['includeLabels', 'Solo con estas etiquetas', 'border-primary bg-primary/10 text-primary'], ['excludeLabels', 'Excluir estas etiquetas', 'border-destructive bg-destructive/10 text-destructive']] as const)
                        .map(([key, title, activeClass]) => (
                            <div key={key} className="space-y-2">
                                <Label>{title}</Label>
                                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                                    {labels.map((label) => {
                                        const active = filters[key].includes(label);
                                        return (
                                            <button key={label} type="button" onClick={() => onChange({ ...filters, [key]: toggle(filters[key], label) })}
                                                className={`rounded-full border px-2.5 py-1 text-xs ${active ? activeClass : 'border-border text-muted-foreground'}`}>
                                                {label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label htmlFor="em-from">Escribieron por última vez desde</Label>
                    <Input id="em-from" type="date" value={filters.lastIncomingFrom?.slice(0, 10) ?? ''}
                        onChange={(event) => onChange({ ...filters, lastIncomingFrom: event.target.value ? `${event.target.value}T00:00:00` : null })} />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="em-to">hasta</Label>
                    <Input id="em-to" type="date" value={filters.lastIncomingTo?.slice(0, 10) ?? ''}
                        onChange={(event) => onChange({ ...filters, lastIncomingTo: event.target.value ? `${event.target.value}T23:59:59` : null })} />
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/5 p-3 text-sm text-[#071D4F]">
                <p>
                    {stats.isLoading || !stats.data ? 'Contando…' : (
                        <>
                            <strong>{stats.data.matching}</strong> leads cumplen los filtros; <strong>{stats.data.withEmail}</strong> tienen correo
                            {' '}y <strong>{stats.data.eligible}</strong> correos distintos recibirían la campaña
                            {stats.data.suppressed > 0 ? ` (${stats.data.suppressed} están en «No contactar»)` : ''}. La lista final se toma al lanzar.
                            {filters.excludeConversationIds.length > 0 && (
                                <span className="text-muted-foreground"> {filters.excludeConversationIds.length} quitados a mano.</span>
                            )}
                        </>
                    )}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => setPickerOpen(true)}>
                    <Users className="mr-2 h-4 w-4" /> Ver y elegir los leads
                </Button>
            </div>
            {pickerOpen && (
                <EmailAudiencePicker organizationId={organizationId} filters={filters} onOpenChange={setPickerOpen}
                    onApply={(excludeConversationIds) => onChange({ ...filters, excludeConversationIds })} />
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Excel con correos
// ---------------------------------------------------------------------------

const guessColumn = (file: ParsedLeadImportFile, pattern: RegExp) =>
    file.columns.find((column) => pattern.test(column.normalizedHeader || column.displayName.toLowerCase()))?.displayName ?? '';

const EmailImportSection = ({ campaign, organizationId, variableKeys, limits, actions, emailActions, onColumnsChange }: {
    campaign: Campaign;
    organizationId: string;
    variableKeys: string[];
    limits: CampaignLimits;
    actions: CampaignActions;
    emailActions: EmailCampaignActions;
    onColumnsChange: (columns: string[]) => void;
}) => {
    const imports = useCampaignImports(organizationId, campaign.id);
    const [file, setFile] = useState<ParsedLeadImportFile | null>(null);
    const [parseError, setParseError] = useState('');
    const [emailColumn, setEmailColumn] = useState('');
    const [nameColumn, setNameColumn] = useState('');
    const [consent, setConsent] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const rows = useMemo(() => {
        if (!file) return [];
        return file.rows.map((cells) => Object.fromEntries(file.columns.map((column) => [column.displayName, String(cells[column.index] ?? '').trim()])));
    }, [file]);

    const preview = useMemo(() => {
        if (!emailColumn) return null;
        const seen = new Set<string>();
        let valid = 0;
        let duplicates = 0;
        let invalid = 0;
        const typos: string[] = [];
        for (const row of rows) {
            const result = normalizeEmailAddress(row[emailColumn]);
            if (!result.ok) {
                invalid += 1;
                continue;
            }
            if (seen.has(result.email)) {
                duplicates += 1;
                continue;
            }
            seen.add(result.email);
            valid += 1;
            const typo = suggestEmailTypo(result.email);
            if (typo && typos.length < 5) typos.push(`${result.email} → ¿${typo}?`);
        }
        return { valid, duplicates, invalid, typos };
    }, [rows, emailColumn]);

    const downloadTemplate = () => {
        const headers = ['correo', 'nombre', ...variableKeys.filter((key) => key !== 'nombre')];
        const sheet = XLSX.utils.aoa_to_sheet([headers, ['maria@ejemplo.com', 'María', ...headers.slice(2).map(() => '')]]);
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, 'Destinatarios');
        XLSX.writeFile(book, 'plantilla_campana_correo.xlsx');
    };

    const onFile = async (selected: File | undefined) => {
        if (!selected) return;
        setParseError('');
        try {
            const parsed = await readLeadImportFile(selected);
            setFile(parsed);
            setEmailColumn(guessColumn(parsed, /(correo|e-?mail|mail)/i));
            setNameColumn(guessColumn(parsed, /(nombre|name|cliente)/i));
            onColumnsChange(parsed.columns.map((column) => column.displayName));
        } catch (error) {
            setParseError(error instanceof Error ? error.message : 'No se pudo leer el archivo.');
        }
    };

    const upload = async () => {
        if (!file || !emailColumn || !consent) return;
        const total = Math.min(rows.length, limits.maxImportRows);
        setProgress({ done: 0, total });
        let importId: string | null = null;
        try {
            for (let start = 0; start < total; start += IMPORT_CHUNK) {
                const chunk = rows.slice(start, Math.min(start + IMPORT_CHUNK, total));
                const result = await emailActions.importRows.mutateAsync({
                    campaignId: campaign.id,
                    importId,
                    fileName: file.fileName,
                    columns: file.columns.map((column) => column.displayName),
                    emailColumn,
                    nameColumn,
                    consentAttested: consent,
                    rows: chunk.map((row) => ({ email: row[emailColumn] ?? '', name: nameColumn ? row[nameColumn] ?? '' : '', data: row })),
                });
                importId = result.importId;
                setProgress({ done: Math.min(start + IMPORT_CHUNK, total), total });
            }
            setFile(null);
        } finally {
            setProgress(null);
        }
    };

    const loaded = imports.data ?? [];
    const loadedValid = loaded.reduce((sum, item) => sum + item.validRows, 0);

    return (
        <div className="space-y-4 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                    El Excel debe tener una columna con el <strong>correo</strong>. Lo demás (nombre, producto…) es opcional y sirve para
                    personalizar. Máximo {limits.maxImportRows.toLocaleString('es')} filas.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={downloadTemplate}>
                    <Download className="mr-2 h-4 w-4" /> Descargar plantilla de Excel
                </Button>
            </div>
            {loaded.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                    <span>
                        Lista cargada: <strong>{loadedValid}</strong> correos válidos
                        {loaded.map((item) => ` · ${item.fileName}: ${item.invalidRows} inválidos, ${item.duplicateRows} repetidos, ${item.excludedRows} en «No contactar»`).join('')}
                    </span>
                    <Button type="button" size="sm" variant="ghost" disabled={actions.clearImport.isPending}
                        onClick={() => actions.clearImport.mutate(campaign.id)}>Vaciar lista</Button>
                </div>
            )}
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
                onChange={(event) => {
                    void onFile(event.target.files?.[0]);
                    event.target.value = '';
                }} />
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                <FileSpreadsheet className="mr-2 h-4 w-4" /> {loaded.length > 0 ? 'Agregar otro archivo' : 'Elegir archivo'}
            </Button>
            {parseError && <p className="text-sm text-destructive">{parseError}</p>}
            {file && (
                <div className="space-y-3">
                    <p className="text-sm"><strong>{file.fileName}</strong> · {file.totalRows} filas</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <Label>Columna del correo *</Label>
                            <Select value={emailColumn} onValueChange={setEmailColumn}>
                                <SelectTrigger><SelectValue placeholder="Elige la columna" /></SelectTrigger>
                                <SelectContent>
                                    {file.columns.map((column) => <SelectItem key={column.id} value={column.displayName}>{column.displayName}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Columna del nombre</Label>
                            <Select value={nameColumn || '__none'} onValueChange={(value) => setNameColumn(value === '__none' ? '' : value)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__none">Sin nombre</SelectItem>
                                    {file.columns.map((column) => <SelectItem key={column.id} value={column.displayName}>{column.displayName}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    {preview && (
                        <div className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
                            <p>
                                <strong>{preview.valid}</strong> correos válidos{preview.duplicates ? `, ${preview.duplicates} repetidos` : ''}
                                {preview.invalid ? `, ${preview.invalid} sin un correo válido (no se cargan)` : ''}.
                            </p>
                            {preview.typos.length > 0 && (
                                <p className="text-amber-900">
                                    Revisa posibles errores de escritura (se cargan tal cual): {preview.typos.join(' · ')}
                                </p>
                            )}
                            {rows.length > limits.maxImportRows && (
                                <p className="text-amber-900">Solo se cargarán las primeras {limits.maxImportRows.toLocaleString('es')} filas.</p>
                            )}
                        </div>
                    )}
                    <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
                        <Checkbox checked={consent} onCheckedChange={(checked) => setConsent(checked === true)} className="mt-0.5" />
                        <span>
                            Confirmo que estas personas aceptaron recibir correos de mi negocio. Queda registrado quién lo confirmó y cuándo.
                            Cada correo lleva un enlace para darse de baja.
                        </span>
                    </label>
                    {progress && <Progress value={(progress.done / Math.max(1, progress.total)) * 100} />}
                    <Button type="button" disabled={!emailColumn || !preview?.valid || !consent || Boolean(progress)} onClick={() => void upload()}>
                        {progress ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                        Cargar {preview?.valid ?? 0} correos
                    </Button>
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Diálogo
// ---------------------------------------------------------------------------

interface EmailCampaignEditorDialogProps {
    open: boolean;
    campaign: Campaign | null;
    organizationId: string;
    templates: EmailTemplate[];
    readiness: EmailCampaignReadiness | undefined;
    labels: string[];
    limits: CampaignLimits | undefined;
    actions: CampaignActions;
    emailActions: EmailCampaignActions;
    onOpenChange: (open: boolean) => void;
}

export const EmailCampaignEditorDialog = ({
    open,
    campaign: initialCampaign,
    organizationId,
    templates,
    readiness,
    labels,
    limits = DEFAULT_CAMPAIGN_LIMITS,
    actions,
    emailActions,
    onOpenChange,
}: EmailCampaignEditorDialogProps) => {
    const businessName = readiness?.businessName ?? '';
    const [campaign, setCampaign] = useState<Campaign | null>(initialCampaign);
    const [name, setName] = useState(initialCampaign?.name ?? '');
    const [audienceSource, setAudienceSource] = useState<CampaignAudienceSource>(initialCampaign?.audienceSource ?? 'conversations');
    const [filters, setFilters] = useState<CampaignAudienceFilters>(initialCampaign?.audienceFilters ?? DEFAULT_AUDIENCE_FILTERS);
    const [templateId, setTemplateId] = useState<string | null>(initialCampaign?.emailTemplateId ?? null);
    const [mapping, setMapping] = useState<CampaignVariableMapping>(initialCampaign?.variableMapping ?? {});
    const [senderName, setSenderName] = useState(initialCampaign?.senderName || businessName);
    const [replyTo, setReplyTo] = useState(initialCampaign?.replyTo ?? '');
    const [advisorUserId, setAdvisorUserId] = useState<string | null>(initialCampaign?.advisorUserId ?? null);
    const [scheduledAt, setScheduledAt] = useState(toLocalInput(initialCampaign?.scheduledAt ?? null));
    const [importColumns, setImportColumns] = useState<string[]>([]);
    const [previewMode, setPreviewMode] = useState<'with' | 'without'>('with');
    const [busy, setBusy] = useState(false);
    const isDraft = !campaign || campaign.status === 'draft';

    const template = templates.find((item) => item.id === templateId) ?? null;
    const variableKeys = template?.variables ?? [];
    const scheduledMs = scheduledAt ? new Date(scheduledAt).getTime() : null;

    // El ritmo lo pone el cupo del buzón; las tandas quedan al máximo y no se muestran.
    const input: CampaignInput = {
        name,
        kind: 'email',
        audienceSource,
        messageText: '',
        templateId: null,
        variableMapping: mapping,
        audienceFilters: filters,
        batchSize: limits.maxBatchSize,
        batchIntervalMinutes: limits.minBatchIntervalMinutes,
        scheduledAt: fromLocalInput(scheduledAt),
        emailTemplateId: templateId,
        senderName,
        replyTo,
        advisorUserId,
    };
    const errors = validateCampaignDraft({ ...input, scheduledAtMs: scheduledMs, templateVariableKeys: variableKeys }, limits, Date.now());

    const stats = useEmailAudienceStats(organizationId, filters, audienceSource === 'conversations');
    const imports = useCampaignImports(organizationId, campaign?.audienceSource === 'import' ? campaign.id : null);
    const recipientsEstimate = audienceSource === 'import'
        ? (imports.data ?? []).reduce((sum, item) => sum + item.validRows, 0)
        : stats.data?.eligible ?? 0;
    const delivery = readiness ? estimateEmailDelivery(recipientsEstimate, readiness) : null;
    const coverage = useEmailVariableCoverage(organizationId, { campaignId: campaign?.id ?? null, filters, mapping, keys: variableKeys },
        Boolean(template) && (audienceSource === 'conversations' || Boolean(campaign)));

    const exampleFor = (key: string) => EMAIL_VARIABLE_PRESETS.find((preset) => preset.key === key)?.example ?? key;
    const sampleLeadFields: Record<string, string> = {};
    const sampleColumns: Record<string, string> = {};
    for (const [key, source] of Object.entries(mapping)) {
        if (source.type === 'lead_field') sampleLeadFields[source.field] = exampleFor(key);
        if (source.type === 'column') sampleColumns[source.column] = exampleFor(key);
    }
    const previewValues = resolveRecipientVariables(mapping, previewMode === 'with'
        ? { name: 'María', columns: sampleColumns, leadFields: sampleLeadFields }
        : { name: '', columns: {}, leadFields: {} });
    const previewMissing = template ? findMissingRecipientValues(variableKeys, previewValues) : [];
    const ready = readiness ? canCreateEmailCampaigns(readiness) : false;

    const chooseTemplate = (value: string) => {
        setTemplateId(value);
        const chosen = templates.find((item) => item.id === value);
        const suggested: CampaignVariableMapping = {};
        for (const key of chosen?.variables ?? []) {
            const source = suggestVariableSource(key, audienceSource, importColumns, { businessName });
            if (source) suggested[key] = source;
        }
        setMapping(suggested);
    };

    const save = async (): Promise<Campaign> => {
        if (campaign) {
            const updated = await actions.updateCampaign.mutateAsync({ campaignId: campaign.id, input });
            setCampaign(updated);
            return updated;
        }
        const created = await actions.createCampaign.mutateAsync(input);
        setCampaign(created);
        return created;
    };

    const run = async (launch: boolean) => {
        setBusy(true);
        try {
            const saved = await save();
            if (launch) {
                await actions.lifecycle.mutateAsync({ campaignId: saved.id, action: 'launch' });
                onOpenChange(false);
            } else if (saved.audienceSource !== 'import' || campaign) {
                onOpenChange(false);
            }
        } catch {
            // El toast ya lo mostró la mutación.
        } finally {
            setBusy(false);
        }
    };

    const needsImport = audienceSource === 'import';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col">
                <DialogHeader>
                    <DialogTitle>{campaign ? `Editar «${campaign.name}»` : 'Nueva campaña por correo'}</DialogTitle>
                    <DialogDescription>
                        Sale desde el correo de tu negocio{readiness?.mailbox ? ` (${readiness.mailbox})` : ''}, al ritmo y con el cupo diario de
                        tu cuenta. Sin costo por envío.
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
                    <section className="space-y-1.5">
                        <Label htmlFor="ecmp-name">1. Nombre de la campaña</Label>
                        <Input id="ecmp-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)}
                            placeholder="Ej. Novedades de noviembre a interesados" />
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">2. ¿A quién?</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {(['conversations', 'import'] as const).map((source) => (
                                <button key={source} type="button" disabled={Boolean(campaign)} onClick={() => setAudienceSource(source)}
                                    className={`rounded-xl border p-3 text-left text-sm ${audienceSource === source ? 'border-primary bg-primary/5' : 'border-border'} disabled:opacity-60`}>
                                    <span className="font-semibold text-[#071D4F]">{source === 'conversations' ? 'Leads del dashboard' : 'Importar un Excel'}</span>
                                    <span className="mt-1 block text-xs text-muted-foreground">
                                        {source === 'conversations'
                                            ? 'Quienes te escribieron por cualquier canal y dejaron su correo.'
                                            : 'Una lista propia de personas que aceptaron recibir tus correos.'}
                                    </span>
                                </button>
                            ))}
                        </div>
                        {audienceSource === 'conversations' && (isDraft ? (
                            <EmailAudienceFilters organizationId={organizationId} filters={filters} labels={labels} onChange={setFilters} />
                        ) : <p className="text-sm text-muted-foreground">La audiencia se tomó al lanzar la campaña y ya no cambia.</p>)}
                        {needsImport && (campaign && isDraft ? (
                            <EmailImportSection campaign={campaign} organizationId={organizationId} variableKeys={variableKeys} limits={limits}
                                actions={actions} emailActions={emailActions} onColumnsChange={setImportColumns} />
                        ) : !campaign ? (
                            <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">Guarda el borrador y aquí mismo podrás subir el Excel.</p>
                        ) : <p className="text-sm text-muted-foreground">La lista ya está cargada y no cambia después de lanzar.</p>)}
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">3. Correo</p>
                        {templates.length === 0 ? (
                            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                                Todavía no tienes plantillas de correo. Créalas en Correo → Plantillas.
                            </p>
                        ) : (
                            <Select value={templateId ?? ''} onValueChange={chooseTemplate}>
                                <SelectTrigger><SelectValue placeholder="Elige una plantilla de correo" /></SelectTrigger>
                                <SelectContent>
                                    {templates.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                        )}
                        {template && (
                            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                                <VariableMappingEditor keys={variableKeys} mapping={mapping} audienceSource={audienceSource}
                                    columns={importColumns} coverage={coverage.data} onChange={setMapping} />
                                <div className="space-y-2">
                                    <div className="flex gap-1 rounded-lg bg-muted/40 p-1 text-xs">
                                        {([['with', 'Tiene los datos'], ['without', 'Le faltan datos']] as const).map(([value, label]) => (
                                            <button key={value} type="button" onClick={() => setPreviewMode(value)}
                                                className={`flex-1 rounded-md px-2 py-1 ${previewMode === value ? 'bg-white font-semibold text-[#071D4F] shadow-sm' : 'text-muted-foreground'}`}>
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    {previewMissing.length > 0 ? (
                                        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                                            A esta persona no se le envía: le falta {previewMissing.map((key) => `{{${key}}}`).join(', ')} y elegiste
                                            «No enviarle el mensaje» (o aún no escribes el texto de respaldo).
                                        </p>
                                    ) : (
                                        <EmailPreview draft={template.draft} values={previewValues} businessName={businessName}
                                            senderName={senderName} audienceSource={audienceSource} />
                                    )}
                                </div>
                            </div>
                        )}
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">4. Remitente</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="ecmp-sender">Nombre que verán</Label>
                                <Input id="ecmp-sender" value={senderName} maxLength={EMAIL_SENDER_NAME_MAX}
                                    onChange={(event) => setSenderName(event.target.value)} placeholder={businessName || 'Tu negocio'} />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Sale desde</Label>
                                <Input value={readiness?.mailbox ?? 'La cuenta conectada del negocio'} disabled />
                                <p className="text-[11px] text-muted-foreground">Para usar otra, conéctala en Integraciones → Correo (el asistente también la usará).</p>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ecmp-reply">Responder a (opcional)</Label>
                                <Input id="ecmp-reply" value={replyTo} inputMode="email" placeholder="ventas@tu-negocio.com"
                                    onChange={(event) => setReplyTo(event.target.value)} />
                            </div>
                        </div>
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">5. Envío</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="ecmp-when">Empezar</Label>
                                <Input id="ecmp-when" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
                                <p className="text-xs text-muted-foreground">Vacío = apenas la lances.</p>
                            </div>
                        </div>
                        {delivery && delivery.days > 0 && (
                            <p className="rounded-lg bg-muted/40 p-3 text-sm text-[#5F6F8C]">
                                {recipientsEstimate} correos → {delivery.days === 1
                                    ? 'salen en el día'
                                    : `aprox. ${delivery.days} días (${delivery.perDay.slice(0, 6).join(', ')}${delivery.perDay.length > 6 ? '…' : ''} por día)`}
                                , a unos {readiness?.perMinute ?? 0} por minuto. Lo que no cabe en el cupo de hoy sale mañana, solo.
                            </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                            Escribe solo a personas que te contactaron o aceptaron recibir tus correos. Quien se da de baja no vuelve a recibir
                            campañas de tu negocio.
                        </p>
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">6. Respuestas</p>
                        <CampaignAdvisorField idPrefix="ecmp" value={advisorUserId} onChange={setAdvisorUserId} channelNoun="correo" />
                    </section>

                    {errors.length > 0 && (
                        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                            {errors.map((error) => <li key={error}>• {error}</li>)}
                        </ul>
                    )}
                </div>

                <DialogFooter className="gap-2">
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cerrar</Button>
                    <Button type="button" variant="outline" disabled={busy || errors.length > 0} onClick={() => void run(false)}>
                        {campaign ? 'Guardar cambios' : 'Guardar borrador'}
                    </Button>
                    {isDraft && (
                        <Button type="button" disabled={busy || errors.length > 0 || (needsImport && !campaign) || !ready} onClick={() => void run(true)}>
                            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {scheduledAt ? 'Guardar y programar' : 'Guardar y lanzar'}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
