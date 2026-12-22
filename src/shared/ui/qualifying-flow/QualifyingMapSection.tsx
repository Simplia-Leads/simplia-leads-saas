import { useState } from "react";
import { ChevronDown, Maximize2, Network } from "lucide-react";
import type { QualifyingTree } from "@/domain/bre/qualifyingTree";
import { qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QualifyingMapDiagram } from "@/shared/ui/qualifying/QualifyingMapDiagram";

/**
 * «Mapa de tus preguntas»: un botón que lo abre y lo cierra (cerrado al empezar). Va siempre al final de la
 * sección, después de las preguntas y de los botones de guardar, porque es una ayuda para revisar y no el lugar
 * donde se trabaja.
 */
export const QualifyingMapSection = ({ tree }: { tree: QualifyingTree }) => {
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState(false);
    if (tree.questions.length === 0) return null;
    const numbering = qualifyingQuestionNumbering(tree.questions);
    const panelId = "qualifying-map-panel";

    return (
        <Card className="shadow-card" data-testid="qualifying-map-section">
            <CardContent className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        aria-expanded={open}
                        aria-controls={panelId}
                        onClick={() => setOpen((value) => !value)}
                    >
                        <Network className="mr-2 h-4 w-4" aria-hidden />
                        {open ? "Ocultar el mapa de tus preguntas" : "Ver el mapa de tus preguntas"}
                        <ChevronDown className={`ml-2 h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
                    </Button>
                    {open && (
                        <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => setExpanded(true)} aria-haspopup="dialog">
                            <Maximize2 className="mr-1 h-4 w-4" aria-hidden />Ampliar mapa
                        </Button>
                    )}
                </div>
                <div id={panelId} hidden={!open}>
                    {open && (
                        // El diagrama ya acota su altura (440-650 px) y hace zoom y scroll por dentro: nunca empuja el layout.
                        <div data-testid="qualifying-map-inline">
                            <QualifyingMapDiagram questions={tree.questions} numbering={numbering} />
                        </div>
                    )}
                </div>
            </CardContent>

            <Dialog open={expanded} onOpenChange={setExpanded}>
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
        </Card>
    );
};
