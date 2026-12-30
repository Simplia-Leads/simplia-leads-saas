import { useEffect, useMemo, useState, type ReactNode } from "react";
import { History as HistoryIcon, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { describeLeadChannel } from "@/domain/channels/leadChannel";
import type { ConversationSurface } from "@/domain/conversation/leadViewActions";
import { importedLeadDetails, type ImportedLeadInput } from "@/domain/lead/importedLead";
import type { LeadCardView } from "@/domain/lead/leadCard";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { ConversationMessageList } from "@/shared/ui/conversation/ConversationMessageList";
import { ImportedLeadPanel } from "@/shared/ui/lead-card/ImportedLeadPanel";
import { LeadCardPanel, LeadSuggestion } from "@/shared/ui/lead-card/LeadCardPanel";
import type { ConversationMessage } from "@/domain/lead";
import type { PreviousLead } from "@/features/conversations/hooks/usePreviousLead";

type LeadConversationDialogProps = {
    open: boolean;
    onClose: () => void;
    surface: ConversationSurface;
    title: string;
    nameHint: string | null;
    messages: ConversationMessage[];
    loadingHistory: boolean;
    card: LeadCardView | null;
    cardLoading: boolean;
    /** El canal del lead, para el logo del encabezado de la ficha. */
    channelName?: string | null;
    /** «Qué hacer» de «Leads por atender» (`describeLeadToAttend`); nulo en las otras vistas. */
    suggestion?: string | null;
    previousLead: PreviousLead | null;
    /** Un asesor no abre la conversación de otro: el enlace al lead anterior solo lo ve como texto. */
    canOpenPreviousLead: boolean;
    onOpenPreviousLead: (conversationId: string) => void;
    /** Los botones de lo que se puede hacer con el lead (columna derecha). */
    actions: ReactNode;
    /** La caja para escribir y «Seguimiento manual»: solo en «Leads por atender». `null` en las otras dos vistas. */
    composer: ReactNode | null;
    /** La conversación abierta: si vino de «Importar leads», se muestra lo que se cargó (`importedLeadDetails`). */
    lead?: ImportedLeadInput | null;
};

type DialogTab = "conversacion" | "ficha";

const READ_ONLY_NOTE: Record<ConversationSurface, string> = {
    listado: "Conversación de solo lectura. Mientras el lead está en el Listado lo atiende el asistente: para escribirle, asígnalo o pídelo.",
    atender: "",
    historial: "Conversación de solo lectura. Si el lead necesita a alguien otra vez, regrésalo a Leads por atender.",
};

/**
 * La ventana de una conversación (docs/conversaciones/PANEL_DE_CONVERSACION.md), con dos subpestañas:
 * **Conversación** (los mensajes y, a la derecha, lo que se puede hacer; la caja para escribir y «Seguimiento
 * manual» solo en «Leads por atender») y **Ficha del lead** (lo que recopiló el asistente y el enlace al lead
 * anterior si existe). El Listado y el Historial son de solo lectura.
 *
 * Columna flex acotada al viewport (`dvh`, no `vh`: en móvil la barra de direcciones cambia el alto). El
 * historial y la ficha son lo único que hace scroll; cabecera, pestañas y pie quedan siempre visibles.
 */
export const LeadConversationDialog = ({
    open, onClose, surface, title, nameHint, messages, loadingHistory, card, cardLoading, channelName, suggestion,
    previousLead, canOpenPreviousLead, onOpenPreviousLead, actions, composer, lead = null,
}: LeadConversationDialogProps) => {
    const imported = useMemo(() => importedLeadDetails(lead), [lead]);
    // Un lead importado que todavía no escribe no tiene mensajes: en su lugar se ve lo que se cargó (2026-12-29).
    const showImportedInConversation = Boolean(imported?.notYetContacted) && !loadingHistory && messages.length === 0;
    const [tab, setTab] = useState<DialogTab>("conversacion");

    // Otro lead abierto: siempre se empieza por la conversación.
    useEffect(() => {
        if (open) setTab("conversacion");
    }, [open, title]);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
            <DialogContent className="flex h-[92dvh] w-[96vw] max-w-[1600px] flex-col gap-0 overflow-hidden p-0">
                <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                    <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
                        <MessageSquare className="h-5 w-5 shrink-0 text-primary" />
                        <span className="truncate">Historial de: {title}</span>
                    </DialogTitle>
                    {nameHint && <p className="text-xs text-muted-foreground">{nameHint}</p>}
                    <DialogDescription className="text-xs sm:text-sm">
                        {surface === "atender"
                            ? "Responde desde aquí y, cuando termines, marca cómo quedó el lead."
                            : "Mensajes del lead y su ficha, en solo lectura."}
                    </DialogDescription>
                </DialogHeader>

                <div role="tablist" aria-label="Secciones del lead" className="flex shrink-0 gap-1 border-b px-4 pt-2 sm:px-6">
                    {([["conversacion", "Conversación"], ["ficha", "Ficha del lead"]] as const).map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            role="tab"
                            aria-selected={tab === value}
                            onClick={() => setTab(value)}
                            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${tab === value ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {tab === "conversacion" ? (
                    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
                        <ScrollArea className="min-h-0 flex-1 bg-muted/10">
                            {showImportedInConversation && imported ? (
                                <ImportedLeadPanel details={imported} showNotYetContacted />
                            ) : (
                                <ConversationMessageList messages={messages} loading={loadingHistory} />
                            )}
                        </ScrollArea>

                        <div className="flex w-full shrink-0 flex-col border-t sm:w-[420px] sm:border-l sm:border-t-0">
                            <ScrollArea className="min-h-0 flex-1">
                                {actions}
                                {composer ?? (
                                    READ_ONLY_NOTE[surface] ? (
                                        <p className="px-4 py-3 text-xs text-muted-foreground sm:px-6" data-testid="read-only-note">
                                            {READ_ONLY_NOTE[surface]}
                                        </p>
                                    ) : null
                                )}
                            </ScrollArea>
                        </div>
                    </div>
                ) : (
                    <ScrollArea className="min-h-0 flex-1">
                        {previousLead && (
                            <div className="flex flex-wrap items-center gap-3 border-b bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:px-6">
                                <HistoryIcon className="h-4 w-4 shrink-0" />
                                <p className="min-w-0 flex-1">
                                    Esta persona ya tuvo otro lead (#{previousLead.previousConversationId}) que cerró como{" "}
                                    <strong>{formatBusinessLabel(previousLead.exitLabel)}</strong>.
                                </p>
                                {canOpenPreviousLead && (
                                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenPreviousLead(previousLead.previousConversationId)}>
                                        Abrir el lead anterior
                                    </Button>
                                )}
                            </div>
                        )}
                        {imported && <ImportedLeadPanel details={imported} />}
                        {card || cardLoading ? (
                            <LeadCardPanel
                                card={card}
                                loading={cardLoading}
                                leadName={title}
                                channel={channelName ? describeLeadChannel(channelName) : null}
                                suggestion={suggestion}
                                layout="wide"
                            />
                        ) : (
                            // Sin ficha del asistente (un negocio sin preguntas filtro, o un lead importado), «Qué hacer» igual se muestra.
                            <div className="space-y-3 px-4 py-4 sm:px-6">
                                {suggestion && <LeadSuggestion text={suggestion} />}
                                {!imported && <p className="text-sm text-muted-foreground">Este lead no tiene ficha del asistente.</p>}
                            </div>
                        )}
                    </ScrollArea>
                )}

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    <Button variant="ghost" size="sm" onClick={onClose}>Cerrar</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
