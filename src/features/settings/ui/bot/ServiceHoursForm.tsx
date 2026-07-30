import { useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    SERVICE_HOURS_DAYS,
    SERVICE_HOURS_DAY_LABELS,
    serviceHoursHasAtLeastOneWindow,
    serviceHoursWindowIsValid,
    type BotServiceHours,
    type BotServiceHoursDays,
    type ServiceHoursDay,
    type ServiceHoursWindow,
} from '../../domain/botSettings';

interface ServiceHoursFormProps {
    serviceHours: BotServiceHours;
    saving: boolean;
    onSave: (payload: Omit<BotServiceHours, 'configured'>) => Promise<void>;
}

const WEEKDAYS: ServiceHoursDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

export const ServiceHoursForm = ({ serviceHours, saving, onSave }: ServiceHoursFormProps) => {
    const [timezone, setTimezone] = useState(serviceHours.timezone);
    const [days, setDays] = useState<BotServiceHoursDays>(() =>
        Object.fromEntries(SERVICE_HOURS_DAYS.map((day) => [day, { ...serviceHours[day] }])) as BotServiceHoursDays,
    );

    const updateDay = (day: ServiceHoursDay, patch: Partial<ServiceHoursWindow>) => {
        setDays((prev) => ({ ...prev, [day]: { ...prev[day], ...patch } }));
    };

    const copyMondayToWeekdays = () => {
        const monday = days.monday;
        setDays((prev) => {
            const next = { ...prev };
            for (const day of WEEKDAYS) next[day] = { ...monday };
            return next;
        });
    };

    const isValid = SERVICE_HOURS_DAYS.every((day) => serviceHoursWindowIsValid(days[day]))
        && serviceHoursHasAtLeastOneWindow(days)
        && timezone.trim().length > 0;

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Horario de atención</CardTitle>
                <CardDescription>
                    Define, día por día, cuándo responde tu asistente automáticamente — para agendamiento de citas
                    y de reuniones por igual. Puedes deshabilitar un día puntual (por ejemplo, si no atiendes los
                    miércoles) o darle un horario distinto a cada uno. Fuera de las franjas habilitadas, el bot no
                    contestará hasta la siguiente. Este cambio se aplica de inmediato, sin pasar por publicación. Si
                    no habilitas ningún día, el bot responde sin restricción de horario.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void onSave({ timezone, ...days }).catch(() => undefined);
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
                    <div className="flex items-center justify-between">
                        <Label className="text-sm font-medium">Días de la semana</Label>
                        <Button type="button" variant="outline" size="sm" onClick={copyMondayToWeekdays}>
                            <Copy className="mr-2 h-3.5 w-3.5" />Copiar horario del lunes a Lun-Vie
                        </Button>
                    </div>
                    <div className="space-y-3">
                        {SERVICE_HOURS_DAYS.map((day) => {
                            const window_ = days[day];
                            const rangeIsValid = serviceHoursWindowIsValid(window_);
                            return (
                                <div key={day} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                                    <label className="flex w-36 items-center gap-2 text-sm font-medium">
                                        <Switch
                                            checked={window_.enabled}
                                            onCheckedChange={(checked) => updateDay(day, { enabled: checked })}
                                        />
                                        {SERVICE_HOURS_DAY_LABELS[day]}
                                    </label>
                                    <Input
                                        type="time"
                                        className="w-32"
                                        value={window_.start}
                                        disabled={!window_.enabled}
                                        onChange={(e) => updateDay(day, { start: e.target.value })}
                                    />
                                    <span className="text-muted-foreground">a</span>
                                    <Input
                                        type="time"
                                        className="w-32"
                                        value={window_.end}
                                        disabled={!window_.enabled}
                                        onChange={(e) => updateDay(day, { end: e.target.value })}
                                    />
                                    {window_.enabled && !rangeIsValid && (
                                        <span className="text-xs text-destructive">Horario inválido</span>
                                    )}
                                    {!window_.enabled && (
                                        <span className="text-xs text-muted-foreground">Cerrado — el bot no responde este día</span>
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
