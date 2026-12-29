import { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConversationMessageList } from '@/shared/ui/conversation/ConversationMessageList';
import { loadConversationHistory } from '@/infrastructure/conversation/loadConversationHistory';
import { formatDateTime, getChatwootUrl } from '@/lib/leadDisplay';
import type { ConversationMessage } from '@/domain/lead';
import type { CampaignRecipient } from '@/infrastructure/supabase/CampaignsClient';

interface CampaignConversationDialogProps {
    organizationId: string;
    recipient: CampaignRecipient | null;
    onOpenChange: (open: boolean) => void;
}

/**
 * Conversación de un destinatario, abierta desde el detalle de la campaña.
 *
 * Se arma aquí y no con el enlace `/?tab=chats&conversation=` porque ese enlace
 * solo encuentra la conversación si cae en la ventana de fechas del dashboard.
 * Si Chatwoot ya no la tiene, se muestra lo que la campaña guardó: el mensaje
 * enviado y la primera respuesta.
 */
export const CampaignConversationDialog = ({ organizationId, recipient, onOpenChange }: CampaignConversationDialogProps) => {
    const [messages, setMessages] = useState<ConversationMessage[]>([]);
    const [loading, setLoading] = useState(false);
    const conversationId = recipient?.replyConversationId ?? recipient?.chatwootConversationId ?? null;

    useEffect(() => {
        let cancelled = false;
        setMessages([]);
        if (!conversationId) return undefined;
        setLoading(true);
        loadConversationHistory({
            conversationId,
            chatwootUrl: getChatwootUrl(conversationId),
            organizationId,
        })
            .then((loaded) => {
                if (!cancelled) setMessages(loaded);
            })
            .catch(() => {
                if (!cancelled) setMessages([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [conversationId, organizationId]);

    const fallback = !loading && messages.length === 0;

    return (
        <Dialog open={Boolean(recipient)} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-2xl flex-col">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <MessageSquareText className="h-5 w-5 text-primary" />
                        {recipient?.displayName || recipient?.phoneE164 || 'Conversación'}
                    </DialogTitle>
                    <DialogDescription>
                        {recipient?.phoneE164 ? `${recipient.phoneE164} · ` : ''}
                        {recipient?.repliedAt ? `Respondió el ${formatDateTime(recipient.repliedAt)}` : 'Todavía no responde'}
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    {fallback ? (
                        <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4 text-sm">
                            <p className="text-muted-foreground">
                                {conversationId
                                    ? 'No encontramos los mensajes de esta conversación (puede que la hayan borrado en Chatwoot). Esto es lo que guardó la campaña:'
                                    : 'Esta persona todavía no tiene una conversación. Esto es lo que guardó la campaña:'}
                            </p>
                            {recipient?.renderedText && (
                                <div>
                                    <p className="text-xs font-semibold uppercase text-muted-foreground">Mensaje enviado</p>
                                    <p className="mt-1 whitespace-pre-wrap rounded-lg bg-[#DCF8C6] p-3 text-[#071D4F]">{recipient.renderedText}</p>
                                </div>
                            )}
                            {recipient?.firstReplyPreview && (
                                <div>
                                    <p className="text-xs font-semibold uppercase text-muted-foreground">Primera respuesta</p>
                                    <p className="mt-1 whitespace-pre-wrap rounded-lg bg-white p-3 text-[#071D4F]">{recipient.firstReplyPreview}</p>
                                </div>
                            )}
                        </div>
                    ) : (
                        <ConversationMessageList messages={messages} loading={loading} />
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};
