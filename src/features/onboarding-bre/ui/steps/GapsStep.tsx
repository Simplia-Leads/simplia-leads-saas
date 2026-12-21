import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, ChevronRight, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { type ContextFieldV1, type OnboardingBreProjectV1, DYNAMIC_CONTEXT_FIELD_KEYS } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, POLISHED_CARD_CLASS, IconBadge, LoadingOverlay, CATEGORY_LABELS, fieldLabel, toSpanishError, questionInputPlaceholder, questionFormatHelp, valueToText, editorValue, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { parseRestrictions, serializeRestrictions } from "@/domain/bre/restrictions";
import { RestrictionsEditor } from "@/shared/ui/onboarding/RestrictionsEditor";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";

const NO_ANSWERS: Record<string, string> = {};

export const ContextFieldCard = ({ projectId, field }: { projectId: string; field: ContextFieldV1 }) => {
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(valueToText(field.value));
    useEffect(() => {
        setText(valueToText(field.value));
    }, [field.value]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveContextField(projectId, field.key, editorValue(field.value, text)),
        onSuccess: (project) => {
            queryClient.setQueryData(projectKey(projectId), project);
            setEditing(false);
            toast.success("Campo actualizado");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    return (
        <div className={`${POLISHED_CARD_CLASS} bg-card p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium">{fieldLabel(field.key)}</p>
                <Button variant="ghost" size="sm" onClick={() => setEditing((current) => !current)}>{editing ? "Cancelar" : "Editar"}</Button>
            </div>
            {editing ? (
                <div className="mt-3 space-y-3"><Textarea rows={Math.min(10, Math.max(3, text.split("\n").length + 1))} value={text} onChange={(event) => setText(event.target.value)} /><Button size="sm" disabled={mutation.isPending || !text.trim()} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar corrección</Button></div>
            ) : <div className="mt-3 whitespace-pre-wrap text-sm text-foreground">{valueToText(field.value) || <span className="italic text-muted-foreground">No encontrado</span>}</div>}
        </div>
    );
};

/** La lista de restricciones lleva su propio estado: una fila recién agregada está vacía y el texto guardado no la ve. */
const RestrictionsAnswer = ({ initial, businessName, onChange }: { initial: string; businessName?: string; onChange: (text: string) => void }) => {
    const [items, setItems] = useState(() => parseRestrictions(initial));
    return (
        <RestrictionsEditor
            items={items}
            businessName={businessName}
            onChange={(next) => {
                setItems(next);
                onChange(serializeRestrictions(next));
            }}
        />
    );
};

export const GapsStep = ({ project, onContinue, continueLabel }: {
    project: OnboardingBreProjectV1;
    onContinue: () => void;
    /** El wizard lo cambia cuando este paso se abrió para corregir algo y al salir se vuelve a otro lado. */
    continueLabel?: string;
}) => {
    const queryClient = useQueryClient();
    const [totalQuestions] = useState(() => project.dynamicQuestions.length);
    const currentQuestion = project.dynamicQuestions[0];
    // Answers typed but not yet saved survive leaving the step (useStepDraft).
    const draft = useStepDraft<Record<string, string>>(project.id, "gaps", NO_ANSWERS);
    const answers = draft.value;
    const setAnswers = draft.setValue;
    useEffect(() => {
        if (!currentQuestion) return;
        setAnswers((current) => current[currentQuestion.fieldKey] !== undefined ? current : { ...current, [currentQuestion.fieldKey]: valueToText(currentQuestion.suggestedValue) });
    }, [currentQuestion?.fieldKey]);
    const reviewedFields = project.contextFields.filter((field) => (DYNAMIC_CONTEXT_FIELD_KEYS as readonly string[]).includes(field.key));
    const grouped = useMemo(() => project.contextFields
        .filter((field) => field.status !== "not_found" || field.requiredForBase)
        .reduce<Record<string, ContextFieldV1[]>>((result, field) => {
        result[field.category] = [...(result[field.category] || []), field];
        return result;
    }, {}), [project.contextFields]);
    const mutation = useMutation({
        mutationFn: ({ fieldKey, value, action }: { fieldKey: any; value: unknown; action: "confirm" | "correct" }) => onboardingBreApiClient.saveContextAnswer({ projectId: project.id, fieldKey, value, action }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            draft.markSaved();
            toast.success(updated.dynamicQuestions.length === 0
                ? "Revisión terminada. Ya puedes comprobar toda la información."
                : "Respuesta guardada");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    if (!currentQuestion) return (
        <StepFrame>
        <div className="space-y-6">
            <div className="flex items-center gap-3">
                <IconBadge key="done" icon={CheckCircle2} variant="success" className="h-12 w-12 animate-scale-in rounded-full" iconClassName="h-6 w-6" />
                <div>
                    <h2 className="text-2xl font-bold">Ya tienes todo lo necesario</h2>
                    <p className="mt-1 text-muted-foreground">Puedes continuar, o si quieres, revisar y corregir la información que encontramos de tu negocio.</p>
                </div>
            </div>
            {reviewedFields.length > 0 && (
                <Dialog>
                    <DialogTrigger asChild>
                        <Button type="button" variant="outline" className="min-h-11">Revisar toda mi información</Button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>Información completa de tu negocio</DialogTitle>
                            <DialogDescription>Revisa o corrige lo encontrado sin convertir esta pantalla en una lista interminable.</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-6 pt-2">
                            {Object.entries(grouped).map(([category, fields]) => (
                                <section key={category} className="space-y-3"><h3 className="text-lg font-semibold">{CATEGORY_LABELS[category] || category}</h3><div className="grid gap-3 lg:grid-cols-2">{fields.map((field) => <ContextFieldCard key={field.key} projectId={project.id} field={field} />)}</div></section>
                            ))}
                        </div>
                    </DialogContent>
                </Dialog>
            )}
            <div className="flex justify-end"><Button size="lg" onClick={onContinue}>{continueLabel || "Continuar con mis números de venta"} <ChevronRight className="ml-2 h-4 w-4" /></Button></div>
        </div>
        </StepFrame>
    );
    const answeredCount = totalQuestions - project.dynamicQuestions.length;
    const hasSuggestion = currentQuestion.suggestedValue !== null && currentQuestion.suggestedValue !== undefined && currentQuestion.reason !== "not_found";
    const isSuggestionUnedited = hasSuggestion && (answers[currentQuestion.fieldKey] || "").trim() === valueToText(currentQuestion.suggestedValue).trim();
    return (
        <StepFrame draft={draftStateOf(draft)}>
        <div className="space-y-6 animate-fade-in">
            {mutation.isPending && <LoadingOverlay label="Guardando respuesta..." />}
            <div>
                <p className="font-semibold text-[#071D4F]">Pregunta {answeredCount + 1} de {totalQuestions}</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full gradient-primary transition-all duration-500" style={{ width: `${(answeredCount / totalQuestions) * 100}%` }} /></div>
            </div>
            <Card key={currentQuestion.fieldKey} className="shadow-card animate-fade-in">
                <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-lg">{currentQuestion.label}</CardTitle><CardDescription className="mt-1">{currentQuestion.prompt}</CardDescription></div><InfoSeal info={currentQuestion.infoSeal} /></div></CardHeader>
                <CardContent className="space-y-4">
                    {currentQuestion.alternatives && currentQuestion.alternatives.length > 0 && <div className="flex flex-wrap gap-2">{currentQuestion.alternatives.map((alternative, index) => <Button key={index} type="button" variant="outline" size="sm" onClick={() => setAnswers((current) => ({ ...current, [currentQuestion.fieldKey]: valueToText(alternative.value) }))}>{valueToText(alternative.value)}</Button>)}</div>}
                    {currentQuestion.fieldKey === "general_restrictions" ? (
                        <RestrictionsAnswer
                            // Se vuelve a montar una vez que llega la sugerencia, para partir de ella.
                            key={String(answers[currentQuestion.fieldKey] !== undefined)}
                            initial={answers[currentQuestion.fieldKey] || ""}
                            businessName={project.name}
                            onChange={(text) => setAnswers((current) => ({ ...current, [currentQuestion.fieldKey]: text }))}
                        />
                    ) : (
                    <div className="space-y-2">
                            <Label htmlFor={`gap-${currentQuestion.fieldKey}`}>Tu respuesta</Label>
                            <Textarea id={`gap-${currentQuestion.fieldKey}`} rows={currentQuestion.fieldKey === "faqs" ? 6 : 3} value={answers[currentQuestion.fieldKey] || ""} onChange={(event) => setAnswers((current) => ({ ...current, [currentQuestion.fieldKey]: event.target.value }))} placeholder={questionInputPlaceholder(currentQuestion)} />
                            <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                                <p className="font-medium text-foreground">Formato sugerido</p>
                                <p className="mt-1">{currentQuestion.infoSeal.expectedFormat}</p>
                                {questionFormatHelp(currentQuestion) && <p className="mt-2 whitespace-pre-wrap">{questionFormatHelp(currentQuestion)}</p>}
                            </div>
                        </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                        {hasSuggestion && <Button variant="outline" disabled={mutation.isPending || !isSuggestionUnedited} onClick={() => mutation.mutate({ fieldKey: currentQuestion.fieldKey, value: currentQuestion.suggestedValue, action: "confirm" })}><Check className="mr-2 h-4 w-4" />Confirmar sugerencia</Button>}
                        <Button disabled={mutation.isPending || !answers[currentQuestion.fieldKey]?.trim() || isSuggestionUnedited} onClick={() => mutation.mutate({ fieldKey: currentQuestion.fieldKey, value: editorValue(currentQuestion.suggestedValue, answers[currentQuestion.fieldKey]), action: "correct" })}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar y continuar</Button>
                    </div>
                    {hasSuggestion && (
                        <p className="text-xs text-muted-foreground">
                            {isSuggestionUnedited
                                ? "Este es el texto que encontramos automáticamente. Confírmalo tal cual, o corrígelo abajo para poder guardarlo."
                                : "Modificaste el texto sugerido: guarda tu corrección para continuar."}
                        </p>
                    )}
                </CardContent>
            </Card>
        </div>
        </StepFrame>
    );
};
