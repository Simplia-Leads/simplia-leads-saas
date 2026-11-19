import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
    CONTACT_OFFER_TEXT_MAX,
    DEFAULT_CONTACT_OFFER_TEXT,
    type ContactOfferMoment,
} from '@/domain/bre/contactOffer';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

interface ContactOfferFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
}

/**
 * «Ofrecer contacto con un asesor sin agendar» (2026-11-18), para citas y reuniones. Lo aplica el
 * runtime (`_shared/contact-offer.ts`) desde la versión publicada; n8n solo agrega la línea.
 */
export const ContactOfferForm = ({ settings, saving, onSave }: ContactOfferFormProps) => {
    const config = settings.qualifying?.config;
    const meeting = settings.objective.objective === 'meetings' ? 'reunión' : 'cita';
    const [enabled, setEnabled] = useState(config?.offerContactEnabled === true);
    const [text, setText] = useState(config?.offerContactText ?? '');
    const [moment, setMoment] = useState<ContactOfferMoment>(config?.offerContactMoment === 'data' ? 'data' : 'booking');
    const tooLong = text.trim().length > CONTACT_OFFER_TEXT_MAX;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (tooLong) return;
        void onSave('contact_offer', {
            offerContactEnabled: enabled,
            offerContactText: text.trim() || null,
            offerContactMoment: moment,
        });
    };

    return (
        <Card className="mt-4">
            <CardHeader>
                <CardTitle className="text-base">Ofrecer contacto con un asesor sin agendar</CardTitle>
                <CardDescription>
                    Para el cliente que no quiere una {meeting}: el asistente le ofrece una vez que un asesor lo contacte
                    sin agendar. Si acepta, o si en ese tramo escribe algo como «solo envíeme la cotización» o «que me
                    contacten», tu equipo recibe el aviso con sus datos para llamarlo, igual que cuando el cliente pide
                    hablar con una persona, y cuenta como lead calificado. Se aplica cuando publiques la nueva versión.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form className="space-y-5" onSubmit={submit}>
                    <label className="flex items-center gap-3 text-sm font-medium text-[#071D4F]">
                        <Switch checked={enabled} onCheckedChange={setEnabled} />
                        {enabled ? 'Activado: se ofrece el contacto sin agendar' : 'Desactivado: el asistente solo ofrece agendar'}
                    </label>

                    {enabled && (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="contact-offer-moment">Cuándo lo ofrece</Label>
                                <Select value={moment} onValueChange={(value) => setMoment(value === 'data' ? 'data' : 'booking')}>
                                    <SelectTrigger id="contact-offer-moment" className="w-full sm:w-80">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="booking">Al mostrar los horarios</SelectItem>
                                        <SelectItem value="data">Al pedir los datos</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-[#5F6F8C]">
                                    {moment === 'booking'
                                        ? 'Cuando el cliente ya dio sus datos y le mostramos los horarios.'
                                        : 'En el mensaje que le pide sus datos, antes de los horarios.'}
                                </p>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="contact-offer-text">Texto de la oferta</Label>
                                <Input
                                    id="contact-offer-text"
                                    value={text}
                                    maxLength={CONTACT_OFFER_TEXT_MAX + 20}
                                    placeholder={DEFAULT_CONTACT_OFFER_TEXT}
                                    onChange={(event) => setText(event.target.value)}
                                />
                                <p className="text-xs text-[#5F6F8C]">
                                    Si lo dejas vacío, se usa «{DEFAULT_CONTACT_OFFER_TEXT}». Un «sí» suelto no cuenta como
                                    aceptar, porque junto a los horarios también responde a otra pregunta: el cliente tiene que
                                    decir qué prefiere.
                                </p>
                                {tooLong && (
                                    <p className="text-xs text-red-600">Máximo {CONTACT_OFFER_TEXT_MAX} caracteres.</p>
                                )}
                            </div>
                        </>
                    )}

                    <Button type="submit" disabled={saving || tooLong}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar como borrador
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
};
