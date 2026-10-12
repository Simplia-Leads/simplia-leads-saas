import { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import type {
    BotAgendaConfig,
    BotLeadField,
    BotLocation,
    BotSettingsModuleKey,
} from '../domain/botSettings';

type SaveHandler = (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;

const SaveButton = ({ saving, disabled }: { saving: boolean; disabled?: boolean }) => (
    <Button type="submit" disabled={saving || disabled}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Guardar como borrador
    </Button>
);

export const LeadFieldsForm = ({
    leadFields,
    saving,
    onSave,
}: { leadFields: BotLeadField[]; saving: boolean; onSave: SaveHandler }) => {
    const [rows, setRows] = useState<BotLeadField[]>(leadFields);

    const updateRow = (index: number, patch: Partial<BotLeadField>) => {
        setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Datos del lead</CardTitle>
                <CardDescription>
                    Se pide cada dato por separado y se guarda al recibirlo. Una duda concreta se responde primero.
                    Los datos «Al inicio» se solicitan antes de recorrer productos y preguntas filtro; solo
                    «Bloquea inicio» pausa el avance comercial. Los datos «Al agendar» se piden antes de reservar.
                    La fecha y hora de la cita o reunión se eligen en la agenda. Al agendar, el motor pregunta los
                    datos obligatorios; un dato opcional de esta etapa no se solicita automáticamente.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void onSave('lead_fields', { fields: rows }).catch(() => undefined);
                    }}
                >
                    <div className="space-y-2">
                        {rows.map((row, index) => (
                            <div key={index} className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
                                {row.fieldKey === 'custom' ? (
                                    <div className="w-full space-y-3">
                                        <div className="grid gap-1.5">
                                            <Label htmlFor={`bot-lead-label-${index}`}>Nombre del dato que verá el cliente</Label>
                                            <Input id={`bot-lead-label-${index}`} value={row.label}
                                                placeholder="Ej. la cantidad de vehículos o la fecha de vencimiento de la póliza"
                                                onChange={(event) => updateRow(index, { label: event.target.value })} />
                                            <p className="text-xs text-muted-foreground">Escribe el dato que quieres conocer; el asistente formulará la pregunta.</p>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-[minmax(220px,360px)_1fr]">
                                            <div className="grid gap-1.5">
                                                <Label>Tipo de respuesta</Label>
                                                <Select value={row.valueType || 'text'} onValueChange={(value) => updateRow(index, {
                                                    valueType: value as BotLeadField['valueType'],
                                                    choiceOptions: value === 'choice' ? (row.choiceOptions || []) : [],
                                                })}>
                                                    <SelectTrigger aria-label="Tipo de respuesta"><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="text">Texto libre</SelectItem>
                                                        <SelectItem value="number">Número</SelectItem>
                                                        <SelectItem value="choice">Opciones predefinidas</SelectItem>
                                                        <SelectItem value="date">Fecha de un dato del lead</SelectItem>
                                                        {row.valueType === 'file' && <SelectItem value="file" disabled>Archivo (no disponible)</SelectItem>}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <p className="self-end text-xs text-muted-foreground">
                                                {row.valueType === 'number' ? 'Para cantidades, como vehículos o personas. No lo uses para teléfonos o identificaciones.'
                                                    : row.valueType === 'choice' ? 'Para guardar una respuesta de una lista cerrada; no cambia la ruta de preguntas filtro.'
                                                    : row.valueType === 'date' ? 'Para una fecha del lead, como el vencimiento de una póliza. Se guarda como AAAA-MM-DD; no es la fecha de la cita o reunión.'
                                                    : 'Para respuestas abiertas, como profesión o motivo de consulta.'}
                                            </p>
                                        </div>
                                        {row.valueType === 'choice' && <div className="grid gap-1.5">
                                            <Label htmlFor={`bot-lead-options-${index}`}>Respuestas permitidas</Label>
                                            <Input id={`bot-lead-options-${index}`} placeholder="Ej. Individual, Familiar, Empresarial"
                                                value={(row.choiceOptions || []).join(', ')}
                                                onChange={(event) => updateRow(index, {
                                                    choiceOptions: event.target.value.split(',').map((option) => option.trim()),
                                                })} />
                                            <p className="text-xs text-muted-foreground">Sepáralas con comas. Para dirigir a otra pregunta según la respuesta, usa Preguntas filtro.</p>
                                        </div>}
                                        <details className="text-xs text-muted-foreground">
                                            <summary className="cursor-pointer">Identificador interno (avanzado)</summary>
                                            <div className="mt-2 grid gap-1.5">
                                                <Label htmlFor={`bot-lead-key-${index}`}>Clave para guardar el dato</Label>
                                                <Input id={`bot-lead-key-${index}`} value={row.customKey || ''}
                                                    placeholder="dato_1" onChange={(event) => updateRow(index, {
                                                        customKey: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40),
                                                    })} />
                                                <p>Se genera automáticamente y el cliente no la ve. Evita cambiarla después de usar el campo.</p>
                                            </div>
                                        </details>
                                        {row.valueType === 'file' && <p className="text-xs text-muted-foreground">La recepción de archivos está deshabilitada. Desactiva este campo o cambia su tipo antes de guardar.</p>}
                                    </div>
                                ) : <span className="w-40 font-medium">{row.label}</span>}
                                <label className="flex items-center gap-2 text-xs">
                                    <Switch checked={row.enabled} disabled={row.valueType === 'file' && !row.enabled}
                                        onCheckedChange={(checked) => updateRow(index, { enabled: checked })} />
                                    Activo
                                </label>
                                <label className="flex items-center gap-2 text-xs">
                                    <Switch
                                        checked={row.required}
                                        disabled={!row.enabled}
                                        onCheckedChange={(checked) => updateRow(index, { required: checked })}
                                    />
                                    Obligatorio
                                </label>
                                <Select
                                    value={row.captureTiming}
                                    onValueChange={(value) => updateRow(index, { captureTiming: value as BotLeadField['captureTiming'] })}
                                >
                                    <SelectTrigger className="w-48" disabled={!row.enabled}><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="when_scheduling">Al agendar</SelectItem>
                                        <SelectItem value="conversation_start">Al inicio</SelectItem>
                                    </SelectContent>
                                </Select>
                                {row.captureTiming === 'conversation_start' && row.required && (
                                    <label className="flex items-center gap-2 text-xs">
                                        <Switch
                                            checked={row.blocksEarlyFlow}
                                            onCheckedChange={(checked) => updateRow(index, { blocksEarlyFlow: checked })}
                                        />
                                        Bloquea inicio
                                    </label>
                                )}
                                {row.fieldKey === 'custom' && (
                                    <Button type="button" variant="ghost" size="icon" aria-label="Eliminar dato personalizado"
                                        onClick={() => setRows((current) => current.filter((_, position) => position !== index))}>
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                )}
                                {row.fieldKey === 'custom' && row.enabled && !row.required && row.captureTiming === 'when_scheduling' && (
                                    <p className="w-full text-xs text-amber-800">Este dato opcional no se preguntará automáticamente al agendar. Márcalo obligatorio si necesitas obtenerlo en esa etapa.</p>
                                )}
                            </div>
                        ))}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => [...current, {
                        fieldKey: 'custom', customKey: `dato_${current.filter((row) => row.fieldKey === 'custom').length + 1}`,
                        label: '', enabled: true, required: false, captureTiming: 'when_scheduling',
                        blocksEarlyFlow: false, reason: null, valueType: 'text', choiceOptions: [], isSensitive: false,
                    }])}>
                        <Plus className="mr-2 h-4 w-4" /> Agregar dato personalizado
                    </Button>
                    <SaveButton saving={saving} disabled={!rows.some((row) => row.enabled)} />
                </form>
            </CardContent>
        </Card>
    );
};

export const LocationsForm = ({
    locations,
    saving,
    onSave,
}: { locations: BotLocation[]; saving: boolean; onSave: SaveHandler }) => {
    const [rows, setRows] = useState(locations.map((location) => ({ ...location })));

    const updateRow = (index: number, patch: Partial<BotLocation>) => {
        setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Sedes y horarios</CardTitle>
                <CardDescription>
                    Sedes donde el asistente puede agendar citas. Al guardar, las referencias de ubicación se
                    recalculan automáticamente.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void onSave('locations', {
                            locations: rows.map((row) => ({
                                name: row.name,
                                address: row.address,
                                hours: row.hours,
                                googleMapsUrl: row.googleMapsUrl || null,
                                status: row.status,
                            })),
                        }).catch(() => undefined);
                    }}
                >
                    <div className="space-y-3">
                        {rows.map((row, index) => (
                            <div key={row.id || index} className="space-y-2 rounded-lg border p-3">
                                <div className="flex items-center gap-2">
                                    <Input
                                        value={row.name}
                                        onChange={(e) => updateRow(index, { name: e.target.value })}
                                        placeholder="Nombre de la sede"
                                        className="font-medium"
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="text-destructive"
                                        disabled={rows.length <= 1}
                                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                                <Input
                                    value={row.address}
                                    onChange={(e) => updateRow(index, { address: e.target.value })}
                                    placeholder="Dirección completa"
                                />
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <Input
                                        value={row.hours}
                                        onChange={(e) => updateRow(index, { hours: e.target.value })}
                                        placeholder="Horario (ej.: Lun-Vie 09:00-18:00)"
                                    />
                                    <Input
                                        value={row.googleMapsUrl ?? ''}
                                        onChange={(e) => updateRow(index, { googleMapsUrl: e.target.value })}
                                        placeholder="Enlace de Google Maps (opcional)"
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setRows((prev) => [...prev, {
                                id: '',
                                name: '',
                                address: '',
                                hours: '',
                                googleMapsUrl: null,
                                status: 'confirmed' as const,
                            }])}
                        >
                            <Plus className="mr-1 h-4 w-4" />
                            Agregar sede
                        </Button>
                        <SaveButton
                            saving={saving}
                            disabled={!rows.length || rows.some((row) => !row.name.trim() || !row.address.trim() || !row.hours.trim())}
                        />
                    </div>
                </form>
            </CardContent>
        </Card>
    );
};

const WEEKDAY_LABELS: Record<string, string> = {
    monday: 'Lunes',
    tuesday: 'Martes',
    wednesday: 'Miércoles',
    thursday: 'Jueves',
    friday: 'Viernes',
    saturday: 'Sábado',
    sunday: 'Domingo',
};

export const AgendaForm = ({
    agenda,
    isAppointments,
    saving,
    onSave,
}: { agenda: BotAgendaConfig; isAppointments: boolean; saving: boolean; onSave: SaveHandler }) => {
    const [form, setForm] = useState<BotAgendaConfig>({ ...agenda, weeklyHours: agenda.weeklyHours.map((row) => ({ ...row })) });

    const updateHour = (index: number, patch: Partial<BotAgendaConfig['weeklyHours'][number]>) => {
        setForm((prev) => ({
            ...prev,
            weeklyHours: prev.weeklyHours.map((row, i) => (i === index ? { ...row, ...patch } : row)),
        }));
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Agenda</CardTitle>
                <CardDescription>
                    Reglas comunes de agendamiento: intervalos, duración, cupos y {isAppointments ? 'notas' : 'horario semanal'}.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void onSave('agenda', { agenda: form }).catch(() => undefined);
                    }}
                >
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1">
                            <Label>Zona horaria</Label>
                            <Input
                                value={form.timezone}
                                onChange={(e) => setForm((prev) => ({ ...prev, timezone: e.target.value }))}
                                placeholder="America/Guayaquil"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label>Intervalo (min)</Label>
                            <Select
                                value={String(form.startIntervalMinutes)}
                                onValueChange={(value) => setForm((prev) => ({ ...prev, startIntervalMinutes: Number(value) }))}
                            >
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {[15, 30, 60].map((minutes) => (
                                        <SelectItem key={minutes} value={String(minutes)}>{minutes}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1">
                            <Label>Duración (min)</Label>
                            <Input
                                type="number"
                                min={0}
                                value={form.durationMinutes}
                                onChange={(e) => setForm((prev) => ({ ...prev, durationMinutes: Number(e.target.value) }))}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label>Cupos por bloque</Label>
                            <Input
                                type="number"
                                min={0}
                                value={form.capacityPerSlot}
                                onChange={(e) => setForm((prev) => ({ ...prev, capacityPerSlot: Number(e.target.value) }))}
                            />
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label>Horario semanal {isAppointments ? '(referencial; el horario por sede manda)' : ''}</Label>
                        {form.weeklyHours.map((row, index) => (
                            <div key={row.day} className="flex flex-wrap items-center gap-3 text-sm">
                                <label className="flex w-40 items-center gap-2">
                                    <Switch checked={row.enabled} onCheckedChange={(checked) => updateHour(index, { enabled: checked })} />
                                    {WEEKDAY_LABELS[row.day] ?? row.day}
                                </label>
                                <Input
                                    type="time"
                                    className="w-32"
                                    value={row.startTime}
                                    disabled={!row.enabled}
                                    onChange={(e) => updateHour(index, { startTime: e.target.value })}
                                />
                                <span className="text-muted-foreground">a</span>
                                <Input
                                    type="time"
                                    className="w-32"
                                    value={row.endTime}
                                    disabled={!row.enabled}
                                    onChange={(e) => updateHour(index, { endTime: e.target.value })}
                                />
                            </div>
                        ))}
                    </div>
                    <SaveButton saving={saving} disabled={!form.weeklyHours.some((row) => row.enabled)} />
                </form>
            </CardContent>
        </Card>
    );
};
