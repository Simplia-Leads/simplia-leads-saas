import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { LEAD_MESSAGE_MAX_FIELDS } from '@/domain/bre/leadMessages';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

interface LeadMessagesFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
}

/**
 * «Pedir los datos en varios mensajes» (2026-11-19): solo un interruptor. El reparto lo decide el código igual
 * para todos (`_shared/lead-field-grouping.ts`, `leadMessageChunks`); el negocio no elige en qué mensaje va cada
 * dato. Se aplica al publicar la nueva versión.
 */
export const LeadMessagesForm = ({ settings, saving, onSave }: LeadMessagesFormProps) => {
    const [split, setSplit] = useState(settings.qualifying?.config.splitLeadRequest === true);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        void onSave('lead_messages', { splitLeadRequest: split });
    };

    return (
        <Card className="mt-4">
            <CardHeader>
                <CardTitle className="text-base">Pedir los datos en varios mensajes</CardTitle>
                <CardDescription>
                    Si el asistente tiene que pedir más de {LEAD_MESSAGE_MAX_FIELDS} datos, los reparte en varios mensajes
                    cortos: primero los de contacto y después los de la ruta que eligió el cliente, hasta{' '}
                    {LEAD_MESSAGE_MAX_FIELDS} por mensaje. El reparto lo decide el asistente según la ruta; tú solo lo
                    enciendes o lo apagas. Lo que el cliente adelante de otro mensaje se guarda igual. Se aplica cuando
                    publiques la nueva versión.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form className="space-y-5" onSubmit={submit}>
                    <label className="flex items-center gap-3 text-sm font-medium text-[#071D4F]">
                        <Switch checked={split} onCheckedChange={setSplit} />
                        {split ? 'Activado: con muchos datos, los pide en varios mensajes' : 'Desactivado: todos los datos van en un mensaje'}
                    </label>
                    <Button type="submit" disabled={saving}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar como borrador
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
};
