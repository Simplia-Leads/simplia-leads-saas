import { useState } from "react";
import { AlertTriangle, ClipboardList, MapPin, MessageCircleQuestion, Pencil, Plus, RotateCcw, Trash2, UserRound, Wand2 } from "lucide-react";
import { hasLeadFieldCondition } from "@/domain/bre/leadFieldConditions";
import {
    collectsDataBeforeHandoff,
    exitsPointingTo,
    generalLeadFields,
    leadFieldsForExit,
    listQualifyingExits,
    teamFieldsForExit,
    type FlowDestination,
    type QualifyingExit,
} from "@/domain/bre/qualifyingFlow";
import {
    DISQUALIFY_LABEL,
    QUALIFYING_PURPOSE,
    answerName,
    exitRelatedProduct,
    invalidQualifyExits,
    qualifyingExampleFor,
    relatedProductState,
} from "@/domain/bre/qualifyingEditor";
import { orderQualifyingQuestions, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import { firstDeepQuestion, type QualifyingQuestionNumbering, DEEP_QUESTION_WARNING_MESSAGE } from "@/domain/bre/qualifyingWarnings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { destinationText } from "./DestinationSelect";

const names = (fields: LeadCaptureField[]) => fields.map((field) => `${field.label.trim() || "Dato sin nombre"}${field.required ? "*" : ""}`);

/**
 * Resumen de «Preguntas y datos»: qué datos se piden siempre, cada pregunta con
 * sus respuestas y a dónde lleva cada una, y qué se pide en cada salida a la
 * agenda. Desde aquí se abre el editor de una pregunta; nada se guarda en el
 * servidor hasta «Guardar y continuar».
 */
export const QualifyingFlowOverview = ({
    tree,
    fields,
    objective,
    numbering,
    onEditQuestion,
    onAddFirstQuestion,
    onAddQuestionFrom,
    onDeleteQuestion,
    onOpenGeneral,
    catalogProductNames,
    onUseExample,
    archivedQuestionCount = 0,
    onRestoreArchive,
}: {
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    numbering: Record<string, QualifyingQuestionNumbering>;
    onEditQuestion: (questionKey: string) => void;
    onAddFirstQuestion: () => void;
    onAddQuestionFrom: (exit: QualifyingExit) => void;
    onDeleteQuestion: (questionKey: string, replacement: FlowDestination) => void;
    onOpenGeneral: () => void;
    catalogProductNames: string[];
    /** Pone un ejemplo útil para el objetivo del negocio, listo para editar. */
    onUseExample: () => void;
    /** Preguntas guardadas de antes: se ofrece recuperarlas en lugar de empezar de cero. */
    archivedQuestionCount?: number;
    onRestoreArchive?: () => void;
}) => {
    const [addOpen, setAddOpen] = useState(false);
    const [addFrom, setAddFrom] = useState<string>("");
    const [deleteKey, setDeleteKey] = useState<string | null>(null);
    const [replacement, setReplacement] = useState<"handoff" | "qualify" | "disqualify">("handoff");
    const exits = listQualifyingExits(tree);
    const general = generalLeadFields(fields, "booking");
    const routeFieldCount = fields.filter((field) => field.enabled && hasLeadFieldCondition(field)).length;
    const questionLabel = (key: string) => {
        const number = numbering[key]?.number;
        return number ? `Pregunta ${number}` : "una pregunta";
    };
    const ordered = orderQualifyingQuestions(tree.questions);
    const deleting = deleteKey ? tree.questions.find((question) => question.nodeKey === deleteKey) : null;
    const pointing = deleteKey ? exitsPointingTo(tree, deleteKey) : [];
    const deepQuestion = firstDeepQuestion(tree.questions);
    const invalidExitIds = new Set(invalidQualifyExits(tree, objective).map((item) => item.id));
    const example = qualifyingExampleFor(objective);

    return (
        <div className="space-y-4">
            <Card className="shadow-card">
                <CardContent className="flex flex-wrap items-start gap-4 p-5">
                    <ClipboardList className="mt-1 h-6 w-6 flex-none text-primary" aria-hidden />
                    <div className="min-w-0 flex-1 basis-48">
                        <p className="font-semibold text-[#071D4F]">Datos generales</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                            Se piden a todo cliente que llegue a la agenda: {general.length ? names(general).join(", ") : "ninguno todavía"}.
                            {routeFieldCount > 0 && ` Además hay ${routeFieldCount} dato(s) que se piden solo en algunas rutas.`}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">* obligatorio</p>
                    </div>
                    <Button type="button" variant="outline" className="min-h-11" onClick={onOpenGeneral}>Editar datos generales</Button>
                </CardContent>
            </Card>

            {tree.questions.length === 0 ? (
                <Card className="border-dashed shadow-card">
                    <CardContent className="space-y-4 p-5 text-center sm:p-8">
                        <MessageCircleQuestion className="mx-auto h-10 w-10 text-primary" aria-hidden />
                        <h3 className="font-display text-lg font-bold text-[#071D4F]">Pon tu primera pregunta</h3>
                        <p className="mx-auto max-w-xl text-sm leading-6 text-muted-foreground">{QUALIFYING_PURPOSE}</p>
                        <div className="mx-auto max-w-xl rounded-2xl border bg-white p-4 text-left" data-testid="qualifying-example">
                            <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">{example.title}</p>
                            <ol className="mt-2 space-y-2 text-sm text-[#071D4F]">
                                {example.questions.map((item) => (
                                    <li key={item.question}>
                                        <span className="font-semibold">{item.question}</span>
                                        <span className="block text-xs text-muted-foreground">Respuestas: {item.answers.join(" · ")}</span>
                                    </li>
                                ))}
                            </ol>
                            <p className="mt-2 text-xs leading-5 text-muted-foreground">{example.explanation}</p>
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-3">
                            <Button type="button" size="lg" className="min-h-12" onClick={onAddFirstQuestion}><Plus className="mr-2 h-4 w-4" />Poner mi primera pregunta</Button>
                            <Button type="button" variant="outline" size="lg" className="min-h-12" onClick={onUseExample}><Wand2 className="mr-2 h-4 w-4" />Empezar con este ejemplo</Button>
                        </div>
                        {archivedQuestionCount > 0 && onRestoreArchive && (
                            <div className="mx-auto flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3 text-left text-sm">
                                <span>Tienes {archivedQuestionCount} {archivedQuestionCount === 1 ? "pregunta guardada" : "preguntas guardadas"} de antes, con los datos que pedía cada ruta.</span>
                                <Button type="button" variant="outline" className="min-h-11" onClick={onRestoreArchive}><RotateCcw className="mr-1 h-4 w-4" />Recuperarlas</Button>
                            </div>
                        )}
                    </CardContent>
                </Card>
            ) : (
                <Card className="shadow-card">
                    <CardContent className="space-y-3 p-5">
                        <p className="font-semibold text-[#071D4F]">Tus preguntas</p>
                        {ordered.map((question) => {
                            const own = exits.filter((exit) => exit.questionKey === question.nodeKey);
                            const reachable = numbering[question.nodeKey]?.reachable !== false;
                            return (
                                <div key={question.nodeKey} className="rounded-2xl border bg-white p-4">
                                    <div className="flex flex-wrap items-start gap-2">
                                        <Badge variant={reachable ? "default" : "destructive"}>{reachable ? questionLabel(question.nodeKey) : "No alcanzable"}</Badge>
                                        {question.isRoot && <Badge variant="outline">Inicio</Badge>}
                                        <p className="order-last min-w-0 basis-full font-medium text-[#071D4F] sm:order-none sm:basis-0 sm:flex-1">{question.question.trim() || "Pregunta sin texto"}</p>
                                        <Button type="button" variant="outline" size="sm" className="ml-auto min-h-10 sm:ml-0" onClick={() => onEditQuestion(question.nodeKey)}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                                        <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar ${questionLabel(question.nodeKey)}`} onClick={() => { setReplacement("handoff"); setDeleteKey(question.nodeKey); }}><Trash2 className="h-4 w-4" /></Button>
                                    </div>
                                    {deepQuestion?.nodeKey === question.nodeKey && (
                                        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs leading-5 text-amber-900" role="note">
                                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />{DEEP_QUESTION_WARNING_MESSAGE}
                                        </p>
                                    )}
                                    <ul className="mt-3 space-y-1.5 text-sm">
                                        {own.map((exit) => {
                                            // Una respuesta que pasa al equipo pidiendo datos tiene su propia lista (2026-11-19).
                                            const toTeam = collectsDataBeforeHandoff(tree, exit.ref);
                                            const data = exit.destination.kind === "qualify" ? leadFieldsForExit(tree, fields, exit.ref) : null;
                                            const extra = data ? [...data.route, ...data.varies] : [];
                                            const team = toTeam ? teamFieldsForExit(tree, fields, exit.ref) : [];
                                            const product = exit.destination.kind === "handoff"
                                                ? relatedProductState(exitRelatedProduct(tree, exit.ref), catalogProductNames) : { kind: "off" as const };
                                            const optionOfExit = exit.ref.exit === "option" ? question.options.find((option) => option.optionKey === exit.ref.optionKey) : null;
                                            return (
                                                <li key={exit.id} className="flex flex-wrap items-start gap-x-2 text-muted-foreground">
                                                    <span className="font-medium text-[#071D4F]">{exit.ref.exit === "fallback" ? "Sin respuesta clara" : exit.ref.exit === "completion" ? "Después de su respuesta" : answerName(exit.label)}</span>
                                                    {optionOfExit?.location && <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 text-[11px] font-semibold text-primary"><MapPin className="h-3 w-3" aria-hidden />Sede</span>}
                                                    <span aria-hidden>→</span>
                                                    <span className="flex items-center gap-1">
                                                        {exit.destination.kind === "handoff" && <UserRound className="h-3.5 w-3.5" aria-hidden />}
                                                        {destinationText(exit.destination, questionLabel, objective)}
                                                    </span>
                                                    {data && (
                                                        <span className="basis-full pl-4 text-xs">📋 Pide: generales{extra.length ? ` + ${names(extra).join(", ")}` : ""}</span>
                                                    )}
                                                    {toTeam && (
                                                        <span className="basis-full pl-4 text-xs">📋 Antes de avisar a tu equipo pide: {team.length ? names(team).join(", ") : "ningún dato"}</span>
                                                    )}
                                                    {product.kind === "ok" && <span className="basis-full pl-4 text-xs">Producto: {product.name}</span>}
                                                    {(product.kind === "missing" || product.kind === "pending") && (
                                                        <span className="flex basis-full items-center gap-1 pl-4 text-xs text-destructive"><AlertTriangle className="h-3 w-3" aria-hidden />{product.kind === "missing" ? `El producto «${product.name}» ya no está en tu catálogo` : "Elige el producto o quita la relación"}</span>
                                                    )}
                                                    {invalidExitIds.has(exit.id) && (
                                                        <span className="flex basis-full items-center gap-1 pl-4 text-xs text-destructive"><AlertTriangle className="h-3 w-3" aria-hidden />No puede continuar hacia la cita: falta una sede completa en esta respuesta o antes. Completa la sede o cámbiale el destino.</span>
                                                    )}
                                                    {exit.destination.kind === "end_branch" && <span className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3 w-3" aria-hidden />Revisa este destino</span>}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            );
                        })}
                        <Button type="button" variant="outline" className="min-h-11" onClick={() => { setAddFrom(""); setAddOpen(true); }}><Plus className="mr-1 h-4 w-4" />Agregar otra pregunta</Button>
                    </CardContent>
                </Card>
            )}

            <Dialog open={addOpen} onOpenChange={setAddOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>¿Desde qué respuesta se llega a la nueva pregunta?</DialogTitle>
                        <DialogDescription>Cada pregunta nace de una respuesta: así nunca queda una pregunta que nadie llega a ver. Esa respuesta pasará a llevar a la nueva pregunta.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-1.5">
                        <Label>Respuesta de origen</Label>
                        <Select value={addFrom} onValueChange={setAddFrom}>
                            <SelectTrigger className="min-h-11" aria-label="Respuesta de origen"><SelectValue placeholder="Elige una respuesta" /></SelectTrigger>
                            <SelectContent>
                                {exits.filter((exit) => exit.destination.kind !== "question").map((exit) => (
                                    <SelectItem key={exit.id} value={exit.id}>
                                        {questionLabel(exit.questionKey)} · {exit.ref.exit === "fallback" ? "sin respuesta clara" : `«${exit.label}»`} (hoy: {destinationText(exit.destination, questionLabel, objective).toLowerCase()})
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">Si la respuesta ya lleva a otra pregunta, cámbiala desde «Editar» en esa pregunta.</p>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancelar</Button>
                        <Button type="button" disabled={!addFrom} onClick={() => {
                            const exit = exits.find((item) => item.id === addFrom);
                            setAddOpen(false);
                            if (exit) onAddQuestionFrom(exit);
                        }}>Crear la pregunta</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleteKey(null); }}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>¿Eliminar {deleting ? questionLabel(deleting.nodeKey) : "la pregunta"}?</DialogTitle>
                        <DialogDescription>
                            {pointing.length
                                ? `Llegan a esta pregunta: ${pointing.map((exit) => `«${exit.label}» de ${questionLabel(exit.questionKey)}`).join(", ")}. Elige a dónde irán ahora.`
                                : "Ninguna respuesta lleva a esta pregunta."}
                            {" "}Los datos que se pedían solo en sus respuestas dejarán de pedirse.
                        </DialogDescription>
                    </DialogHeader>
                    {pointing.length > 0 && (
                        <div className="grid gap-1.5">
                            <Label>Esas respuestas irán a</Label>
                            <Select value={replacement} onValueChange={(value) => setReplacement(value as typeof replacement)}>
                                <SelectTrigger className="min-h-11"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="handoff">Pasa al equipo humano</SelectItem>
                                    <SelectItem value="qualify">Puede continuar hacia la agenda</SelectItem>
                                    <SelectItem value="disqualify">{DISQUALIFY_LABEL}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setDeleteKey(null)}>Cancelar</Button>
                        <Button type="button" variant="destructive" onClick={() => {
                            if (deleteKey) onDeleteQuestion(deleteKey, { kind: replacement });
                            setDeleteKey(null);
                        }}>Eliminar pregunta</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};
