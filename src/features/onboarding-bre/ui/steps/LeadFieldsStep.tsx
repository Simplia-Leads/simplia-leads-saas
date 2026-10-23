import { useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type BreLeadCaptureFieldV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { DEFAULT_LEAD_FIELDS, OPERATIONAL_INFO_SEALS, enforceMeetingRequiredLeadFields, isMeetingRequiredLeadField, normalizeLeadCaptureFieldLabel, normalizeLeadCaptureFieldsForUi, validateLeadCaptureFields } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, staggerDelay, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { LeadFieldsChatPreview } from "@/shared/ui/onboarding/examples/LeadFieldsChatPreview";
import { LeadFieldConditionControl } from "@/shared/ui/onboarding/LeadFieldConditionControl";
import { leadFieldConditionOptions, leadFieldConditionSummary } from "@/domain/bre/leadFieldConditions";

const STANDARD_FIELD_KEYS = ["full_name", "phone", "email", "national_id", "age", "city"] as const;
const SUB_STEPS = [...STANDARD_FIELD_KEYS, "propios"] as const;

export const LeadFieldsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    const showInternalKey = role === "platform_admin" && !isAdminViewingAs;
    const queryClient = useQueryClient();
    const objective = project.operationalObjective?.objective;
    // El texto de este paso nombra "cita" o "reunión" según lo que el negocio
    // eligió en "Qué quieres lograr", en vez de hablar en genérico.
    const objectiveWord = objective === "meetings" ? "reunión" : "cita";
    // Mostrar el interruptor "¿Es obligatorio...?" en cada uno de los 6 datos
    // estándar sugería que el negocio podía decidirlo en todos, cuando en la
    // práctica solo Nombre completo e Identificación lo son de verdad: los
    // demás o quedan fijos en opcional, o ya los fuerza el sistema (Correo y
    // Ciudad en reuniones, ver `isMeetingRequiredLeadField`). Mostrarlo de
    // todos modos invitaba a pensar que sí se podía activar. Un platform_admin
    // que NO está viendo como negocio (no view-as) sigue viéndolo siempre,
    // para poder revisar/depurar el dato real guardado.
    const showAdminOnlyFields = role === "platform_admin" && !isAdminViewingAs;
    const initialFields = useMemo(
        () => normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(
            project.leadCaptureFields.length ? project.leadCaptureFields : DEFAULT_LEAD_FIELDS,
            objective,
        )),
        [project.leadCaptureFields, objective],
    );
    // The draft replaces the old "reset fields when the project refetches"
    // effect, which silently threw away edits on every background refresh.
    const draft = useStepDraft<BreLeadCaptureFieldV1[]>(project.id, "lead_fields", initialFields);
    const fields = draft.value;
    const setFields = draft.setValue;
    const sub = useSubStep(SUB_STEPS);
    const errorRef = useRef<HTMLDivElement>(null);
    const [errors, setErrors] = useState<string[]>([]);
    // Datos propios abren/cierran como las tarjetas de Preguntas filtro: solo
    // el que se acaba de crear empieza abierto, el resto arranca cerrado —
    // antes cada dato propio mostraba siempre el formulario completo, sin
    // dónde colapsarlo ni un botón de eliminar visible sin desplazarse.
    const [expandedCustomKeys, setExpandedCustomKeys] = useState<Set<string>>(new Set());
    const toggleCustomExpanded = (identity: string) => setExpandedCustomKeys((current) => {
        const next = new Set(current);
        if (next.has(identity)) next.delete(identity);
        else next.add(identity);
        return next;
    });
    const removeCustomField = (index: number, identity: string) => {
        setFields((current) => current.filter((_, position) => position !== index));
        setExpandedCustomKeys((current) => {
            const next = new Set(current);
            next.delete(identity);
            return next;
        });
    };
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveLeadCaptureFields({
            projectId: project.id,
            fields: normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(fields, objective)),
        }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Datos guardados");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateField = (index: number, patch: Partial<BreLeadCaptureFieldV1>) => setFields((current) => current.map((field, fieldIndex) => {
        if (fieldIndex !== index) return field;
        const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
        const safePatch = isLocked ? { ...patch, enabled: true, required: true } : patch;
        const next = { ...field, ...safePatch };
        if (safePatch.enabled === false) {
            next.required = false;
            next.captureTiming = "when_scheduling";
            next.blocksEarlyFlow = false;
        }
        if (safePatch.required === false) {
            next.blocksEarlyFlow = false;
        }
        if (safePatch.captureTiming === "when_scheduling") {
            next.blocksEarlyFlow = false;
        }
        if (next.captureTiming === "conversation_start") {
            next.conditionCaptureVariable = null;
            next.conditionValues = [];
        }
        return normalizeLeadCaptureFieldLabel(next);
    }));
    const submit = () => {
        const nextErrors = validateLeadCaptureFields(fields, objective, project.qualifyingTree);
        setErrors(nextErrors);
        if (!nextErrors.length) {
            mutation.mutate();
            return;
        }
        // Sin llevar la vista al aviso, pulsar "Pedir estos datos" con un error
        // pendiente no mostraba nada: el error puede quedar fuera de pantalla.
        toast.error("Revisa los avisos marcados antes de continuar.");
        requestAnimationFrame(() => {
            errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            errorRef.current?.focus();
        });
    };

    const renderField = (field: BreLeadCaptureFieldV1, index: number) => {
        const isCustom = field.fieldKey === "custom";
        const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
        // Nombre completo e Identificación son los únicos datos que se pueden
        // pedir "al inicio de la conversación" (ver `showTiming` más abajo);
        // el resto siempre se pide al agendar, así que su texto lo dice así.
        const canAskAtStart = ["full_name", "national_id"].includes(field.fieldKey);
        // Los datos propios (field.fieldKey === "custom") los define el propio
        // negocio: no hay ningún sentido en el que el sistema "ya decida" si
        // son obligatorios, así que conservan el control de "obligatorio"
        // igual que Nombre completo e Identificación.
        //
        // Correo y Ciudad son distintos de Celular/Edad: solo ellos tienen una
        // lógica de bloqueo real (`isMeetingRequiredLeadField`), y esa lógica
        // depende del objetivo — en reuniones quedan fijos (activos y
        // obligatorios, no hay nada que decidir), en citas no. Por eso su
        // control se muestra o se oculta según `isLocked`, no de forma fija
        // como los demás.
        const canConfigureRequired = isCustom || canAskAtStart || (!isLocked && ["email", "city"].includes(field.fieldKey));
        const showRequiredControl = canConfigureRequired || showAdminOnlyFields;
        // Mientras el dato esté bloqueado (fijo, sin nada que decidir), ni
        // siquiera el interruptor "¿Quieres pedir este dato?" aporta algo —
        // queda reemplazado por el aviso de abajo ("Este dato es necesario
        // para enviar la invitación..."). Un platform_admin fuera de view-as
        // sigue viendo el estado real, igual que con "obligatorio".
        const showEnabledControl = !isLocked || showAdminOnlyFields;
        const showTiming = field.enabled && canAskAtStart && !field.conditionCaptureVariable;
        const asksAtStart = field.captureTiming === "conversation_start";
        const standardPosition = STANDARD_FIELD_KEYS.indexOf(field.fieldKey as (typeof STANDARD_FIELD_KEYS)[number]);
        // Identidad estable para el estado de apertura/cierre — igual que los
        // `nodeKey` del árbol de preguntas filtro, nunca se recalcula de lo
        // que el usuario escribe.
        const customIdentity = field.customKey || `custom-${index}`;
        const customExpanded = !isCustom || expandedCustomKeys.has(customIdentity);
        return (
            <div key={`${field.fieldKey}-${index}`} className="grid animate-fade-in gap-4 rounded-2xl border p-4 shadow-card transition-all duration-300 hover:shadow-card-hover sm:p-5 md:grid-cols-2" style={staggerDelay(index)}>
                {isCustom && (
                    <div className="flex items-center gap-2 md:col-span-2">
                        <Button type="button" variant="ghost" size="icon" aria-label={`${customExpanded ? "Cerrar" : "Abrir"} ${field.label || "dato propio"}`} aria-expanded={customExpanded} onClick={() => toggleCustomExpanded(customIdentity)}>
                            {customExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </Button>
                        <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium text-[#071D4F]" onClick={() => toggleCustomExpanded(customIdentity)}>
                            {field.label || "Dato sin nombre"}
                        </button>
                        <Button
                            type="button" variant="ghost" size="sm"
                            className="text-destructive hover:text-destructive"
                            aria-label={`Eliminar ${field.label || "dato propio"}`}
                            onClick={() => removeCustomField(index, customIdentity)}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </div>
                )}
                {customExpanded && <>
                {isCustom ? <div className="md:col-span-2 space-y-3">
                    <div className="grid gap-1.5">
                        <Label htmlFor={`lead-label-${index}`}>Nombre del dato que verá el cliente</Label>
                        <Input id={`lead-label-${index}`} value={field.label}
                            placeholder="Ej. profesión o cantidad de vehículos"
                            onChange={(event) => updateField(index, { label: event.target.value })} />
                        <p className="text-xs text-muted-foreground">Escribe solo el dato que quieres conocer; el asistente formulará la pregunta.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[minmax(220px,360px)_1fr]">
                        <div className="grid gap-1.5">
                            <Label>Tipo de respuesta</Label>
                            <Select value={field.valueType || "text"} onValueChange={(value) => updateField(index, {
                                valueType: value as BreLeadCaptureFieldV1["valueType"],
                                choiceOptions: value === "choice" ? (field.choiceOptions || []) : [],
                            })}>
                                <SelectTrigger aria-label="Tipo de respuesta"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="text">Texto libre</SelectItem><SelectItem value="number">Número</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <p className="self-end text-xs text-muted-foreground">
                            {field.valueType === "number" ? "Para cantidades, como número de vehículos o personas. No lo uses para teléfonos o identificaciones."
                                : "Para respuestas abiertas, como profesión o motivo de consulta."}
                        </p>
                    </div>
                    {showInternalKey && <details className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Identificador interno (avanzado)</summary>
                        <div className="mt-2 grid gap-1.5">
                            <Label htmlFor={`lead-key-${index}`}>Clave para guardar el dato</Label>
                            <Input id={`lead-key-${index}`} value={field.customKey || ""} placeholder="dato_1"
                                onChange={(event) => updateField(index, {
                                    customKey: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40),
                                })} />
                            <p>Se genera automáticamente y el cliente no la ve. Evita cambiarla después de usar el campo.</p>
                        </div>
                    </details>}
                </div> : <div className="space-y-2 md:col-span-2">
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Dato {standardPosition + 1} de {STANDARD_FIELD_KEYS.length}</p>
                    <h2 className="font-display text-xl font-bold text-[#071D4F]">{field.label}</h2>
                    <p className="text-sm leading-6 text-muted-foreground">{field.reason}</p>
                    {isLocked && <p className="text-xs font-medium text-primary">Este dato es necesario para enviar la invitación de una reunión y no puede desactivarse.</p>}
                </div>}
                {showEnabledControl && (
                <label className="flex min-h-14 items-start gap-3 rounded-xl border bg-white p-3 text-sm">
                    <Checkbox className="mt-0.5" checked={field.enabled} disabled={isLocked || (field.valueType === "file" && !field.enabled)} onCheckedChange={(checked) => updateField(index, { enabled: Boolean(checked), required: checked ? field.required : false })} />
                    <span><span className="block font-semibold text-[#071D4F]">¿Quieres pedir este dato?</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{canAskAtStart ? "Actívalo para que el asistente lo solicite durante el recorrido." : `Actívalo para que el asistente lo solicite cuando vaya a agendar la ${objectiveWord}.`}</span></span>
                </label>
                )}
                {showRequiredControl && (
                <label className="flex min-h-14 items-start gap-3 rounded-xl border bg-white p-3 text-sm">
                    <Checkbox className="mt-0.5" checked={field.required} disabled={!field.enabled || isLocked} onCheckedChange={(checked) => updateField(index, { required: Boolean(checked) })} />
                    <span><span className="block font-semibold text-[#071D4F]">¿Es obligatorio para reservar la {objectiveWord}?</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">Si es opcional, se pedirá igualmente para agendar la {objectiveWord}, pero el cliente podrá continuar sin compartirlo.</span></span>
                </label>
                )}
                {field.enabled && field.captureTiming === "when_scheduling" && (
                    <LeadFieldConditionControl
                        field={field}
                        qualifying={project.qualifyingTree}
                        disabled={isLocked}
                        lockedReason={isLocked ? "Este dato siempre se pide porque es necesario para crear y enviar la invitación de la reunión." : undefined}
                        onChange={(patch) => updateField(index, patch)}
                    />
                )}
                {field.enabled && !showTiming && field.captureTiming === "when_scheduling" && <div className="rounded-xl bg-muted/35 p-3 md:col-span-2"><p className="text-sm font-semibold text-[#071D4F]">Cuándo se pedirá</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Cuando el cliente vaya a agendar la {objectiveWord}.</p></div>}
                {showTiming && (
                    <div className="md:col-span-2 grid animate-fade-in gap-3 rounded-xl bg-muted/35 p-3 md:grid-cols-[minmax(240px,360px)_1fr]">
                        <div className="space-y-1">
                            <Label>Cuándo pedir este dato</Label>
                            <Select value={field.captureTiming || "when_scheduling"} onValueChange={(value) => updateField(index, { captureTiming: value as BreLeadCaptureFieldV1["captureTiming"] })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="when_scheduling">Cuando vaya a agendar</SelectItem>
                                    <SelectItem value="conversation_start">Al inicio de la conversación</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Al inicio se pide en la bienvenida, antes de las preguntas filtro. Si se pide al agendar, llega después de la rama de calificación y solo bloquea la confirmación cuando es obligatorio.</p>
                        </div>
                        {asksAtStart && field.required ? (
                            <div className="rounded-lg border bg-background p-3">
                                <label className="flex items-start gap-2 text-sm">
                                    <Checkbox checked={Boolean(field.blocksEarlyFlow)} onCheckedChange={(checked) => updateField(index, { blocksEarlyFlow: Boolean(checked) })} />
                                    <span>
                                        <span className="font-medium">Bloquear flujo si no entrega este dato al inicio</span>
                                        <span className="mt-1 block text-xs text-muted-foreground">Si queda desactivado, el asistente puede responder preguntas del negocio y volverá a pedir el dato antes de confirmar el agendamiento.</span>
                                    </span>
                                </label>
                            </div>
                        ) : !field.required && asksAtStart ? (
                            <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                Este dato se pedirá al inicio como dato opcional. Si el usuario no lo entrega, el asistente continuará el flujo y no lo usará como bloqueo.
                            </div>
                        ) : !field.required ? (
                            <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                Este dato se solicitará al agendar, pero el cliente podrá omitirlo y continuar el flujo normalmente.
                            </div>
                        ) : (
                            <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                Este dato será obligatorio al momento de agendar. No se convertirá en filtro bloqueante de bienvenida.
                            </div>
                        )}
                    </div>
                )}
                </>}
            </div>
        );
    };

    const indexed = fields.map((field, index) => ({ field, index }));
    const visible = indexed.filter(({ field }) => sub.current === "propios"
        ? field.fieldKey === "custom"
        : field.fieldKey === sub.current);
    const customCount = fields.filter((field) => field.fieldKey === "custom").length;
    const conditionOptions = leadFieldConditionOptions(project.qualifyingTree);
    const previewFields = fields
        .filter((field) => field.enabled && field.label.trim())
        .map((field) => ({
            label: field.label,
            required: field.required,
            atStart: field.captureTiming === "conversation_start",
            conditionLabel: leadFieldConditionSummary(field, conditionOptions),
        }));

    return (
        <StepFrame draft={draftStateOf(draft)} wide copy={objective === "meetings" ? { purpose: "Son los datos del cliente que tu asistente pide para confirmar la reunión y avisarte." } : undefined}>
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay />}
                <SubStepNav
                    current={sub.current}
                    onSelect={(key) => sub.go(key as (typeof SUB_STEPS)[number])}
                    items={[
                        ...STANDARD_FIELD_KEYS.map((key, index) => ({
                            key,
                            label: fields.find((field) => field.fieldKey === key)?.label || key,
                            done: sub.index > index,
                        })),
                        { key: "propios", label: customCount ? `Datos propios (${customCount})` : "Datos propios (opcional)", done: sub.current === "propios" && customCount > 0 },
                    ]}
                />
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)] lg:items-start">
                    {/* Avisos, botones y la ayuda viven en la columna de la
                        configuración: colgados de la grilla quedaban debajo de
                        la vista previa del chat, muy abajo en pantallas
                        angostas, donde todo se apila en una sola columna. */}
                    <div className="min-w-0 space-y-4">
                        <Card className="shadow-card animate-fade-in">
                            <CardContent className="space-y-3 pt-6">
                                <div className="flex items-start justify-between gap-2">
                                    <p className="text-sm text-muted-foreground">
                                        {sub.current !== "propios"
                                            ? `Revisa este dato, decide si quieres pedirlo y si será necesario para confirmar la ${objective === "meetings" ? "reunión" : "cita"}.`
                                            : "Agrega un dato que tu negocio necesite y que no esté en la lista estándar."}
                                    </p>
                                    <InfoSeal info={OPERATIONAL_INFO_SEALS.leadFields} />
                                </div>
                                {visible.map(({ field, index }) => renderField(field, index))}
                                {sub.current === "propios" && (
                                    <Button type="button" variant="outline" onClick={() => {
                                        const taken = new Set(fields.map((field) => field.customKey));
                                        let number = 1;
                                        while (taken.has(`dato_${number}`)) number += 1;
                                        const customKey = `dato_${number}`;
                                        setFields((current) => [...current, {
                                            fieldKey: "custom", customKey,
                                            label: "", enabled: true, required: false, captureTiming: "when_scheduling", blocksEarlyFlow: false,
                                            valueType: "text", choiceOptions: [], isSensitive: false,
                                            conditionCaptureVariable: null, conditionValues: [],
                                        }]);
                                        // El que se acaba de crear abre de inmediato; los demás se
                                        // quedan como estaban.
                                        setExpandedCustomKeys((current) => new Set(current).add(customKey));
                                    }}><Plus className="mr-2 h-4 w-4" />Agregar un dato propio</Button>
                                )}
                            </CardContent>
                        </Card>
                        {errors.length > 0 && (
                            <div ref={errorRef} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
                                <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa los datos</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>
                            </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" disabled={!sub.previous} onClick={() => sub.previous && sub.go(sub.previous)}><ChevronLeft className="mr-1 h-4 w-4" />Anterior</Button>
                            {sub.next ? (
                                <Button type="button" size="lg" className="min-h-12" onClick={() => sub.next && sub.go(sub.next)}>{sub.current === "city" ? "Revisar datos propios" : "Siguiente dato"}<ChevronRight className="ml-2 h-4 w-4" /></Button>
                            ) : (
                                <Button size="lg" className="min-h-12" disabled={mutation.isPending} onClick={submit}>
                                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                    Pedir estos datos
                                </Button>
                            )}
                        </div>
                        <Accordion type="single" collapsible className="rounded-2xl border border-border bg-white px-4">
                            <AccordionItem value="how" className="border-b-0">
                                <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">¿En qué orden pide los datos tu asistente?</AccordionTrigger>
                                <AccordionContent className="space-y-3 text-sm text-muted-foreground">
                                    <p><strong className="text-foreground">Orden del diálogo.</strong> Una duda concreta sobre productos se responde primero. Los datos «Al inicio» se piden después, uno por uno; solo «Bloquear flujo» pausa el avance comercial, sin impedir respuestas informativas. Si el lead pide cotización, asesoría o agenda, recorre la rama de preguntas filtro. Los datos «Cuando vaya a agendar» se solicitan antes de reservar. Un dato ya recibido no se repite.</p>
                                    <p><strong className="text-foreground">Regla por canal.</strong> Si el lead viene de WhatsApp, el asistente no pedirá teléfono salvo que lo marques estrictamente obligatorio.</p>
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>
                    <div className="space-y-2 lg:sticky lg:top-24">
                        <p className="text-sm font-semibold text-[#071D4F]">Así los pedirá tu asistente</p>
                        <LeadFieldsChatPreview fields={previewFields} businessName={project.name} isMeeting={objective === "meetings"} />
                    </div>
                </div>
            </div>
        </StepFrame>
    );
};
