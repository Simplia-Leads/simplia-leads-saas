import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, Loader2, Pencil, Plus, RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/shared/ui/forms/PasswordInput';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, StatusBadge } from '@/shared/ui/brand';
import { formatDateTime } from '@/lib/leadDisplay';
import {
    exampleValues,
    extractTemplateVariableKeys,
    renderTemplateText,
    slugifyTemplateName,
    slugifyVariableKey,
    TEMPLATE_CATEGORY_HELP,
    TEMPLATE_CATEGORY_LABELS,
    TEMPLATE_LANGUAGES,
    TEMPLATE_LIMITS,
    TEMPLATE_REJECTION_LABELS,
    TEMPLATE_STATUS_LABELS,
    validateTemplateDraft,
    type WhatsappTemplateButton,
    type WhatsappTemplateDraft,
    type WhatsappTemplateStatus,
} from '@/domain/campaigns/whatsappTemplate';
import {
    assessUtilityCategoryRisk,
    CATEGORY_RISK_TITLES,
    type CategoryRiskAssessment,
} from '@/domain/campaigns/templateCategoryRisk';
import { formatUnitUsd } from '@/domain/campaigns/campaignCosts';
import type { WhatsappCloudAccount, WhatsappTemplate } from '@/infrastructure/supabase/CampaignsClient';
import { type CampaignActions, useBusinessPricingCountry, usePricingTable } from '../hooks/useCampaigns';

// ---------------------------------------------------------------------------
// Cuenta de WhatsApp Cloud
// ---------------------------------------------------------------------------

const ACCOUNT_STATUS: Record<WhatsappCloudAccount['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
    connected: { label: 'Conectado', tone: 'success' },
    unchecked: { label: 'Sin comprobar', tone: 'neutral' },
    invalid_token: { label: 'Token vencido', tone: 'danger' },
    missing_permission: { label: 'Faltan permisos', tone: 'warning' },
    error: { label: 'Con error', tone: 'danger' },
};

interface WhatsappCloudAccountCardProps {
    account: WhatsappCloudAccount | null;
    actions: CampaignActions;
    disabled?: boolean;
}

export const WhatsappCloudAccountCard = ({ account, actions, disabled }: WhatsappCloudAccountCardProps) => {
    const [editing, setEditing] = useState(false);
    const [phoneNumberId, setPhoneNumberId] = useState(account?.phoneNumberId ?? '');
    const [wabaId, setWabaId] = useState(account?.wabaId ?? '');
    const [accessToken, setAccessToken] = useState('');
    const showForm = editing || !account;
    const status = account ? ACCOUNT_STATUS[account.status] : null;

    const save = async () => {
        await actions.saveAccount.mutateAsync({ phoneNumberId: phoneNumberId.trim(), wabaId: wabaId.trim(), accessToken: accessToken.trim() });
        setAccessToken('');
        setEditing(false);
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">Tu WhatsApp para plantillas</CardTitle>
                    {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
                </div>
                <CardDescription>
                    Las plantillas se crean y se envían desde tu propia cuenta de WhatsApp Business. Meta cobra cada
                    plantilla enviada directamente a esa cuenta.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {account && !showForm && (
                    <div className="space-y-3">
                        <dl className="grid gap-3 text-sm sm:grid-cols-3">
                            <div>
                                <dt className="text-muted-foreground">Número</dt>
                                <dd className="font-medium">{account.displayPhoneNumber || '—'}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">Nombre verificado</dt>
                                <dd className="font-medium">{account.verifiedName || '—'}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">Última comprobación</dt>
                                <dd className="font-medium">{account.lastCheckedAt ? formatDateTime(account.lastCheckedAt) : 'Nunca'}</dd>
                            </div>
                        </dl>
                        {account.lastError && <p className="text-sm text-destructive">{account.lastError}</p>}
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" size="sm" disabled={disabled || actions.testAccount.isPending}
                                onClick={() => actions.testAccount.mutate()}>
                                {actions.testAccount.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                                Probar conexión
                            </Button>
                            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setEditing(true)}>
                                Cambiar datos
                            </Button>
                        </div>
                    </div>
                )}

                {showForm && (
                    <div className="space-y-4">
                        <p className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm text-[#5F6F8C]">
                            Si conectaste tu WhatsApp desde{' '}
                            <Link to="/integraciones?tab=canales" className="font-semibold text-primary underline">Integraciones</Link>,
                            estos datos se guardan solos. Si no, los encuentras en Meta Business → WhatsApp → Configuración de la API.
                            El token debe ser de un usuario del sistema con los permisos <code>whatsapp_business_management</code> y{' '}
                            <code>whatsapp_business_messaging</code>.
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="wa-phone-number-id">Phone Number ID</Label>
                                <Input id="wa-phone-number-id" inputMode="numeric" value={phoneNumberId}
                                    onChange={(event) => setPhoneNumberId(event.target.value)} placeholder="Ej. 106540352242922" />
                                <p className="text-xs text-muted-foreground">
                                    En WhatsApp Manager → Números de teléfono, debajo del número («Phone number ID»).
                                </p>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="wa-waba-id">WhatsApp Business Account ID</Label>
                                <Input id="wa-waba-id" inputMode="numeric" value={wabaId}
                                    onChange={(event) => setWabaId(event.target.value)} placeholder="Ej. 102290129340398" />
                                <p className="text-xs text-muted-foreground">
                                    En WhatsApp Manager es el número que aparece como <code>asset_id</code> en la URL. No uses el{' '}
                                    <code>business_id</code> (es el de tu portafolio) ni el ID de la app.
                                </p>
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="wa-token">Token permanente</Label>
                            <PasswordInput id="wa-token" autoComplete="off" value={accessToken}
                                revealLabel="Mostrar token" hideLabel="Ocultar token"
                                onChange={(event) => setAccessToken(event.target.value)}
                                placeholder={account ? 'Déjalo vacío para conservar el actual' : 'EAAG…'} />
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button type="button"
                                disabled={disabled || actions.saveAccount.isPending || !phoneNumberId || !wabaId || (!account && !accessToken)}
                                onClick={() => void save()}>
                                {actions.saveAccount.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Comprobar y guardar
                            </Button>
                            {account && (
                                <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
                            )}
                        </div>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};

// ---------------------------------------------------------------------------
// Editor de plantillas
// ---------------------------------------------------------------------------

const VARIABLE_PRESETS = [
    { key: 'nombre', label: 'Nombre del cliente', example: 'María' },
    { key: 'fecha', label: 'Fecha', example: '12 de noviembre' },
    { key: 'hora', label: 'Hora', example: '10:30' },
    { key: 'producto', label: 'Producto o servicio', example: 'Limpieza dental' },
];

const EMPTY_DRAFT: WhatsappTemplateDraft = {
    name: '',
    language: 'es',
    category: 'MARKETING',
    headerText: '',
    bodyText: '',
    footerText: '',
    buttons: [],
    variables: [],
};

const draftFromTemplate = (template: WhatsappTemplate): WhatsappTemplateDraft => ({
    name: template.name,
    language: template.language,
    category: template.categoryRequested ?? template.category ?? 'MARKETING',
    headerText: template.headerText,
    bodyText: template.bodyText,
    footerText: template.footerText,
    buttons: template.buttons,
    variables: template.variables,
});

type BubbleDraft = Pick<WhatsappTemplateDraft, 'headerText' | 'bodyText' | 'footerText' | 'buttons'>;

/** Vista previa con forma de burbuja de WhatsApp. */
export const WhatsappBubblePreview = ({ draft, values }: { draft: BubbleDraft; values: Record<string, string> }) => {
    const buttons = draft.buttons.filter((button) => button.text.trim());
    return (
        <div className="rounded-2xl bg-[#E5DDD5] p-4">
            <div className="max-w-sm rounded-lg rounded-tl-none bg-white p-3 text-sm text-[#111B21] shadow-sm">
                {draft.headerText.trim() && <p className="mb-1 font-bold">{renderTemplateText(draft.headerText, values)}</p>}
                <p className="whitespace-pre-wrap">
                    {draft.bodyText.trim() ? renderTemplateText(draft.bodyText, values) : 'Escribe el mensaje para ver cómo se verá.'}
                </p>
                {draft.footerText.trim() && <p className="mt-2 text-xs text-[#667781]">{draft.footerText}</p>}
            </div>
            {buttons.length > 0 && (
                <div className="mt-1 max-w-sm space-y-1">
                    {buttons.map((button, index) => (
                        <div key={`${button.text}-${index}`} className="rounded-lg bg-white py-2 text-center text-sm font-medium text-[#00A5F4] shadow-sm">
                            {button.text}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Revisión de categoría antes de enviar a Meta (domain/campaigns/templateCategoryRisk.ts)
// ---------------------------------------------------------------------------

const RISK_STYLES: Record<CategoryRiskAssessment['level'], string> = {
    high: 'border-amber-300 bg-amber-50 text-amber-900',
    medium: 'border-amber-200 bg-amber-50/60 text-amber-900',
    low: 'border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]',
};

const CategoryRiskPanel = ({ risk }: { risk: CategoryRiskAssessment }) => (
    <div className={`space-y-1.5 rounded-xl border p-3 text-xs ${RISK_STYLES[risk.level]}`}>
        <p className="flex items-center gap-1.5 font-semibold">
            {risk.level === 'low' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
            {CATEGORY_RISK_TITLES[risk.level]}
        </p>
        {risk.reasons.length > 0 ? (
            <ul className="space-y-1 pl-5">
                {risk.reasons.map((reason) => <li key={reason.message} className="list-disc">{reason.message}</li>)}
            </ul>
        ) : (
            <p>Habla de algo concreto que el cliente pidió o tiene en curso, sin promoción. Meta igual decide al revisarla.</p>
        )}
        <p>
            Para que Meta la acepte como Utilidad: menciona la transacción con sus datos (por ejemplo «tu cita del {'{{fecha}}'} a las{' '}
            {'{{hora}}'}»), sin ofertas, invitaciones ni enlaces a tu tienda.
        </p>
    </div>
);

interface TemplateEditorDialogProps {
    open: boolean;
    template: WhatsappTemplate | null;
    organizationId: string;
    actions: CampaignActions;
    onOpenChange: (open: boolean) => void;
}

const TemplateEditorDialog = ({ open, template, organizationId, actions, onOpenChange }: TemplateEditorDialogProps) => {
    const editing = Boolean(template);
    const [friendlyName, setFriendlyName] = useState(template?.name ?? '');
    const [draft, setDraft] = useState<WhatsappTemplateDraft>(template ? draftFromTemplate(template) : EMPTY_DRAFT);
    const [customVariable, setCustomVariable] = useState('');
    const bodyRef = useRef<HTMLTextAreaElement | null>(null);

    const keys = useMemo(
        () => [...new Set([...extractTemplateVariableKeys(draft.headerText), ...extractTemplateVariableKeys(draft.bodyText)])],
        [draft.headerText, draft.bodyText],
    );
    const fullDraft: WhatsappTemplateDraft = {
        ...draft,
        name: editing ? draft.name : slugifyTemplateName(friendlyName),
        variables: keys.map((key) => ({ key, example: draft.variables.find((variable) => variable.key === key)?.example ?? '' })),
    };
    const issues = validateTemplateDraft(fullDraft);
    const saving = actions.createTemplate.isPending || actions.updateTemplate.isPending;

    const update = (patch: Partial<WhatsappTemplateDraft>) => setDraft((current) => ({ ...current, ...patch }));

    const insertVariable = (key: string, example: string) => {
        const textarea = bodyRef.current;
        const token = `{{${key}}}`;
        const start = textarea?.selectionStart ?? draft.bodyText.length;
        const end = textarea?.selectionEnd ?? draft.bodyText.length;
        const next = draft.bodyText.slice(0, start) + token + draft.bodyText.slice(end);
        const variables = draft.variables.some((variable) => variable.key === key)
            ? draft.variables
            : [...draft.variables, { key, example }];
        update({ bodyText: next, variables });
        requestAnimationFrame(() => {
            textarea?.focus();
            textarea?.setSelectionRange(start + token.length, start + token.length);
        });
    };

    const setExample = (key: string, example: string) => {
        const exists = draft.variables.some((variable) => variable.key === key);
        update({
            variables: exists
                ? draft.variables.map((variable) => (variable.key === key ? { ...variable, example } : variable))
                : [...draft.variables, { key, example }],
        });
    };

    const setButton = (index: number, patch: Partial<WhatsappTemplateButton>) =>
        update({ buttons: draft.buttons.map((button, i) => (i === index ? { ...button, ...patch } : button)) });

    // Meta no avisa por API si va a reclasificar; replicamos sus reglas publicadas antes de enviar.
    const risk = draft.category === 'UTILITY' ? assessUtilityCategoryRisk(fullDraft) : null;
    const [confirmCategory, setConfirmCategory] = useState(false);
    const pricing = usePricingTable(draft.category === 'UTILITY');
    const businessCountry = useBusinessPricingCountry(organizationId);
    const countryPrices = (pricing.data ?? []).find((country) => country.countryCode === businessCountry.data) ?? null;

    const submit = async () => {
        if (template) await actions.updateTemplate.mutateAsync({ templateId: template.id, draft: fullDraft });
        else await actions.createTemplate.mutateAsync(fullDraft);
        onOpenChange(false);
    };

    const requestSubmit = () => {
        if (risk && risk.level !== 'low') {
            setConfirmCategory(true);
            return;
        }
        void submit().catch(() => undefined);
    };

    return (
        <>
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-4xl flex-col">
                <DialogHeader>
                    <DialogTitle>{editing ? `Editar «${template?.name}»` : 'Nueva plantilla de WhatsApp'}</DialogTitle>
                    <DialogDescription>
                        Meta revisa cada plantilla antes de que puedas usarla. Suele tardar minutos, a veces horas. Al editar
                        una aprobada, vuelve a revisión.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto pr-1 lg:grid-cols-[1fr_320px]">
                    <div className="space-y-5">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="tpl-name">Nombre</Label>
                                <Input id="tpl-name" value={editing ? draft.name : friendlyName} disabled={editing}
                                    onChange={(event) => setFriendlyName(event.target.value)} placeholder="Ej. Recordatorio de cita" />
                                {!editing && friendlyName && (
                                    <p className="text-xs text-muted-foreground">
                                        Meta la guardará como <code>{slugifyTemplateName(friendlyName) || '—'}</code>
                                    </p>
                                )}
                                {editing && <p className="text-xs text-muted-foreground">Meta no permite cambiar el nombre ni el idioma.</p>}
                            </div>
                            <div className="space-y-1.5">
                                <Label>Idioma</Label>
                                <Select value={draft.language} disabled={editing} onValueChange={(language) => update({ language })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {TEMPLATE_LANGUAGES.map((language) => (
                                            <SelectItem key={language.code} value={language.code}>{language.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <fieldset className="space-y-2">
                            <legend className="text-sm font-medium">Categoría</legend>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {(['MARKETING', 'UTILITY'] as const).map((category) => (
                                    <button key={category} type="button"
                                        disabled={editing && template?.status === 'APPROVED'}
                                        onClick={() => update({ category })}
                                        className={`rounded-xl border p-3 text-left text-sm transition ${draft.category === category ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}>
                                        <span className="font-semibold text-[#071D4F]">{TEMPLATE_CATEGORY_LABELS[category]}</span>
                                        <span className="mt-1 block text-xs text-muted-foreground">{TEMPLATE_CATEGORY_HELP[category]}</span>
                                    </button>
                                ))}
                            </div>
                            {risk && <CategoryRiskPanel risk={risk} />}
                        </fieldset>

                        <div className="space-y-1.5">
                            <Label htmlFor="tpl-header">
                                Encabezado <span className="font-normal text-muted-foreground">(opcional, en negrita)</span>
                            </Label>
                            <Input id="tpl-header" maxLength={TEMPLATE_LIMITS.headerMax} value={draft.headerText}
                                onChange={(event) => update({ headerText: event.target.value })} placeholder="Ej. Tu cita está cerca" />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="tpl-body">Mensaje</Label>
                            <Textarea id="tpl-body" ref={bodyRef} rows={6} maxLength={TEMPLATE_LIMITS.bodyMax} value={draft.bodyText}
                                onChange={(event) => update({ bodyText: event.target.value })}
                                placeholder="Hola {{nombre}}, te recordamos tu cita del {{fecha}}. Responde a este mensaje para confirmarla." />
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs text-muted-foreground">Insertar dato personalizado:</span>
                                {VARIABLE_PRESETS.map((preset) => (
                                    <Button key={preset.key} type="button" size="sm" variant="outline" className="h-7 rounded-full text-xs"
                                        onClick={() => insertVariable(preset.key, preset.example)}>
                                        + {preset.label}
                                    </Button>
                                ))}
                                <div className="flex items-center gap-1">
                                    <Input value={customVariable} onChange={(event) => setCustomVariable(event.target.value)}
                                        className="h-7 w-36 text-xs" placeholder="Otro dato…" />
                                    <Button type="button" size="sm" variant="outline" className="h-7 text-xs"
                                        disabled={!slugifyVariableKey(customVariable)}
                                        onClick={() => {
                                            insertVariable(slugifyVariableKey(customVariable), '');
                                            setCustomVariable('');
                                        }}>
                                        Agregar
                                    </Button>
                                </div>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Cada <code>{'{{dato}}'}</code> se reemplaza por un valor distinto para cada persona al enviar.
                                Al lanzar la campaña eliges de dónde sale (su nombre, el producto que guardó tu asistente, una
                                columna de tu Excel o un texto fijo) y qué hacer con quien no lo tenga: un texto de respaldo o no
                                enviarle. Nombre y producto no siempre están: escribe el mensaje para que se lea bien con el
                                respaldo. {draft.bodyText.length}/{TEMPLATE_LIMITS.bodyMax}
                            </p>
                        </div>

                        {keys.length > 0 && (
                            <div className="space-y-2 rounded-xl border border-border p-3">
                                <p className="text-sm font-medium">Ejemplos para Meta</p>
                                <p className="text-xs text-muted-foreground">
                                    Meta revisa la plantilla con un ejemplo de cada dato. No es lo que se enviará: al lanzar la
                                    campaña eliges de dónde sale el valor real.
                                </p>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {keys.map((key) => (
                                        <div key={key} className="space-y-1">
                                            <Label className="text-xs"><code>{`{{${key}}}`}</code></Label>
                                            <Input value={draft.variables.find((variable) => variable.key === key)?.example ?? ''}
                                                onChange={(event) => setExample(key, event.target.value)} placeholder="Ejemplo" />
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="tpl-footer">
                                Pie <span className="font-normal text-muted-foreground">(opcional, sin datos personalizados)</span>
                            </Label>
                            <Input id="tpl-footer" maxLength={TEMPLATE_LIMITS.footerMax} value={draft.footerText}
                                onChange={(event) => update({ footerText: event.target.value })} placeholder="Ej. Responde BAJA para no recibir más" />
                        </div>

                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label>Botones <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                                <Button type="button" size="sm" variant="ghost" disabled={draft.buttons.length >= TEMPLATE_LIMITS.buttonsMax}
                                    onClick={() => update({ buttons: [...draft.buttons, { type: 'QUICK_REPLY', text: '' }] })}>
                                    <Plus className="mr-1 h-4 w-4" /> Agregar botón
                                </Button>
                            </div>
                            {draft.buttons.map((button, index) => (
                                <div key={index} className="flex flex-col gap-2 rounded-xl border border-border p-2 sm:flex-row sm:items-center">
                                    <Select value={button.type}
                                        onValueChange={(type) => setButton(index, { type: type as WhatsappTemplateButton['type'] })}>
                                        <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="QUICK_REPLY">Respuesta rápida</SelectItem>
                                            <SelectItem value="URL">Abrir enlace</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Input value={button.text} maxLength={TEMPLATE_LIMITS.buttonTextMax}
                                        onChange={(event) => setButton(index, { text: event.target.value })} placeholder="Texto del botón" />
                                    {button.type === 'URL' && (
                                        <Input value={button.url ?? ''} onChange={(event) => setButton(index, { url: event.target.value })}
                                            placeholder="https://…" />
                                    )}
                                    <Button type="button" size="icon" variant="ghost" aria-label="Quitar botón"
                                        onClick={() => update({ buttons: draft.buttons.filter((_, i) => i !== index) })}>
                                        <X className="h-4 w-4" />
                                    </Button>
                                </div>
                            ))}
                        </div>
                    </div>

                    <aside className="space-y-3">
                        <p className="text-sm font-medium">Así se verá</p>
                        <WhatsappBubblePreview draft={draft} values={exampleValues(fullDraft.variables)} />
                        {issues.length > 0 && (
                            <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                {issues.map((issue, index) => <li key={index}>• {issue.message}</li>)}
                            </ul>
                        )}
                    </aside>
                </div>

                <DialogFooter>
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button type="button" disabled={issues.length > 0 || saving} onClick={requestSubmit}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {editing ? 'Enviar cambios a revisión' : 'Enviar a Meta para revisión'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

        <AlertDialog open={confirmCategory} onOpenChange={setConfirmCategory}>
            <AlertDialogContent className="max-h-[92dvh] overflow-y-auto">
                <AlertDialogHeader>
                    <AlertDialogTitle>{risk ? CATEGORY_RISK_TITLES[risk.level] : ''}</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="space-y-3 text-sm text-muted-foreground">
                            <p>
                                Pediste <strong>Utilidad</strong>. Si Meta decide que es Marketing, la aprueba como Marketing (no la
                                rechaza) y cada envío se cobra con la tarifa de Marketing.
                            </p>
                            {risk && risk.reasons.length > 0 && (
                                <ul className="space-y-1 rounded-lg bg-amber-50 p-3 pl-7 text-xs text-amber-900">
                                    {risk.reasons.map((reason) => <li key={reason.message} className="list-disc">{reason.message}</li>)}
                                </ul>
                            )}
                            {countryPrices?.prices.marketing && countryPrices.prices.utility && (
                                <p>
                                    En {countryPrices.name}: Utilidad {formatUnitUsd(countryPrices.prices.utility.priceUsd)} por mensaje,
                                    Marketing {formatUnitUsd(countryPrices.prices.marketing.priceUsd)}. Meta cobra según el país de cada número.
                                </p>
                            )}
                            <p>
                                Si no estás de acuerdo con la categoría que asigne, puedes apelarla en Meta Business Support Home →
                                «Template Category Updates».
                            </p>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Revisar el texto</AlertDialogCancel>
                    <AlertDialogAction onClick={() => {
                        setConfirmCategory(false);
                        void submit().catch(() => undefined);
                    }}>
                        Entiendo, enviar a Meta
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
        </>
    );
};

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

const templateStatusTone =(status: WhatsappTemplateStatus): 'success' | 'warning' | 'danger' | 'neutral' => {
    if (status === 'APPROVED') return 'success';
    if (status === 'PENDING' || status === 'IN_APPEAL') return 'warning';
    if (status === 'REJECTED' || status === 'DISABLED' || status === 'PAUSED') return 'danger';
    return 'neutral';
};

interface WhatsappTemplatesTabProps {
    account: WhatsappCloudAccount | null;
    templates: WhatsappTemplate[];
    actions: CampaignActions;
    locked: boolean;
    organizationId: string;
}

export const WhatsappTemplatesTab = ({ account, templates, actions, locked, organizationId }: WhatsappTemplatesTabProps) => {
    const [editor, setEditor] = useState<{ open: boolean; template: WhatsappTemplate | null; key: number }>({ open: false, template: null, key: 0 });
    const [toDelete, setToDelete] = useState<WhatsappTemplate | null>(null);
    const openEditor = (template: WhatsappTemplate | null) => setEditor((current) => ({ open: true, template, key: current.key + 1 }));

    return (
        <div className="space-y-4">
            <WhatsappCloudAccountCard key={account?.phoneNumberId ?? 'new'} account={account} actions={actions} disabled={locked} />

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h3 className="text-base font-semibold text-[#071D4F]">Plantillas</h3>
                    <p className="text-sm text-muted-foreground">Solo las aprobadas se pueden usar en una campaña de más de 24 horas.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={locked || !account || actions.syncTemplates.isPending}
                        onClick={() => actions.syncTemplates.mutate()}>
                        {actions.syncTemplates.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                        Traer de Meta y actualizar estados
                    </Button>
                    <Button type="button" disabled={locked || !account} onClick={() => openEditor(null)}>
                        <Plus className="mr-2 h-4 w-4" /> Nueva plantilla
                    </Button>
                </div>
            </div>

            {templates.length === 0 ? (
                <EmptyState icon={FileText} title="Todavía no tienes plantillas"
                    description="Crea una aquí o, si ya tienes plantillas en Meta Business, tráelas con «Traer de Meta»." />
            ) : (
                <div className="grid gap-3 md:grid-cols-2">
                    {templates.map((template) => {
                        const reclassified = template.category && template.categoryRequested && template.category !== template.categoryRequested;
                        return (
                            <Card key={template.id}>
                                <CardContent className="space-y-3 p-4">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="truncate font-semibold text-[#071D4F]">{template.name}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {TEMPLATE_LANGUAGES.find((language) => language.code === template.language)?.label ?? template.language}
                                                {' · '}
                                                {template.category ? TEMPLATE_CATEGORY_LABELS[template.category] : 'Sin categoría'}
                                                {template.origin === 'meta' ? ' · creada en Meta' : ''}
                                            </p>
                                        </div>
                                        <StatusBadge tone={templateStatusTone(template.status)}>{TEMPLATE_STATUS_LABELS[template.status]}</StatusBadge>
                                    </div>
                                    {reclassified && template.category && template.categoryRequested && (
                                        <p className="flex items-start gap-1.5 text-xs text-amber-900">
                                            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                            Pediste {TEMPLATE_CATEGORY_LABELS[template.categoryRequested]}, pero Meta la clasificó como{' '}
                                            {TEMPLATE_CATEGORY_LABELS[template.category]}. Su costo es el de esa categoría.
                                        </p>
                                    )}
                                    {template.status === 'REJECTED' && (
                                        <p className="text-xs text-destructive">
                                            {TEMPLATE_REJECTION_LABELS[template.rejectedReason ?? 'NONE'] ?? template.rejectedReason}
                                            {' '}Edítala y vuelve a enviarla.
                                        </p>
                                    )}
                                    <p className="line-clamp-3 whitespace-pre-wrap text-sm text-[#5F6F8C]">{template.bodyText}</p>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs text-muted-foreground">
                                            {template.lastSyncedAt ? `Revisado ${formatDateTime(template.lastSyncedAt)}` : ''}
                                        </span>
                                        <div className="flex gap-1">
                                            <Button type="button" size="sm" variant="ghost" disabled={locked || actions.refreshTemplate.isPending}
                                                onClick={() => actions.refreshTemplate.mutate(template.id)} aria-label="Actualizar estado">
                                                <RefreshCw className="h-4 w-4" />
                                            </Button>
                                            <Button type="button" size="sm" variant="ghost" disabled={locked || !template.metaTemplateId}
                                                onClick={() => openEditor(template)} aria-label="Editar">
                                                <Pencil className="h-4 w-4" />
                                            </Button>
                                            <Button type="button" size="sm" variant="ghost" disabled={locked}
                                                onClick={() => setToDelete(template)} aria-label="Eliminar">
                                                <Trash2 className="h-4 w-4 text-destructive" />
                                            </Button>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}

            {editor.open && (
                <TemplateEditorDialog key={editor.key} open={editor.open} template={editor.template} actions={actions}
                    organizationId={organizationId}
                    onOpenChange={(open) => setEditor((current) => ({ ...current, open }))} />
            )}

            <AlertDialog open={Boolean(toDelete)} onOpenChange={(open) => !open && setToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Eliminar «{toDelete?.name}»?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Se borra también en Meta, en todos sus idiomas. Meta no deja reutilizar ese nombre durante 30 días.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                            if (toDelete) actions.deleteTemplate.mutate(toDelete.id);
                            setToDelete(null);
                        }}>
                            Eliminar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
