import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    serviceHoursHasAtLeastOneWindow,
    serviceHoursWindowIsValid,
    type BotServiceHours,
    type ServiceHoursWindow,
} from '../../domain/botSettings';

interface ServiceHoursFormProps {
    serviceHours: BotServiceHours;
    saving: boolean;
    onSave: (payload: Pick<BotServiceHours, 'timezone' | 'weekday' | 'saturday' | 'sunday'>) => Promise<void>;
}

const WINDOWS: Array<{ key: 'weekday' | 'saturday' | 'sunday'; label: string }> = [
    { key: 'weekday', label: 'Lunes a viernes' },
    { key: 'saturday', label: 'Sábado' },
    { key: 'sunday', label: 'Domingo' },
];

export const ServiceHoursForm = ({ serviceHours, saving, onSave }: ServiceHoursFormProps) => {
    const [timezone, setTimezone] = useState(serviceHours.timezone);
    const [windows, setWindows] = useState<Record<'weekday' | 'saturday' | 'sunday', ServiceHoursWindow>>({
        weekday: { ...serviceHours.weekday },
        saturday: { ...serviceHours.saturday },
        sunday: { ...serviceHours.sunday },
    });

    const updateWindow = (key: 'weekday' | 'saturday' | 'sunday', patch: Partial<ServiceHoursWindow>) => {
        setWindows((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    };

    const isValid = Object.values(windows).every(serviceHoursWindowIsValid)
        && serviceHoursHasAtLeastOneWindow(windows)
        && timezone.trim().length > 0;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Horario de atención</CardTitle>
                <CardDescription>
                    Define cuándo responde tu asistente automáticamente. Fuera de este horario, el bot no
                    contestará hasta la siguiente franja habilitada. Este cambio se aplica de inmediato, sin
                    pasar por publicación. Si no configuras ningún horario, el bot responde sin restricción.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void onSave({ timezone, ...windows }).catch(() => undefined);
                    }}
                >
                    <div className="space-y-1">
                        <Label htmlFor="service-hours-timezone">Zona horaria</Label>
                        <Input
                            id="service-hours-timezone"
                            value={timezone}
                            onChange={(e) => setTimezone(e.target.value)}
                            placeholder="America/Guayaquil"
                            className="w-full sm:w-72"
                        />
                    </div>
                    <div className="space-y-3">
                        {WINDOWS.map(({ key, label }) => {
                            const window_ = windows[key];
                            const rangeIsValid = serviceHoursWindowIsValid(window_);
                            return (
                                <div key={key} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                                    <label className="flex w-44 items-center gap-2 text-sm font-medium">
                                        <Switch
                                            checked={window_.enabled}
                                            onCheckedChange={(checked) => updateWindow(key, { enabled: checked })}
                                        />
                                        {label}
                                    </label>
                                    <Input
                                        type="time"
                                        className="w-32"
                                        value={window_.start}
                                        disabled={!window_.enabled}
                                        onChange={(e) => updateWindow(key, { start: e.target.value })}
                                    />
                                    <span className="text-muted-foreground">a</span>
                                    <Input
                                        type="time"
                                        className="w-32"
                                        value={window_.end}
                                        disabled={!window_.enabled}
                                        onChange={(e) => updateWindow(key, { end: e.target.value })}
                                    />
                                    {window_.enabled && !rangeIsValid && (
                                        <span className="text-xs text-destructive">Horario inválido</span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                    <Button type="submit" disabled={saving || !isValid}>
                        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar y aplicar
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
};
