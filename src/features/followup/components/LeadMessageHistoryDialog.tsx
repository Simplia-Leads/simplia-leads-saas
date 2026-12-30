import { useMemo } from "react";
import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ConversationMessage } from "@/domain/lead";
import type { PlanTier } from "@/domain/billing/planTier";
import { importedLeadDetails } from "@/domain/lead/importedLead";
import { ConversationComposer } from "@/shared/ui/conversation/ConversationComposer";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { isAgentHandoffEnabled } from "@/shared/conversation/composerModel";
import { getChatwootUrl, getLeadName, getLeadNameHint, isWhatsappChannel } from "@/lib/leadDisplay";
import { useLeadCard } from "@/hooks/useLeadCard";
import { useConversationTemplateSend } from "@/hooks/useConversationTemplateSend";
import { SendTemplateDialog } from "@/shared/ui/conversation/SendTemplateDialog";
import { ImportedLeadPanel } from "@/shared/ui/lead-card/ImportedLeadPanel";
import { LeadCardPanel } from "@/shared/ui/lead-card/LeadCardPanel";

type HistoryLead = Parameters<typeof getLeadName>[0] & {
    id: number;
    labels?: string[];
};

type LeadMessageHistoryDialogProps = {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    lead: HistoryLead | null;
    messages: ConversationMessage[];
    loading: boolean;
    planTier: PlanTier;
    canUseConversationPanel: boolean;
    channelName: string;
    sending: boolean;
    savingHandoff: boolean;
    onSend: (content: string) => Promise<void>;
    onToggleAgentHandoff: (enabled: boolean) => Promise<void>;
    onChangeLabel?: () => void;
    /** Tras enviar una plantilla con la ventana cerrada: releer el historial. */
    onTemplateSent?: () => void;
};

export const LeadMessageHistoryDialog = ({
    isOpen,
    onOpenChange,
    lead,
    messages,
    loading,
    planTier,
    canUseConversationPanel,
    channelName,
    sending,
    savingHandoff,
    onSend,
    onToggleAgentHandoff,
    onChangeLabel,
    onTemplateSent,
}: LeadMessageHistoryDialogProps) => {
    const chatwootUrl = lead ? getChatwootUrl(lead) : "";
    const leadCard = useLeadCard(isOpen ? lead?.id ?? null : null);
    const templateSend = useConversationTemplateSend({ conversationId: isOpen ? lead?.id ?? null : null, onSent: onTemplateSent });
    // Un lead importado: lo que se cargó va donde irían los mensajes si todavía no escribe, y si no, arriba de la ficha.
    const imported = useMemo(() => importedLeadDetails(lead), [lead]);
    const importedInConversation = Boolean(imported?.notYetContacted) && !loading && messages.length === 0;

    return (
        <>
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="flex h-[92dvh] w-[96vw] max-w-[1600px] flex-col gap-0 overflow-hidden p-0">
                <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                    <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                        <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
                        <span className="truncate">Historial de: {lead ? getLeadName(lead) : ""}</span>
                    </DialogTitle>
                    {lead && getLeadNameHint(lead) && (
                        <p className="text-xs text-muted-foreground">{getLeadNameHint(lead)}</p>
                    )}
                    <DialogDescription className="text-xs sm:text-sm">
                        Mensajes disponibles del lead. Puedes responder desde aquí o abrir la conversación original.
                    </DialogDescription>
                </DialogHeader>

                {/* El chat ocupa todo el alto/ancho disponible; a la derecha
                    (solo en pantallas sm+, en móvil sigue apilado) queda todo lo
                    demás — estado, seguimiento manual y responder — en su propia
                    columna angosta con scroll propio. */}
                <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                    <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                        {importedInConversation && imported ? (
                            <ImportedLeadPanel details={imported} showNotYetContacted />
                        ) : (
                            <ConversationMessageList messages={messages} loading={loading} />
                        )}
                    </ScrollArea>

                    <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                        <ScrollArea className="min-h-0 flex-1">
                            {imported && !importedInConversation && <ImportedLeadPanel details={imported} />}
                            <LeadCardPanel card={leadCard.card} loading={leadCard.loading} />
                            {lead && (
                                <ConversationComposer
                                    planTier={planTier}
                                    canUseConversationPanel={canUseConversationPanel}
                                    hasChatwootConversation={Boolean(chatwootUrl)}
                                    isWhatsapp={isWhatsappChannel(lead, channelName)}
                                    messages={messages}
                                    labels={lead.labels || []}
                                    agentHandoffEnabled={isAgentHandoffEnabled(lead)}
                                    sending={sending}
                                    savingHandoff={savingHandoff}
                                    onSend={onSend}
                                    onToggleAgentHandoff={onToggleAgentHandoff}
                                    onChangeLabel={onChangeLabel}
                                    onOpenTemplateSend={templateSend.openDialog}
                                />
                            )}
                        </ScrollArea>
                    </div>
                </div>

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    {/* Aquí NO va un botón "Ver historial de conversación": esta ventana
                        ya ES el historial de esa persona. Hasta 2026-11-26 mandaba a
                        /?tab=chats&conversation=<id> y no hacía nada visible, porque
                        llevaba al mismo historial que ya estaba abierto. */}
                    <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cerrar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
        <SendTemplateDialog {...templateSend.dialogProps} />
        </>
    );
};
