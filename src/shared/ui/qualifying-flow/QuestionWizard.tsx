import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, CornerDownRight, ListChecks, MessageSquareText, Plus, Star, Trash2, X } from "lucide-react";
import { leadFieldExitRefId, type LeadFieldExitRef } from "@/domain/bre/leadFieldConditions";
import {
    canLinkQuestion,
    collectsDataBeforeHandoff,
    dataExitsOfQuestion,
    exitDestination,
    listQualifyingExits,
    questionLocalErrors,
    setExitCollectsData,
    type FlowDestination,
    type QuestionEditFrame,
} from "@/domain/bre/qualifyingFlow";
import {
    ANSWER_TEXT_HELP,
    DISQUALIFY_NOTE,
    LEGACY_MULTI_CHOICE_NOTICE,
    QUALIFY_BLOCKED_MESSAGE,
    answerName,
    applyAnswerText,
    displayedAnswerKind,
    exitRelatedProduct,
    isCompleteQualifyingLocation,
    isLegacyMultiChoice,
    qualifyExitState,
    qualifyExitStates,
    questionLocationErrors,
    setExitRelatedProduct,
    unusedLocationSuggestions,
    type LocationSuggestion,
} from "@/domain/bre/qualifyingEditor";
import {
    QUALIFYING_ANSWER_MAX_LENGTH,
    QUALIFYING_MAX_OPTIONS,
    QUALIFYING_MIN_OPTIONS,
    type QualifyingAnswerKind,
    type QualifyingOption,
    type QualifyingQuestion,
    type QualifyingTree,
} from "@/domain/bre/qualifyingTree";
import { DEEP_QUESTION_WARNING_MESSAGE, firstDeepQuestion, type QualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { aliasCountLabel, aliasExampleSentence } from "@/domain/bre/qualifyingAliases";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { DestinationSelect, type DestinationChoice, type DestinationQuestionOption } from "./DestinationSelect";
import { ExitLeadFieldsPanel } from "./ExitLeadFieldsPanel";
import { AnswerLocationBlock } from "./AnswerLocationBlock";
import { ProductRelation } from "./ProductRelation";

type SlideId = "question" | "answers" | "destinations" | "data";
const SLIDE_COPY: Record<SlideId, { title: string; help: string }> = {
    question: { title: "¿Cuál es tu pregunta?", help: "Escríbela como se la harías a un cliente por WhatsApp. Una sola cosa por pregunta." },
    answers: { title: "¿Cómo responde el cliente?", help: "Con opciones, el cliente elige entre las que tú pongas (puede responder con el número o con sus palabras)." },
    destinations: { title: "¿Qué pasa con cada respuesta?", help: "Cada respuesta puede llevar a la agenda, a tu equipo, cerrar la conversación o abrir otra pregunta." },
    data: { title: "¿Qué datos pedirás para agendar?", help: "Revisa qué le pediremos a quien llegue a la agenda por cada respuesta. Los datos generales ya están incluidos." },
};

const uniqueKey = (base: string, taken: Set<string>): string => {
    let candidate = base;
    let suffix = 2;
    while (taken.has(candidate)) {
        candidate = `${base}_${suffix}`.slice(0, 40);
        suffix += 1;
    }
    return candidate;
};

export type QuestionSuggestion = { question: string; options: string[]; note?: string };

/**
 * Editor de UNA pregunta en pasos cortos. Trabaja directo sobre el borrador
 * completo (árbol + datos), así que volver a una pregunta padre no pierde
 * nada: la pila (`stack`) solo dice qué pregunta se está mirando.
 */
export const QuestionWizard = ({
    tree,
    fields,
    objective,
    numbering,
    stack,
    suggestions,
    catalogProductNames,
    locationSuggestions,
    focusExitId,
    onOpenProducts,
    onTreeChange,
    onFieldsChange,
    onSlideChange,
    onCreateChild,
    onFinish,
    onCancel,
    onOpenGeneral,
    onFlowChange,
}: {
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    numbering: Record<string, QualifyingQuestionNumbering>;
    stack: QuestionEditFrame[];
    suggestions: QuestionSuggestion[];
    /** Productos activos del catálogo: lo que se puede relacionar con una salida que pasa al equipo. */
    catalogProductNames: string[];
    /** Sedes que encontramos en la información del negocio (solo el onboarding las tiene). */
    locationSuggestions: LocationSuggestion[];
    onOpenProducts?: () => void;
    /** Al volver de una pregunta hija, el foco regresa a la respuesta que la creó. */
    focusExitId?: string | null;
    onTreeChange: (tree: QualifyingTree) => void;
    onFieldsChange: (fields: LeadCaptureField[]) => void;
    onSlideChange: (slide: number) => void;
    onCreateChild: (origin: LeadFieldExitRef) => void;
    onFinish: () => void;
    onCancel: () => void;
    onOpenGeneral: () => void;
    /** Árbol y datos juntos: la lista de lo que pide una salida que pasa al equipo vive en el árbol. */
    onFlowChange: (tree: QualifyingTree, fields: LeadCaptureField[]) => void;
}) => {
    const frame = stack[stack.length - 1];
    const question = tree.questions.find((item) => item.nodeKey === frame.questionKey);
    const headingRef = useRef<HTMLHeadingElement>(null);
    const [localErrors, setLocalErrors] = useState<string[]>([]);
    // Salidas que piden datos: las que llevan a la agenda y las que pasan al equipo pidiéndolos antes.
    const dataExits = useMemo(() => question ? dataExitsOfQuestion(tree, question.nodeKey) : [], [tree, question]);
    const slides: SlideId[] = dataExits.length ? ["question", "answers", "destinations", "data"] : ["question", "answers", "destinations"];
    const slideIndex = Math.min(Math.max(frame.slide, 1), slides.length) - 1;
    const slide = slides[slideIndex];
    const parent = stack.length > 1 ? stack[stack.length - 2] : null;

    useEffect(() => {
        if (focusExitId) {
            const target = document.getElementById(`dest-${focusExitId}`);
            if (target) { target.focus(); return; }
        }
        headingRef.current?.focus();
    }, [slide, frame.questionKey, focusExitId]);

    if (!question) return null;

    const label = (key: string) => {
        const item = tree.questions.find((candidate) => candidate.nodeKey === key);
        const number = numbering[key]?.number;
        const text = item?.question.trim();
        return `${number ? `Pregunta ${number}` : "Pregunta nueva"}${text ? ` — ${text.length > 60 ? `${text.slice(0, 59)}…` : text}` : ""}`;
    };
    const number = numbering[question.nodeKey]?.number;
    const destinationOptions: DestinationQuestionOption[] = tree.questions
        .filter((item) => item.nodeKey !== question.nodeKey)
        .sort((left, right) => (numbering[left.nodeKey]?.number ?? 99) - (numbering[right.nodeKey]?.number ?? 99))
        .map((item) => ({
            key: item.nodeKey,
            label: label(item.nodeKey),
            disabled: !canLinkQuestion(tree, question.nodeKey, item.nodeKey),
            reason: "crearía un bucle",
        }));

    const updateQuestion = (patch: Partial<QualifyingQuestion>) => onTreeChange({
        ...tree,
        questions: tree.questions.map((item) => (item.nodeKey === question.nodeKey ? { ...item, ...patch } : item)),
    });
    const updateOption = (optionKey: string, patch: Partial<QualifyingOption>) => updateQuestion({
        options: question.options.map((option) => (option.optionKey === optionKey ? { ...option, ...patch } : option)),
    });
    const replaceOption = (next: QualifyingOption) => updateQuestion({
        options: question.options.map((option) => (option.optionKey === next.optionKey ? next : option)),
    });
    const addOption = () => {
        const taken = new Set(question.options.map((option) => option.optionKey));
        const optionKey = uniqueKey(`opcion_${question.options.length + 1}`, taken);
        const displayOrder = question.options.reduce((max, option, index) => Math.max(max, option.displayOrder ?? index), -1) + 1;
        updateQuestion({ options: [...question.options, { optionKey, label: "", outcome: "handoff", displayOrder }] });
    };
    const removeOption = (optionKey: string) => updateQuestion({ options: question.options.filter((option) => option.optionKey !== optionKey) });
    const setKind = (kind: QualifyingAnswerKind) => {
        if (kind === "free_text") {
            updateQuestion({ answerKind: "free_text", options: [], completionOutcome: "handoff", nextQuestionKey: null, captureVariable: null, completionRelatedProductName: null });
            return;
        }
        if (question.answerKind === "free_text") {
            updateQuestion({
                answerKind: kind, captureVariable: null, nextQuestionKey: null, completionOutcome: null, completionRelatedProductName: null,
                options: [
                    { optionKey: "opcion_1", label: "", outcome: "handoff", displayOrder: 0 },
                    { optionKey: "opcion_2", label: "", outcome: "handoff", displayOrder: 1 },
                ],
            });
            return;
        }
        updateQuestion({ answerKind: kind });
    };
    const chooseDestination = (ref: LeadFieldExitRef, choice: DestinationChoice) => {
        if (choice.kind === "create") {
            onCreateChild(ref);
            return;
        }
        const current = exitDestination(tree, ref);
        if (current && JSON.stringify(current) === JSON.stringify(choice)) return;
        const destination = choice as FlowDestination;
        // Pedir datos antes de pasar al equipo solo existe mientras esa salida pasa al equipo.
        const keepsTeam = destination.kind === "handoff";
        if (ref.exit === "fallback") {
            onTreeChange({
                ...tree,
                questions: tree.questions.map((item) => item.nodeKey !== question.nodeKey ? item : {
                    ...item,
                    fallbackOutcome: destination.kind === "question" ? "continue" : destination.kind === "end_branch" ? "handoff" : destination.kind,
                    fallbackQuestionKey: destination.kind === "question" ? destination.questionKey : null,
                    ...(keepsTeam ? {} : { fallbackCollectDataBeforeHandoff: false, fallbackHandoffFieldKeys: null, fallbackRelatedProductName: null }),
                }),
            });
            return;
        }
        if (ref.exit === "completion") {
            updateQuestion({
                ...(destination.kind === "question"
                    ? { nextQuestionKey: destination.questionKey, completionOutcome: null }
                    : { nextQuestionKey: null, completionOutcome: destination.kind === "end_branch" ? "handoff" : destination.kind }),
                ...(keepsTeam ? {} : { completionCollectDataBeforeHandoff: false, completionHandoffFieldKeys: null, completionRelatedProductName: null }),
            });
            return;
        }
        updateOption(ref.optionKey as string, destination.kind === "question"
            ? { outcome: "continue", nextQuestionKey: destination.questionKey, collectDataBeforeHandoff: false, handoffFieldKeys: null, relatedProductName: null }
            : { outcome: destination.kind, nextQuestionKey: null,
                ...(keepsTeam ? {} : { collectDataBeforeHandoff: false, handoffFieldKeys: null, relatedProductName: null }) });
    };

    const goTo = (index: number) => {
        setLocalErrors([]);
        onSlideChange(index + 1);
    };
    const next = () => {
        if (slide === "question" && question.question.trim().length < 5) {
            setLocalErrors(["Escribe la pregunta (al menos 5 caracteres)."]);
            return;
        }
        if (slide === "answers") {
            const errors = [...questionLocalErrors(question).filter((error) => !error.startsWith("Escribe la pregunta")), ...questionLocationErrors(question)];
            if (errors.length) { setLocalErrors(errors); return; }
        }
        goTo(slideIndex + 1);
    };
    const finish = () => {
        const errors = [...questionLocalErrors(question), ...questionLocationErrors(question)];
        if (errors.length) { setLocalErrors(errors); return; }
        onFinish();
    };
    const isLast = slideIndex === slides.length - 1;
    const exitsOfQuestion = listQualifyingExits(tree).filter((exit) => exit.questionKey === question.nodeKey);
    const kindValue = displayedAnswerKind(question);
    const isAppointments = objective === "appointments";
    const qualifyStates = qualifyExitStates(tree, objective ?? null);
    const unusedSuggestions = unusedLocationSuggestions(locationSuggestions, tree);
    const isDeep = firstDeepQuestion(tree.questions)?.nodeKey === question.nodeKey;

    return (
        <Card className="border-primary/25 shadow-card">
            <CardContent className="space-y-5 p-5 sm:p-6">
                <nav aria-label="Dónde estás" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    {stack.map((item, index) => (
                        <span key={`${item.questionKey}-${index}`} className="flex items-center gap-1">
                            {index > 0 && item.origin && (
                                <span className="flex items-center gap-1"><CornerDownRight className="h-3 w-3" aria-hidden />«{listQualifyingExits(tree).find((exit) => leadFieldExitRefId(exit.ref) === leadFieldExitRefId(item.origin as LeadFieldExitRef))?.label ?? "respuesta"}»<ChevronRight className="h-3 w-3" aria-hidden /></span>
                            )}
                            <span className={index === stack.length - 1 ? "font-semibold text-[#071D4F]" : ""}>
                                {numbering[item.questionKey]?.number ? `Pregunta ${numbering[item.questionKey].number}` : "Pregunta nueva"}
                            </span>
                        </span>
                    ))}
                </nav>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge>{number ? `Pregunta ${number}` : "Pregunta nueva"}</Badge>
                        {question.isRoot && <Badge variant="outline"><Star className="mr-1 h-3 w-3" aria-hidden />Es la primera</Badge>}
                    </div>
                    <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={onCancel}>
                        <X className="mr-1 h-4 w-4" />{frame.previous ? "Cancelar esta pregunta" : "Volver al resumen"}
                    </Button>
                </div>

                {isDeep && (
                    <Alert className="border-amber-200 bg-amber-50 text-amber-900" role="note">
                        <AlertDescription className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />{DEEP_QUESTION_WARNING_MESSAGE}</AlertDescription>
                    </Alert>
                )}

                <div className="flex gap-1.5" role="progressbar" aria-label="Pasos de esta pregunta" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={slideIndex + 1}>
                    {slides.map((item, index) => (
                        <button
                            key={item}
                            type="button"
                            aria-label={`Paso ${index + 1}: ${SLIDE_COPY[item].title}`}
                            onClick={() => (index <= slideIndex ? goTo(index) : undefined)}
                            className={`h-2 flex-1 rounded-full ${index <= slideIndex ? "bg-primary" : "bg-muted"} ${index <= slideIndex ? "cursor-pointer" : "cursor-default"}`}
                        />
                    ))}
                </div>
                <div>
                    <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Paso {slideIndex + 1} de {slides.length}</p>
                    <h3 ref={headingRef} tabIndex={-1} className="mt-1 font-display text-xl font-bold text-[#071D4F] focus:outline-none">{SLIDE_COPY[slide].title}</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{SLIDE_COPY[slide].help}</p>
                </div>

                {slide === "question" && (
                    <div className="space-y-4">
                        <Input
                            value={question.question}
                            maxLength={300}
                            aria-label="Tu pregunta"
                            placeholder="Ej: ¿Qué producto o servicio te interesa?"
                            className="min-h-12 text-base"
                            onChange={(event) => updateQuestion({ question: event.target.value })}
                        />
                        {suggestions.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-xs font-semibold text-muted-foreground">¿Sin ideas? Toca una</p>
                                <div className="flex flex-wrap gap-2">
                                    {suggestions.map((suggestion) => (
                                        <button
                                            key={suggestion.question}
                                            type="button"
                                            className="min-h-10 rounded-full border border-border bg-white px-3 text-left text-sm hover:border-primary/50"
                                            onClick={() => {
                                                const hasAnswers = question.options.some((option) => option.label.trim());
                                                if (hasAnswers || question.answerKind === "free_text") {
                                                    updateQuestion({ question: suggestion.question });
                                                    return;
                                                }
                                                updateQuestion({
                                                    question: suggestion.question,
                                                    options: suggestion.options.slice(0, QUALIFYING_MAX_OPTIONS).map((optionLabel, index) => ({
                                                        optionKey: `opcion_${index + 1}`, label: optionLabel, outcome: "handoff", displayOrder: index,
                                                    })),
                                                });
                                            }}
                                        >
                                            {suggestion.question}{suggestion.note ? <small className="ml-1 text-muted-foreground">({suggestion.note})</small> : null}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {!question.isRoot && (
                            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => onTreeChange({
                                ...tree,
                                questions: tree.questions.map((item) => ({ ...item, isRoot: item.nodeKey === question.nodeKey })),
                            })}><Star className="mr-1 h-4 w-4" />Hacer que sea la primera pregunta</Button>
                        )}
                    </div>
                )}

                {slide === "answers" && (
                    <div className="space-y-4">
                        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de respuesta">
                            {([
                                ["single_choice", ListChecks, "Opciones", "El cliente elige una"],
                                ["free_text", MessageSquareText, "Respuesta libre", "Escribe lo que quiera"],
                            ] as const).map(([value, Icon, title, text]) => (
                                <button
                                    key={value}
                                    type="button"
                                    role="radio"
                                    aria-checked={kindValue === value}
                                    onClick={() => (kindValue === value ? undefined : setKind(value))}
                                    className={`min-h-20 rounded-2xl border p-3 text-left transition ${kindValue === value ? "border-primary bg-primary/5 shadow-card" : "border-border bg-white hover:border-primary/40"}`}
                                >
                                    <Icon className="mb-1 h-5 w-5 text-primary" aria-hidden />
                                    <span className="block text-sm font-semibold text-[#071D4F]">{title}</span>
                                    <span className="block text-xs text-muted-foreground">{text}</span>
                                </button>
                            ))}
                        </div>
                        {isLegacyMultiChoice(question) && (
                            <Alert className="border-amber-200 bg-amber-50 text-amber-900" role="status">
                                <AlertDescription>{LEGACY_MULTI_CHOICE_NOTICE}</AlertDescription>
                            </Alert>
                        )}
                        {question.answerKind === "free_text" ? (
                            <p className="rounded-xl border bg-white p-3 text-sm text-muted-foreground">El cliente responde con sus palabras. En el siguiente paso decides qué pasa después.</p>
                        ) : (
                            <div className="space-y-2">
                                {question.options.map((option, index) => (
                                    <div key={option.optionKey} className="space-y-3 rounded-xl border bg-white p-3">
                                        <div className="flex items-start gap-2">
                                            <span className="mt-1 grid h-8 w-8 flex-none place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{index + 1}</span>
                                            <Textarea
                                                id={`answer-${option.optionKey}`}
                                                value={option.label}
                                                maxLength={QUALIFYING_ANSWER_MAX_LENGTH}
                                                rows={2}
                                                aria-label={`Respuesta ${index + 1}`}
                                                aria-describedby={`answer-help-${question.nodeKey}`}
                                                placeholder={`Respuesta ${index + 1}`}
                                                className="min-h-[52px] flex-1"
                                                onChange={(event) => replaceOption(applyAnswerText(option, event.target.value))}
                                            />
                                            {question.options.length > QUALIFYING_MIN_OPTIONS && (
                                                <Button type="button" variant="ghost" size="icon" aria-label={`Quitar respuesta ${index + 1}`} onClick={() => removeOption(option.optionKey)}><Trash2 className="h-4 w-4" /></Button>
                                            )}
                                        </div>
                                        {/* Joined with "," (no space) so typing «carro, auto» round-trips exactly; the server trims. */}
                                        <div className="space-y-1 sm:pl-10">
                                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                                <Label htmlFor={`aliases-${option.optionKey}`} className="text-xs font-medium text-[#071D4F]">
                                                    Sinónimos (otras palabras que usan tus clientes)
                                                </Label>
                                                <span className="text-[11px] text-muted-foreground">{aliasCountLabel(option.aliases)}</span>
                                            </div>
                                            <Input
                                                id={`aliases-${option.optionKey}`}
                                                value={(option.aliases ?? []).join(",")}
                                                maxLength={400}
                                                placeholder="Separados por comas, por ejemplo: carro, auto"
                                                className="min-h-10 text-sm"
                                                onChange={(event) => updateOption(option.optionKey, { aliases: event.target.value.split(",") })}
                                            />
                                            {aliasExampleSentence(answerName(option.label), option.aliases) && (
                                                <p className="text-xs text-emerald-700">{aliasExampleSentence(answerName(option.label), option.aliases)}</p>
                                            )}
                                        </div>
                                        {isAppointments && (
                                            <AnswerLocationBlock
                                                option={option}
                                                index={index}
                                                suggestions={unusedSuggestions}
                                                onChange={replaceOption}
                                            />
                                        )}
                                    </div>
                                ))}
                                <p id={`answer-help-${question.nodeKey}`} className="text-xs text-muted-foreground">{ANSWER_TEXT_HELP}</p>
                                <p className="text-xs text-muted-foreground">
                                    En «Sinónimos» escribe otras palabras con las que tus clientes nombran cada respuesta, separadas por
                                    comas. Cuentan igual que el nombre: si «carro» es sinónimo de «Seguro Vehicular» y alguien escribe «busco
                                    un seguro para mi carro», el asistente elige esa respuesta, también si cambia de idea a mitad de la
                                    conversación. No hace falta escribir errores de tipeo: esos ya los entiende solo.
                                </p>
                                {question.options.length < QUALIFYING_MAX_OPTIONS && (
                                    <Button type="button" variant="outline" className="min-h-11" onClick={addOption}><Plus className="mr-1 h-4 w-4" />Agregar respuesta</Button>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {slide === "destinations" && (
                    <div className="space-y-3">
                        {exitsOfQuestion.map((exit) => {
                            const qualifyState = qualifyExitState(qualifyStates, exit.ref);
                            const blockedHelpId = `qual-help-${exit.id}`;
                            const wrongQualify = exit.destination.kind === "qualify" && !qualifyState.allowed;
                            const blocked = !qualifyState.allowed;
                            const optionOfExit = exit.ref.exit === "option" ? question.options.find((option) => option.optionKey === exit.ref.optionKey) : null;
                            const heading = exit.ref.exit === "fallback" ? "Si no responde ninguna opción clara"
                                : exit.ref.exit === "completion" ? "Después de su respuesta"
                                    : `Si responde «${answerName(exit.label)}»`;
                            return (
                                <div key={exit.id} className="grid gap-2 rounded-xl border bg-white p-3 sm:grid-cols-[minmax(0,1fr)_minmax(240px,320px)] sm:items-center">
                                    <p className="break-words text-sm font-semibold text-[#071D4F]">{heading}</p>
                                    <div id={`dest-${exit.id}`} tabIndex={-1} className="rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                                        <DestinationSelect
                                            value={exit.destination}
                                            questions={destinationOptions}
                                            objective={objective}
                                            qualifyBlocked={blocked}
                                            describedBy={blocked ? blockedHelpId : undefined}
                                            ariaLabel={exit.ref.exit === "option" ? `Qué pasa si responde ${answerName(exit.label)}` : exit.ref.exit === "fallback" ? "Qué pasa si no responde ninguna opción clara" : "Qué pasa después de su respuesta"}
                                            onChange={(choice) => chooseDestination(exit.ref, choice)}
                                        />
                                    </div>
                                    {blocked && (
                                        <p id={blockedHelpId} className={`text-xs leading-5 sm:col-span-2 ${wrongQualify ? "flex items-start gap-1.5 text-destructive" : "text-muted-foreground"}`} role={wrongQualify ? "alert" : undefined}>
                                            {wrongQualify && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />}
                                            <span>
                                                {wrongQualify
                                                    ? "Esta respuesta dice «Puede continuar hacia la cita», pero todavía no cumple la regla. Cámbiale el destino o corrige la sede. "
                                                    : "«Puede continuar hacia la cita» no está disponible. "}
                                                {QUALIFY_BLOCKED_MESSAGE}
                                                {optionOfExit?.location && !isCompleteQualifyingLocation(optionOfExit.location) && " Esta sede aún no está completa: faltan su nombre, ubicación u horario."}
                                                {qualifyState.path && <span className="mt-1 block text-muted-foreground">Camino sin sede: {qualifyState.path}</span>}
                                            </span>
                                        </p>
                                    )}
                                    {exit.destination.kind === "disqualify" && (
                                        <p className="text-xs leading-5 text-muted-foreground sm:col-span-2">{DISQUALIFY_NOTE}</p>
                                    )}
                                    {exit.destination.kind === "handoff" && (
                                        <>
                                            <label className="flex items-start gap-3 rounded-lg bg-[#F5F5F8] p-2 text-sm sm:col-span-2">
                                                <Checkbox
                                                    className="mt-0.5"
                                                    checked={collectsDataBeforeHandoff(tree, exit.ref)}
                                                    onCheckedChange={(checked) => onTreeChange(setExitCollectsData(tree, fields, exit.ref, checked === true))}
                                                />
                                                <span>
                                                    <span className="block font-medium text-[#071D4F]">Pedir datos antes de pasar al equipo</span>
                                                    <span className="mt-0.5 block text-xs text-muted-foreground">
                                                        En el paso siguiente eliges qué datos pide esta respuesta; arranca con tus datos generales.
                                                        Después avisa a tu equipo. No cuenta como lead calificado salvo que el cliente pida hablar con
                                                        una persona.
                                                    </span>
                                                </span>
                                            </label>
                                            <ProductRelation
                                                idBase={`product-${exit.id}`.replace(/[^a-zA-Z0-9_-]/g, "_")}
                                                value={exitRelatedProduct(tree, exit.ref)}
                                                catalogProductNames={catalogProductNames}
                                                onChange={(value) => onTreeChange(setExitRelatedProduct(tree, exit.ref, value))}
                                                onOpenProducts={onOpenProducts}
                                            />
                                        </>
                                    )}
                                    {optionOfExit?.location && exit.destination.kind === "qualify" && (
                                        <p className="text-xs text-muted-foreground sm:col-span-2">Esta respuesta es una sede: el cliente que la elige agenda en ella.</p>
                                    )}
                                </div>
                            );
                        })}
                        <p className="text-xs leading-5 text-muted-foreground">
                            «Crear nueva pregunta» abre la siguiente pregunta aquí mismo; al terminarla vuelves a esta pantalla.
                        </p>
                    </div>
                )}

                {slide === "data" && (
                    <div className="space-y-4">
                        {dataExits.map((exit, index) => (
                            <ExitLeadFieldsPanel
                                key={exit.id}
                                exit={exit}
                                tree={tree}
                                fields={fields}
                                objective={objective}
                                defaultOpen={index === 0}
                                onFieldsChange={onFieldsChange}
                                onFlowChange={onFlowChange}
                                onEditGeneral={onOpenGeneral}
                            />
                        ))}
                    </div>
                )}

                {localErrors.length > 0 && (
                    <Alert variant="destructive" role="alert"><AlertDescription><ul className="list-disc space-y-1 pl-4">{localErrors.map((error) => <li key={error}>{error}</li>)}</ul></AlertDescription></Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Button type="button" variant="outline" className="min-h-11" disabled={slideIndex === 0} onClick={() => goTo(slideIndex - 1)}><ChevronLeft className="mr-1 h-4 w-4" />Atrás</Button>
                    {isLast ? (
                        <Button type="button" size="lg" className="min-h-12" onClick={finish}>
                            {parent ? `Guardar y volver a ${numbering[parent.questionKey]?.number ? `Pregunta ${numbering[parent.questionKey].number}` : "la pregunta anterior"}` : "Listo, guardar pregunta"}
                        </Button>
                    ) : (
                        <Button type="button" size="lg" className="min-h-12" onClick={next}>Seguir <ChevronRight className="ml-1 h-4 w-4" /></Button>
                    )}
                </div>
            </CardContent>
        </Card>
    );
};
