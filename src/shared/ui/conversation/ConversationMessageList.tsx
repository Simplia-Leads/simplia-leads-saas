import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { formatDateTime, getConversationMessageRole, getMessageText } from "@/lib/leadDisplay";

interface ConversationMessageListProps {
    messages: Array<Record<string, unknown>> | unknown[];
    loading: boolean;
    /**
     * Ids de Chatwoot que se resaltan y se traen a la vista: los mensajes que calificaron al lead, para que la
     * evidencia de un SQL (Ajustes → Facturación) se pueda comprobar sin leer la conversación entera.
     */
    highlightedMessageIds?: string[];
    /** Qué se muestra sobre cada burbuja resaltada. */
    highlightLabel?: string;
}

// Hilo de mensajes de un lead. Presentacional puro: las 3 pantallas que muestran
// el historial (Conversaciones, Seguimiento y Calidad) lo renderizaban con
// markup copiado y ligeramente distinto entre sí.
export const ConversationMessageList = ({
    messages, loading, highlightedMessageIds, highlightLabel,
}: ConversationMessageListProps) => {
    const endRef = useRef<HTMLDivElement | null>(null);
    const firstHighlightRef = useRef<HTMLDivElement | null>(null);
    const list = (messages || []) as Array<Record<string, unknown>>;
    const highlighted = new Set((highlightedMessageIds || []).map((id) => String(id)));

    // Una conversación larga debe abrir en el mensaje más reciente, no en el
    // primero. El rAF espera a que las burbujas estén pintadas. Cuando hay
    // mensajes resaltados abre en el PRIMERO de ellos: es lo que se vino a ver.
    useEffect(() => {
        if (loading || list.length === 0) return;
        const frame = window.requestAnimationFrame(() => {
            const target = firstHighlightRef.current ?? endRef.current;
            target?.scrollIntoView({ block: firstHighlightRef.current ? "center" : "end" });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [list, loading, highlightedMessageIds]);

    if (loading) {
        return (
            <div className="flex min-h-[200px] flex-col items-center justify-center px-4 py-4">
                <Loader2 className="mb-2 h-8 w-8 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Cargando mensajes...</p>
            </div>
        );
    }

    return (
        <div className="space-y-3 px-4 py-4 sm:px-6">
            {list.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                    No hay mensajes disponibles para este lead.
                </div>
            ) : (
                list.map((message, index) => {
                    const isOutgoing = getConversationMessageRole(message) === "outgoing";
                    const isHighlighted = highlighted.has(String(message.id ?? ""));
                    const first = isHighlighted && !list.slice(0, index).some((other) =>
                        highlighted.has(String((other as Record<string, unknown>)?.id ?? "")));
                    return (
                        <div
                            key={String(message.id ?? index)}
                            ref={first ? firstHighlightRef : undefined}
                            className={`flex ${isOutgoing ? "justify-end" : "justify-start"}`}
                        >
                            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[75%] sm:px-4 sm:py-3 ${isOutgoing
                                ? "rounded-tr-none bg-primary text-primary-foreground"
                                : "rounded-tl-none border bg-background text-foreground"
                                } ${isHighlighted ? "ring-2 ring-[#773AFB] ring-offset-2" : ""}`}>
                                {isHighlighted && highlightLabel && (
                                    <div className="mb-1 inline-flex rounded-full bg-[#773AFB] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                                        {highlightLabel}
                                    </div>
                                )}
                                <div className="mb-1 text-[10px] font-bold uppercase opacity-70">
                                    {isOutgoing ? "Agente / Asistente" : "Cliente"}
                                </div>
                                <p className="whitespace-pre-wrap break-words">{getMessageText(message)}</p>
                                <div className="mt-1 text-right text-[9px] opacity-60">
                                    {formatDateTime(message.created_at || message.created_at_chatwoot)}
                                </div>
                            </div>
                        </div>
                    );
                })
            )}
            <div ref={endRef} />
        </div>
    );
};
