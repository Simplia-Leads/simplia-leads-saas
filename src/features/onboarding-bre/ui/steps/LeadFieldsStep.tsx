import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type BreLeadCaptureFieldV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { DEFAULT_LEAD_FIELDS, OPERATIONAL_INFO_SEALS, applyLeadFieldPatch, enforceMeetingRequiredLeadFields, newCustomLeadField, normalizeLeadCaptureFieldsForUi, validateLeadCaptureFields } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { LeadFieldCard, STANDARD_FIELD_KEYS } from "@/shared/ui/qualifying-flow/LeadFieldCard";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { LeadFieldsChatPreview } from "@/shared/ui/onboarding/examples/LeadFieldsChatPreview";
import { leadFieldConditionOptions, leadFieldConditionSummary } from "@/domain/bre/leadFieldConditions";
import { ConversationOptionsSubStep } from "@/features/onboarding-bre/ui/steps/conversation/ConversationOptionsSubStep";

// «como_conversa» (Plan 7, 2026-11-19): el último subpaso, después de guardar los datos.
const SUB_STEPS = [...STANDARD_FIELD_KEYS, "propios", "como_conversa"] as const;

/**
 * «Datos que pedirá» como paso propio. Desde 2026-10-26 solo aparece cuando el
 * negocio NO usa preguntas filtro: con preguntas, los mismos datos se eligen
 * dentro de «Qué preguntar antes» (generales + datos de cada ruta), con la
 * misma tarjeta (`LeadFieldCard`) y el mismo guardado de una sola tabla.
 */
export const LeadFieldsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    const showInternalKey = role === "platform_admin" && !isAdminViewingAs;
    const queryClient = useQueryClient();
    const objective = project.operationalObjective?.objective;
    // Un platform_admin que NO está viendo como negocio (no view-as) ve todos
    // los controles para revisar/depurar el dato real guardado.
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
    // «Cómo conversa» se abre con los datos ya guardados: su «Ahora no» avanza al siguiente paso.
    const [savedNow, setSavedNow] = useState(false);
    const canConverse = savedNow || (project.leadCaptureFields.length > 0 && !draft.dirty);
    useEffect(() => {
        if (sub.current === "como_conversa" && !canConverse) sub.go("propios");
    }, [sub, canConverse]);
    // Datos propios abren/cierran como las tarjetas de Preguntas filtro: solo
    // el que se acaba de crear empieza abierto, el resto arranca cerrado.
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
            toast.success("Datos guardados. Ahora elige cómo conversa tu asistente.");
            setSavedNow(true);
            sub.go("como_conversa");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateField = (index: number, patch: Partial<BreLeadCaptureFieldV1>) => setFields((current) =>
        current.map((field, fieldIndex) => (fieldIndex === index ? applyLeadFieldPatch(field, patch, objective) : field)));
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
            conditionLabel: leadFieldConditionSummary(field, conditionOptions, project.qualifyingTree),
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
                        { key: "como_conversa", label: "Cómo conversa el asistente", done: false, disabled: !canConverse },
                    ]}
                />
                {sub.current === "como_conversa" && canConverse ? (
                    <ConversationOptionsSubStep
                        project={project}
                        stage="lead_fields"
                        tree={project.qualifyingTree?.config.enabled ? project.qualifyingTree : null}
                        fields={fields}
                        onBack={() => sub.go("propios")}
                        onDone={onSaved}
                    />
                ) : (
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
                                {visible.map(({ field, index }) => {
                                    const identity = field.customKey || `custom-${index}`;
                                    return (
                                        <LeadFieldCard
                                            key={`${field.fieldKey}-${index}`}
                                            field={field}
                                            index={index}
                                            objective={objective}
                                            showAdminOnlyFields={showAdminOnlyFields}
                                            showInternalKey={showInternalKey}
                                            expanded={expandedCustomKeys.has(identity)}
                                            onToggleExpanded={() => toggleCustomExpanded(identity)}
                                            onRemove={() => removeCustomField(index, identity)}
                                            onChange={(patch) => updateField(index, patch)}
                                        />
                                    );
                                })}
                                {sub.current === "propios" && (
                                    <Button type="button" variant="outline" onClick={() => {
                                        const created = newCustomLeadField(fields);
                                        setFields((current) => [...current, created]);
                                        // El que se acaba de crear abre de inmediato; los demás se
                                        // quedan como estaban.
                                        setExpandedCustomKeys((current) => new Set(current).add(created.customKey as string));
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
                            {sub.current !== "propios" ? (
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
                                    <p><strong className="text-foreground">Orden del diálogo.</strong> Una duda concreta sobre productos se responde primero. Los datos «Al inicio» se piden después, uno por uno; solo «Bloquear flujo» pausa el avance comercial, sin impedir respuestas informativas. Los datos «Cuando vaya a agendar» se solicitan antes de reservar. Un dato ya recibido no se repite.</p>
                                    <p><strong className="text-foreground">Regla por canal.</strong> Si el lead viene de WhatsApp, el asistente no pedirá teléfono salvo que lo marques estrictamente obligatorio.</p>
                                    <p><strong className="text-foreground">¿Quieres pedir datos distintos según lo que responda?</strong> Activa «Qué preguntar antes»: ahí eliges, en cada respuesta que lleva a la agenda, qué datos extra pedir.</p>
                                </AccordionContent>
                            </AccordionItem>
                        </Accordion>
                    </div>
                    <div className="space-y-2 lg:sticky lg:top-24">
                        <p className="text-sm font-semibold text-[#071D4F]">Así los pedirá tu asistente</p>
                        <LeadFieldsChatPreview fields={previewFields} businessName={project.name} isMeeting={objective === "meetings"} />
                    </div>
                </div>
                )}
            </div>
        </StepFrame>
    );
};
