import { useEffect, useState } from 'react';
import { AlertTriangle, Clock, Loader2, MessageSquare, UserRoundCheck } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
    formatDelayLabel,
    messagesPerUnansweredLead,
    PIPELINE_STAGE_LABELS,
    PIPELINE_STAGES,
    TERMINAL_PIPELINE_STAGES,
    validateCampaignSettings,
    type FollowUpCampaignSettings,
} from '@/domain/campaigns/followUpCampaign';

interface FollowUpCampaignFormProps {
    settings: FollowUpCampaignSettings;
    saving: boolean;
    onSave: (settings: FollowUpCampaignSettings) => Promise<void>;
}

/** Un paso = su texto y su momento. El traspaso no lleva texto porque no envía nada. */
const StepFields = ({
    title,
    description,
    icon,
    delayMinutes,
    delayError,
    onDelayChange,
    message,
    messageError,
    onMessageChange,
    placeholder,
}: {
    title: string;
    description: string;
    icon: React.ReactNode;
    delayMinutes: number;
    delayError?: string;
    onDelayChange: (value: number) => void;
    message: string;
    messageError?: string;
    onMessageChange: (value: string) => void;
    placeholder: string;
}) => (
    <div className="space-y-3 rounded-lg border p-4">
        <div className="flex items-center gap-2">
            {icon}
            <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
            </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
                <Label htmlFor={`${title}-delay`} className="text-xs">Minutos tras el último mensaje del lead</Label>
                <Input
                    id={`${title}-delay`}
                    type="number"
                    min={5}
                    step={1}
                    className="w-40"
                    value={Number.isFinite(delayMinutes) ? delayMinutes : ''}
                    onChange={(event) => onDelayChange(Number.parseInt(event.target.value, 10))}
                />
            </div>
            <p className="pb-2 text-sm text-muted-foreground">= {formatDelayLabel(delayMinutes)}</p>
        </div>
        {delayError && <p className="text-xs text-destructive">{delayError}</p>}

        <div className="space-y-1">
            <Label htmlFor={`${title}-message`} className="text-xs">Mensaje que recibe el lead</Label>
            <Textarea
                id={`${title}-message`}
                rows={4}
                value={message}
                placeholder={placeholder}
                onChange={(event) => onMessageChange(event.target.value)}
            />
            {messageError && <p className="text-xs text-destructive">{messageError}</p>}
        </div>
    </div>
);

export const FollowUpCampaignForm = ({ settings, saving, onSave }: FollowUpCampaignFormProps) => {
    const [draft, setDraft] = useState<FollowUpCampaignSettings>(settings);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);

    // Al recargar tras guardar, el formulario tiene que reflejar lo que quedó
    // grabado, no lo que el usuario tenía escrito antes.
    useEffect(() => {
        setDraft(settings);
    }, [settings]);

    const update = (patch: Partial<FollowUpCampaignSettings>) => {
        setDraft((current) => ({ ...current, ...patch }));
        setSaved(false);
        setError('');
    };

    const errors = validateCampaignSettings(draft);
    const hasErrors = Object.keys(errors).length > 0;
    const messagesPerLead = messagesPerUnansweredLead(draft);
    const selectedTerminalStages = TERMINAL_PIPELINE_STAGES.filter((stage) => draft.eligibleStages.includes(stage));

    const handleSave = async () => {
        setError('');
        try {
            await onSave(draft);
            setSaved(true);
        } catch (saveError) {
            setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar la campaña.');
        }
    };

    return (
        <div className="space-y-4">
            <Card className={draft.enabled ? undefined : 'border-muted'}>
                <CardContent className="flex flex-wrap items-center gap-3 pt-6">
                    <div>
                        <p className="text-sm font-semibold">
                            {draft.enabled ? 'Campaña activa' : 'Campaña apagada'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            {draft.enabled
                                ? 'Los leads que dejen de responder recibirán tus recordatorios.'
                                : 'Nadie recibe recordatorios automáticos.'}
                        </p>
                    </div>
                    <div className="ml-auto">
                        <Switch
                            checked={draft.enabled}
                            onCheckedChange={(checked) => update({ enabled: checked })}
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Consumo del plan: es la consecuencia menos evidente de activar esto,
                así que se dice antes de guardar y no en la letra pequeña. */}
            {draft.enabled && messagesPerLead > 0 && (
                <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription className="text-sm">
                        Cada recordatorio que salga por WhatsApp cuenta como un mensaje de tu plan. Con esta
                        configuración, un lead que nunca responda puede consumir hasta{' '}
                        <strong>{messagesPerLead} mensaje{messagesPerLead === 1 ? '' : 's'}</strong>. Por Telegram y
                        por tu sitio web no se consume nada.
                    </AlertDescription>
                </Alert>
            )}

            {/* A quién se le escribe. Es lista de INCLUSIÓN: lo que no esté
                marcado no recibe nada. Va antes que los mensajes porque decidir
                a quién le hablas es previo a decidir qué le dices. */}
            <Card>
                <CardHeader>
                    <CardTitle className="text-base">¿A qué leads?</CardTitle>
                    <CardDescription>
                        Solo se les escribe a los que marques. Cuando un lead pasa a seguimiento humano, sale de la
                        campaña automáticamente.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {PIPELINE_STAGES.map((stage) => {
                        const checked = draft.eligibleStages.includes(stage);
                        return (
                            <label
                                key={stage}
                                htmlFor={`stage-${stage}`}
                                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/40"
                            >
                                <Checkbox
                                    id={`stage-${stage}`}
                                    checked={checked}
                                    className="mt-0.5"
                                    onCheckedChange={(value) => update({
                                        eligibleStages: value === true
                                            ? [...draft.eligibleStages, stage]
                                            : draft.eligibleStages.filter((item) => item !== stage),
                                    })}
                                />
                                <div className="space-y-0.5">
                                    <p className="text-sm font-medium">{PIPELINE_STAGE_LABELS[stage].label}</p>
                                    <p className="text-xs text-muted-foreground">{PIPELINE_STAGE_LABELS[stage].hint}</p>
                                </div>
                            </label>
                        );
                    })}
                    {errors.eligibleStages && <p className="text-xs text-destructive">{errors.eligibleStages}</p>}
                    {selectedTerminalStages.length > 0 && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertDescription className="text-sm">
                                Marcaste {selectedTerminalStages.map((stage) => PIPELINE_STAGE_LABELS[stage].label.toLowerCase()).join(' y ')}.
                                Son leads que ya cerraron la conversación: escribirles suele molestar y, por WhatsApp,
                                además consume tu plan.
                            </AlertDescription>
                        </Alert>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Recordatorios</CardTitle>
                    <CardDescription>
                        El reloj empieza en el último mensaje del lead, no en el del asistente. Si el lead responde, la
                        campaña se detiene sola.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <StepFields
                        title="Primer recordatorio"
                        description="Para el lead que se quedó a medias en la conversación."
                        icon={<MessageSquare className="h-4 w-4 text-[#152252]" />}
                        delayMinutes={draft.step1DelayMinutes}
                        delayError={errors.step1DelayMinutes}
                        onDelayChange={(value) => update({ step1DelayMinutes: value })}
                        message={draft.step1Message}
                        messageError={errors.step1Message}
                        onMessageChange={(value) => update({ step1Message: value })}
                        placeholder="¿Seguimos? Quedo atento para ayudarte."
                    />

                    <StepFields
                        title="Segundo recordatorio"
                        description="El último intento antes de pasarlo a una persona."
                        icon={<MessageSquare className="h-4 w-4 text-[#152252]" />}
                        delayMinutes={draft.step2DelayMinutes}
                        delayError={errors.step2DelayMinutes}
                        onDelayChange={(value) => update({ step2DelayMinutes: value })}
                        message={draft.step2Message}
                        messageError={errors.step2Message}
                        onMessageChange={(value) => update({ step2Message: value })}
                        placeholder="Sigo por aquí si quieres retomar. ¿Te ayudo a agendar?"
                    />

                    <div className="space-y-3 rounded-lg border p-4">
                        <div className="flex items-center gap-2">
                            <UserRoundCheck className="h-4 w-4 text-[#152252]" />
                            <div className="flex-1">
                                <p className="text-sm font-semibold">Traspaso a seguimiento humano</p>
                                <p className="text-xs text-muted-foreground">
                                    No envía ningún mensaje: etiqueta la conversación como{' '}
                                    <code className="rounded bg-muted px-1">seguimiento_humano</code> para que la
                                    retome tu equipo desde la pestaña Seguimiento.
                                </p>
                            </div>
                            <Switch
                                checked={draft.handoffEnabled}
                                onCheckedChange={(checked) => update({ handoffEnabled: checked })}
                            />
                        </div>
                        {draft.handoffEnabled && (
                            <>
                                <div className="flex flex-wrap items-end gap-3">
                                    <div className="space-y-1">
                                        <Label htmlFor="handoff-delay" className="text-xs">
                                            Minutos tras el último mensaje del lead
                                        </Label>
                                        <Input
                                            id="handoff-delay"
                                            type="number"
                                            min={5}
                                            step={1}
                                            className="w-40"
                                            value={Number.isFinite(draft.handoffDelayMinutes) ? draft.handoffDelayMinutes : ''}
                                            onChange={(event) => update({ handoffDelayMinutes: Number.parseInt(event.target.value, 10) })}
                                        />
                                    </div>
                                    <p className="pb-2 text-sm text-muted-foreground">
                                        = {formatDelayLabel(draft.handoffDelayMinutes)}
                                    </p>
                                </div>
                                {errors.handoffDelayMinutes && (
                                    <p className="text-xs text-destructive">{errors.handoffDelayMinutes}</p>
                                )}
                            </>
                        )}
                    </div>
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Ajuste fino</CardTitle>
                    <CardDescription>
                        Los valores por defecto sirven para la mayoría de negocios. Cámbialos solo si sabes qué
                        efecto quieres.
                    </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                        <Label htmlFor="quiet" className="text-xs">
                            No escribir si el lead habló hace menos de
                        </Label>
                        <div className="flex items-center gap-2">
                            <Input
                                id="quiet"
                                type="number"
                                min={0}
                                max={120}
                                step={1}
                                className="w-28"
                                value={Number.isFinite(draft.quietRecentMinutes) ? draft.quietRecentMinutes : ''}
                                onChange={(event) => update({ quietRecentMinutes: Number.parseInt(event.target.value, 10) })}
                            />
                            <span className="text-sm text-muted-foreground">minutos</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Evita interrumpir a alguien que todavía está conversando.
                        </p>
                        {errors.quietRecentMinutes && (
                            <p className="text-xs text-destructive">{errors.quietRecentMinutes}</p>
                        )}
                    </div>

                    <div className="space-y-1">
                        <Label htmlFor="grace" className="text-xs">Margen para enviar con retraso</Label>
                        <div className="flex items-center gap-2">
                            <Input
                                id="grace"
                                type="number"
                                min={5}
                                max={60}
                                step={1}
                                className="w-28"
                                value={Number.isFinite(draft.graceMinutes) ? draft.graceMinutes : ''}
                                onChange={(event) => update({ graceMinutes: Number.parseInt(event.target.value, 10) })}
                            />
                            <span className="text-sm text-muted-foreground">minutos</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Pasado ese margen el recordatorio ya no sale: llegar tarde es peor que no llegar.
                        </p>
                        {errors.graceMinutes && <p className="text-xs text-destructive">{errors.graceMinutes}</p>}
                    </div>
                </CardContent>
            </Card>

            <Alert>
                <Clock className="h-4 w-4" />
                <AlertDescription className="text-sm">
                    Los recordatorios respetan el <strong>horario de atención</strong> que configuraste en Ajustes →
                    Asistente de Ventas → Disponibilidad del asistente, y no salen si el asistente está apagado. Fuera de ese horario nadie
                    recibe nada.
                </AlertDescription>
            </Alert>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {saved && !hasErrors && (
                <p className="text-sm text-green-700">Campaña guardada. Se aplica desde el próximo repaso.</p>
            )}

            <div className="flex justify-end">
                <Button onClick={handleSave} disabled={saving || hasErrors}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Guardar campaña
                </Button>
            </div>
        </div>
    );
};
