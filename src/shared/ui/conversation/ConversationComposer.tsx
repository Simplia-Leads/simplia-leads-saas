import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { Bot, Clock, FileText, Loader2, Lock, Send, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
    formatServiceWindowRemaining,
    pickLastIncomingAtMs,
    resolveComposerState,
    resolveCustomerServiceWindow,
} from "@/domain/conversation";
import type { PlanTier } from "@/domain/billing/planTier";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { toNormalizedMessageTimings } from "@/shared/conversation/composerModel";

interface ConversationComposerProps {
    planTier: PlanTier;
    canUseConversationPanel: boolean;
    hasChatwootConversation: boolean;
    isWhatsapp: boolean;
    messages: unknown[];
    labels: string[];
    agentHandoffEnabled: boolean;
    sending: boolean;
    savingHandoff: boolean;
    onSend: (content: string) => Promise<void>;
    onToggleAgentHandoff: (enabled: boolean) => Promise<void>;
    /** Omitido donde no existe flujo de cambio de estado (p. ej. Calidad). */
    onChangeLabel?: () => void;
    /** Con la ventana de 24 h cerrada, abre «Enviar plantilla» (2026-12-26). Omitido, solo se explica que hay que esperar. */
    onOpenTemplateSend?: () => void;
}

// Recalcula el contador de la ventana de WhatsApp cada minuto: sin esto, un
// panel abierto mucho rato seguiría ofreciendo escribir con la ventana ya vencida.
const WINDOW_TICK_MS = 60 * 1000;

export const ConversationComposer = ({
    planTier,
    canUseConversationPanel,
    hasChatwootConversation,
    isWhatsapp,
    messages,
    labels,
    agentHandoffEnabled,
    sending,
    savingHandoff,
    onSend,
    onToggleAgentHandoff,
    onChangeLabel,
    onOpenTemplateSend,
}: ConversationComposerProps) => {
    const [draft, setDraft] = useState("");
    const [nowTick, setNowTick] = useState(() => Date.now());

    useEffect(() => {
        const interval = window.setInterval(() => setNowTick(Date.now()), WINDOW_TICK_MS);
        return () => window.clearInterval(interval);
    }, []);

    const window24h = useMemo(() => resolveCustomerServiceWindow({
        applies: isWhatsapp,
        lastIncomingAtMs: pickLastIncomingAtMs(toNormalizedMessageTimings(messages)),
        now: nowTick,
    }), [isWhatsapp, messages, nowTick]);

    const state = resolveComposerState({
        planTier,
        canUseConversationPanel,
        hasChatwootConversation,
        window: window24h,
    });

    const trimmedDraft = draft.trim();
    const canSubmit = state.canSendMessage && Boolean(trimmedDraft) && !sending;

    const handleSend = async () => {
        if (!canSubmit) return;
        const content = trimmedDraft;
        setDraft("");
        try {
            await onSend(content);
        } catch {
            // El error ya se notifica arriba; se devuelve el texto para no perderlo.
            setDraft(content);
        }
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
            event.preventDefault();
            void handleSend();
        }
    };

    if (state.reason === "trial") {
        return (
            <div className="flex items-start gap-3 px-4 py-3 sm:px-6">
                <div className="shrink-0 rounded-full bg-primary/10 p-2">
                    <Lock className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-foreground">Responder está disponible en los planes de pago</p>
                    <p className="text-xs text-muted-foreground">
                        Durante la prueba gratuita puedes revisar todo el historial de tus leads, pero no responderles
                        ni cambiar su estado desde el dashboard.
                    </p>
                </div>
            </div>
        );
    }

    if (state.reason === "role") return null;

    if (state.reason === "no_conversation") {
        return (
            <div className="px-4 py-3 text-xs text-muted-foreground sm:px-6">
                Este lead solo existe en el historial archivado: no hay una conversación activa en la que responder.
            </div>
        );
    }

    return (
        <div className="space-y-2.5 px-4 py-3 sm:px-6">
            {/* Fila de estado: etiqueta, contador de la ventana y el switch del bot.
                Envuelve en vez de desbordar cuando el diálogo es angosto. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    {labels.length > 0 ? (
                        labels.map((label) => (
                            <Badge key={label} variant="secondary" className="text-[10px]">
                                {formatBusinessLabel(label)}
                            </Badge>
                        ))
                    ) : (
                        <span className="text-xs text-muted-foreground">Sin estado</span>
                    )}
                    {onChangeLabel && (
                        <Button
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={onChangeLabel}
                            disabled={!state.canManageLead}
                        >
                            Cambiar
                        </Button>
                    )}
                </div>

                {window24h.applies && window24h.isOpen && (
                    <Badge variant="outline" className="gap-1 text-[10px] font-normal">
                        <Clock className="h-3 w-3" />
                        Quedan {formatServiceWindowRemaining(window24h.remainingMs)}
                    </Badge>
                )}

                {/* El checkbox `agente`: el mismo que evalúa el nodo "Agent?" de n8n.
                    Marcado, el bot deja de responderle a este lead. */}
                <label
                    className="ml-auto flex cursor-pointer items-center gap-2 text-xs"
                    title="Mientras esté activo, el asistente deja de responderle a este lead y la conversación queda 100% en manos de tu equipo."
                >
                    <Checkbox
                        checked={agentHandoffEnabled}
                        onCheckedChange={(checked) => void onToggleAgentHandoff(checked === true)}
                        disabled={!state.canManageLead || savingHandoff}
                    />
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                        <Bot className="h-3.5 w-3.5 shrink-0" />
                        Seguimiento manual
                        {savingHandoff && <Loader2 className="h-3 w-3 animate-spin" />}
                    </span>
                </label>
            </div>

            {agentHandoffEnabled && (
                <p className="text-[11px] text-muted-foreground">
                    El asistente no le responderá a este lead mientras el seguimiento manual esté activo.
                </p>
            )}

            {state.reason === "window_closed" ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                    <p className="text-xs font-semibold">Pasaron más de 24 horas desde el último mensaje del cliente</p>
                    <p className="mt-0.5 text-[11px]">
                        WhatsApp solo permite escribir texto libre dentro de las 24 horas siguientes al último mensaje
                        del cliente.{" "}
                        {onOpenTemplateSend
                            ? "Para retomar la conversación ahora, envíale una plantilla aprobada por Meta (tiene costo); si te responde, la ventana se abre otra vez."
                            : "Espera a que vuelva a escribir para retomar la conversación."}
                    </p>
                    {onOpenTemplateSend && (
                        <Button type="button" size="sm" variant="outline" className="mt-2 h-8 gap-1.5 border-amber-300 bg-white text-xs" onClick={onOpenTemplateSend}>
                            <FileText className="h-3.5 w-3.5" /> Enviar plantilla
                        </Button>
                    )}
                </div>
            ) : (
                <div className="flex items-end gap-2">
                    <Textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Escribe tu respuesta al cliente..."
                        rows={2}
                        disabled={sending}
                        className="max-h-32 min-h-[52px] resize-none text-sm"
                    />
                    <Button
                        onClick={() => void handleSend()}
                        disabled={!canSubmit}
                        size="icon"
                        className="h-[52px] w-11 shrink-0"
                        title="Enviar (Ctrl + Enter)"
                    >
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    </Button>
                </div>
            )}

            {state.reason !== "window_closed" && (
                <p className="text-[11px] text-muted-foreground">
                    {isWhatsapp
                        ? "Ctrl + Enter para enviar · cada respuesta consume un mensaje de WhatsApp de tu plan."
                        : "Ctrl + Enter para enviar."}
                </p>
            )}
        </div>
    );
};
