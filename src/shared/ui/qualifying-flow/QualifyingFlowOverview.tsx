import { useState } from "react";
import { AlertTriangle, ClipboardList, Maximize2, MessageCircleQuestion, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { hasLeadFieldCondition } from "@/domain/bre/leadFieldConditions";
import {
    collectsDataBeforeHandoff,
    exitsPointingTo,
    generalLeadFields,
    leadFieldsForExit,
    listQualifyingExits,
    treeCollectsDataBeforeHandoff,
    type FlowDestination,
    type GeneralLeadFieldsStage,
    type QualifyingExit,
} from "@/domain/bre/qualifyingFlow";
import { orderQualifyingQuestions, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import type { QualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { QualifyingMapDiagram } from "@/shared/ui/qualifying/QualifyingMapDiagram";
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
}: {
    tree: QualifyingTree;
    fields: LeadCaptureField[];
    objective: LeadFieldObjective | null | undefined;
    numbering: Record<string, QualifyingQuestionNumbering>;
    onEditQuestion: (questionKey: string) => void;
    onAddFirstQuestion: () => void;
    onAddQuestionFrom: (exit: QualifyingExit) => void;
    onDeleteQuestion: (questionKey: string, replacement: FlowDestination) => void;
    onOpenGeneral: (mode?: GeneralLeadFieldsStage) => void;
}) => {
    const [mapOpen, setMapOpen] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const [addFrom, setAddFrom] = useState<string>("");
    const [deleteKey, setDeleteKey] = useState<string | null>(null);
    const [replacement, setReplacement] = useState<"handoff" | "qualify" | "disqualify">("handoff");
    const exits = listQualifyingExits(tree);
    const general = generalLeadFields(fields, "booking");
    // «Datos generales para pasar al equipo» (2026-11-19): solo existen si alguna respuesta pasa al equipo pidiendo datos.
    const handoffExists = treeCollectsDataBeforeHandoff(tree);
    const teamGeneral = generalLeadFields(fields, "handoff");
    const routeFieldCount = fields.filter((field) => field.enabled && hasLeadFieldCondition(field)).length;
    const questionLabel = (key: string) => {
        const number = numbering[key]?.number;
        return number ? `Pregunta ${number}` : "una pregunta";
    };
    const ordered = orderQualifyingQuestions(tree.questions);
    const deleting = deleteKey ? tree.questions.find((question) => question.nodeKey === deleteKey) : null;
    const pointing = deleteKey ? exitsPointingTo(tree, deleteKey) : [];

    return (
        <div className="space-y-4">
            <Card className="shadow-card">
                <CardContent className="flex flex-wrap items-start gap-4 p-5">
                    <ClipboardList className="mt-1 h-6 w-6 flex-none text-primary" aria-hidden />
                    <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#071D4F]">Datos generales</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                            Se piden a todo cliente que llegue a la agenda: {general.length ? names(general).join(", ") : "ninguno todavía"}.
                            {routeFieldCount > 0 && ` Además hay ${routeFieldCount} dato(s) que se piden solo en algunas rutas.`}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">* obligatorio</p>
                    </div>
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenGeneral("booking")}>Editar datos generales</Button>
                    {handoffExists && (
                        <div className="basis-full rounded-xl border border-dashed p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="min-w-0 flex-1 text-sm leading-6 text-muted-foreground">
                                    <span className="flex items-center gap-1 font-semibold text-[#071D4F]"><UserRound className="h-4 w-4" aria-hidden />Datos generales para pasar al equipo</span>
                                    Se piden antes de avisar a tu equipo en las respuestas que lo hacen: {teamGeneral.length ? names(teamGeneral).join(", ") : "ninguno todavía"}.
                                </p>
                                <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenGeneral("handoff")}>Elegir datos para el equipo</Button>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {tree.questions.length === 0 ? (
                <Card className="border-dashed shadow-card">
                    <CardContent className="space-y-3 p-8 text-center">
                        <MessageCircleQuestion className="mx-auto h-10 w-10 text-primary" aria-hidden />
                        <h3 className="font-display text-lg font-bold text-[#071D4F]">Pon tu primera pregunta</h3>
                        <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">Es la pregunta que le haces al cliente para saber qué necesita. Te guiamos en pasos cortos: la pregunta, sus respuestas, qué pasa con cada una y qué datos pedir.</p>
                        <Button type="button" size="lg" className="min-h-12" onClick={onAddFirstQuestion}><Plus className="mr-2 h-4 w-4" />Poner mi primera pregunta</Button>
                    </CardContent>
                </Card>
            ) : (
                <Card className="shadow-card">
                    <CardContent className="space-y-3 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-[#071D4F]">Tus preguntas</p>
                            <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => setMapOpen(true)} aria-haspopup="dialog"><Maximize2 className="mr-1 h-4 w-4" />Ver mapa</Button>
                        </div>
                        {ordered.map((question) => {
                            const own = exits.filter((exit) => exit.questionKey === question.nodeKey);
                            const reachable = numbering[question.nodeKey]?.reachable !== false;
                            return (
                                <div key={question.nodeKey} className="rounded-2xl border bg-white p-4">
                                    <div className="flex flex-wrap items-start gap-2">
                                        <Badge variant={reachable ? "default" : "destructive"}>{reachable ? questionLabel(question.nodeKey) : "No alcanzable"}</Badge>
                                        {question.isRoot && <Badge variant="outline">Inicio</Badge>}
                                        <p className="min-w-0 flex-1 font-medium text-[#071D4F]">{question.question.trim() || "Pregunta sin texto"}</p>
                                        <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => onEditQuestion(question.nodeKey)}><Pencil className="mr-1 h-4 w-4" />Editar</Button>
                                        <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar ${questionLabel(question.nodeKey)}`} onClick={() => { setReplacement("handoff"); setDeleteKey(question.nodeKey); }}><Trash2 className="h-4 w-4" /></Button>
                                    </div>
                                    <ul className="mt-3 space-y-1.5 text-sm">
                                        {own.map((exit) => {
                                            const toTeam = collectsDataBeforeHandoff(tree, exit.ref);
                                            const data = exit.destination.kind === "qualify" || toTeam ? leadFieldsForExit(tree, fields, exit.ref) : null;
                                            const extra = data ? [...data.route, ...data.varies] : [];
                                            return (
                                                <li key={exit.id} className="flex flex-wrap items-start gap-x-2 text-muted-foreground">
                                                    <span className="font-medium text-[#071D4F]">{exit.ref.exit === "fallback" ? "Sin respuesta clara" : exit.label}</span>
                                                    <span aria-hidden>→</span>
                                                    <span className="flex items-center gap-1">
                                                        {exit.destination.kind === "handoff" && <UserRound className="h-3.5 w-3.5" aria-hidden />}
                                                        {destinationText(exit.destination, questionLabel, objective)}
                                                    </span>
                                                    {data && (
                                                        <span className="basis-full pl-4 text-xs">📋 Pide: {toTeam ? "generales para el equipo" : "generales"}{extra.length ? ` + ${names(extra).join(", ")}` : ""}</span>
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
                                    <SelectItem value="disqualify">No aplica: no ofrecer agenda</SelectItem>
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

            <Dialog open={mapOpen} onOpenChange={setMapOpen}>
                <DialogContent className="flex h-[calc(100vh-1rem)] max-h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-4 sm:p-6">
                    <DialogHeader className="flex-none pr-8">
                        <DialogTitle>Mapa completo de preguntas y rutas</DialogTitle>
                        <DialogDescription>Revisa cómo cada respuesta conduce a otra pregunta, a la agenda, al equipo humano o al cierre del flujo.</DialogDescription>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 overflow-hidden">
                        <QualifyingMapDiagram questions={tree.questions} numbering={numbering} expanded />
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
};
