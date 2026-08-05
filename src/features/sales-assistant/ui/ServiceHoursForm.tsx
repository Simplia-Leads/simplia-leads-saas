import { useEffect, useState } from 'react';
import { Copy, Loader2, MessageCircleOff, MessagesSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    computeServiceHoursLiveStatus,
    SERVICE_HOURS_DAYS,
    SERVICE_HOURS_DAY_LABELS,
    serviceHoursHasAtLeastOneWindow,
    serviceHoursWindowIsValid,
    type BotServiceHours,
    type BotServiceHoursDays,
    type ServiceHoursDay,
    type ServiceHoursWindow,
} from '../domain/botSettings';

interface ServiceHoursFormProps {
    botEnabled: boolean;
    serviceHours: BotServiceHours;
    saving: boolean;
    onSave: (payload: Omit<BotServiceHours, 'configured'>) => Promise<void>;
}

const WEEKDAYS: ServiceHoursDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

/**
 * "Ahora mismo" banner — el mismo cálculo día/hora que evalúa n8n en vivo
 * (computeServiceHoursLiveStatus), para que nadie tenga que adivinar si el
 * asistente está respondiendo o no en este preciso momento. Se recalcula cada
 * minuto, siempre contra la configuración GUARDADA (no contra ediciones sin
 * guardar en el formulario de abajo).
 */
const LiveStatusBanner = ({ botEnabled, serviceHours }: { botEnabled: boolean; serviceHours: BotServiceHours }) => {
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const id = setInterval(() => setNow(new Date()), 30_000);
        return () => clearInterval(id);
    }, []);

    if (!botEnabled) {
        return (
            <div className="flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
                <MessageCircleOff className="h-5 w-5 shrink-0 text-destructive" />
                <p className="text-sm">
                    <span className="font-semibold text-destructive">El asistente está apagado.</span>{' '}
                    No responde ningún mensaje ahora mismo, sin importar el horario configurado abajo.
                </p>
            </div>
        );
    }

    if (!serviceHours.configured) {
        return (
            <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4">
                <MessagesSquare className="h-5 w-5 shrink-0 text-blue-700" />
                <p className="text-sm text-blue-900">
                    No has configurado ningún horario todavía: el asistente responde <span className="font-semibold">sin restricción</span> mientras esté activo.
                </p>
            </div>
        );
    }

    const status = computeServiceHoursLiveStatus(serviceHours, now);
    const dayLabel = SERVICE_HOURS_DAY_LABELS[status.day];

    return (
        <div className={`flex items-center gap-3 rounded-lg border p-4 ${status.withinWindow ? 'border-green-200 bg-green-50' : 'border-amber-300 bg-amber-50'}`}>
            {status.withinWindow ? (
                <MessagesSquare className="h-5 w-5 shrink-0 text-green-700" />
            ) : (
                <MessageCircleOff className="h-5 w-5 shrink-0 text-amber-700" />
            )}
            <p className="text-sm">
                Ahora mismo son las <span className="font-semibold">{status.timeLabel}</span> del <span className="font-semibold">{dayLabel.toLowerCase()}</span> en {serviceHours.timezone} —{' '}
                {status.withinWindow ? (
                    <span className="font-semibold text-green-800">el asistente está respondiendo (dentro de su horario).</span>
                ) : (
                    <span className="font-semibold text-amber-800">el asistente NO está respondiendo (fuera de su horario para hoy).</span>
                )}
            </p>
        </div>
    );
};

export const ServiceHoursForm = ({ botEnabled, serviceHours, saving, onSave }: ServiceHoursFormProps) => {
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
                <CardTitle className="text-base">Horario de atención del asistente</CardTitle>
                <CardDescription>
                    Este es el horario en el que tu asistente escucha y responde mensajes de verdad — lo evalúa
                    el motor conversacional en cada mensaje entrante, tanto para agendamiento de citas como de
                    reuniones. No tiene relación con el horario semanal que describes en la pestaña "Agenda" de
                    Configuración del asistente (ese es un dato informativo que tu asistente usa al conversar
                    sobre disponibilidad; este de aquí decide si el asistente contesta o no). Puedes deshabilitar
                    un día puntual (por ejemplo, si no atiendes los miércoles) o darle un horario distinto a cada
                    uno. Este cambio se aplica de inmediato, sin publicación. Si no habilitas ningún día, el asistente
                    responde sin restricción de horario.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <LiveStatusBanner botEnabled={botEnabled} serviceHours={serviceHours} />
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
                                        <span className="text-xs text-muted-foreground">Cerrado — el asistente no responde este día</span>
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
