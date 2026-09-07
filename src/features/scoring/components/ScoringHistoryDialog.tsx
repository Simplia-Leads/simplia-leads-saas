import React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ExternalLink, MessageSquare } from "lucide-react";
import { getLeadName, isWhatsappChannel } from "@/lib/leadDisplay";
import type { PlanTier } from "@/domain/billing/planTier";
import { ConversationComposer } from "@/shared/ui/conversation/ConversationComposer";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { isAgentHandoffEnabled } from "@/shared/conversation/composerModel";
import { useLeadAuditTrail } from "../hooks/useLeadAuditTrail";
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

    return (
        <Dialog open={!!viewingLead} onOpenChange={(open) => !open && closeHistory()}>
            <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:w-full">
                <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                    <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                        <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
                        <span className="truncate">Historial de: {viewingLead ? getLeadName(viewingLead) : ""}</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs sm:text-sm">
                        Mensajes disponibles del lead. Puedes responder desde aquí o abrir la conversación original.
                    </DialogDescription>
                </DialogHeader>

                <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                    <ConversationMessageList messages={historyMessages} loading={loadingHistory} />
                </ScrollArea>

                <LeadAuditTrailPanel
                    classifications={classifications}
                    appointmentEvents={appointmentEvents}
                    qualifyingAnswers={qualifyingAnswers}
                    loading={loadingAuditTrail}
                />

                <div className="shrink-0 border-t bg-background">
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

                    <DialogFooter className="flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                        <Button variant="ghost" size="sm" onClick={() => closeHistory()}>Cerrar</Button>
                        <Button variant="outline" size="sm" className="gap-2" onClick={openInChatwoot} disabled={!canOpenInChatwoot}>
                            <ExternalLink className="h-4 w-4" />
                            <span className="hidden sm:inline">
                                {canOpenInChatwoot ? "Abrir conversación" : "Sin conversación en Chatwoot"}
                            </span>
                            <span className="sm:hidden">Abrir</span>
                        </Button>
                    </DialogFooter>
                </div>
            </DialogContent>
        </Dialog>
    );
};
