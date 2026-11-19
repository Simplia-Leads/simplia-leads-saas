import { useMemo, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { largestDataRequest, previewRoutes } from '@/domain/bre/conversationPreview';
import { ConversationOptionsPreview } from '@/shared/ui/conversation-options/ConversationOptionsPreview';
import { LeadMessagesOption } from '@/shared/ui/conversation-options/LeadMessagesOption';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

interface LeadMessagesFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
}

/**
 * «Pedir los datos en varios mensajes» (2026-11-19): solo un interruptor. El reparto lo decide el código igual
 * para todos (`_shared/lead-field-grouping.ts`, `leadMessageChunks`); el negocio no elige en qué mensaje va cada
 * dato. Se aplica al publicar la nueva versión. La vista previa muestra su propia conversación
 * (`LeadMessagesOption` + `ConversationOptionsPreview`, compartidos con el onboarding).
 */
export const LeadMessagesForm = ({ settings, saving, onSave }: LeadMessagesFormProps) => {
    const config = settings.qualifying?.config;
    const [split, setSplit] = useState(config?.splitLeadRequest === true);
    const routes = useMemo(() => previewRoutes(settings.qualifying), [settings.qualifying]);
    const largest = useMemo(() => largestDataRequest(routes, settings.leadFields), [routes, settings.leadFields]);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        void onSave('lead_messages', { splitLeadRequest: split });
    };

    return (
        <Card className="mt-4">
            <CardContent className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <form className="space-y-5" onSubmit={submit}>
                    <LeadMessagesOption checked={split} onCheckedChange={setSplit} largestRequest={largest} />
                    <p className="text-xs text-muted-foreground">Se aplica cuando publiques la nueva versión.</p>
                    <Button type="submit" disabled={saving}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar como borrador
                    </Button>
                </form>
                <ConversationOptionsPreview
                    objective={settings.objective.objective}
                    routes={routes}
                    fields={settings.leadFields}
                    splitLeadRequest={split}
                    contactOffer={{
                        enabled: config?.offerContactEnabled === true,
                        text: config?.offerContactText ?? '',
                        moment: config?.offerContactMoment === 'data' ? 'data' : 'booking',
                    }}
                />
            </CardContent>
        </Card>
    );
};
