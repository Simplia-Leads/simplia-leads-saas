import { useMemo, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CONTACT_OFFER_TEXT_MAX } from '@/domain/bre/contactOffer';
import { bookingReachable, previewRoutes } from '@/domain/bre/conversationPreview';
import { ContactOfferOption, type ContactOfferValue } from '@/shared/ui/conversation-options/ContactOfferOption';
import { ConversationOptionsPreview } from '@/shared/ui/conversation-options/ConversationOptionsPreview';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

interface ContactOfferFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
}

/**
 * «Ofrecer contacto con un asesor sin agendar» (2026-11-18), para citas y reuniones. Lo aplica el
 * runtime (`_shared/contact-offer.ts`) desde la versión publicada; n8n solo agrega la línea.
 * Desde el 2026-11-19 (Plan 7) recomienda el momento, explica qué frases lo activan y muestra la
 * conversación del negocio (`ContactOfferOption` + `ConversationOptionsPreview`, compartidos con el onboarding).
 */
export const ContactOfferForm = ({ settings, saving, onSave }: ContactOfferFormProps) => {
    const config = settings.qualifying?.config;
    const objective = settings.objective.objective;
    const [value, setValue] = useState<ContactOfferValue>({
        enabled: config?.offerContactEnabled === true,
        text: config?.offerContactText ?? '',
        moment: config?.offerContactMoment === 'data' ? 'data' : 'booking',
    });
    const routes = useMemo(() => previewRoutes(settings.qualifying), [settings.qualifying]);
    const reachable = bookingReachable(routes);
    const tooLong = value.text.trim().length > CONTACT_OFFER_TEXT_MAX;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (tooLong) return;
        void onSave('contact_offer', {
            offerContactEnabled: value.enabled && reachable,
            offerContactText: value.text.trim() || null,
            offerContactMoment: value.moment,
        });
    };

    return (
        <Card className="mt-4">
            <CardContent className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
                <form className="space-y-5" onSubmit={submit}>
                    <ContactOfferOption value={value} onChange={setValue} objective={objective} bookingReachable={reachable} />
                    <p className="text-xs text-muted-foreground">Se aplica cuando publiques la nueva versión.</p>
                    <Button type="submit" disabled={saving || tooLong}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar como borrador
                    </Button>
                </form>
                <ConversationOptionsPreview
                    objective={objective}
                    routes={routes}
                    fields={settings.leadFields}
                    splitLeadRequest={config?.splitLeadRequest === true}
                    contactOffer={{ ...value, enabled: value.enabled && reachable }}
                />
            </CardContent>
        </Card>
    );
};
