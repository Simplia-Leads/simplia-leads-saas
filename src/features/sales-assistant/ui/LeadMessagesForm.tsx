import { useMemo, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
    DEFAULT_SECOND_MESSAGE_LEAD,
    SECOND_MESSAGE_LEAD_MAX,
    defaultLeadMessageGroup,
    leadMessageFieldKey,
    leadMessageGroupOverrides,
    type LeadMessageGroup,
} from '@/domain/bre/leadMessages';
import type { BotSettings, BotSettingsModuleKey } from '../domain/botSettings';

interface LeadMessagesFormProps {
    settings: BotSettings;
    saving: boolean;
    onSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
}

/**
 * «Pedir los datos en dos mensajes» (2026-11-18). Cada negocio la enciende o la apaga; lo aplica el
 * runtime (`_shared/lead-field-grouping.ts`) desde la versión publicada. Los archivos no se eligen
 * aquí: se piden con su enlace propio y quedan en su grupo por defecto.
 */
export const LeadMessagesForm = ({ settings, saving, onSave }: LeadMessagesFormProps) => {
    const config = settings.qualifying?.config;
    const withRoutes = Boolean(config?.enabled);
    const fields = useMemo(
        () => settings.leadFields.filter((field) => field.enabled && field.valueType !== 'file' && leadMessageFieldKey(field)),
        [settings.leadFields],
    );
    const [split, setSplit] = useState(config?.splitLeadRequest === true);
    const [lead, setLead] = useState(config?.secondMessageLead ?? '');
    const [chosen, setChosen] = useState<Record<string, LeadMessageGroup>>(() => ({ ...(config?.leadMessageGroups ?? {}) }));
    const groupOf = (field: (typeof fields)[number]): LeadMessageGroup =>
        chosen[leadMessageFieldKey(field)] ?? defaultLeadMessageGroup(field);
    const tooLong = lead.trim().length > SECOND_MESSAGE_LEAD_MAX;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (tooLong) return;
        const groups = Object.fromEntries(fields.map((field) => [leadMessageFieldKey(field), groupOf(field)]));
        void onSave('lead_messages', {
            splitLeadRequest: split,
            secondMessageLead: lead.trim() || null,
            leadMessageGroups: leadMessageGroupOverrides(fields, groups),
        });
    };

    return (
        <Card className="mt-4">
            <CardHeader>
                <CardTitle className="text-base">Pedir los datos en dos mensajes</CardTitle>
                <CardDescription>
                    El asistente primero pide los datos de contacto y, cuando los recibe, los del producto. Así cada
                    mensaje es más corto. Si el cliente adelanta algo del segundo mensaje, también se guarda. Se aplica
                    cuando publiques la nueva versión.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form className="space-y-5" onSubmit={submit}>
                    <label className="flex items-center gap-3 text-sm font-medium text-[#071D4F]">
                        <Switch checked={split} onCheckedChange={setSplit} />
                        {split ? 'Activado: los datos se piden en dos mensajes' : 'Desactivado: todos los datos van en un mensaje'}
                    </label>

                    {split && (
                        <>
                            <div className="space-y-2">
                                <Label htmlFor="second-message-lead">Cómo empieza el segundo mensaje</Label>
                                <Input
                                    id="second-message-lead"
                                    value={lead}
                                    maxLength={SECOND_MESSAGE_LEAD_MAX + 20}
                                    placeholder={DEFAULT_SECOND_MESSAGE_LEAD}
                                    onChange={(event) => setLead(event.target.value)}
                                />
                                <p className="text-xs text-[#5F6F8C]">
                                    {'{producto}'} se cambia por lo que eligió el cliente, por ejemplo «Para cotizar su
                                    Seguro Vehicular, compártame:». Si todavía no eligió nada, el mensaje empieza con «Para
                                    continuar, compártame por favor:». Si lo dejas vacío, se usa «{DEFAULT_SECOND_MESSAGE_LEAD}».
                                </p>
                                {tooLong && (
                                    <p className="text-xs text-red-600">Máximo {SECOND_MESSAGE_LEAD_MAX} caracteres.</p>
                                )}
                            </div>

                            <div className="space-y-2">
                                <p className="text-sm font-medium text-[#071D4F]">En qué mensaje va cada dato</p>
                                <p className="text-xs text-[#5F6F8C]">
                                    {withRoutes
                                        ? 'Por defecto, los datos que solo pide una ruta (por ejemplo, la placa en un seguro vehicular) van en el segundo mensaje y el resto en el primero.'
                                        : 'Sin preguntas filtro, todos los datos van en el primer mensaje hasta que elijas cuáles van en el segundo.'}
                                </p>
                                {fields.length === 0 ? (
                                    <p className="text-xs text-[#5F6F8C]">Todavía no hay datos activos para repartir.</p>
                                ) : (
                                    <ul className="divide-y divide-[#DFDDED] rounded-md border border-[#DFDDED]">
                                        {fields.map((field) => {
                                            const key = leadMessageFieldKey(field);
                                            return (
                                                <li key={key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                                    <span className="min-w-0 flex-1 text-sm text-[#071D4F]">{field.label || key}</span>
                                                    <Select
                                                        value={String(groupOf(field))}
                                                        onValueChange={(value) =>
                                                            setChosen((current) => ({ ...current, [key]: value === '2' ? 2 : 1 }))}
                                                    >
                                                        <SelectTrigger className="w-44" aria-label={`Mensaje de ${field.label || key}`}>
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="1">Primer mensaje</SelectItem>
                                                            <SelectItem value="2">Segundo mensaje</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </li>
                                            );
                                        })}
                                    </ul>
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
