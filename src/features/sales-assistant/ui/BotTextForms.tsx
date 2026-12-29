import { useState } from 'react';
import { ChevronDown, HelpCircle, Info, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EMOJI_MODE_OPTIONS, OPERATIONAL_INFO_SEALS } from '@/features/onboarding-bre/model/onboardingBreModel';
import { describeFaqTemplateUsage } from '@/domain/bre/faqTemplateUsage';
import { sectionTemplates } from '@/domain/bre/templateOrder';
import { parseRestrictions, restrictionsAreValid, serializeRestrictions } from '@/domain/bre/restrictions';
import { RestrictionsEditor } from '@/shared/ui/onboarding/RestrictionsEditor';
import { ToneAndEmojiPicker } from '@/shared/ui/onboarding/ToneAndEmojiPicker';
import { normalizeAddressForm } from '@/domain/bre/addressForm';
import { templateUsesCustomerName, templateVariableOptions } from '@/domain/bre/templateVariables';
import { TemplateMessagePreview, TemplateVariableEditor } from '@/shared/ui/forms/TemplateVariableEditor';
import {
    faqEntryIsComplete,
    parseFaqEntries,
    serializeFaqEntries,
    TEMPLATE_USAGE_HINTS,
    templateContentIsValid,
    templateRuntimeToEditorText,
    type BotFaqEntry,
    type BotSettings,
    type BotSettingsModuleKey,
    type BotTemplateEntry,
} from '../domain/botSettings';

type SaveHandler = (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;

interface FormShellProps {
    title: string;
    description: string;
    children: React.ReactNode;
}

const FormShell = ({ title, description, children }: FormShellProps) => (
    <Card>
        <CardHeader>
            <CardTitle className="text-base">{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
    </Card>
);

const SaveButton = ({ saving, disabled }: { saving: boolean; disabled?: boolean }) => (
    <Button type="submit" disabled={saving || disabled}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Guardar como borrador
    </Button>
);

export const BehaviorForm = ({
    behavior,
    saving,
    onSave,
}: { behavior: BotSettings['behavior']; saving: boolean; onSave: SaveHandler }) => {
    const [tone, setTone] = useState(behavior.tone);
    const [emojiMode, setEmojiMode] = useState(behavior.emojiMode);
    const [addressForm, setAddressForm] = useState(normalizeAddressForm(behavior.addressForm));
    const editedInOtherForm = behavior.templatesInOtherAddressForm ?? [];

    return (
        <FormShell
            title="Tono y emojis"
            description="Cómo se comunica tu asistente con los leads."
        >
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void onSave('behavior', { tone, emojiMode, addressForm }).catch(() => undefined);
                }}
            >
                <ToneAndEmojiPicker
                    value={emojiMode}
                    onChange={setEmojiMode}
                    options={EMOJI_MODE_OPTIONS}
                    addressForm={addressForm}
                    onAddressFormChange={setAddressForm}
                    infoSeal={OPERATIONAL_INFO_SEALS.stylePreference}
                    extra={(
                        <div className="space-y-4">
                            <div className="space-y-1">
                                <Label htmlFor="bot-tone">Tono de comunicación</Label>
                                <Textarea
                                    id="bot-tone"
                                    value={tone}
                                    onChange={(e) => setTone(e.target.value)}
                                    rows={3}
                                    placeholder="Ej.: profesional, cercano y comercial."
                                />
                            </div>
                            {editedInOtherForm.length > 0 && (
                                <div className="flex items-start gap-2 rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm text-[#5F6F8C]">
                                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#773AFB]" aria-hidden />
                                    <p>
                                        Estas plantillas las editaste a mano, así que el cambio de trato no las toca y
                                        siguen escritas en el otro trato: <strong>{editedInOtherForm.join(', ')}</strong>.
                                        Edítalas en «Plantillas» o restaura la original para que tomen el trato elegido.
                                    </p>
                                </div>
                            )}
                        </div>
                    )}
                />
                <SaveButton saving={saving} disabled={tone.trim().length < 3} />
            </form>
        </FormShell>
    );
};

export const FaqsForm = ({
    faqs,
    saving,
    onSave,
}: { faqs: string; saving: boolean; onSave: SaveHandler }) => {
    // El backend sigue recibiendo UN campo de texto: aquí solo se edita como
    // pares para que se vea qué es pregunta y qué es respuesta. La conversión
    // vive en el dominio (parseFaqEntries / serializeFaqEntries) y está testeada.
    const [entries, setEntries] = useState<BotFaqEntry[]>(() => parseFaqEntries(faqs));
    const [openIndex, setOpenIndex] = useState<number | null>(null);

    const update = (index: number, patch: Partial<BotFaqEntry>) =>
        setEntries((prev) => prev.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));

    const add = () => {
        setOpenIndex(entries.length);
        setEntries((prev) => [...prev, { question: '', answer: '' }]);
    };

    const completas = entries.filter(faqEntryIsComplete).length;
    const incompletas = entries.length - completas;

    return (
        <FormShell
            title="Preguntas frecuentes"
            description="Preguntas y respuestas aprobadas que tu asistente puede usar. Al guardar, estas reemplazan las FAQs actuales del asistente."
        >
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void onSave('faqs', { faqs: serializeFaqEntries(entries) }).catch(() => undefined);
                }}
            >
                {entries.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-8 text-center">
                        <HelpCircle className="mx-auto h-8 w-8 text-muted-foreground/60" />
                        <p className="mt-3 text-sm font-medium">Aún no hay preguntas frecuentes</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Añade las preguntas que más te hacen tus clientes y la respuesta que quieres que dé tu asistente.
                        </p>
                        <Button type="button" variant="outline" className="mt-4" onClick={add}>
                            <Plus className="mr-2 h-4 w-4" />Añadir la primera pregunta
                        </Button>
                    </div>
                ) : (
                    <ul className="space-y-2">
                        {entries.map((entry, index) => {
                            const abierta = openIndex === index;
                            const completa = faqEntryIsComplete(entry);
                            return (
                                <li key={index} className="overflow-hidden rounded-2xl border border-border bg-white shadow-card">
                                    <div className="flex items-start gap-2 p-3">
                                        <button
                                            type="button"
                                            className="flex min-w-0 flex-1 items-start gap-2 text-left"
                                            onClick={() => setOpenIndex(abierta ? null : index)}
                                            aria-expanded={abierta}
                                        >
                                            <ChevronDown
                                                className={`mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${abierta ? 'rotate-180' : ''}`}
                                            />
                                            <span className="min-w-0">
                                                <span className={`block truncate text-sm font-medium ${entry.question ? '' : 'text-muted-foreground'}`}>
                                                    {entry.question || 'Pregunta sin escribir'}
                                                </span>
                                                {!abierta && (
                                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                                        {entry.answer || 'Sin respuesta'}
                                                    </span>
                                                )}
                                            </span>
                                        </button>
                                        {!completa && (
                                            <Badge variant="outline" className="shrink-0 border-amber-400 text-amber-700">
                                                Incompleta
                                            </Badge>
                                        )}
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                                            aria-label={`Eliminar ${entry.question || 'pregunta sin escribir'}`}
                                            onClick={() => {
                                                setEntries((prev) => prev.filter((_, i) => i !== index));
                                                setOpenIndex(null);
                                            }}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>

                                    {abierta && (
                                        <div className="space-y-3 border-t bg-muted/20 p-3">
                                            <div className="space-y-1.5">
                                                <Label htmlFor={`faq-q-${index}`}>Pregunta</Label>
                                                <Input
                                                    id={`faq-q-${index}`}
                                                    value={entry.question}
                                                    onChange={(e) => update(index, { question: e.target.value })}
                                                    placeholder="¿Cuánto cuesta la consulta?"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label htmlFor={`faq-a-${index}`}>Respuesta</Label>
                                                <Textarea
                                                    id={`faq-a-${index}`}
                                                    value={entry.answer}
                                                    onChange={(e) => update(index, { answer: e.target.value })}
                                                    rows={3}
                                                    placeholder="La primera consulta es gratuita y dura 30 minutos."
                                                />
                                            </div>
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}

                {entries.length > 0 && (
                    <Button type="button" variant="outline" onClick={add}>
                        <Plus className="mr-2 h-4 w-4" />Añadir pregunta
                    </Button>
                )}

                <div className="flex flex-wrap items-center gap-3 border-t pt-4">
                    <SaveButton saving={saving} disabled={completas === 0} />
                    <p className="text-xs text-muted-foreground">
                        {completas === 0
                            ? 'Escribe al menos una pregunta con su respuesta para poder guardar.'
                            : `Se guardarán ${completas} ${completas === 1 ? 'pregunta' : 'preguntas'}.`}
                        {incompletas > 0 && ` ${incompletas} sin completar ${incompletas === 1 ? 'no se guardará' : 'no se guardarán'}.`}
                    </p>
                </div>
            </form>
        </FormShell>
    );
};

export const RestrictionsForm = ({
    restrictions,
    templates,
    businessName,
    saving,
    onSave,
}: {
    restrictions: BotSettings['restrictions'];
    templates?: BotTemplateEntry[];
    businessName?: string;
    saving: boolean;
    onSave: SaveHandler;
}) => {
    // Se guarda lo de siempre: un texto con una regla por línea. Aquí se edita como lista.
    const [items, setItems] = useState<string[]>(() => parseRestrictions(restrictions.general));
    const noHelp = templates?.find((template) => template.name === 'PLANTILLA_NO_AYUDA')?.content;

    return (
        <FormShell
            title="Restricciones"
            description="Lo que tu asistente nunca debe decir, prometer ni hacer en una conversación."
        >
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void onSave('restrictions', { restrictions: serializeRestrictions(items) }).catch(() => undefined);
                }}
            >
                <RestrictionsEditor items={items} onChange={setItems} businessName={businessName} template={noHelp} />
                <SaveButton saving={saving} disabled={!restrictionsAreValid(items)} />
            </form>
        </FormShell>
    );
};

export const TemplatesForm = ({
    templates,
    saving,
    onSave,
}: { templates: BotTemplateEntry[]; saving: boolean; onSave: SaveHandler }) => {
    const [selected, setSelected] = useState<string>(() => sectionTemplates(templates).priority[0]?.name ?? templates[0]?.name ?? '');
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const current = templates.find((template) => template.name === selected);
    const currentEditorContent = current ? templateRuntimeToEditorText(current.content) : '';
    const draft = current ? (drafts[current.name] ?? currentEditorContent) : '';
    const isDirty = Boolean(current && draft !== currentEditorContent);
    const isValid = templateContentIsValid(draft);
    const sections = sectionTemplates(templates);
    // FAQ: la plantilla se usa cuando el cliente hace esa pregunta, así que sale de la pregunta guardada.
    const usageOf = (template: BotTemplateEntry): string | undefined =>
        template.group === 'faq' ? describeFaqTemplateUsage(template.question) : TEMPLATE_USAGE_HINTS[template.name];
    const renderOption = (template: BotTemplateEntry) => (
        <SelectItem key={template.name} value={template.name}>
            <span className="block">
                {template.name}{template.hasOverride ? ' · editada' : ''}
            </span>
            {usageOf(template) && (
                <span className="block text-xs text-muted-foreground">{usageOf(template)}</span>
            )}
        </SelectItem>
    );

    return (
        <FormShell
            title="Plantillas de mensajes"
            description="Los mensajes que el asistente envía tal cual en cada situación. Puedes cambiar el texto; los datos del cliente, como [nombre], los completa el asistente al enviar."
        >
            <div className="space-y-4">
                <Select value={selected} onValueChange={setSelected}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Elige una plantilla" /></SelectTrigger>
                    <SelectContent>
                        <SelectGroup>
                            <SelectLabel>Las que más se cambian</SelectLabel>
                            {sections.priority.map(renderOption)}
                        </SelectGroup>
                        {sections.others.length > 0 && (
                            <SelectGroup>
                                <SelectSeparator />
                                <SelectLabel>Otras plantillas</SelectLabel>
                                {sections.others.map(renderOption)}
                            </SelectGroup>
                        )}
                        {sections.faqs.length > 0 && (
                            <SelectGroup>
                                <SelectSeparator />
                                <SelectLabel>FAQs</SelectLabel>
                                {sections.faqs.map(renderOption)}
                            </SelectGroup>
                        )}
                    </SelectContent>
                </Select>

                {/* Sin esto el negocio no puede saber qué momento gobierna cada
                    plantilla: los nombres se parecen mucho entre sí (las cuatro de
                    bienvenida, por ejemplo) y editar la equivocada parece un fallo
                    del sistema cuando en realidad el cambio sí se aplicó. */}
                {current && usageOf(current) && (
                    <p className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-[#071D4F]">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" />
                        <span><strong>Cuándo la usa el asistente:</strong> {usageOf(current)}</span>
                    </p>
                )}

                {current && (
                    <form
                        className="space-y-3"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void onSave('templates', {
                                overrides: [{ templateKey: current.name, content: draft }],
                            }).then(() => setDrafts((prev) => ({ ...prev, [current.name]: draft }))).catch(() => undefined);
                        }}
                    >
                        <Label htmlFor="bot-template-content">Mensaje</Label>
                        {/* Datos como piezas enteras (pedido del dueño, 2026-12-28): `[nombre]` se borra con una tecla y se
                            pone con un botón. La clave remonta el editor al cambiar de plantilla, con su cursor limpio. */}
                        <TemplateVariableEditor
                            key={current.name}
                            id="bot-template-content"
                            value={draft}
                            onChange={(next) => setDrafts((prev) => ({ ...prev, [current.name]: next }))}
                            variables={templateVariableOptions(currentEditorContent, draft)}
                            minRows={10}
                            aria-describedby="bot-template-help"
                            placeholder="Escribe el mensaje tal como quieres que lo vea el cliente. Usa Enter para separar líneas."
                        />
                        <div id="bot-template-help" className="space-y-1.5 rounded-md border border-[#DFDDED] bg-[#F5F5F8] p-3 text-xs leading-5 text-[#5F6F8C]">
                            <p>
                                <strong className="text-[#071D4F]">Datos del cliente.</strong> Toca un botón de arriba para
                                poner un dato donde está el cursor. En el texto se ve entre corchetes, como{' '}
                                <span className="rounded bg-[#773AFB]/15 px-1 font-medium text-[#4B22B8]">[nombre]</span>, y se
                                borra entero con una sola tecla.
                            </p>
                            <p>
                                Al enviar, el asistente cambia cada dato por el real. El nombre es el que el cliente escribió
                                en la conversación: si todavía no lo dio, esa parte no aparece y la frase queda bien escrita.
                            </p>
                            <p>
                                ¿Borraste un dato sin querer? Ctrl+Z lo devuelve. Usa Enter para separar líneas; el formato
                                técnico se arregla solo.
                            </p>
                        </div>
                        {templateUsesCustomerName(draft) && <TemplateMessagePreview text={draft} sampleName="Ana" />}
                        {!isValid && draft.trim().length > 0 && (
                            <p className="text-sm text-destructive">
                                La plantilla debe tener al menos 10 caracteres y no puede contener expresiones {'{{ }}'}.
                            </p>
                        )}
                        <div className="flex gap-2">
                            <SaveButton saving={saving} disabled={!isDirty || !isValid} />
                            {current.hasOverride && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={saving}
                                    onClick={() => {
                                        void onSave('templates', {
                                            overrides: [{ templateKey: current.name, content: '', reset: true }],
                                        }).then(() => setDrafts((prev) => {
                                            const next = { ...prev };
                                            delete next[current.name];
                                            return next;
                                        })).catch(() => undefined);
                                    }}
                                >
                                    <RotateCcw className="mr-1 h-4 w-4" />
                                    Restaurar original
                                </Button>
                            )}
                        </div>
                    </form>
                )}
            </div>
        </FormShell>
    );
};
