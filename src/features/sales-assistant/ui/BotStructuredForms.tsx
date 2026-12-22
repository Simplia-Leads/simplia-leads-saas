import { useState } from 'react';
import { OPERATIONAL_INFO_SEALS, WEEKDAY_LABELS, validateAgendaConfig } from '@/features/onboarding-bre/model/onboardingBreModel';
import { AgendaRulesEditor, type AgendaSubStep } from '@/shared/ui/onboarding/AgendaRulesEditor';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { LeadFieldConditionControl } from '@/shared/ui/onboarding/LeadFieldConditionControl';
import { normalizeLeadFieldExitRefs } from '@/domain/bre/leadFieldConditions';
import type { QualifyingTree } from '@/domain/bre/qualifyingTree';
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
    qualifying,
    objective,
    saving,
    onSave,
}: { leadFields: BotLeadField[]; qualifying: QualifyingTree | null; objective: 'appointments' | 'meetings'; saving: boolean; onSave: SaveHandler }) => {
    const [rows, setRows] = useState<BotLeadField[]>(() => leadFields.map((row) => ({
        ...row,
        captureTiming: ['full_name', 'national_id'].includes(row.fieldKey) ? row.captureTiming : 'when_scheduling',
        blocksEarlyFlow: ['full_name', 'national_id'].includes(row.fieldKey) ? row.blocksEarlyFlow : false,
        conditionCaptureVariable: row.captureTiming === 'conversation_start' ? null : row.conditionCaptureVariable,
        conditionValues: row.captureTiming === 'conversation_start' ? [] : row.conditionValues,
        valueType: row.fieldKey === 'custom' && !['text', 'number'].includes(row.valueType || 'text') ? 'text' : row.valueType,
        choiceOptions: row.fieldKey === 'custom' ? [] : row.choiceOptions,
    })));

    const updateRow = (index: number, patch: Partial<BotLeadField>) => {
        setRows((prev) => prev.map((row, i) => {
            if (i !== index) return row;
            const locked = objective === 'meetings' && ['email', 'city'].includes(row.fieldKey);
            const next = { ...row, ...patch };
            if (locked) return { ...next, enabled: true, required: true, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [] };
            if (!next.enabled) return { ...next, required: false, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [] };
            if (next.captureTiming === 'conversation_start') {
                return { ...next, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [] };
            }
            if (next.conditionCaptureVariable) return { ...next, captureTiming: 'when_scheduling', blocksEarlyFlow: false };
            return next;
        }));
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Datos del lead</CardTitle>
                <CardDescription>
                    Se pide cada dato por separado y se guarda al recibirlo. Una duda concreta se responde primero.
                    Solo nombre completo e identificación pueden pedirse «Al inicio», antes de las preguntas filtro; solo
                    «Bloquea inicio» pausa el avance comercial. Los datos «Al agendar» se piden antes de reservar.
                    La fecha y hora de la cita o reunión se eligen en la agenda. Una condición de Preguntas filtro
                    decide en qué rama aplica el dato; «Obligatorio» solo decide si puede omitirse en esa rama.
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
                                                placeholder="Ej. profesión o cantidad de vehículos"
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
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <p className="self-end text-xs text-muted-foreground">
                                                {row.valueType === 'number' ? 'Para cantidades, como vehículos o personas. No lo uses para teléfonos o identificaciones.'
                                                    : 'Para respuestas abiertas, como profesión o motivo de consulta.'}
                                            </p>
                                        </div>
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
                                {['full_name', 'national_id'].includes(row.fieldKey) ? <Select
                                    value={row.captureTiming}
                                    onValueChange={(value) => updateRow(index, { captureTiming: value as BotLeadField['captureTiming'] })}
                                >
                                    <SelectTrigger className="w-48" disabled={!row.enabled}><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="when_scheduling">Al agendar</SelectItem>
                                        <SelectItem value="conversation_start">Al inicio</SelectItem>
                                    </SelectContent>
                                </Select> : <span className="text-xs text-muted-foreground">Se pide al avanzar hacia la agenda si es obligatorio.</span>}
                                {['full_name', 'national_id'].includes(row.fieldKey) && row.captureTiming === 'conversation_start' && row.required && (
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
                                {row.enabled && normalizeLeadFieldExitRefs(row.conditionExitRefs).length > 0 && (
                                    // Dato de ruta: se pide solo en ciertas respuestas, que se eligen en el
                                    // editor de preguntas. Aquí se conserva tal cual al guardar.
                                    <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-dashed bg-muted/30 p-2 text-xs text-muted-foreground">
                                        <span>Se pide solo en {normalizeLeadFieldExitRefs(row.conditionExitRefs).length} respuesta(s) de tus preguntas filtro.</span>
                                        <Button type="button" variant="outline" size="sm" onClick={() => updateRow(index, { conditionExitRefs: [] })}>Pedirlo siempre</Button>
                                    </div>
                                )}
                                {row.enabled && row.captureTiming === 'when_scheduling' && !normalizeLeadFieldExitRefs(row.conditionExitRefs).length && (
                                    <div className="w-full">
                                        <LeadFieldConditionControl
                                            field={row}
                                            qualifying={qualifying}
                                            disabled={objective === 'meetings' && ['email', 'city'].includes(row.fieldKey)}
                                            lockedReason={objective === 'meetings' && ['email', 'city'].includes(row.fieldKey)
                                                ? 'Este dato siempre se pide porque es necesario para crear y enviar la invitación de la reunión.'
                                                : undefined}
                                            onChange={(patch) => updateRow(index, patch)}
                                        />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => {
                        const taken = new Set(current.map((row) => row.customKey));
                        let number = 1;
                        while (taken.has(`dato_${number}`)) number += 1;
                        return [...current, {
                            fieldKey: 'custom', customKey: `dato_${number}`,
                            label: '', enabled: true, required: false, captureTiming: 'when_scheduling',
                            blocksEarlyFlow: false, reason: null, valueType: 'text', choiceOptions: [], isSensitive: false,
                            conditionCaptureVariable: null, conditionValues: [],
                        }];
                    })}>
                        <Plus className="mr-2 h-4 w-4" /> Agregar dato personalizado
                    </Button>
                    <SaveButton saving={saving} disabled={!rows.some((row) => row.enabled)} />
                </form>
            </CardContent>
        </Card>
    );
};

export const AgendaForm = ({
    agenda,
    isAppointments,
    saving,
    onSave,
}: { agenda: BotAgendaConfig; isAppointments: boolean; saving: boolean; onSave: SaveHandler }) => {
    const [form, setForm] = useState<BotAgendaConfig>({ ...agenda, weeklyHours: agenda.weeklyHours.map((row) => ({ ...row })) });
    const [sub, setSub] = useState<AgendaSubStep>('horario');
    const [errors, setErrors] = useState<string[]>([]);

    const submit = () => {
        // Las citas toman su horario de cada sede: aquí solo se editan el intervalo, el cupo y las notas, y el resto se
        // conserva tal como está guardado.
        const nextErrors = validateAgendaConfig(form as never, isAppointments ? 'appointments' : 'meetings');
        setErrors(nextErrors);
        if (nextErrors.length === 0) void onSave('agenda', { agenda: form }).catch(() => undefined);
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Reglas de tiempo</CardTitle>
                <CardDescription>
                    Cada cuánto empieza una {isAppointments ? 'cita' : 'reunión'}, cuántos clientes caben a la misma hora
                    {isAppointments ? '' : ', tus días y horas, la duración y la zona horaria'}. Es el mismo paso de la configuración inicial.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <AgendaRulesEditor
                    agenda={form}
                    onChange={(update) => { setForm(update); setErrors([]); }}
                    isAppointments={isAppointments}
                    weekdayLabels={WEEKDAY_LABELS}
                    infoSeal={OPERATIONAL_INFO_SEALS.agenda}
                    errors={errors}
                    sub={sub}
                    onSubChange={setSub}
                    saving={saving}
                    onSubmit={submit}
                    saveLabel="Guardar como borrador"
                />
            </CardContent>
        </Card>
    );
};

