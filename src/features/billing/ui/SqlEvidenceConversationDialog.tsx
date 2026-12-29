import { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConversationMessageList } from '@/shared/ui/conversation/ConversationMessageList';
import { loadConversationHistory } from '@/infrastructure/conversation/loadConversationHistory';
import { getChatwootUrl } from '@/lib/leadDisplay';
import type { ConversationMessage } from '@/domain/lead';
import { sqlEvidenceRuleText, type SqlEvidenceRow } from '@/domain/billing/sqlEvidence';
import { fmtDateTime } from './billingFormat';

/**
 * «Ver conversación» de un SQL calificado: el historial del lead con los mensajes que lo calificaron resaltados (el
 * que eligió la opción y el del primer dato). Es la comprobación que promete SL-LEGAL-002 §8: el negocio tiene que
 * poder ver, sin leer la conversación entera, exactamente qué se cobró y por qué.
 */
export const SqlEvidenceConversationDialog = ({ organizationId, row, onOpenChange }: {
    organizationId: string | null;
    row: SqlEvidenceRow | null;
    onOpenChange: (open: boolean) => void;
}) => {
    const [messages, setMessages] = useState<ConversationMessage[]>([]);
    const [loading, setLoading] = useState(false);
    const conversationId = row?.conversationId ?? null;

    useEffect(() => {
        let cancelled = false;
        setMessages([]);
        if (!conversationId || !organizationId) return undefined;
        setLoading(true);
        loadConversationHistory({ conversationId, chatwootUrl: getChatwootUrl(conversationId), organizationId })
            .then((loaded) => { if (!cancelled) setMessages(loaded); })
            .catch(() => { if (!cancelled) setMessages([]); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [conversationId, organizationId]);

    return (
        <Dialog open={Boolean(row)} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <MessageSquareText className="h-5 w-5 text-primary" />
                        {row?.leadName || `Conversación ${conversationId ?? ''}`}
                    </DialogTitle>
                    <DialogDescription>
                        {row ? `Calificó el ${fmtDateTime(row.qualifiedAt)}. ${sqlEvidenceRuleText(row.ruleCode)}` : ''}
                    </DialogDescription>
                </DialogHeader>

                {row && row.highlightMessageIds.length === 0 && !loading && (
                    <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                        Esta fila no guarda el mensaje exacto: se contó con una regla anterior, que no registraba cuál
                        fue. La conversación completa sigue disponible aquí.
                    </p>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto">
                    <ConversationMessageList
                        messages={messages}
                        loading={loading}
                        highlightedMessageIds={row?.highlightMessageIds}
                        highlightLabel="Calificó aquí"
                    />
                </div>
            </DialogContent>
        </Dialog>
    );
};
