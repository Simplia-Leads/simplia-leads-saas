import { useEffect, useMemo, useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
    WEIGHT_OPTIONS,
    isRoutingAdvisor,
    leadShareExample,
    routingPeersOf,
    type RoutingCandidate,
} from '@/domain/assignment/leadRouting';
import {
    WEEK_DAYS,
    WEEK_DAY_LABELS,
    shiftWindowIsValid,
    type WeekDay,
    type WeeklySchedule,
} from '@/domain/assignment/weeklyShift';
import type { MemberLeadSettings, OrganizationMember } from '@/infrastructure/supabase/TeamClient';

const memberName = (member: OrganizationMember): string =>
    member.displayName?.trim() || member.email?.split('@')[0] || 'Asesor';

const OFFICE_HOURS: WeeklySchedule = Object.fromEntries(WEEK_DAYS.map((day) => [day, {
    enabled: !['saturday', 'sunday'].includes(day),
    start: '09:00',
    end: '18:00',
}])) as WeeklySchedule;

const WEEKDAYS: WeekDay[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

const toCandidate = (member: OrganizationMember, override?: Partial<MemberLeadSettings>): RoutingCandidate => ({
    userId: member.user_id,
    weight: override?.weight ?? member.leadSettings.weight,
    available: override?.available ?? member.leadSettings.available,
    products: member.products,
    schedule: override?.schedule !== undefined ? override.schedule : member.leadSettings.schedule,
    openLeads: member.openLeads,
});

interface MemberLeadSettingsDialogProps {
    member: OrganizationMember | null;
    /** Todo el equipo: el ejemplo del peso se calcula con quienes reciben los mismos leads. */
    members: OrganizationMember[];
    /** Huso de la agenda del negocio, en el que se leen los turnos. */
    timezone: string;
    onClose: () => void;
    onSave: (userId: string, settings: Pick<MemberLeadSettings, 'weight' | 'available' | 'schedule'>) => Promise<void>;
}

/**
 * «Cómo recibe leads» un asesor: disponible/ausente, cuánto recibe frente a los demás y su turno.
 *
 * La regla vive en Postgres (`assign_lead_to_advisor`) y su espejo puro en src/domain/assignment/leadRouting.ts.
 * Aquí solo se edita y se explica: el ejemplo del peso usa ese mismo espejo, para que la pantalla no prometa
 * un reparto distinto del que ocurre.
 */
export const MemberLeadSettingsDialog = ({ member, members, timezone, onClose, onSave }: MemberLeadSettingsDialogProps) => {
    const [available, setAvailable] = useState(true);
    const [weight, setWeight] = useState(1);
    const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!member) return;
        setAvailable(member.leadSettings.available);
        setWeight(member.leadSettings.weight);
        setSchedule(member.leadSettings.schedule ? structuredClone(member.leadSettings.schedule) : null);
        setError('');
    }, [member]);

    // Con quién compite por los mismos leads, con los valores que se están editando para este asesor.
    const share = useMemo(() => {
        if (!member) return null;
        const advisors = members.filter(isRoutingAdvisor);
        const edited = toCandidate(member, { weight, available, schedule });
        const candidates = advisors.map((other) => (other.user_id === member.user_id ? edited : toCandidate(other)));
        const peers = routingPeersOf(edited, candidates);
        const byId = new Map(advisors.map((other) => [other.user_id, other]));
        return {
            generalist: member.products.length === 0,
            rows: leadShareExample(peers).map((row) => ({
                ...row,
                name: byId.get(row.userId) ? memberName(byId.get(row.userId) as OrganizationMember) : 'Asesor',
                self: row.userId === member.user_id,
            })),
        };
    }, [member, members, weight, available, schedule]);

    const scheduleErrors = schedule
        ? WEEK_DAYS.filter((day) => !shiftWindowIsValid(schedule[day])
            || (schedule[day].enabled && schedule[day].start === schedule[day].end))
        : [];
    const noShiftDays = Boolean(schedule) && WEEK_DAYS.every((day) => !schedule?.[day].enabled);
    const canSave = !saving && scheduleErrors.length === 0 && !noShiftDays;

    const updateDay = (day: WeekDay, patch: Partial<WeeklySchedule[WeekDay]>) =>
        setSchedule((previous) => (previous ? { ...previous, [day]: { ...previous[day], ...patch } } : previous));

    const copyMondayToWeekdays = () =>
        setSchedule((previous) => {
            if (!previous) return previous;
            const next = { ...previous };
            for (const day of WEEKDAYS) next[day] = { ...previous.monday };
            return next;
        });

    const handleSave = async () => {
        if (!member || !canSave) return;
        setSaving(true);
        setError('');
        try {
            await onSave(member.user_id, { weight, available, schedule });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar.');
        } finally {
            setSaving(false);
        }
    };

    const name = member ? memberName(member) : '';

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Cómo recibe leads {name}</DialogTitle>
                    <DialogDescription>
                        Cuando un lead pide una persona, el sistema elige a un solo asesor y le avisa por correo. Aquí decides
                        si {name} está recibiendo, cuántos le llegan frente a los demás y en qué horario.
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
                    <section className="flex items-start justify-between gap-4 rounded-lg border p-3">
                        <div className="space-y-1">
                            <Label htmlFor="lead-available">Disponible para recibir leads</Label>
                            <p className="text-xs text-muted-foreground">
                                {available
                                    ? 'Recibe leads nuevos según sus productos, su turno y su peso. Si lo apagas, al guardar eliges a quién pasan sus leads por atender.'
                                    : 'No disponible: no recibe ningún lead nuevo (vacaciones, enfermedad).'}
                                {' '}El propio asesor puede volver a prenderse desde Conversaciones; para apagarse te pide permiso.
                            </p>
                        </div>
                        <Switch id="lead-available" checked={available} onCheckedChange={setAvailable} />
                    </section>

                    <section className="space-y-3">
                        <div>
                            <Label>Cuántos leads recibe frente a los demás</Label>
                            <p className="text-xs text-muted-foreground">
                                Para quien tiene más horas o más capacidad (o menos). Solo cuenta entre asesores que reciben
                                los mismos leads.
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {WEIGHT_OPTIONS.map((option) => (
                                <Button
                                    key={option.value}
                                    type="button"
                                    variant={weight === option.value ? 'default' : 'outline'}
                                    onClick={() => setWeight(option.value)}
                                    title={option.hint}
                                >
                                    {option.label}
                                </Button>
                            ))}
                        </div>
                        {share && (
                            <div className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm">
                                {share.rows.length <= 1 ? (
                                    <p className="text-[#5F6F8C]">
                                        {available
                                            ? `Hoy ${name} es el único que recibe estos leads: el peso se nota cuando haya otro asesor ${share.generalist ? 'sin productos' : 'con sus mismos productos'}.`
                                            : 'Mientras no esté disponible no recibe leads, así que el peso no cuenta.'}
                                    </p>
                                ) : (
                                    <>
                                        <p className="font-medium text-[#071D4F]">
                                            De cada 5 leads {share.generalist ? 'sin producto' : 'de sus productos'}, aproximadamente:
                                        </p>
                                        <p className="mt-1 text-[#071D4F]">
                                            {share.rows.map((row, index) => (
                                                <span key={row.userId}>
                                                    {index > 0 ? ' · ' : ''}
                                                    <span className={row.self ? 'font-semibold' : undefined}>{row.name} {row.leads}</span>
                                                </span>
                                            ))}
                                        </p>
                                        <p className="mt-1 text-xs text-[#5F6F8C]">
                                            Es una proporción a la larga: los turnos, las ausencias y los leads que cada uno ya
                                            tiene abiertos la mueven de un día a otro.
                                        </p>
                                    </>
                                )}
                            </div>
                        )}
                    </section>

                    <section className="space-y-3">
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                                <Label htmlFor="lead-schedule">Tiene turno</Label>
                                <p className="text-xs text-muted-foreground">
                                    {schedule
                                        ? `Horas de ${timezone}, el huso de la agenda del negocio. Fuera de turno no recibe leads mientras alguien que recibe lo mismo esté en turno; si nadie lo está, se reparte igual, para que ningún lead se quede sin dueño. Si es el único que cubre un producto, ese producto le llega aunque esté fuera de turno.`
                                        : 'Sin turno: se le considera disponible a cualquier hora.'}
                                </p>
                            </div>
                            <Switch
                                id="lead-schedule"
                                checked={Boolean(schedule)}
                                onCheckedChange={(checked) => setSchedule(checked ? structuredClone(OFFICE_HOURS) : null)}
                            />
                        </div>
                        {schedule && (
                            <>
                                <div className="flex justify-end">
                                    <Button type="button" variant="outline" size="sm" onClick={copyMondayToWeekdays}>
                                        <Copy className="mr-2 h-3.5 w-3.5" />Copiar el lunes a lunes–viernes
                                    </Button>
                                </div>
                                <div className="space-y-2">
                                    {WEEK_DAYS.map((day) => {
                                        const window = schedule[day];
                                        const invalid = scheduleErrors.includes(day);
                                        return (
                                            <div key={day} className="flex flex-wrap items-center gap-3 rounded-lg border p-2">
                                                <label className="flex w-32 items-center gap-2 text-sm font-medium">
                                                    <Switch
                                                        checked={window.enabled}
                                                        onCheckedChange={(checked) => updateDay(day, { enabled: checked })}
                                                    />
                                                    {WEEK_DAY_LABELS[day]}
                                                </label>
                                                <Input
                                                    type="time"
                                                    className="w-28"
                                                    value={window.start}
                                                    disabled={!window.enabled}
                                                    onChange={(event) => updateDay(day, { start: event.target.value })}
                                                    aria-label={`Inicio del turno del ${WEEK_DAY_LABELS[day].toLowerCase()}`}
                                                />
                                                <span className="text-muted-foreground">a</span>
                                                <Input
                                                    type="time"
                                                    className="w-28"
                                                    value={window.end}
                                                    disabled={!window.enabled}
                                                    onChange={(event) => updateDay(day, { end: event.target.value })}
                                                    aria-label={`Fin del turno del ${WEEK_DAY_LABELS[day].toLowerCase()}`}
                                                />
                                                {invalid ? <span className="text-xs text-destructive">Horario inválido</span> : null}
                                                {!window.enabled ? <span className="text-xs text-muted-foreground">Libre</span> : null}
                                            </div>
                                        );
                                    })}
                                </div>
                                {noShiftDays ? (
                                    <p className="text-xs text-destructive">
                                        Elige al menos un día de turno. Si no va a trabajar ningún día, márcalo como no disponible.
                                    </p>
                                ) : null}
                            </>
                        )}
                    </section>

                    {error ? <p className="text-sm text-destructive">{error}</p> : null}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
                    <Button type="button" onClick={() => void handleSave()} disabled={!canSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
