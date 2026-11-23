import { type ChangeEvent, type MouseEvent as ReactMouseEvent, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    Bold,
    Copy,
    ImagePlus,
    Link2,
    Loader2,
    Mail,
    Monitor,
    Pencil,
    Plus,
    Send,
    Smartphone,
    Trash2,
} from 'lucide-react';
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState } from '@/shared/ui/brand';
import { formatDateTime } from '@/lib/leadDisplay';
import {
    assessEmailContentRisk,
    createEmailBlock,
    createStarterEmailTemplate,
    DEFAULT_EMAIL_ACCENT_COLOR,
    EMAIL_BLOCK_LABELS,
    EMAIL_TEMPLATE_LIMITS,
    EMAIL_VARIABLE_PRESETS,
    type EmailBlock,
    type EmailBlockType,
    type EmailTemplateDraft,
    extractEmailTemplateVariableKeys,
    renderEmailTemplate,
    sampleEmailTemplateValues,
    validateEmailTemplate,
} from '@/domain/campaigns/emailTemplate';
import type { EmailCampaignReadiness } from '@/domain/campaigns/emailCampaignQuota';
import type { EmailTemplate } from '@/infrastructure/supabase/CampaignsClient';
import type { EmailCampaignActions } from '../hooks/useEmailCampaigns';

/**
 * Plantillas de Campañas por correo (/campanas?tab=plantillas-correo).
 * El negocio arma el correo con bloques; nunca escribe HTML. La vista previa
 * usa renderEmailTemplate, la misma función con la que el worker envía.
 * Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §5.
 */

// ---------------------------------------------------------------------------
// Vista previa
// ---------------------------------------------------------------------------

interface EmailPreviewProps {
    draft: EmailTemplateDraft;
    values: Record<string, string>;
    businessName: string;
    senderName?: string;
    audienceSource?: 'conversations' | 'import';
}

export const EmailPreview = ({ draft, values, businessName, senderName, audienceSource = 'conversations' }: EmailPreviewProps) => {
    const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
    const rendered = useMemo(() => renderEmailTemplate(draft, values, {
        businessName,
        unsubscribeUrl: 'https://simplialeads.com/baja',
        audienceSource,
        showMissingAsPlaceholder: true,
    }), [draft, values, businessName, audienceSource]);
    return (
        <div className="space-y-2">
            <div className="flex gap-1 rounded-lg bg-muted/40 p-1 text-xs">
                {([['desktop', 'Escritorio', Monitor], ['mobile', 'Celular', Smartphone]] as const).map(([value, label, Icon]) => (
                    <button key={value} type="button" onClick={() => setDevice(value)}
                        className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 ${device === value ? 'bg-white font-semibold text-[#071D4F] shadow-sm' : 'text-muted-foreground'}`}>
                        <Icon className="h-3.5 w-3.5" /> {label}
                    </button>
                ))}
            </div>
            {/* Cómo se ve en la bandeja de entrada, antes de abrirlo. */}
            <div className="rounded-xl border border-border bg-white p-3">
                <p className="truncate text-sm font-semibold text-[#071D4F]">{senderName?.trim() || businessName || 'Tu negocio'}</p>
                <p className="truncate text-sm">
                    <span className="font-medium text-[#071D4F]">{rendered.subject || '(sin asunto)'}</span>
                    {rendered.preheader && <span className="text-muted-foreground"> — {rendered.preheader}</span>}
                </p>
            </div>
            <div className="mx-auto overflow-hidden rounded-xl border border-border bg-white" style={{ maxWidth: device === 'mobile' ? 375 : '100%' }}>
                {/* sandbox vacío: sin scripts ni navegación; solo se ve. */}
                <iframe title="Vista previa del correo" sandbox="" srcDoc={rendered.html} className="h-[520px] w-full bg-white" />
            </div>
        </div>
    );
};

// ---------------------------------------------------------------------------
// Imágenes: se comprimen en el navegador antes de subirlas (máx. 1 MB, 1200 px)
// ---------------------------------------------------------------------------

const MAX_UPLOAD_BYTES = 1_048_576;
const MAX_IMAGE_WIDTH = 1200;

const readAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.readAsDataURL(blob);
});

const prepareImageForUpload = async (file: File): Promise<string> => {
    if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) throw new Error('Solo se aceptan imágenes JPG, PNG, GIF o WEBP.');
    // Un GIF animado o una imagen ya liviana se sube tal cual.
    if (file.type === 'image/gif' || (file.size <= MAX_UPLOAD_BYTES && file.size <= 400_000)) {
        if (file.size > MAX_UPLOAD_BYTES) throw new Error('La imagen pesa más de 1 MB.');
        return readAsDataUrl(file);
    }
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo preparar la imagen.');
    // Fondo blanco: el JPG no tiene transparencia.
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.72, 0.6]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= MAX_UPLOAD_BYTES) return readAsDataUrl(blob);
    }
    throw new Error('No se pudo reducir la imagen a menos de 1 MB. Prueba con una más pequeña.');
};

const ImageUploadButton = ({ actions, onUploaded, disabled }: {
    actions: EmailCampaignActions;
    onUploaded: (url: string) => void;
    disabled?: boolean;
}) => {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [error, setError] = useState('');
    return (
        <div className="space-y-1">
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden"
                onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    setError('');
                    try {
                        const dataBase64 = await prepareImageForUpload(file);
                        const result = await actions.uploadAsset.mutateAsync(dataBase64);
                        onUploaded(result.url);
                    } catch (uploadError) {
                        setError(uploadError instanceof Error ? uploadError.message : 'No se pudo subir la imagen.');
                    }
                }} />
            <Button type="button" size="sm" variant="outline" disabled={disabled || actions.uploadAsset.isPending}
                onClick={() => inputRef.current?.click()}>
                {actions.uploadAsset.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}
                Subir imagen
            </Button>
            {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
    );
};

// ---------------------------------------------------------------------------
// Editor de una plantilla
// ---------------------------------------------------------------------------

type FieldKey = 'subject' | 'preheader' | 'footer' | `block:${string}:text` | `block:${string}:alt`;

let blockSequence = 0;
const nextBlockId = () => {
    blockSequence += 1;
    return `b${Date.now().toString(36)}${blockSequence}`;
};

interface EmailTemplateEditorDialogProps {
    open: boolean;
    template: EmailTemplate | null;
    businessName: string;
    readiness: EmailCampaignReadiness | undefined;
    actions: EmailCampaignActions;
    onOpenChange: (open: boolean) => void;
}

export const EmailTemplateEditorDialog = ({ open, template, businessName, readiness, actions, onOpenChange }: EmailTemplateEditorDialogProps) => {
    const [draft, setDraft] = useState<EmailTemplateDraft>(() => template?.draft ?? createStarterEmailTemplate(businessName));
    const [previewMode, setPreviewMode] = useState<'with' | 'without'>('with');
    const [busy, setBusy] = useState(false);
    const issues = validateEmailTemplate(draft);
    const warnings = assessEmailContentRisk(draft);
    const keys = extractEmailTemplateVariableKeys(draft);
    const previewValues = previewMode === 'with' ? sampleEmailTemplateValues(keys, businessName) : {};
    const canSendTest = Boolean(readiness?.connected) && readiness?.blockReason !== 'email_auth_failed' && readiness?.blockReason !== 'email_blocked';

    const updateBlock = (id: string, patch: Partial<EmailBlock>) =>
        setDraft((current) => ({
            ...current,
            blocks: current.blocks.map((block) => (block.id === id ? { ...block, ...patch } as EmailBlock : block)),
        }));
    const moveBlock = (id: string, direction: -1 | 1) => setDraft((current) => {
        const index = current.blocks.findIndex((block) => block.id === id);
        const target = index + direction;
        if (index < 0 || target < 0 || target >= current.blocks.length) return current;
        const blocks = [...current.blocks];
        [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
        return { ...current, blocks };
    });
    const removeBlock = (id: string) => setDraft((current) => ({ ...current, blocks: current.blocks.filter((block) => block.id !== id) }));
    const addBlock = (type: EmailBlockType) => setDraft((current) => ({ ...current, blocks: [...current.blocks, createEmailBlock(type, nextBlockId())] }));

    const fieldValue = (field: FieldKey): string => {
        if (field === 'subject') return draft.subject;
        if (field === 'preheader') return draft.preheader;
        if (field === 'footer') return draft.design.footerText;
        const [, id, prop] = field.split(':');
        const block = draft.blocks.find((item) => item.id === id);
        if (!block) return '';
        if (prop === 'alt' && block.type === 'image') return block.alt;
        return 'text' in block ? block.text : '';
    };
    const setFieldValue = (field: FieldKey, value: string) => {
        if (field === 'subject') setDraft((current) => ({ ...current, subject: value }));
        else if (field === 'preheader') setDraft((current) => ({ ...current, preheader: value }));
        else if (field === 'footer') setDraft((current) => ({ ...current, design: { ...current.design, footerText: value } }));
        else {
            const [, id, prop] = field.split(':');
            updateBlock(id, prop === 'alt' ? { alt: value } as Partial<EmailBlock> : { text: value } as Partial<EmailBlock>);
        }
    };

    /** Inserta en el campo que tiene el foco (los botones no se lo quitan: onMouseDown evita el blur). */
    const insertAtCursor = (snippet: string, wrap?: [string, string]) => {
        const element = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
        const field = element?.dataset?.emailField as FieldKey | undefined;
        if (!element || !field) return;
        const current = fieldValue(field);
        const start = element.selectionStart ?? current.length;
        const end = element.selectionEnd ?? start;
        const selected = current.slice(start, end);
        const insert = wrap ? `${wrap[0]}${selected || snippet}${wrap[1]}` : snippet;
        setFieldValue(field, current.slice(0, start) + insert + current.slice(end));
        requestAnimationFrame(() => {
            element.focus();
            const caret = start + insert.length;
            element.setSelectionRange(caret, caret);
        });
    };

    const save = async () => {
        setBusy(true);
        try {
            if (template) await actions.updateTemplate.mutateAsync({ templateId: template.id, template: draft });
            else await actions.createTemplate.mutateAsync(draft);
            onOpenChange(false);
        } catch {
            // El toast ya lo mostró la mutación.
        } finally {
            setBusy(false);
        }
    };

    const keepFocus = (event: ReactMouseEvent) => event.preventDefault();
    const fieldProps = (field: FieldKey) => ({
        'data-email-field': field,
        value: fieldValue(field),
        onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setFieldValue(field, event.target.value),
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-6xl flex-col">
                <DialogHeader>
                    <DialogTitle>{template ? `Editar «${template.name}»` : 'Nueva plantilla de correo'}</DialogTitle>
                    <DialogDescription>
                        Arma el correo con bloques. Lo que ves a la derecha es exactamente lo que llega: el pie con la baja lo agrega
                        SimpliaLeads y no se puede quitar.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto pr-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
                    <div className="space-y-5">
                        <section className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="tpl-name">Nombre de la plantilla (solo lo ves tú)</Label>
                                <Input id="tpl-name" value={draft.name} maxLength={EMAIL_TEMPLATE_LIMITS.name}
                                    onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                                    placeholder="Ej. Promo de noviembre" />
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="tpl-subject">Asunto</Label>
                                <Input id="tpl-subject" maxLength={EMAIL_TEMPLATE_LIMITS.subject} placeholder="Ej. {{nombre}}, tenemos algo para ti"
                                    {...fieldProps('subject')} />
                            </div>
                            <div className="space-y-1.5 sm:col-span-2">
                                <Label htmlFor="tpl-preheader">Texto de vista previa</Label>
                                <Input id="tpl-preheader" maxLength={EMAIL_TEMPLATE_LIMITS.preheader}
                                    placeholder="Lo que se lee junto al asunto en la bandeja" {...fieldProps('preheader')} />
                            </div>
                        </section>

                        <section className="space-y-2">
                            <p className="text-sm font-medium">Datos del lead</p>
                            <p className="text-xs text-muted-foreground">
                                Pon el cursor en un texto y toca un dato para insertarlo. En cada campaña eliges de dónde sale y qué hacer
                                si alguien no lo tiene.
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {EMAIL_VARIABLE_PRESETS.map((preset) => (
                                    <Button key={preset.key} type="button" size="sm" variant="outline" className="h-7 rounded-full text-xs"
                                        onMouseDown={keepFocus} onClick={() => insertAtCursor(`{{${preset.key}}}`)}>
                                        + {preset.label}
                                    </Button>
                                ))}
                            </div>
                        </section>

                        <section className="space-y-3">
                            <p className="text-sm font-medium">Contenido</p>
                            {draft.blocks.map((block, index) => (
                                <div key={block.id} className="space-y-2 rounded-xl border border-border p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs font-semibold uppercase tracking-wide text-[#5F6F8C]">
                                            {index + 1}. {EMAIL_BLOCK_LABELS[block.type]}
                                        </p>
                                        <div className="flex gap-1">
                                            <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="Subir bloque"
                                                disabled={index === 0} onClick={() => moveBlock(block.id, -1)}><ArrowUp className="h-4 w-4" /></Button>
                                            <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="Bajar bloque"
                                                disabled={index === draft.blocks.length - 1} onClick={() => moveBlock(block.id, 1)}><ArrowDown className="h-4 w-4" /></Button>
                                            <Button type="button" size="icon" variant="ghost" className="h-7 w-7" aria-label="Quitar bloque"
                                                onClick={() => removeBlock(block.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                        </div>
                                    </div>
                                    {block.type === 'heading' && (
                                        <Input maxLength={EMAIL_TEMPLATE_LIMITS.heading} placeholder="Título" {...fieldProps(`block:${block.id}:text`)} />
                                    )}
                                    {block.type === 'paragraph' && (
                                        <div className="space-y-1.5">
                                            <Textarea rows={4} maxLength={EMAIL_TEMPLATE_LIMITS.paragraph} placeholder="Escribe el mensaje…"
                                                {...fieldProps(`block:${block.id}:text`)} />
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onMouseDown={keepFocus}
                                                    onClick={() => insertAtCursor('texto', ['**', '**'])}>
                                                    <Bold className="mr-1 h-3.5 w-3.5" /> Negrita
                                                </Button>
                                                <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onMouseDown={keepFocus}
                                                    onClick={() => insertAtCursor('texto del enlace', ['[', '](https://)'])}>
                                                    <Link2 className="mr-1 h-3.5 w-3.5" /> Enlace
                                                </Button>
                                                <span className="text-[11px] text-muted-foreground">
                                                    **negrita** · [texto](https://…)
                                                </span>
                                            </div>
                                        </div>
                                    )}
                                    {block.type === 'button' && (
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            <Input maxLength={EMAIL_TEMPLATE_LIMITS.buttonText} placeholder="Texto del botón"
                                                {...fieldProps(`block:${block.id}:text`)} />
                                            <Input value={block.url} placeholder="https://tu-sitio.com" inputMode="url"
                                                onChange={(event) => updateBlock(block.id, { url: event.target.value })} />
                                        </div>
                                    )}
                                    {block.type === 'image' && (
                                        <div className="space-y-2">
                                            <div className="flex flex-wrap items-start gap-2">
                                                <ImageUploadButton actions={actions} onUploaded={(url) => updateBlock(block.id, { url })} />
                                                <Input className="min-w-[200px] flex-1" value={block.url} placeholder="…o pega un enlace https"
                                                    onChange={(event) => updateBlock(block.id, { url: event.target.value })} />
                                            </div>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                <Input maxLength={EMAIL_TEMPLATE_LIMITS.alt} placeholder="Descripción (si no carga la imagen)"
                                                    {...fieldProps(`block:${block.id}:alt`)} />
                                                <Input value={block.link} placeholder="Enlace al tocarla (opcional)" inputMode="url"
                                                    onChange={(event) => updateBlock(block.id, { link: event.target.value })} />
                                            </div>
                                        </div>
                                    )}
                                    {block.type === 'divider' && <hr className="border-border" />}
                                </div>
                            ))}
                            <div className="flex flex-wrap gap-2">
                                {(Object.keys(EMAIL_BLOCK_LABELS) as EmailBlockType[]).map((type) => (
                                    <Button key={type} type="button" size="sm" variant="outline" onClick={() => addBlock(type)}
                                        disabled={draft.blocks.length >= EMAIL_TEMPLATE_LIMITS.blocks}>
                                        <Plus className="mr-1 h-4 w-4" /> {EMAIL_BLOCK_LABELS[type]}
                                    </Button>
                                ))}
                            </div>
                        </section>

                        <section className="space-y-3">
                            <p className="text-sm font-medium">Diseño y firma</p>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="tpl-color">Color de botones y enlaces</Label>
                                    <div className="flex items-center gap-2">
                                        <input id="tpl-color" type="color" className="h-9 w-12 cursor-pointer rounded border border-border bg-white"
                                            value={/^#[0-9a-fA-F]{6}$/.test(draft.design.accentColor) ? draft.design.accentColor : DEFAULT_EMAIL_ACCENT_COLOR}
                                            onChange={(event) => setDraft((current) => ({ ...current, design: { ...current.design, accentColor: event.target.value } }))} />
                                        <Input value={draft.design.accentColor} maxLength={7}
                                            onChange={(event) => setDraft((current) => ({ ...current, design: { ...current.design, accentColor: event.target.value } }))} />
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <Label>Logo (opcional)</Label>
                                    <div className="flex flex-wrap items-start gap-2">
                                        <ImageUploadButton actions={actions}
                                            onUploaded={(url) => setDraft((current) => ({ ...current, design: { ...current.design, logoUrl: url } }))} />
                                        {draft.design.logoUrl && (
                                            <Button type="button" size="sm" variant="ghost"
                                                onClick={() => setDraft((current) => ({ ...current, design: { ...current.design, logoUrl: '' } }))}>
                                                Quitar logo
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-1.5 sm:col-span-2">
                                    <Label htmlFor="tpl-footer">Firma: dirección, teléfono, redes</Label>
                                    <Textarea id="tpl-footer" rows={3} maxLength={EMAIL_TEMPLATE_LIMITS.footerText} {...fieldProps('footer')} />
                                    <p className="text-xs text-muted-foreground">
                                        Poner tu dirección y teléfono ayuda a que el correo no termine en spam.
                                    </p>
                                </div>
                            </div>
                        </section>

                        {issues.length > 0 && (
                            <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                {issues.map((issue) => <li key={`${issue.field}-${issue.message}`}>• {issue.message}</li>)}
                            </ul>
                        )}
                        {warnings.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-[#DFDDED] bg-[#F5F5F8] p-3 text-xs text-[#5F6F8C]">
                                <p className="flex items-center gap-1.5 font-semibold text-[#071D4F]">
                                    <AlertTriangle className="h-3.5 w-3.5 text-[#773AFB]" /> Para que no llegue a spam
                                </p>
                                {warnings.map((warning) => <p key={warning}>• {warning}</p>)}
                            </div>
                        )}
                    </div>

                    <div className="space-y-2 lg:sticky lg:top-0 lg:self-start">
                        <div className="flex gap-1 rounded-lg bg-muted/40 p-1 text-xs">
                            {([['with', 'Tiene los datos'], ['without', 'Le faltan datos']] as const).map(([value, label]) => (
                                <button key={value} type="button" onClick={() => setPreviewMode(value)}
                                    className={`flex-1 rounded-md px-2 py-1 ${previewMode === value ? 'bg-white font-semibold text-[#071D4F] shadow-sm' : 'text-muted-foreground'}`}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        {previewMode === 'without' && keys.length > 0 && (
                            <p className="text-xs text-muted-foreground">
                                [{keys.join('], [')}] marcan los datos que faltan. En la campaña eliges si usar un texto de respaldo o no enviarle.
                            </p>
                        )}
                        <EmailPreview draft={draft} values={previewValues} businessName={businessName} />
                        <Button type="button" variant="outline" className="w-full"
                            disabled={!canSendTest || issues.some((issue) => issue.field !== 'name') || actions.sendTest.isPending}
                            onClick={() => actions.sendTest.mutate({ template: { ...draft, name: draft.name.trim() || 'Prueba' }, templateId: template?.id ?? null })}>
                            {actions.sendTest.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            Enviarme una prueba
                        </Button>
                        <p className="text-[11px] text-muted-foreground">
                            {canSendTest
                                ? `Llega a tu correo con «[Prueba]» en el asunto. Cuenta en el cupo del día (${readiness?.testEmailsToday ?? 0} de ${readiness?.testEmailsPerDay ?? 10} pruebas usadas).`
                                : 'Para enviarte una prueba, conecta primero el correo de tu negocio en Integraciones → Correo.'}
                        </p>
                    </div>
                </div>

                <DialogFooter className="gap-2">
                    <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cerrar</Button>
                    <Button type="button" disabled={busy || issues.length > 0} onClick={() => void save()}>
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {template ? 'Guardar cambios' : 'Guardar plantilla'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

// ---------------------------------------------------------------------------
// Pestaña «Plantillas de correo»
// ---------------------------------------------------------------------------

interface EmailTemplatesTabProps {
    templates: EmailTemplate[];
    readiness: EmailCampaignReadiness | undefined;
    actions: EmailCampaignActions;
    locked: boolean;
}

export const EmailTemplatesTab = ({ templates, readiness, actions, locked }: EmailTemplatesTabProps) => {
    const [editor, setEditor] = useState<{ open: boolean; template: EmailTemplate | null; key: number }>({ open: false, template: null, key: 0 });
    const [toDelete, setToDelete] = useState<EmailTemplate | null>(null);
    const businessName = readiness?.businessName ?? '';
    const open = (template: EmailTemplate | null) => setEditor((current) => ({ open: true, template, key: current.key + 1 }));

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-2xl text-sm text-muted-foreground">
                    Arma tus correos con bloques (título, texto, botón, imagen) y los datos de cada lead. No necesitan aprobación:
                    se usan apenas los guardas.
                </p>
                <Button type="button" disabled={locked} onClick={() => open(null)}>
                    <Plus className="mr-2 h-4 w-4" /> Nueva plantilla
                </Button>
            </div>

            {templates.length === 0 ? (
                <EmptyState icon={Mail} title="Todavía no tienes plantillas de correo"
                    description="Crea una para usarla en tus campañas por correo." />
            ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                    {templates.map((template) => (
                        <Card key={template.id}>
                            <CardContent className="space-y-2 p-4">
                                <div className="min-w-0">
                                    <p className="truncate font-semibold text-[#071D4F]">{template.name}</p>
                                    <p className="truncate text-sm text-[#5F6F8C]">{template.subject}</p>
                                </div>
                                {template.variables.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                        {template.variables.map((key) => (
                                            <span key={key} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{`{{${key}}}`}</span>
                                        ))}
                                    </div>
                                )}
                                <p className="text-xs text-muted-foreground">Editada {formatDateTime(template.updatedAt)}</p>
                                <div className="flex flex-wrap gap-1.5">
                                    <Button type="button" size="sm" variant="outline" disabled={locked} onClick={() => open(template)}>
                                        <Pencil className="mr-1.5 h-4 w-4" /> Editar
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" disabled={locked || actions.duplicateTemplate.isPending}
                                        onClick={() => actions.duplicateTemplate.mutate(template.id)}>
                                        <Copy className="mr-1.5 h-4 w-4" /> Duplicar
                                    </Button>
                                    <Button type="button" size="sm" variant="ghost" disabled={locked} aria-label="Eliminar plantilla"
                                        onClick={() => setToDelete(template)}>
                                        <Trash2 className="h-4 w-4 text-destructive" />
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            {editor.open && (
                <EmailTemplateEditorDialog key={editor.key} open={editor.open} template={editor.template} businessName={businessName}
                    readiness={readiness} actions={actions} onOpenChange={(value) => setEditor((current) => ({ ...current, open: value }))} />
            )}

            <AlertDialog open={Boolean(toDelete)} onOpenChange={(value) => !value && setToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Eliminar «{toDelete?.name}»?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Las campañas que ya salieron conservan su copia. No se puede eliminar si una campaña en borrador, programada o
                            pausada la usa.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Volver</AlertDialogCancel>
                        <AlertDialogAction onClick={() => {
                            if (toDelete) actions.archiveTemplate.mutate(toDelete.id);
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
