import React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ExternalLink, MessageSquare } from "lucide-react";
import { getLeadName, getLeadNameHint, isWhatsappChannel } from "@/lib/leadDisplay";
import type { PlanTier } from "@/domain/billing/planTier";
import { ConversationComposer } from "@/shared/ui/conversation/ConversationComposer";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { isAgentHandoffEnabled } from "@/shared/conversation/composerModel";
import { useLeadAuditTrail } from "../hooks/useLeadAuditTrail";
import { useLeadCard } from "@/hooks/useLeadCard";
import { LeadCardPanel } from "@/shared/ui/lead-card/LeadCardPanel";
import { LeadAuditTrailPanel } from "./LeadAuditTrailPanel";

interface ScoringHistoryDialogProps {
    viewingLead: any;
    historyMessages: any[];
    loadingHistory: boolean;
    closeHistory: () => void;
    openInChatwoot: () => void;
    canOpenInChatwoot?: boolean;
    planTier: PlanTier;
    canUseConversationPanel: boolean;
    channelName: string;
    sending: boolean;
    savingHandoff: boolean;
    onSend: (content: string) => Promise<void>;
    onToggleAgentHandoff: (enabled: boolean) => Promise<void>;
}

export const ScoringHistoryDialog: React.FC<ScoringHistoryDialogProps> = ({
    viewingLead, historyMessages, loadingHistory, closeHistory, openInChatwoot, canOpenInChatwoot = false,
    planTier, canUseConversationPanel, channelName, sending, savingHandoff, onSend, onToggleAgentHandoff,
}) => {
    const { classifications, appointmentEvents, qualifyingAnswers, loading: loadingAuditTrail } = useLeadAuditTrail(
        viewingLead ? Number(viewingLead.id) : null,
    );
    const leadCard = useLeadCard(viewingLead ? Number(viewingLead.id) : null);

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
                        Mensajes disponibles del lead. Puedes responder desde aquí o abrir la conversación original.
                    </DialogDescription>
                </DialogHeader>

                {/* El chat ocupa todo el alto/ancho disponible; a la derecha
                    (solo en pantallas sm+, en móvil sigue apilado) queda todo lo
                    demás — auditoría, estado, seguimiento manual y responder —
                    en su propia columna angosta con scroll propio. */}
                <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                    <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                        <ConversationMessageList messages={historyMessages} loading={loadingHistory} />
                    </ScrollArea>

                    <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                        <ScrollArea className="min-h-0 flex-1">
                            <LeadCardPanel card={leadCard.card} loading={leadCard.loading} />
                            <LeadAuditTrailPanel
                                classifications={classifications}
                                appointmentEvents={appointmentEvents}
                                qualifyingAnswers={qualifyingAnswers}
                                loading={loadingAuditTrail}
                            />

                            {viewingLead && (
                                <ConversationComposer
                                    planTier={planTier}
                                    canUseConversationPanel={canUseConversationPanel}
                                    hasChatwootConversation={canOpenInChatwoot}
                                    isWhatsapp={isWhatsappChannel(viewingLead, channelName)}
                                    messages={historyMessages}
                                    labels={viewingLead.labels || []}
                                    agentHandoffEnabled={isAgentHandoffEnabled(viewingLead)}
                                    sending={sending}
                                    savingHandoff={savingHandoff}
                                    onSend={onSend}
                                    onToggleAgentHandoff={onToggleAgentHandoff}
                                />
                            )}
                        </ScrollArea>
                    </div>
                </div>

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    <Button variant="ghost" size="sm" onClick={() => closeHistory()}>Cerrar</Button>
                    <Button variant="outline" size="sm" className="gap-2" onClick={openInChatwoot} disabled={!canOpenInChatwoot}>
                        <ExternalLink className="h-4 w-4" />
                        <span className="hidden sm:inline">
                            {canOpenInChatwoot ? "Abrir conversación" : "Sin conversación en Chatwoot"}
                        </span>
                        <span className="sm:hidden">Abrir</span>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
