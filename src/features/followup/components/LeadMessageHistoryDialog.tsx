import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, MessageSquare, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
    AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { ConversationComposer } from "@/shared/ui/conversation/ConversationComposer";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { isAgentHandoffEnabled } from "@/shared/conversation/composerModel";
import { getChatwootUrl, getLeadName, getLeadNameHint, isWhatsappChannel } from "@/lib/leadDisplay";
import { useLeadCard } from "@/hooks/useLeadCard";
import { LeadCardPanel } from "@/shared/ui/lead-card/LeadCardPanel";
import { useHumanQualification } from "../hooks/useHumanQualification";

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
}: LeadMessageHistoryDialogProps) => {
    const chatwootUrl = lead ? getChatwootUrl(lead) : "";
    const [humanConfirmOpen, setHumanConfirmOpen] = useState(false);
    const [humanReason, setHumanReason] = useState("");
    const humanQualification = useHumanQualification(lead?.id ?? null, isOpen);
    const leadCard = useLeadCard(isOpen ? lead?.id ?? null : null);

    const markHumanQualified = async () => {
        try {
            const result = await humanQualification.mark(humanReason.trim());
            if (!result.recorded && !result.alreadyRecorded) {
                throw new Error("No se pudo registrar la decisión comercial.");
            }
            toast.success(result.recorded ? "Calificación humana registrada y auditada." : "Este lead ya estaba calificado.");
            setHumanConfirmOpen(false);
            setHumanReason("");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo calificar el lead.");
        }
    };

    return (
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
                        <ConversationMessageList messages={messages} loading={loading} />
                    </ScrollArea>

                    <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                        <ScrollArea className="min-h-0 flex-1">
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
                                />
                            )}
                        </ScrollArea>
                    </div>
                </div>

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    {humanQualification.available && (
                        <Button variant="outline" size="sm" onClick={() => setHumanConfirmOpen(true)}>
                            Marcar SQL
                        </Button>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cerrar</Button>
                    {chatwootUrl && lead ? (
                        <Link to={`/?tab=chats&conversation=${lead.id}`} onClick={() => onOpenChange(false)}>
                            <Button variant="outline" size="sm" className="gap-2">
                                <MessageSquareText className="h-4 w-4" />
                                <span className="hidden sm:inline">Ver historial de conversación</span>
                                <span className="sm:hidden">Historial</span>
                            </Button>
                        </Link>
                    ) : (
                        <Button variant="outline" size="sm" className="gap-2" disabled>
                            <MessageSquareText className="h-4 w-4" />
                            <span className="hidden sm:inline">Sin conversación disponible</span>
                            <span className="sm:hidden">Sin conversación</span>
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
            <AlertDialog open={humanConfirmOpen} onOpenChange={setHumanConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Confirmar SQL facturable</AlertDialogTitle>
                        <AlertDialogDescription>
                            Esta decisión registra un lead calificado según la nueva regla del negocio.
                            Indica el motivo comercial; no incluyas datos personales.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <textarea
                        value={humanReason}
                        onChange={(event) => setHumanReason(event.target.value.slice(0, 500))}
                        aria-label="Motivo de calificación"
                        placeholder="Ej.: confirmó necesidad, presupuesto y disposición para avanzar"
                        className="min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm"
                    />
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={humanQualification.marking}>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            disabled={humanReason.trim().length < 10 || humanQualification.marking}
                            onClick={(event) => { event.preventDefault(); void markHumanQualified(); }}
                        >
                            {humanQualification.marking && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Confirmar calificación
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </Dialog>
    );
};
