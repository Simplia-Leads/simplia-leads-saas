import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, Download, FileSpreadsheet, Loader2, Upload, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { readLeadImportFile, type ParsedLeadImportFile } from '@/lib/leadImport';
import { inferCallingCode, normalizePhoneE164, PHONE_NORMALIZATION_REASON_LABELS } from '@/domain/phone/phoneNormalization';
import { CAMPAIGN_CHANNEL_RULES, WINDOW_CAMPAIGN_CHANNELS, type CampaignChannelKind } from '@/domain/campaigns/channelWindows';
import {
    type CampaignAudienceSource,
    type CampaignKind,
    type CampaignLimits,
    type CampaignVariableMapping,
    type CampaignVariableSource,
    CAMPAIGN_LEAD_FIELDS,
    DEFAULT_CAMPAIGN_LIMITS,
    findMissingRecipientValues,
    isCampaignLeadField,
    planCampaignBatches,
    renderWindowMessage,
    resolveRecipientVariables,
    suggestVariableSource,
    validateCampaignDraft,
} from '@/domain/campaigns/campaignModel';
import { extractTemplateVariableKeys } from '@/domain/campaigns/whatsappTemplate';
import { formatUnitUsd, formatUsd, PRICING_CATEGORY_LABELS } from '@/domain/campaigns/campaignCosts';
import {
    type Campaign,
    type CampaignAudienceFilters,
    type CampaignCostEstimate,
    type CampaignInput,
    DEFAULT_AUDIENCE_FILTERS,
    type VariableCoverage,
    type WhatsappCloudAccount,
    type WhatsappTemplate,
} from '@/infrastructure/supabase/CampaignsClient';
import {
    type CampaignActions,
    useAudienceCount,
    useCampaignCostEstimate,
    useCampaignImports,
    useVariableCoverage,
} from '../hooks/useCampaigns';
import { WhatsappBubblePreview } from './WhatsappTemplatesTab';
import { CampaignAdvisorField } from '@/features/campaigns/ui/CampaignAdvisorField';
import { CampaignAudiencePicker } from './CampaignAudiencePicker';

const IMPORT_CHUNK = 500;

// ---------------------------------------------------------------------------
// Costo estimado (campaign_cost_estimate: tarifa vigente × país de cada número)
// ---------------------------------------------------------------------------

interface CostEstimateNoticeProps {
    kind: CampaignKind;
    estimate: CampaignCostEstimate | undefined;
    loading: boolean;
    waiting: boolean;
    templateMissing: boolean;
}

const CostEstimateNotice = ({ kind, estimate, loading, waiting, templateMissing }: CostEstimateNoticeProps) => {
    if (waiting) {
        return (
            <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                {templateMissing
                    ? 'Elige la plantilla para ver cuánto costará el envío.'
                    : 'Guarda el borrador y carga la lista para ver cuánto costará el envío.'}
            </p>
        );
    }
    if (!estimate) {
        return (
            <p className="flex items-center gap-2 rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                {loading && <Loader2 className="h-4 w-4 animate-spin" />} Calculando el costo estimado…
            </p>
        );
    }
    const freeMessages = estimate.messages - estimate.billableMessages;
    const topCountries = estimate.byCountry.slice(0, 4);
    return (
        <div className="space-y-2 rounded-xl border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm">
            <p className="flex items-start gap-2 text-[#071D4F]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#773AFB]" />
                <span>
                    Costo estimado de Meta: <strong>{formatUsd(estimate.totalUsd)}</strong>
                    {' '}({estimate.billableMessages} {estimate.billableMessages === 1 ? 'mensaje' : 'mensajes'}
                    {estimate.category ? ` · ${PRICING_CATEGORY_LABELS[estimate.category]}` : ''}).
                    {loading && <Loader2 className="ml-2 inline h-3 w-3 animate-spin" />}
                </span>
            </p>
            {topCountries.length > 0 && (
                <ul className="space-y-0.5 pl-6 text-xs text-[#5F6F8C]">
                    {topCountries.map((country) => (
                        <li key={country.countryCode}>
                            {country.countryName}: {country.messages} × {formatUnitUsd(country.unitPriceUsd ?? 0)} = {formatUsd(country.usd)}
                        </li>
                    ))}
                    {estimate.byCountry.length > topCountries.length && <li>y {estimate.byCountry.length - topCountries.length} países más.</li>}
                </ul>
            )}
            <p className="pl-6 text-xs text-[#5F6F8C]">
                Meta te lo cobra directamente a tu cuenta de WhatsApp Business (no a tu plan de SimpliaLeads), según el país de cada número.
                {kind === 'window' ? ' Cada número de WhatsApp tiene 1.000 mensajes de servicio gratis al mes; esta estimación no los descuenta.' : ''}
                {freeMessages > 0 ? ` ${freeMessages} van por canales que Meta no cobra.` : ''}
            </p>
        </div>
    );
};

const toLocalInput = (iso: string | null) => {
    if (!iso) return '';
    const date = new Date(iso);
    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);

const formatMinutes = (minutes: number) => {
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

// ---------------------------------------------------------------------------
// Filtros de audiencia desde conversaciones
// ---------------------------------------------------------------------------

interface AudienceFiltersProps {
    mode: 'open' | 'closed';
    filters: CampaignAudienceFilters;
    labels: string[];
    organizationId: string;
    onChange: (filters: CampaignAudienceFilters) => void;
}

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

const AudienceFilters = ({ mode, filters, labels, organizationId, onChange }: AudienceFiltersProps) => {
    const count = useAudienceCount(organizationId, mode, filters, true);
    const [pickerOpen, setPickerOpen] = useState(false);
    return (
        <div className="space-y-4">
            {mode === 'open' && (
                <div className="space-y-2">
                    <Label>Canales</Label>
                    <p className="text-xs text-muted-foreground">Sin marcar ninguno, se incluyen todos los que permiten mensajes con ventana abierta.</p>
                    <div className="flex flex-wrap gap-3">
                        {WINDOW_CAMPAIGN_CHANNELS.map((kind) => (
                            <label key={kind} className="flex items-center gap-2 text-sm">
                                <Checkbox checked={filters.channels.includes(kind)}
                                    onCheckedChange={() => onChange({ ...filters, channels: toggle(filters.channels, kind) as CampaignChannelKind[] })} />
                                {CAMPAIGN_CHANNEL_RULES[kind].label}
                                <span className="text-xs text-muted-foreground">
                                    {CAMPAIGN_CHANNEL_RULES[kind].windowHours ? `(${CAMPAIGN_CHANNEL_RULES[kind].windowHours} h)` : '(sin límite)'}
                                </span>
                            </label>
                        ))}
                    </div>
                </div>
            )}

            {labels.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                        <Label>Solo con estas etiquetas</Label>
                        <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                            {labels.map((label) => {
                                const active = filters.includeLabels.includes(label);
                                return (
                                    <button key={label} type="button" onClick={() => onChange({ ...filters, includeLabels: toggle(filters.includeLabels, label) })}
                                        className={`rounded-full border px-2.5 py-1 text-xs ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label>Excluir estas etiquetas</Label>
                        <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                            {labels.map((label) => {
                                const active = filters.excludeLabels.includes(label);
                                return (
                                    <button key={label} type="button" onClick={() => onChange({ ...filters, excludeLabels: toggle(filters.excludeLabels, label) })}
                                        className={`rounded-full border px-2.5 py-1 text-xs ${active ? 'border-destructive bg-destructive/10 text-destructive' : 'border-border text-muted-foreground'}`}>
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {mode === 'closed' && (
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="aud-from">Escribieron por última vez desde</Label>
                        <Input id="aud-from" type="date" value={filters.lastIncomingFrom?.slice(0, 10) ?? ''}
                            onChange={(event) => onChange({ ...filters, lastIncomingFrom: event.target.value ? `${event.target.value}T00:00:00` : null })} />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="aud-to">hasta</Label>
                        <Input id="aud-to" type="date" value={filters.lastIncomingTo?.slice(0, 10) ?? ''}
                            onChange={(event) => onChange({ ...filters, lastIncomingTo: event.target.value ? `${event.target.value}T23:59:59` : null })} />
                    </div>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary/5 p-3 text-sm text-[#071D4F]">
                <p>
                    {count.isLoading ? 'Contando…' : (
                        <>
                            <strong>{count.data ?? 0}</strong>{' '}
                            {mode === 'open'
                                ? 'leads tienen la ventana abierta ahora con estos filtros. La lista final se toma al lanzar.'
                                : 'leads de WhatsApp con la ventana cerrada y celular conocido cumplen estos filtros. La lista final se toma al lanzar.'}
                            {filters.excludeConversationIds.length > 0 && (
                                <span className="text-muted-foreground"> ({filters.excludeConversationIds.length} quitados a mano)</span>
                            )}
                        </>
                    )}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => setPickerOpen(true)}>
                    <Users className="mr-2 h-4 w-4" /> Ver y elegir los leads
                </Button>
            </div>
            {pickerOpen && (
                <CampaignAudiencePicker open={pickerOpen} organizationId={organizationId} mode={mode} filters={filters}
                    onOpenChange={setPickerOpen}
                    onApply={(excludeConversationIds) => onChange({ ...filters, excludeConversationIds })} />
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Importación de Excel
// ---------------------------------------------------------------------------

const guessColumn = (file: ParsedLeadImportFile, patterns: RegExp) =>
    file.columns.find((column) => patterns.test(column.normalizedHeader || column.displayName.toLowerCase()))?.displayName ?? '';

interface ImportAudienceSectionProps {
    campaign: Campaign;
    organizationId: string;
    account: WhatsappCloudAccount | null;
    variableKeys: string[];
    limits: CampaignLimits;
    actions: CampaignActions;
    onColumnsChange: (columns: string[]) => void;
}

const ImportAudienceSection = ({ campaign, organizationId, account, variableKeys, limits, actions, onColumnsChange }: ImportAudienceSectionProps) => {
    const imports = useCampaignImports(organizationId, campaign.id);
    const [file, setFile] = useState<ParsedLeadImportFile | null>(null);
    const [parseError, setParseError] = useState('');
    const [phoneColumn, setPhoneColumn] = useState('');
    const [nameColumn, setNameColumn] = useState('');
    const [callingCode, setCallingCode] = useState(() => inferCallingCode(account?.displayPhoneNumber ?? ''));
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const rows = useMemo(() => {
        if (!file) return [];
        return file.rows.map((cells) => Object.fromEntries(file.columns.map((column) => [column.displayName, String(cells[column.index] ?? '').trim()])));
    }, [file]);

    const preview = useMemo(() => {
        if (!phoneColumn) return null;
        let valid = 0;
        const reasons: Record<string, number> = {};
        const seen = new Set<string>();
        let duplicates = 0;
        for (const row of rows) {
            const result = normalizePhoneE164(row[phoneColumn], callingCode);
            if (result.ok) {
                if (seen.has(result.e164)) duplicates += 1;
                else {
                    seen.add(result.e164);
                    valid += 1;
                }
            } else if ('reason' in result) {
                reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
            }
        }
        return { valid, duplicates, reasons };
    }, [rows, phoneColumn, callingCode]);

    const downloadTemplate = () => {
        const headers = ['celular', 'nombre', ...variableKeys.filter((key) => key !== 'nombre')];
        const sheet = XLSX.utils.aoa_to_sheet([headers, ['+593987654321', 'María', ...headers.slice(2).map(() => '')]]);
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, sheet, 'Destinatarios');
        XLSX.writeFile(book, 'plantilla_campana.xlsx');
    };

    const onFile = async (selected: File | undefined) => {
        if (!selected) return;
        setParseError('');
        try {
            const parsed = await readLeadImportFile(selected);
            setFile(parsed);
            setPhoneColumn(guessColumn(parsed, /(cel|tel|phone|whats|movil|móvil|numero|número)/i));
            setNameColumn(guessColumn(parsed, /(nombre|name|cliente)/i));
            onColumnsChange(parsed.columns.map((column) => column.displayName));
        } catch (error) {
            setParseError(error instanceof Error ? error.message : 'No se pudo leer el archivo.');
        }
    };

    const upload = async () => {
        if (!file || !phoneColumn) return;
        const total = Math.min(rows.length, limits.maxImportRows);
        setProgress({ done: 0, total });
        let importId: string | null = null;
        try {
            for (let start = 0; start < total; start += IMPORT_CHUNK) {
                const chunk = rows.slice(start, Math.min(start + IMPORT_CHUNK, total));
                const result = await actions.importRows.mutateAsync({
                    campaignId: campaign.id,
                    importId,
                    fileName: file.fileName,
                    columns: file.columns.map((column) => column.displayName),
                    phoneColumn,
                    nameColumn,
                    defaultCallingCode: callingCode,
                    rows: chunk.map((row) => ({ phone: row[phoneColumn] ?? '', name: nameColumn ? row[nameColumn] ?? '' : '', data: row })),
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
                    El Excel debe tener una columna con el <strong>celular</strong>. Lo demás (nombre, fecha…) es opcional y sirve para
                    personalizar la plantilla. Máximo {limits.maxImportRows.toLocaleString('es')} filas.
                </p>
                <Button type="button" size="sm" variant="outline" onClick={downloadTemplate}>
                    <Download className="mr-2 h-4 w-4" /> Descargar plantilla de Excel
                </Button>
            </div>

            {loaded.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                    <span>
                        Lista cargada: <strong>{loadedValid}</strong> destinatarios válidos
                        {loaded.map((item) => ` · ${item.fileName}: ${item.invalidRows} inválidos, ${item.duplicateRows} repetidos, ${item.excludedRows} excluidos`).join('')}
                    </span>
                    <Button type="button" size="sm" variant="ghost" disabled={actions.clearImport.isPending}
                        onClick={() => actions.clearImport.mutate(campaign.id)}>
                        Vaciar lista
                    </Button>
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
                    <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label>Columna del celular *</Label>
                            <Select value={phoneColumn} onValueChange={setPhoneColumn}>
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
                        <div className="space-y-1.5">
                            <Label htmlFor="imp-cc">Código de país para números sin +</Label>
                            <Input id="imp-cc" inputMode="numeric" value={callingCode}
                                onChange={(event) => setCallingCode(event.target.value.replace(/\D/g, ''))} placeholder="Ej. 593" />
                        </div>
                    </div>
                    {preview && (
                        <div className="rounded-lg bg-muted/40 p-3 text-sm">
                            <p><strong>{preview.valid}</strong> celulares válidos{preview.duplicates ? `, ${preview.duplicates} repetidos` : ''}.</p>
                            {Object.entries(preview.reasons).map(([reason, total]) => (
                                <p key={reason} className="text-muted-foreground">
                                    {total} sin enviar: {PHONE_NORMALIZATION_REASON_LABELS[reason as keyof typeof PHONE_NORMALIZATION_REASON_LABELS]}
                                </p>
                            ))}
                            {rows.length > limits.maxImportRows && (
                                <p className="text-amber-900">Solo se cargarán las primeras {limits.maxImportRows.toLocaleString('es')} filas.</p>
                            )}
                        </div>
                    )}
                    {progress && <Progress value={(progress.done / Math.max(1, progress.total)) * 100} />}
                    <Button type="button" disabled={!phoneColumn || !preview?.valid || Boolean(progress)} onClick={() => void upload()}>
                        {progress ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                        Cargar {preview?.valid ?? 0} destinatarios
                    </Button>
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Mapeo de variables de la plantilla
// ---------------------------------------------------------------------------

interface VariableMappingEditorProps {
    keys: string[];
    mapping: CampaignVariableMapping;
    audienceSource: CampaignAudienceSource;
    columns: string[];
    coverage: VariableCoverage | undefined;
    onChange: (mapping: CampaignVariableMapping) => void;
}

const sourceValue = (source: CampaignVariableSource | undefined) => {
    if (!source) return '';
    if (source.type === 'column') return `column:${source.column}`;
    if (source.type === 'lead_field') return `lead_field:${source.field}`;
    return source.type;
};

const fallbackPlaceholder = (source: CampaignVariableSource) => {
    if (source.type === 'lead_name') return 'Ej. cliente';
    if (source.type === 'lead_field' && source.field === 'producto') return 'Ej. nuestros servicios';
    if (source.type === 'lead_field' && source.field === 'ciudad') return 'Ej. tu ciudad';
    return 'Texto si le falta el dato';
};

const sourceLabel = (source: CampaignVariableSource) => {
    if (source.type === 'lead_name') return 'su nombre';
    if (source.type === 'lead_field') return (CAMPAIGN_LEAD_FIELDS.find((field) => field.key === source.field)?.label ?? source.field).toLowerCase();
    if (source.type === 'column') return `la columna «${source.column}»`;
    return 'el texto';
};

/** Línea de cobertura: cuántos no tienen el dato y qué recibirán. */
const CoverageLine = ({ source, missing, total }: { source: CampaignVariableSource; missing: number | undefined; total: number }) => {
    if (source.type === 'fixed' || missing === undefined || total === 0) return null;
    if (missing === 0) {
        return <p className="text-xs text-emerald-700">Los {total} destinatarios tienen {sourceLabel(source)}.</p>;
    }
    const skip = source.ifMissing === 'skip';
    const fallback = (source.fallback ?? '').trim();
    return (
        <p className={`text-xs ${skip ? 'text-amber-900' : 'text-[#5F6F8C]'}`}>
            <strong>{missing} de {total}</strong> no tienen {sourceLabel(source)}:{' '}
            {skip
                ? 'no se les enviará y quedarán como «Omitidos».'
                : fallback ? `recibirán «${fallback}» en su lugar.` : 'escribe qué recibirán en su lugar.'}
        </p>
    );
};

export const VariableMappingEditor = ({ keys, mapping, audienceSource, columns, coverage, onChange }: VariableMappingEditorProps) => {
    if (keys.length === 0) return <p className="text-sm text-muted-foreground">Esta plantilla no tiene datos personalizados.</p>;
    const set = (key: string, source: CampaignVariableSource) => onChange({ ...mapping, [key]: source });
    const changeSource = (key: string, value: string) => {
        const previous = mapping[key];
        const fallback = previous && previous.type !== 'fixed' ? previous.fallback : '';
        const ifMissing = previous && previous.type !== 'fixed' ? previous.ifMissing : undefined;
        if (value === 'lead_name') set(key, { type: 'lead_name', fallback, ifMissing });
        else if (value === 'fixed') set(key, { type: 'fixed', value: '' });
        else if (value.startsWith('lead_field:')) {
            const field = value.slice(11);
            if (isCampaignLeadField(field)) set(key, { type: 'lead_field', field, fallback, ifMissing });
        } else if (value.startsWith('column:')) set(key, { type: 'column', column: value.slice(7), fallback, ifMissing });
    };
    return (
        <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
                Elige de dónde sale cada dato y qué hacer con quien no lo tenga. Nunca se envía un espacio en blanco.
            </p>
            {keys.map((key) => {
                const source = mapping[key];
                return (
                    <div key={key} className="space-y-2 rounded-xl border border-border p-3">
                        <p className="text-sm font-medium text-[#071D4F]"><code>{`{{${key}}}`}</code></p>
                        <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">De dónde sale</Label>
                            <Select value={sourceValue(source)} onValueChange={(value) => changeSource(key, value)}>
                                <SelectTrigger className="w-full"><SelectValue placeholder="¿De dónde sale?" /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="lead_name">Nombre de la persona</SelectItem>
                                    {audienceSource === 'conversations' && CAMPAIGN_LEAD_FIELDS.map((field) => (
                                        <SelectItem key={field.key} value={`lead_field:${field.key}`}>
                                            {field.label} (lo guarda tu asistente)
                                        </SelectItem>
                                    ))}
                                    {audienceSource === 'import' && columns.map((column) => (
                                        <SelectItem key={column} value={`column:${column}`}>Columna «{column}» del Excel</SelectItem>
                                    ))}
                                    <SelectItem value="fixed">Un texto igual para todos</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        {source?.type === 'fixed' && (
                            <Input value={source.value} placeholder="Texto que reciben todos"
                                onChange={(event) => set(key, { ...source, value: event.target.value })} />
                        )}
                        {source && source.type !== 'fixed' && (
                            <div className="space-y-1">
                                <Label className="text-xs text-muted-foreground">Si a alguien le falta este dato</Label>
                                <div className="grid gap-2 sm:grid-cols-[minmax(0,220px)_1fr]">
                                    <Select value={source.ifMissing === 'skip' ? 'skip' : 'fallback'}
                                        onValueChange={(value) => set(key, { ...source, ifMissing: value === 'skip' ? 'skip' : 'fallback' })}>
                                        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="fallback">Usar este texto</SelectItem>
                                            <SelectItem value="skip">No enviarle el mensaje</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    {source.ifMissing !== 'skip' && (
                                        <Input value={source.fallback ?? ''} placeholder={fallbackPlaceholder(source)}
                                            onChange={(event) => set(key, { ...source, fallback: event.target.value })} />
                                    )}
                                </div>
                            </div>
                        )}
                        {source && <CoverageLine source={source} missing={coverage?.missing[key]} total={coverage?.total ?? 0} />}
                    </div>
                );
            })}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Diálogo
// ---------------------------------------------------------------------------

interface CampaignEditorDialogProps {
    open: boolean;
    kind: CampaignKind;
    campaign: Campaign | null;
    organizationId: string;
    account: WhatsappCloudAccount | null;
    templates: WhatsappTemplate[];
    labels: string[];
    limits: CampaignLimits | undefined;
    actions: CampaignActions;
    onOpenChange: (open: boolean) => void;
}

export const CampaignEditorDialog = ({
    open,
    kind,
    campaign: initialCampaign,
    organizationId,
    account,
    templates,
    labels,
    limits = DEFAULT_CAMPAIGN_LIMITS,
    actions,
    onOpenChange,
}: CampaignEditorDialogProps) => {
    const [campaign, setCampaign] = useState<Campaign | null>(initialCampaign);
    const [name, setName] = useState(initialCampaign?.name ?? '');
    const [audienceSource, setAudienceSource] = useState<CampaignAudienceSource>(initialCampaign?.audienceSource ?? 'conversations');
    const [filters, setFilters] = useState<CampaignAudienceFilters>(initialCampaign?.audienceFilters ?? DEFAULT_AUDIENCE_FILTERS);
    const [messageText, setMessageText] = useState(initialCampaign?.messageText ?? 'Hola {{nombre}}, ');
    const [templateId, setTemplateId] = useState<string | null>(initialCampaign?.templateId ?? null);
    const [mapping, setMapping] = useState<CampaignVariableMapping>(initialCampaign?.variableMapping ?? {});
    const [batchSize, setBatchSize] = useState(initialCampaign?.batchSize ?? 100);
    const [batchInterval, setBatchInterval] = useState(initialCampaign?.batchIntervalMinutes ?? 10);
    const [scheduledAt, setScheduledAt] = useState(toLocalInput(initialCampaign?.scheduledAt ?? null));
    const [advisorUserId, setAdvisorUserId] = useState<string | null>(initialCampaign?.advisorUserId ?? null);
    const [importColumns, setImportColumns] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const isDraft = !campaign || campaign.status === 'draft';
    const audienceLocked = Boolean(campaign);

    const approvedTemplates = templates.filter((template) => template.status === 'APPROVED' || template.id === templateId);
    const template = templates.find((item) => item.id === templateId) ?? null;
    const variableKeys = template
        ? [...new Set([...extractTemplateVariableKeys(template.headerText), ...extractTemplateVariableKeys(template.bodyText)])]
        : [];
    const scheduledMs = scheduledAt ? new Date(scheduledAt).getTime() : null;

    const input: CampaignInput = {
        name,
        kind,
        audienceSource: kind === 'window' ? 'conversations' : audienceSource,
        messageText,
        templateId: kind === 'template' ? templateId : null,
        variableMapping: kind === 'template' ? mapping : {},
        audienceFilters: filters,
        batchSize,
        batchIntervalMinutes: batchInterval,
        scheduledAt: fromLocalInput(scheduledAt),
        advisorUserId,
    };
    const errors = validateCampaignDraft(
        { ...input, scheduledAtMs: scheduledMs, templateVariableKeys: variableKeys },
        limits,
        Date.now(),
    );
    const audienceCount = useAudienceCount(organizationId, kind === 'window' ? 'open' : 'closed', filters, input.audienceSource === 'conversations');
    const imports = useCampaignImports(organizationId, campaign?.audienceSource === 'import' ? campaign.id : null);
    const recipientsEstimate = input.audienceSource === 'import'
        ? (imports.data ?? []).reduce((sum, item) => sum + item.validRows, 0)
        : audienceCount.data ?? 0;
    const plan = planCampaignBatches(recipientsEstimate, batchSize, batchInterval);
    // Con lista importada hace falta el borrador guardado (los destinatarios viven en la campaña).
    const costEnabled = (kind === 'window' || Boolean(templateId)) && (input.audienceSource === 'conversations' || Boolean(campaign));
    const coverage = useVariableCoverage(organizationId, {
        kind,
        campaignId: campaign?.id ?? null,
        filters,
        mapping,
        keys: kind === 'template' ? variableKeys : [],
    }, kind === 'template' && Boolean(template) && (input.audienceSource === 'conversations' || Boolean(campaign)));
    // Vista previa con un lead de ejemplo que tiene todos los datos, o ninguno.
    // Los valores de ejemplo salen de los ejemplos que la plantilla ya le dio a Meta.
    const [previewMode, setPreviewMode] = useState<'with' | 'without'>('with');
    const exampleFor = (key: string) => template?.variables.find((variable) => variable.key === key)?.example || '';
    const sampleLeadFields: Record<string, string> = {};
    const sampleColumns: Record<string, string> = {};
    for (const [key, source] of Object.entries(mapping)) {
        if (source.type === 'lead_field') sampleLeadFields[source.field] = exampleFor(key) || source.field;
        if (source.type === 'column') sampleColumns[source.column] = exampleFor(key) || source.column;
    }
    const previewRecipient = previewMode === 'with'
        ? { name: exampleFor('nombre') || 'María', columns: sampleColumns, leadFields: sampleLeadFields }
        : { name: '', columns: {}, leadFields: {} };
    const previewValues = resolveRecipientVariables(mapping, previewRecipient);
    const previewMissing = template ? findMissingRecipientValues(variableKeys, previewValues) : [];
    const costEstimate = useCampaignCostEstimate(organizationId, {
        kind,
        templateId: kind === 'template' ? templateId : null,
        campaignId: campaign?.id ?? null,
        filters,
    }, costEnabled);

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

    const needsImport = input.audienceSource === 'import';
    const previewName = 'María';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col">
                <DialogHeader>
                    <DialogTitle>
                        {campaign ? `Editar «${campaign.name}»` : kind === 'window' ? 'Nueva tanda con ventana abierta' : 'Nueva campaña con plantilla'}
                    </DialogTitle>
                    <DialogDescription>
                        {kind === 'window'
                            ? 'Escríbele a quien te escribió hace poco: el mensaje sale por tu bandeja de Chatwoot, sin plantilla. En WhatsApp, Meta lo cobra como mensaje de servicio.'
                            : 'Escríbele a quien ya no tiene la ventana abierta, o a una lista de tu Excel, con una plantilla aprobada por Meta.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
                    <section className="space-y-1.5">
                        <Label htmlFor="cmp-name">1. Nombre de la campaña</Label>
                        <Input id="cmp-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)}
                            placeholder={kind === 'window' ? 'Ej. Promo de fin de semana a interesados' : 'Ej. Reactivar leads de octubre'} />
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">2. ¿A quién?</p>
                        {kind === 'template' && (
                            <div className="grid gap-2 sm:grid-cols-2">
                                {(['conversations', 'import'] as const).map((source) => (
                                    <button key={source} type="button" disabled={audienceLocked}
                                        onClick={() => setAudienceSource(source)}
                                        className={`rounded-xl border p-3 text-left text-sm ${audienceSource === source ? 'border-primary bg-primary/5' : 'border-border'} disabled:opacity-60`}>
                                        <span className="font-semibold text-[#071D4F]">
                                            {source === 'conversations' ? 'Leads que ya escribieron' : 'Importar un Excel'}
                                        </span>
                                        <span className="mt-1 block text-xs text-muted-foreground">
                                            {source === 'conversations'
                                                ? 'Contactos de WhatsApp cuya ventana de 24 h ya cerró.'
                                                : 'Una lista propia: el celular es obligatorio. Después verás quién respondió.'}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {input.audienceSource === 'conversations' && (
                            isDraft ? (
                                <AudienceFilters mode={kind === 'window' ? 'open' : 'closed'} filters={filters} labels={labels}
                                    organizationId={organizationId} onChange={setFilters} />
                            ) : (
                                <p className="text-sm text-muted-foreground">La audiencia se tomó al lanzar la campaña y ya no cambia.</p>
                            )
                        )}
                        {needsImport && (
                            campaign && isDraft ? (
                                <ImportAudienceSection campaign={campaign} organizationId={organizationId} account={account}
                                    variableKeys={variableKeys} limits={limits} actions={actions} onColumnsChange={setImportColumns} />
                            ) : !campaign ? (
                                <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                                    Guarda el borrador y aquí mismo podrás subir el Excel.
                                </p>
                            ) : (
                                <p className="text-sm text-muted-foreground">La lista ya está cargada y no cambia después de lanzar.</p>
                            )
                        )}
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">3. Mensaje</p>
                        {kind === 'window' ? (
                            <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
                                <div className="space-y-2">
                                    <Textarea rows={5} value={messageText} maxLength={limits.maxWindowMessageLength}
                                        onChange={(event) => setMessageText(event.target.value)} />
                                    <Button type="button" size="sm" variant="outline" className="h-7 rounded-full text-xs"
                                        onClick={() => setMessageText((current) => `${current}{{nombre}}`)}>
                                        + Nombre del lead
                                    </Button>
                                    <p className="text-xs text-muted-foreground">
                                        <code>{'{{nombre}}'}</code> se reemplaza por el primer nombre de cada lead; si no lo tenemos, se quita.
                                    </p>
                                </div>
                                <WhatsappBubblePreview
                                    draft={{ headerText: '', bodyText: renderWindowMessage(messageText, previewName), footerText: '', buttons: [] }}
                                    values={{}} />
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {approvedTemplates.length === 0 ? (
                                    <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                                        No tienes plantillas aprobadas todavía. Créalas en WhatsApp y chats → Plantillas de WhatsApp.
                                    </p>
                                ) : (
                                    <Select value={templateId ?? ''} onValueChange={(value) => {
                                        setTemplateId(value);
                                        // Sugerencia por nombre: {{nombre}} → su nombre, {{producto}} → su producto…
                                        const chosen = templates.find((item) => item.id === value);
                                        const keys = chosen
                                            ? [...new Set([...extractTemplateVariableKeys(chosen.headerText), ...extractTemplateVariableKeys(chosen.bodyText)])]
                                            : [];
                                        const suggested: CampaignVariableMapping = {};
                                        for (const key of keys) {
                                            const source = suggestVariableSource(key, input.audienceSource, importColumns);
                                            if (source) suggested[key] = source;
                                        }
                                        setMapping(suggested);
                                    }}>
                                        <SelectTrigger><SelectValue placeholder="Elige una plantilla aprobada" /></SelectTrigger>
                                        <SelectContent>
                                            {approvedTemplates.map((item) => (
                                                <SelectItem key={item.id} value={item.id}>{item.name} · {item.language}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                                {template && (
                                    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
                                        <VariableMappingEditor keys={variableKeys} mapping={mapping} audienceSource={input.audienceSource}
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
                                                    A esta persona no se le envía: le falta {previewMissing.map((key) => `{{${key}}}`).join(', ')} y
                                                    elegiste «No enviarle el mensaje» (o aún no escribes el texto de respaldo).
                                                </p>
                                            ) : (
                                                <WhatsappBubblePreview draft={template} values={previewValues} />
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">4. Envío por tandas</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="cmp-batch">Mensajes por tanda</Label>
                                <Input id="cmp-batch" type="number" min={1} max={limits.maxBatchSize} value={batchSize}
                                    onChange={(event) => setBatchSize(Number(event.target.value))} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="cmp-interval">Minutos entre tandas</Label>
                                <Input id="cmp-interval" type="number" min={limits.minBatchIntervalMinutes} max={limits.maxBatchIntervalMinutes}
                                    value={batchInterval} onChange={(event) => setBatchInterval(Number(event.target.value))} />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="cmp-when">Empezar</Label>
                                <Input id="cmp-when" type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} />
                                <p className="text-xs text-muted-foreground">Vacío = apenas la lances.</p>
                            </div>
                        </div>
                        {recipientsEstimate > 0 && (
                            <p className="text-sm text-[#5F6F8C]">
                                {recipientsEstimate} destinatarios → {plan.batches} {plan.batches === 1 ? 'tanda' : 'tandas'}
                                {plan.batches > 1 ? `; la última sale ${formatMinutes(plan.lastBatchOffsetMinutes)} después de la primera` : ''}.
                            </p>
                        )}
                        {kind === 'window' && plan.lastBatchOffsetMinutes > 60 && (
                            <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                Si a alguien se le cierra la ventana antes de su tanda, se omite (no se le envía nada). Para llegar a todos,
                                usa tandas más grandes o más seguidas.
                            </p>
                        )}
                        <CostEstimateNotice kind={kind} estimate={costEstimate.data} loading={costEstimate.isFetching}
                            waiting={!costEnabled} templateMissing={kind === 'template' && !templateId} />
                        {kind === 'template' && (
                            <p className="text-xs text-muted-foreground">
                                Envía solo a personas que aceptaron recibir tus mensajes.
                            </p>
                        )}
                    </section>

                    <section className="space-y-3">
                        <p className="text-sm font-medium">5. Respuestas</p>
                        <CampaignAdvisorField idPrefix="cmp" value={advisorUserId} onChange={setAdvisorUserId} channelNoun="chat" />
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
                        <Button type="button" disabled={busy || errors.length > 0 || (needsImport && !campaign) || (kind === 'template' && !account)}
                            onClick={() => void run(true)}>
                            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {scheduledAt ? 'Guardar y programar' : 'Guardar y lanzar'}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
