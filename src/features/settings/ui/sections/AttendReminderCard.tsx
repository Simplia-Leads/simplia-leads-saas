import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/context/useAuth';
import {
    ATTEND_REMINDER_MAX_HOURS,
    ATTEND_REMINDER_MIN_HOURS,
    ATTEND_REMINDER_ORIGIN_DESCRIPTIONS,
    ATTEND_REMINDER_ORIGIN_LABELS,
    ATTEND_REMINDER_ORIGINS,
    DEFAULT_ATTEND_REMINDER_SETTINGS,
    validateAttendReminderSettings,
    type AttendReminderOrigin,
} from '@/domain/assignment/attendReminder';
import {
    fetchAttendReminderSettings,
    saveAttendReminderSettings,
} from '@/infrastructure/supabase/OrganizationSettingsClient';

/**
 * Ajustes → Notificaciones → «Recordar al asesor los leads sin responder» (2026-12-24). Solo lo ven el dueño, el
 * administrador del negocio y Simplia en view-as (la página entera). El correo le llega SOLO al asesor asignado.
 * Doc: docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md §«Recordatorio al asesor».
 */
export const AttendReminderCard = () => {
    const { organizationId } = useAuth();
    const [enabled, setEnabled] = useState(DEFAULT_ATTEND_REMINDER_SETTINGS.enabled);
    const [hours, setHours] = useState(String(DEFAULT_ATTEND_REMINDER_SETTINGS.hours));
    const [origins, setOrigins] = useState<AttendReminderOrigin[]>(DEFAULT_ATTEND_REMINDER_SETTINGS.origins);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const load = useCallback(async () => {
        if (!organizationId) return;
        setLoading(true);
        setMessage(null);
        try {
            const saved = await fetchAttendReminderSettings(organizationId);
            setEnabled(saved.enabled);
            setHours(String(saved.hours));
            setOrigins(saved.origins);
        } catch (err) {
            setMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo cargar el recordatorio.',
            });
        } finally {
            setLoading(false);
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    const toggleOrigin = (origin: AttendReminderOrigin, checked: boolean) => {
        setOrigins((current) => {
            const next = new Set(current);
            if (checked) next.add(origin);
            else next.delete(origin);
            return ATTEND_REMINDER_ORIGINS.filter((code) => next.has(code));
        });
    };

    const handleSave = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!organizationId) return;
        setMessage(null);
        const draft = { enabled, hours: Number(hours.trim()), origins };
        const problem = validateAttendReminderSettings(draft);
        if (problem) {
            setMessage({ type: 'error', text: problem });
            return;
        }
        setSaving(true);
        try {
            await saveAttendReminderSettings(organizationId, draft);
            setMessage({ type: 'success', text: 'Recordatorio guardado.' });
        } catch (err) {
            setMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo guardar el recordatorio.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Recordatorio al asesor</CardTitle>
                <CardDescription>
                    Un correo al asesor cuando un lead de su bandeja de «Leads por atender» lleva varias horas sin que
                    nadie le responda. Le llega solo al asesor asignado: nunca a los administradores ni a otros asesores.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {loading ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Cargando...
                    </div>
                ) : (
                    <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                        <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                            <div className="space-y-1">
                                <Label htmlFor="attend-reminder-enabled">Recordar al asesor los leads sin responder</Label>
                                <p className="text-xs text-muted-foreground">
                                    Encenderlo no cuenta hacia atrás: el reloj de cada lead empieza cuando se lo asignan
                                    o, si ya estaba asignado, ahora.
                                </p>
                            </div>
                            <Switch id="attend-reminder-enabled" checked={enabled} onCheckedChange={setEnabled} />
                        </div>

                        <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                                <Label htmlFor="attend-reminder-hours">Después de</Label>
                                <Input
                                    id="attend-reminder-hours"
                                    type="number"
                                    inputMode="numeric"
                                    min={ATTEND_REMINDER_MIN_HOURS}
                                    max={ATTEND_REMINDER_MAX_HOURS}
                                    step={1}
                                    className="w-20"
                                    value={hours}
                                    onChange={(e) => setHours(e.target.value)}
                                    disabled={!enabled}
                                />
                                <span>horas de su turno</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Un número entero entre {ATTEND_REMINDER_MIN_HOURS} y {ATTEND_REMINDER_MAX_HOURS}.
                            </p>
                        </div>

                        <fieldset className="space-y-2" disabled={!enabled}>
                            <legend className="text-sm font-medium">Recordar los leads que vienen de</legend>
                            {ATTEND_REMINDER_ORIGINS.map((origin) => (
                                <div key={origin} className="flex items-start gap-3 rounded-lg border p-3">
                                    <Checkbox
                                        id={`attend-reminder-origin-${origin}`}
                                        checked={origins.includes(origin)}
                                        onCheckedChange={(checked) => toggleOrigin(origin, checked === true)}
                                        disabled={!enabled}
                                        className="mt-0.5"
                                    />
                                    <div className="space-y-0.5">
                                        <Label htmlFor={`attend-reminder-origin-${origin}`}>
                                            {ATTEND_REMINDER_ORIGIN_LABELS[origin]}
                                        </Label>
                                        <p className="text-xs text-muted-foreground">
                                            {ATTEND_REMINDER_ORIGIN_DESCRIPTIONS[origin]}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </fieldset>

                        <div className="space-y-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                            <p className="text-sm font-medium text-foreground">¿Qué es un origen?</p>
                            <p>
                                Es el camino por el que el lead llegó a la bandeja de ese asesor. Hay cinco:
                            </p>
                            <ul className="list-disc space-y-1 pl-4">
                                <li>
                                    <strong>Derivado por el asistente:</strong> el cliente pidió hablar con una persona
                                    o el Asistente de Ventas no pudo resolver su duda, y el reparto automático lo
                                    asignó.
                                </li>
                                <li>
                                    <strong>Cola de seguimiento humano:</strong> salió de Seguimiento. Alguien lo tomó o
                                    lo asignó desde la Cola de Trabajo Diaria, respondió a una campaña de seguimiento o
                                    llegó en una importación de Excel.
                                </li>
                                <li>
                                    <strong>Enviado por un administrador:</strong> un administrador se lo mandó con
                                    «Enviar a un asesor», le aprobó pedirlo o lo regresó del Historial.
                                </li>
                                <li>
                                    <strong>Traspaso:</strong> lo heredó de un compañero, porque se aprobó su ausencia y
                                    se repartieron sus leads, o porque se usó «Actualizar contacto».
                                </li>
                                <li>
                                    <strong>Tomado por el asesor:</strong> él mismo lo tomó al registrar una cita o una
                                    venta de un lead sin dueño. Viene apagado porque ya lo está atendiendo.
                                </li>
                            </ul>
                            <p>
                                Si el lead vuelve del Historial porque el cliente escribió de nuevo, conserva el origen
                                que tenía.
                            </p>
                            <p>
                                El reloj solo cuenta las horas del turno del asesor (si no tiene turno, el horario de
                                la agenda del negocio). Llega un solo recordatorio por lead y solo al asesor asignado.
                                Si el asesor responde desde la app antes del plazo, no llega nada.
                            </p>
                        </div>

                        {message && (
                            <p className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
                                {message.text}
                            </p>
                        )}
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Guardar recordatorio
                        </Button>
                    </form>
                )}
            </CardContent>
        </Card>
    );
};
