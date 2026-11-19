import { useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, CircleX, HelpCircle, Lightbulb, Loader2, RotateCcw, Route, Save, Users } from "lucide-react";
import { toast } from "sonner";
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { enumerateQualifyingRoutes } from "@/domain/bre/qualifyingRoutes";
import type { QuestionEditFrame } from "@/domain/bre/qualifyingFlow";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type BreLeadCaptureFieldV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { DEFAULT_LEAD_FIELDS, enforceMeetingRequiredLeadFields, normalizeLeadCaptureFieldsForUi, restoreArchivedLeadFieldConditions, validateLeadCaptureFields } from "@/features/onboarding-bre/model/onboardingBreModel";
import { normalizeLeadFieldScopesForTree } from "@/domain/bre/leadCaptureFields";
import { ConversationOptionsSubStep } from "@/features/onboarding-bre/ui/steps/conversation/ConversationOptionsSubStep";
import { conversationOptionsFromTree } from "@/features/onboarding-bre/model/conversationOptions";
import { buildQualifyingRecommendation, treeFromQualifyingRecommendation } from "@/features/onboarding-bre/model/qualifyingRecommendations";
import { projectKey, LoadingOverlay, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { QualifyingConversationPreview } from "@/features/onboarding-bre/ui/steps/qualifying/QualifyingConversationPreview";
import { QualifyingFlowEditor } from "@/shared/ui/qualifying-flow/QualifyingFlowEditor";
import { useAuth } from "@/context/useAuth";

// «como_conversa» (Plan 7, 2026-11-19): el último subpaso, después de guardar preguntas y datos.
const SUB_STEPS = ["como_funciona", "activar", "que_configuraras", "destinos", "para_que_sirven", "como_se_numeran", "recomendacion", "configurar", "como_conversa"] as const;
const GUIDE_STEPS = SUB_STEPS.slice(0, 7);
type Decision = "yes" | "no" | null;

const GuideProgressCue = ({
    current,
    onReplay,
}: {
    current: (typeof SUB_STEPS)[number];
    onReplay: () => void;
}) => {
    const index = GUIDE_STEPS.indexOf(current);
    const completed = current === "configurar" || current === "como_conversa";
    if (index < 0 && !completed) return null;
    const activeIndex = completed ? GUIDE_STEPS.length - 1 : index;
    const last = activeIndex === GUIDE_STEPS.length - 1;
    return (
        <div key={current} className="onboarding-guide-progress relative overflow-hidden rounded-2xl border border-primary/25 bg-white px-4 py-4 shadow-card sm:px-5" role="status">
            <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center">
                <span className={`onboarding-guide-beacon grid h-10 w-10 flex-none place-items-center rounded-full font-bold text-primary-foreground ${completed ? "bg-emerald-600" : "bg-primary"}`}>
                    {completed ? <CheckCircle2 className="h-5 w-5" aria-hidden /> : activeIndex + 1}
                </span>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#071D4F]">
                            {completed ? "Guía completada" : `Guía ${activeIndex + 1} de ${GUIDE_STEPS.length}`}
                        </p>
                        {!completed && (
                            <span className="onboarding-guide-nudge inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-bold text-white">
                                {last ? "Continúa para configurar" : "Continúa al siguiente punto"}
                                <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                            </span>
                        )}
                    </div>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">
                        {completed
                            ? "Ya puedes editar tus preguntas y rutas. Si quieres volver a ver la explicación, repite la guía."
                            : last
                                ? "Esta es la última explicación. El siguiente botón abre el editor de preguntas y rutas."
                                : "Lee esta pantalla y usa el botón Continuar. El indicador se moverá hasta completar los 7 puntos."}
                    </p>
                    <div
                        className="mt-3 flex items-center gap-1.5"
                        role="progressbar"
                        aria-label="Avance de la guía de preguntas filtro"
                        aria-valuemin={1}
                        aria-valuemax={GUIDE_STEPS.length}
                        aria-valuenow={activeIndex + 1}
                    >
                        {GUIDE_STEPS.map((step, stepIndex) => (
                            <div key={step} className="flex flex-1 items-center gap-1.5 last:flex-none">
                                <span
                                    className={`h-2.5 w-2.5 flex-none rounded-full transition-all duration-500 ${
                                        stepIndex < activeIndex || completed
                                            ? "bg-primary"
                                            : stepIndex === activeIndex
                                                ? "onboarding-guide-dot bg-primary ring-4 ring-primary/15"
                                                : "bg-border"
                                    }`}
                                    aria-hidden
                                />
                                {stepIndex < GUIDE_STEPS.length - 1 && (
                                    <span className="relative h-1 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                                        <span className={`absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-500 ${stepIndex < activeIndex || completed ? "w-full" : "w-0"}`} />
                                        {stepIndex === activeIndex && !completed && <span className="onboarding-guide-runner absolute inset-y-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-white/90 to-transparent" />}
                                    </span>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
                {completed && (
                    <Button type="button" variant="outline" size="sm" className="min-h-10 flex-none" onClick={onReplay}>
                        <RotateCcw className="mr-2 h-4 w-4" aria-hidden />Repetir guía
                    </Button>
                )}
            </div>
        </div>
    );
};

export const QualifyingStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: (enabled: boolean) => void }) => {
    const queryClient = useQueryClient();
    const { role, isAdminViewingAs } = useAuth();
    const objective = project.operationalObjective?.objective;
    const draft = useStepDraft<QualifyingTree>(project.id, "qualifying", project.qualifyingTree || emptyQualifyingTree());
    const tree = draft.value;
    // Preguntas y datos se editan juntos (2026-10-26): los datos viven en la
    // misma tabla que el paso «Datos que pedirá», solo que aquí se eligen por
    // ruta. Borradores separados por slot, mismo paso.
    const initialFields = useMemo(
        () => normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(
            project.leadCaptureFields.length ? project.leadCaptureFields : DEFAULT_LEAD_FIELDS,
            objective,
        )),
        [project.leadCaptureFields, objective],
    );
    const fieldsDraft = useStepDraft<BreLeadCaptureFieldV1[]>(project.id, "qualifying", initialFields, "fields");
    const fields = fieldsDraft.value;
    const navDraft = useStepDraft<QuestionEditFrame[]>(project.id, "qualifying", [], "nav");
    const archive = project.qualifyingArchive && project.qualifyingArchive.tree.questions.length ? project.qualifyingArchive : null;
    const sub = useSubStep(SUB_STEPS);
    const errorRef = useRef<HTMLDivElement>(null);
    const activeSub = !tree.config.enabled && !["como_funciona", "activar"].includes(sub.current) ? "activar" : sub.current;
    const [decision, setDecision] = useState<Decision>(project.qualifyingTree ? (project.qualifyingTree.config.enabled ? "yes" : "no") : null);
    const [errors, setErrors] = useState<string[]>([]);
    const [furthestVisited, setFurthestVisited] = useState(() => project.qualifyingTree?.config.enabled && project.qualifyingTree.questions.length > 0
        ? SUB_STEPS.length - 1
        : Math.max(0, SUB_STEPS.indexOf(sub.current)));
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree, fields), [tree, fields]);
    const routePreviews = useMemo(() => enumerateQualifyingRoutes(tree), [tree]);
    const catalogItemNames = useMemo(() => (project.catalog?.items || []).map((item) => item.name).filter(Boolean), [project.catalog?.items]);
    const recommendation = useMemo(
        () => buildQualifyingRecommendation(catalogItemNames, project.operationalObjective?.objective),
        [catalogItemNames, project.operationalObjective?.objective],
    );
    // Ideas para el primer paso de una pregunta: la recomendación con el
    // catálogo real primero; ninguna impone un límite de preguntas.
    const suggestions = useMemo(() => [
        {
            question: recommendation.question.question,
            options: recommendation.question.options.map((option) => option.label),
            note: recommendation.source === "business" ? "con tus productos" : undefined,
        },
        { question: "¿Es para uso personal o para tu empresa?", options: ["Personal", "Empresa"] },
        { question: "¿Para cuándo lo necesitas?", options: ["Esta semana", "Este mes", "Solo estoy averiguando"] },
    ], [recommendation]);
    const editingKey = navDraft.value.length ? navDraft.value[navDraft.value.length - 1].questionKey : null;
    const goSub = (next: (typeof SUB_STEPS)[number]) => {
        const nextIndex = SUB_STEPS.indexOf(next);
        setFurthestVisited((current) => Math.max(current, nextIndex));
        sub.go(next);
    };

    const mutation = useMutation({
        // Con preguntas, árbol y datos van juntos y el servidor los valida en
        // conjunto. Sin preguntas solo se guarda la decisión: el árbol queda
        // archivado y los datos se eligen en «Datos que pedirá».
        mutationFn: () => tree.config.enabled
            ? onboardingBreApiClient.saveQualifyingFlow(project.id, tree,
                normalizeLeadFieldScopesForTree(normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(fields, objective)), tree))
            : onboardingBreApiClient.saveQualifyingTree(project.id, tree),
        onSuccess: (updated) => {
            draft.markSaved();
            fieldsDraft.markSaved();
            navDraft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            if (tree.config.enabled) {
                // Antes de generar, el subpaso «Cómo conversa el asistente» (opcional: «Ahora no»).
                toast.success("Preguntas y datos guardados. Ahora elige cómo conversa tu asistente.");
                goSub("como_conversa");
                return;
            }
            toast.success("Continuamos sin preguntas previas. Ahora elige qué datos pedirá tu asistente.");
            onSaved(false);
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const choose = (next: Exclude<Decision, null>) => {
        setDecision(next);
        draft.setValue((current) => ({ ...current, config: { ...current.config, enabled: next === "yes" } }));
    };
    const restoreArchive = () => {
        if (!archive) return;
        draft.setValue({ ...archive.tree, config: { ...archive.tree.config, enabled: true } });
        fieldsDraft.setValue((current) => restoreArchivedLeadFieldConditions(current, archive));
        toast.success(`Recuperamos tus ${archive.tree.questions.length} pregunta(s) anteriores. Revísalas y guarda para activarlas.`);
        goSub("configurar");
    };
    const submit = () => {
        const nextErrors = tree.config.enabled
            ? [...validateQualifyingTree(tree), ...validateLeadCaptureFields(fields, objective, tree)]
            : validateQualifyingTree(tree);
        setErrors(nextErrors);
        if (nextErrors.length === 0) {
            mutation.mutate();
            return;
        }
        // El aviso vive arriba del editor, que puede ser muy alto: sin llevar
        // la vista hasta él, el negocio pulsaba "Guardar" y no veía pasar nada.
        goSub("configurar");
        toast.error("Revisa los avisos marcados antes de continuar.");
        requestAnimationFrame(() => {
            errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            errorRef.current?.focus();
        });
    };

    const navItems = [
        { key: "como_funciona", label: "Cómo funciona", done: activeSub !== "como_funciona" },
        { key: "activar", label: "Activar o continuar sin preguntas", done: decision !== null },
        ...(tree.config.enabled ? [
            { key: "que_configuraras", label: "Qué configurarás", done: ["destinos", "para_que_sirven", "como_se_numeran", "recomendacion", "configurar"].includes(activeSub) },
            { key: "destinos", label: "A dónde va cada ruta", done: ["para_que_sirven", "como_se_numeran", "recomendacion", "configurar"].includes(activeSub) },
            { key: "para_que_sirven", label: "Para qué sirven", done: ["como_se_numeran", "recomendacion", "configurar"].includes(activeSub) },
            { key: "como_se_numeran", label: "Cómo se numeran", done: ["recomendacion", "configurar"].includes(activeSub) },
            { key: "recomendacion", label: "Recomendación", done: activeSub === "configurar" },
            { key: "configurar", label: "Configurar preguntas y rutas", done: tree.questions.length > 0, error: errors.length > 0 },
            { key: "como_conversa", label: "Cómo conversa el asistente", done: false },
        ] : []),
    ].map((item) => ({
        ...item,
        disabled: SUB_STEPS.indexOf(item.key as (typeof SUB_STEPS)[number]) > furthestVisited,
    }));

    return (
        <StepFrame draft={draftStateOf(draft)} wide showExample={activeSub === "configurar"}>
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay label="Guardando tus preguntas..." />}
                <SubStepNav current={activeSub} onSelect={(key) => goSub(key as (typeof SUB_STEPS)[number])} items={navItems} />
                <GuideProgressCue current={activeSub} onReplay={() => goSub("como_funciona")} />

                <div key={activeSub} className="onboarding-guide-slide">

                {activeSub === "como_funciona" && (
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
                        <div className="space-y-4">
                            <Card className="border-primary/20 shadow-card">
                                <CardContent className="space-y-5 p-5 sm:p-6">
                                    <div className="space-y-2">
                                        <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Antes de definir tu agenda</p>
                                        <h2 className="font-display text-xl font-bold leading-tight text-[#071D4F]">¿Necesitas conocer algo del cliente antes de que avance?</h2>
                                        <p className="text-sm leading-6 text-muted-foreground">Estas preguntas ayudan a identificar qué busca cada cliente, dirigirlo por la ruta correcta y decidir si puede continuar, necesita ayuda humana o no aplica.</p>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-3">
                                        {[
                                            { icon: HelpCircle, title: "Qué necesita", text: "Pregunta por el servicio, producto o necesidad que le interesa." },
                                            { icon: Route, title: "Qué ruta sigue", text: "Cada respuesta puede abrir otra pregunta o definir el siguiente paso." },
                                            { icon: Users, title: "Cuándo interviene tu equipo", text: "Deriva los casos que requieren revisión de una persona." },
                                        ].map(({ icon: Icon, title, text }) => (
                                            <div key={title} className="rounded-xl bg-muted/60 p-3"><Icon className="mb-2 h-5 w-5 text-primary" aria-hidden /><p className="text-sm font-semibold text-[#071D4F]">{title}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{text}</p></div>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>
                            <div className="flex gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-6 text-muted-foreground">
                                <Lightbulb className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                                <div><strong className="text-[#071D4F]">Te recomendamos empezar con una pregunta sencilla:</strong><p className="mt-1">{recommendation.question.question} Esta recomendación usa {recommendation.source === "business" ? "los productos y servicios que agregaste" : "un ejemplo que podrás editar"}.</p></div>
                            </div>
                            <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("activar")}>Continuar <ChevronRight className="ml-2 h-4 w-4" /></Button>
                        </div>
                        <QualifyingConversationPreview routes={[]} businessName={project.name} fallbackQuestion={recommendation.question.question} fallbackOptions={recommendation.question.options.map((option) => option.label)} objective={project.operationalObjective?.objective} />
                    </div>
                )}

                {activeSub === "activar" && (
                    <div className="mx-auto max-w-4xl space-y-5">
                        <Card className="shadow-card">
                            <CardHeader><CardTitle>¿Deseas hacer preguntas antes de pasar a la cita o reunión?</CardTitle><CardDescription>Puedes activarlas ahora o continuar sin ellas. Esta decisión se puede modificar después.</CardDescription></CardHeader>
                            <CardContent className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Activar preguntas antes de la cita o reunión">
                                <button type="button" role="radio" aria-checked={decision === "yes"} onClick={() => choose("yes")} className={`min-h-32 rounded-2xl border p-5 text-left transition ${decision === "yes" ? "border-primary bg-primary/5 shadow-card" : "border-border bg-white hover:border-primary/40"}`}>
                                    <CheckCircle2 className="mb-3 h-6 w-6 text-primary" aria-hidden /><span className="block font-semibold text-[#071D4F]">Sí, quiero hacer preguntas</span><span className="mt-2 block text-sm leading-6 text-muted-foreground">Configuraré las preguntas, respuestas y rutas que seguirá cada cliente.</span>
                                </button>
                                <button type="button" role="radio" aria-checked={decision === "no"} onClick={() => choose("no")} className={`min-h-32 rounded-2xl border p-5 text-left transition ${decision === "no" ? "border-primary bg-primary/5 shadow-card" : "border-border bg-white hover:border-primary/40"}`}>
                                    <ChevronRight className="mb-3 h-6 w-6 text-primary" aria-hidden /><span className="block font-semibold text-[#071D4F]">No, continuar sin preguntas</span><span className="mt-2 block text-sm leading-6 text-muted-foreground">El cliente avanzará directamente hacia los datos y el agendamiento.</span>
                                </button>
                            </CardContent>
                        </Card>
                        {archive && decision === "yes" && tree.questions.length === 0 && (
                            <Alert className="border-primary/30 bg-primary/5">
                                <RotateCcw className="h-4 w-4" />
                                <AlertTitle>Tienes {archive.tree.questions.length} pregunta(s) guardadas de antes</AlertTitle>
                                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                                    <span>Las guardamos cuando desactivaste las preguntas, con los datos que pedía cada ruta.</span>
                                    <Button type="button" variant="outline" className="min-h-11" onClick={restoreArchive}>Restaurar mis preguntas</Button>
                                </AlertDescription>
                            </Alert>
                        )}
                        {decision === "no" && tree.questions.length > 0 && (
                            <p className="text-sm text-muted-foreground">Al desactivarlas guardaremos tus preguntas para que puedas restaurarlas después.</p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("como_funciona")}><ChevronLeft className="mr-1 h-4 w-4" />Cómo funciona</Button>
                            {decision === "yes"
                                ? <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("que_configuraras")}>Continuar <ChevronRight className="ml-2 h-4 w-4" /></Button>
                                : <Button type="button" size="lg" className="min-h-12" disabled={decision !== "no" || mutation.isPending} onClick={submit}>Guardar y continuar</Button>}
                        </div>
                    </div>
                )}

                {activeSub === "que_configuraras" && tree.config.enabled && (
                    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
                        <div className="space-y-5">
                            <Card className="border-primary/20 shadow-card">
                                <CardHeader>
                                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Tu recorrido de preguntas</p>
                                    <CardTitle>Primero definirás qué preguntar y qué puede responder el cliente</CardTitle>
                                    <CardDescription className="leading-6">Cada pregunta puede tener opciones o una respuesta libre. Después conectarás cada respuesta con el siguiente paso que corresponda.</CardDescription>
                                </CardHeader>
                                <CardContent className="grid gap-3 sm:grid-cols-3">
                                    {[
                                        { number: "1", title: "Escribe la pregunta", text: "Usa una pregunta corta que ayude a entender qué necesita el cliente." },
                                        { number: "2", title: "Agrega respuestas", text: "Propón opciones claras o permite que la persona responda con sus palabras." },
                                        { number: "3", title: "Conecta la ruta", text: "Indica qué debe ocurrir después de cada respuesta." },
                                    ].map((item) => (
                                        <div key={item.number} className="rounded-2xl border border-border bg-white p-4">
                                            <span className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{item.number}</span>
                                            <p className="font-semibold text-[#071D4F]">{item.title}</p>
                                            <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.text}</p>
                                        </div>
                                    ))}
                                </CardContent>
                            </Card>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("activar")}><ChevronLeft className="mr-1 h-4 w-4" />Activar o desactivar</Button>
                                <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("destinos")}>Conocer los destinos <ChevronRight className="ml-2 h-4 w-4" /></Button>
                            </div>
                        </div>
                        <QualifyingConversationPreview routes={[]} businessName={project.name} fallbackQuestion={recommendation.question.question} fallbackOptions={recommendation.question.options.map((option) => option.label)} objective={project.operationalObjective?.objective} />
                    </div>
                )}

                {activeSub === "destinos" && tree.config.enabled && (
                    <div className="mx-auto max-w-5xl space-y-5">
                        <Card className="border-primary/20 shadow-card">
                            <CardHeader>
                                <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Elige qué ocurre después</p>
                                <CardTitle>Cada respuesta puede llevar a uno de estos destinos</CardTitle>
                                <CardDescription className="leading-6">No todas las personas necesitan recorrer las mismas preguntas. Tú decides la ruta apropiada para cada respuesta.</CardDescription>
                            </CardHeader>
                            <CardContent className="grid gap-3 sm:grid-cols-2">
                                {[
                                    { icon: HelpCircle, title: "Otra pregunta", text: "Continúa con una pregunta más específica para entender mejor lo que necesita." },
                                    { icon: CheckCircle2, title: "Puede continuar hacia la agenda", text: "Terminó su ruta. El asistente solicitará los datos configurados y después continuará con la cita o reunión." },
                                    { icon: Users, title: "Pasa al equipo humano", text: "Avisa al cliente y deriva la conversación para que una persona del equipo continúe." },
                                    { icon: CircleX, title: "No aplica", text: "Informa con respeto que la solicitud no encaja y no ofrece la reserva automática." },
                                ].map(({ icon: Icon, title, text }) => (
                                    <div key={title} className="flex gap-3 rounded-2xl border border-border bg-white p-4">
                                        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary/10"><Icon className="h-5 w-5 text-primary" aria-hidden /></span>
                                        <div><p className="font-semibold text-[#071D4F]">{title}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p></div>
                                    </div>
                                ))}
                            </CardContent>
                        </Card>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("que_configuraras")}><ChevronLeft className="mr-1 h-4 w-4" />Qué configurarás</Button>
                            <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("para_que_sirven")}>Continuar <ChevronRight className="ml-2 h-4 w-4" /></Button>
                        </div>
                    </div>
                )}

                {activeSub === "para_que_sirven" && tree.config.enabled && (
                    <div className="mx-auto max-w-4xl space-y-5">
                        <Card className="border-primary/20 shadow-card">
                            <CardHeader>
                                <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Antes de escribir tu primera pregunta</p>
                                <CardTitle>Para qué sirven estas preguntas</CardTitle>
                                <CardDescription className="leading-6">
                                    Filtran y dirigen al cliente: averiguan qué necesita y deciden el siguiente paso
                                    (por ejemplo, qué producto busca o qué tan urgente es). No son para pedir sus
                                    datos de contacto: nombre, correo y teléfono se eligen en esta misma pantalla,
                                    como «Datos generales», y en cada respuesta que lleva a la agenda puedes sumar
                                    datos extra solo para esa ruta (por ejemplo, la placa si eligió seguro vehicular).
                                </CardDescription>
                            </CardHeader>
                        </Card>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("destinos")}><ChevronLeft className="mr-1 h-4 w-4" />Destinos de las rutas</Button>
                            <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("como_se_numeran")}>Continuar <ChevronRight className="ml-2 h-4 w-4" /></Button>
                        </div>
                    </div>
                )}

                {activeSub === "como_se_numeran" && tree.config.enabled && (
                    <div className="mx-auto max-w-4xl space-y-5">
                        <Card className="border-primary/20 shadow-card">
                            <CardHeader>
                                <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Antes de escribir tu primera pregunta</p>
                                <CardTitle>Cómo se numeran y conectan las preguntas</CardTitle>
                                <CardDescription className="leading-6">
                                    Las tarjetas se numeran Pregunta 1, Pregunta 2… según el orden en que las
                                    creaste — pero el cliente no sigue necesariamente ese orden: sigue la flecha
                                    que configures en cada respuesta, así que puede pasar de la Pregunta 1 directo
                                    a la Pregunta 3 sin pasar por la Pregunta 2. Haz clic en una pregunta para
                                    abrirla y edítala, y conecta cada pregunta nueva con la rama a la que
                                    pertenece.
                                </CardDescription>
                            </CardHeader>
                        </Card>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("para_que_sirven")}><ChevronLeft className="mr-1 h-4 w-4" />Para qué sirven</Button>
                            <Button type="button" size="lg" className="min-h-12" onClick={() => goSub("recomendacion")}>Ver recomendación <ChevronRight className="ml-2 h-4 w-4" /></Button>
                        </div>
                    </div>
                )}

                {activeSub === "recomendacion" && tree.config.enabled && (
                    <div className="mx-auto max-w-4xl space-y-5">
                        <Card className="border-dashed border-primary/40 bg-primary/5 shadow-card">
                            <CardHeader>
                                <div className="flex flex-wrap items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /><CardTitle className="text-xl">Recomendación: {recommendation.title}</CardTitle><Badge variant={recommendation.source === "business" ? "default" : "secondary"}>{recommendation.source === "business" ? "Con datos de tu negocio" : "Ejemplo"}</Badge></div>
                                <CardDescription className="leading-6">{recommendation.explanation}</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="rounded-2xl border border-primary/20 bg-white p-4">
                                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Primera pregunta sugerida</p>
                                    <p className="mt-2 font-semibold text-[#071D4F]">{recommendation.question.question}</p>
                                    <div className="mt-3 flex flex-wrap gap-2">{recommendation.question.options.map((option) => <Badge key={option.optionKey} variant="outline">{option.label}</Badge>)}</div>
                                </div>
                                <p className="text-sm leading-6 text-muted-foreground">Puedes usar esta base y editar cada texto, respuesta y destino. También puedes empezar manualmente desde una pregunta vacía.</p>
                            </CardContent>
                        </Card>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("como_se_numeran")}><ChevronLeft className="mr-1 h-4 w-4" />Cómo se numeran</Button>
                            <div className="flex flex-wrap gap-2">
                                <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("configurar")}>Configurar manualmente</Button>
                                <Button type="button" size="lg" className="min-h-12" onClick={() => { draft.setValue(treeFromQualifyingRecommendation(recommendation)); goSub("configurar"); }}>Usar esta recomendación <ChevronRight className="ml-2 h-4 w-4" /></Button>
                            </div>
                        </div>
                    </div>
                )}

                {activeSub === "configurar" && tree.config.enabled && (
                    // Los avisos y los botones viven DENTRO de la columna de
                    // configuración: colgados de la grilla quedaban debajo de
                    // la vista previa del chat, o sea muy abajo en pantallas
                    // angostas, donde la grilla se apila en una sola columna.
                    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
                        <div className="min-w-0 space-y-5">
                            {errors.length > 0 && (
                                <div ref={errorRef} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
                                    <Alert variant="destructive"><AlertTitle>Revisa tus preguntas</AlertTitle><AlertDescription><ul className="list-disc space-y-1 pl-4">{errors.map((error) => <li key={error}>{error}</li>)}</ul></AlertDescription></Alert>
                                </div>
                            )}
                            {warnings.length > 0 && <Alert className="border-amber-200 bg-amber-50 text-amber-900"><AlertTitle>Recomendaciones antes de guardar</AlertTitle><AlertDescription><ul className="list-disc space-y-1 pl-4">{warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}</ul></AlertDescription></Alert>}
                            <QualifyingFlowEditor
                                tree={tree}
                                fields={fields}
                                stack={navDraft.value}
                                objective={objective}
                                numbering={numbering}
                                suggestions={suggestions}
                                catalogItemNames={catalogItemNames}
                                onTreeChange={(next) => draft.setValue(next)}
                                onFieldsChange={(next) => fieldsDraft.setValue(next)}
                                onStackChange={(next) => navDraft.setValue(next)}
                                showAdminControls={role === "platform_admin" && !isAdminViewingAs}
                            />
                            {editingKey === null && (
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <Button type="button" variant="outline" className="min-h-11" onClick={() => goSub("recomendacion")}><ChevronLeft className="mr-1 h-4 w-4" />Recomendación</Button>
                                    <Button size="lg" className="min-h-12" disabled={mutation.isPending || tree.questions.length === 0} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar preguntas y datos</Button>
                                </div>
                            )}
                        </div>
                        <QualifyingConversationPreview routes={routePreviews.routes} businessName={project.name} fallbackQuestion={recommendation.question.question} fallbackOptions={recommendation.question.options.map((option) => option.label)} objective={objective} leadFields={fields} focusNodeKey={editingKey} conversation={conversationOptionsFromTree(project.qualifyingTree)} />
                    </div>
                )}

                {activeSub === "como_conversa" && tree.config.enabled && (
                    <ConversationOptionsSubStep
                        project={project}
                        stage="qualifying"
                        tree={tree}
                        fields={fields}
                        onBack={() => goSub("configurar")}
                        onDone={() => onSaved(true)}
                    />
                )}
                </div>
            </div>
        </StepFrame>
    );
};
