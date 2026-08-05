import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { formatDateTime, getConversationMessageRole, getMessageText } from "@/lib/leadDisplay";

interface ConversationMessageListProps {
    messages: Array<Record<string, unknown>> | unknown[];
    loading: boolean;
}

// Hilo de mensajes de un lead. Presentacional puro: las 3 pantallas que muestran
// el historial (Conversaciones, Seguimiento y Calidad) lo renderizaban con
// markup copiado y ligeramente distinto entre sí.
export const ConversationMessageList = ({ messages, loading }: ConversationMessageListProps) => {
    const endRef = useRef<HTMLDivElement | null>(null);
    const list = (messages || []) as Array<Record<string, unknown>>;

    // Una conversación larga debe abrir en el mensaje más reciente, no en el
    // primero. El rAF espera a que las burbujas estén pintadas.
    useEffect(() => {
        if (loading || list.length === 0) return;
        const frame = window.requestAnimationFrame(() => {
            endRef.current?.scrollIntoView({ block: "end" });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [list, loading]);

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
                    return (
                        <div
                            key={String(message.id ?? index)}
                            className={`flex ${isOutgoing ? "justify-end" : "justify-start"}`}
                        >
                            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm sm:max-w-[75%] sm:px-4 sm:py-3 ${isOutgoing
                                ? "rounded-tr-none bg-primary text-primary-foreground"
                                : "rounded-tl-none border bg-background text-foreground"
                                }`}>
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
