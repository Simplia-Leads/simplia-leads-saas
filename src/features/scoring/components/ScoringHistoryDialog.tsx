import React, { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageSquare } from "lucide-react";
import { getLeadName, getLeadNameHint } from "@/lib/leadDisplay";
import type { ResolvedConversation } from "@/context/dashboardDataTypes";
import type { ConversationMessage } from "@/domain/lead";
import { importedLeadDetails } from "@/domain/lead/importedLead";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { useLeadAuditTrail } from "../hooks/useLeadAuditTrail";
import { useLeadCard } from "@/hooks/useLeadCard";
import { ImportedLeadPanel } from "@/shared/ui/lead-card/ImportedLeadPanel";
import { LeadCardPanel } from "@/shared/ui/lead-card/LeadCardPanel";
import { LeadAuditTrailPanel } from "./LeadAuditTrailPanel";

interface ScoringHistoryDialogProps {
    viewingLead: ResolvedConversation | null;
    historyMessages: ConversationMessage[];
    loadingHistory: boolean;
    closeHistory: () => void;
}

/**
 * «Ver historial de conversación» en Calidad: solo para ver (decisión del dueño, 2026-12-29). Calidad sirve para
 * mirar lo que hizo el asistente, así que aquí no se responde, no se marca «Seguimiento manual», no se cambia la
 * etiqueta ni se envía una plantilla. Al lead se le escribe en Conversaciones → «Leads por atender»; Seguimiento
 * conserva su panel (`LeadMessageHistoryDialog`). Guarda: tests/features/scoringHistoryReadOnly.test.mjs.
 */
export const ScoringHistoryDialog: React.FC<ScoringHistoryDialogProps> = ({
    viewingLead, historyMessages, loadingHistory, closeHistory,
}) => {
    const { classifications, appointmentEvents, qualifyingAnswers, loading: loadingAuditTrail } = useLeadAuditTrail(
        viewingLead ? Number(viewingLead.id) : null,
    );
    const leadCard = useLeadCard(viewingLead ? Number(viewingLead.id) : null);
    // Un lead importado: lo que se cargó va donde irían los mensajes si todavía no escribe, y si no, arriba de la ficha.
    const imported = useMemo(() => importedLeadDetails(viewingLead), [viewingLead]);
    const importedInConversation = Boolean(imported?.notYetContacted) && !loadingHistory && historyMessages.length === 0;

    return (
        <Dialog open={!!viewingLead} onOpenChange={(open) => !open && closeHistory()}>
            <DialogContent className="flex h-[92dvh] w-[96vw] max-w-[1600px] flex-col gap-0 overflow-hidden p-0">
                <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                    <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                        <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
                        <span className="truncate">Historial de: {viewingLead ? getLeadName(viewingLead) : ""}</span>
                    </DialogTitle>
                    {viewingLead && getLeadNameHint(viewingLead) && (
                        <p className="text-xs text-muted-foreground">{getLeadNameHint(viewingLead)}</p>
                    )}
                    <DialogDescription className="text-xs sm:text-sm">
                        Solo para ver: los mensajes del lead, su ficha y lo que hizo el asistente.
                    </DialogDescription>
                </DialogHeader>

                {/* El chat ocupa todo el alto/ancho disponible; a la derecha
                    (solo en pantallas sm+, en móvil sigue apilado) quedan la
                    ficha del lead y la auditoría, en su propia columna angosta
                    con scroll propio. */}
                <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                    <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                        {importedInConversation && imported ? (
                            <ImportedLeadPanel details={imported} showNotYetContacted />
                        ) : (
                            <ConversationMessageList messages={historyMessages} loading={loadingHistory} />
                        )}
                    </ScrollArea>

                    <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                        <ScrollArea className="min-h-0 flex-1">
                            {imported && !importedInConversation && <ImportedLeadPanel details={imported} />}
                            <LeadCardPanel card={leadCard.card} loading={leadCard.loading} />
                            <LeadAuditTrailPanel
                                classifications={classifications}
                                appointmentEvents={appointmentEvents}
                                qualifyingAnswers={qualifyingAnswers}
                                loading={loadingAuditTrail}
                            />
                        </ScrollArea>
                    </div>
                </div>

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    {/* Ver el comentario gemelo en LeadMessageHistoryDialog: esta ventana
                        ya es el historial, así que no se ofrece un botón para abrirlo. */}
                    <Button variant="ghost" size="sm" onClick={() => closeHistory()}>Cerrar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
