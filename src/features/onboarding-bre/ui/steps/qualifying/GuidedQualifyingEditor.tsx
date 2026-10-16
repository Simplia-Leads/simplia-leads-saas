import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, GitBranch, Lightbulb, Plus } from "lucide-react";
import type { QualifyingQuestion, QualifyingTree } from "@/domain/bre/qualifyingTree";
import type { BreOperationalObjective } from "@/features/onboarding-bre/domain/types";
import { buildQualifyingRecommendation, treeFromQualifyingRecommendation } from "@/features/onboarding-bre/model/qualifyingRecommendations";
import type { QualifyingWarning } from "@/domain/bre/qualifyingWarnings";
import type { QualifyingRoutePreview } from "@/domain/bre/qualifyingRoutes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QualifyingTreeEditor } from "@/shared/ui/qualifying/QualifyingTreeEditor";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

const OUTCOME_LABELS: Record<string, string> = {
    qualify: "Puede avanzar",
    handoff: "Pasa a una persona",
    disqualify: "No aplica",
    continue: "Hace otra pregunta",
    end_branch: "Termina esta ruta",
};

export const GuidedQualifyingEditor = ({
    value,
    onChange,
    catalogItemNames,
    objective,
    numbering,
    warnings,
    routePreviews,
    disabled,
}: {
    value: QualifyingTree;
    onChange: (value: QualifyingTree) => void;
    catalogItemNames: string[];
    objective: BreOperationalObjective | null | undefined;
    numbering: Record<string, { number: number; reachable: boolean }>;
    warnings: QualifyingWarning[];
    routePreviews: { routes: QualifyingRoutePreview[]; truncated: boolean };
    disabled?: boolean;
}) => {
    const [activeIndex, setActiveIndex] = useState(0);
    const ordered = useMemo(() => [...value.questions].sort((left, right) =>
        (numbering[left.nodeKey]?.number ?? 999) - (numbering[right.nodeKey]?.number ?? 999)), [numbering, value.questions]);
    const current = ordered[activeIndex] ?? null;
    const recommendation = useMemo(() => buildQualifyingRecommendation(catalogItemNames, objective), [catalogItemNames, objective]);

    useEffect(() => {
        if (activeIndex >= ordered.length) setActiveIndex(Math.max(ordered.length - 1, 0));
    }, [activeIndex, ordered.length]);

    const updateQuestion = (nodeKey: string, patch: Partial<QualifyingQuestion>) => onChange({
        ...value,
        questions: value.questions.map((question) => question.nodeKey === nodeKey ? { ...question, ...patch } : question),
    });
    const updateOptionLabel = (nodeKey: string, optionKey: string, label: string) => {
        const question = value.questions.find((item) => item.nodeKey === nodeKey);
        if (!question) return;
        updateQuestion(nodeKey, {
            options: question.options.map((option) => option.optionKey === optionKey
                ? { ...option, label, captureValue: option.captureVariable ? label : option.captureValue }
                : option),
        });
    };

    const previewMessages = current ? [
        { from: "client" as const, text: objective === "meetings" ? "Hola, quiero conocer más" : "Hola, quiero agendar" },
        { from: "bot" as const, text: `${current.question || "Tu pregunta aparecerá aquí"}${current.options.length ? `\n${current.options.map((option, index) => `${index + 1}. ${option.label || "Opción"}`).join("\n")}` : ""}` },
    ] : [];

    return (
        <div className="space-y-5">
            <Card className="border-primary/20 shadow-card">
                <CardContent className="flex items-start justify-between gap-4 p-4 sm:p-5">
                    <div>
                        <p className="text-base font-semibold text-[#071D4F]">¿Quieres preguntar algo antes de agendar?</p>
                        <p className="mt-1 text-sm text-muted-foreground">Úsalo solo cuando una respuesta cambie si el lead avanza, necesita ayuda o no aplica.</p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2" role="group" aria-label="Activar preguntas antes de agendar">
                        <Button type="button" variant={value.config.enabled ? "default" : "outline"} className="min-h-11" disabled={disabled} aria-pressed={value.config.enabled} onClick={() => onChange({ ...value, config: { ...value.config, enabled: true } })}>Sí</Button>
                        <Button type="button" variant={!value.config.enabled ? "default" : "outline"} className="min-h-11" disabled={disabled} aria-pressed={!value.config.enabled} onClick={() => onChange({ ...value, config: { ...value.config, enabled: false } })}>No</Button>
                    </div>
                </CardContent>
            </Card>

            {value.config.enabled && value.questions.length === 0 && (
                <Card className="border-dashed border-primary/40 bg-primary/5">
                    <CardHeader>
                        <div className="flex flex-wrap items-center gap-2"><Lightbulb className="h-5 w-5 text-primary" /><CardTitle className="text-lg">Recomendación: {recommendation.title}</CardTitle><Badge variant={recommendation.source === "business" ? "default" : "secondary"}>{recommendation.source === "business" ? "Con datos de tu negocio" : "Ejemplo"}</Badge></div>
                        <CardDescription>{recommendation.explanation}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="rounded-xl border bg-white p-4"><p className="font-semibold text-[#071D4F]">{recommendation.question.question}</p><ul className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{recommendation.question.options.map((option) => <li key={option.optionKey}>{option.label}</li>)}</ul></div>
                        <Button type="button" className="min-h-11" disabled={disabled} onClick={() => onChange(treeFromQualifyingRecommendation(recommendation))}>Usar esta recomendación</Button>
                        <p className="text-xs text-muted-foreground">Nada se guarda hasta que pulses “Guardar mis preguntas”. Puedes editar todo antes.</p>
                    </CardContent>
                </Card>
            )}

            {value.config.enabled && current && (
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)] lg:items-start">
                    <Card className="shadow-card">
                        <CardHeader>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div><CardTitle className="text-lg">Pregunta {activeIndex + 1} de {ordered.length}</CardTitle><CardDescription>Edita una pregunta a la vez. Las rutas avanzadas están en el mapa completo.</CardDescription></div>
                                {!numbering[current.nodeKey]?.reachable && <Badge variant="destructive">Sin conectar</Badge>}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2"><Label htmlFor="guided-question">Pregunta que verá el cliente</Label><Input className="min-h-11" id="guided-question" value={current.question} disabled={disabled} onChange={(event) => updateQuestion(current.nodeKey, { question: event.target.value })} /></div>
                            {current.options.length > 0 ? (
                                <div className="space-y-3">
                                    <Label>Respuestas</Label>
                                    {current.options.map((option, index) => (
                                        <div key={option.optionKey} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                                            <Input className="min-h-11" aria-label={`Respuesta ${index + 1}`} value={option.label} disabled={disabled} onChange={(event) => updateOptionLabel(current.nodeKey, option.optionKey, event.target.value)} />
                                            <Badge variant="outline">{OUTCOME_LABELS[option.outcome]}</Badge>
                                        </div>
                                    ))}
                                </div>
                            ) : <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">Es una respuesta libre. Abre el mapa completo para decidir qué se guarda y qué ocurre después.</p>}

                            {warnings.filter((warning) => warning.questionKey === current.nodeKey).map((warning) => <p key={warning.id} className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{warning.message}</p>)}

                            <div className="flex items-center justify-between gap-3 border-t pt-3">
                                <Button type="button" variant="outline" className="min-h-11" disabled={activeIndex === 0} onClick={() => setActiveIndex((index) => Math.max(0, index - 1))}><ChevronLeft className="mr-1 h-4 w-4" />Anterior</Button>
                                <Button type="button" variant="outline" className="min-h-11" disabled={activeIndex >= ordered.length - 1} onClick={() => setActiveIndex((index) => Math.min(ordered.length - 1, index + 1))}>Siguiente<ChevronRight className="ml-1 h-4 w-4" /></Button>
                            </div>
                        </CardContent>
                    </Card>
                    <div className="lg:sticky lg:top-28">
                        <WhatsAppChatPreview messages={previewMessages} caption="Vista previa en vivo; usa lo que acabas de escribir." />
                    </div>
                </div>
            )}

            {value.config.enabled && (
                <Dialog>
                    <DialogTrigger asChild>
                        <Button type="button" variant="outline" className="min-h-11"><GitBranch className="mr-2 h-4 w-4" />Abrir mapa completo y rutas</Button>
                    </DialogTrigger>
                    <DialogContent className="max-h-[94vh] max-w-[min(96vw,1400px)] overflow-y-auto">
                        <DialogHeader><DialogTitle>Mapa completo de preguntas</DialogTitle><DialogDescription>Añade preguntas, define qué ocurre después de cada respuesta y revisa todas las rutas. Al cerrar volverás a la vista guiada.</DialogDescription></DialogHeader>
                        <QualifyingTreeEditor
                            value={value}
                            onChange={(next) => onChange(next as QualifyingTree)}
                            catalogItemNames={catalogItemNames}
                            numbering={numbering}
                            warnings={warnings}
                            routePreviews={routePreviews}
                            disabled={disabled}
                        />
                    </DialogContent>
                </Dialog>
            )}

            {value.config.enabled && value.questions.length > 0 && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground"><Plus className="h-3.5 w-3.5" />Para añadir o eliminar preguntas, usa “Abrir mapa completo y rutas”.</p>
            )}
        </div>
    );
};
