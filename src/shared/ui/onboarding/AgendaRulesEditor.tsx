import { AlertCircle, ChevronLeft, ChevronRight, Loader2, MapPin, Save } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { slotStartTimes } from "@/domain/bre/agendaPreview";
import type { WeeklyHour } from "@/domain/bre/qualifyingLocations";
import { AgendaDayPreview } from "@/shared/ui/onboarding/examples/AgendaDayPreview";
import { InfoSealPopover as InfoSeal, type InfoSealContent } from "@/shared/ui/onboarding/InfoSealPopover";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { WeeklyScheduleEditor } from "@/shared/ui/forms/WeeklyScheduleEditor";

/**
 * «Reglas de tiempo»: cada cuánto empieza una cita o reunión, cuántos clientes a la misma hora, y (reuniones) días,
 * horas, duración y zona horaria, con la vista previa de un día. Mismo componente en el onboarding y en Ajustes del
 * asistente (Bloque 6, 2026-12-21). Quien lo usa valida y guarda.
 */
export const AGENDA_SUB_STEPS = ["horario", "reglas"] as const;
export type AgendaSubStep = (typeof AGENDA_SUB_STEPS)[number];

export const AGENDA_CAPACITY_OPTIONS = [1, 2, 3, 4, 5, 10] as const;
export const AGENDA_MEETING_DURATION_OPTIONS = [15, 30, 60, 120] as const;
const CAPACITY_OPTIONS = AGENDA_CAPACITY_OPTIONS;
const MEETING_DURATION_OPTIONS = AGENDA_MEETING_DURATION_OPTIONS;

export type AgendaRulesValue = {
    timezone: string;
    startIntervalMinutes: number;
    durationMinutes: number;
    capacityPerSlot: number;
    weeklyHours: WeeklyHour[];
    notes?: string | null;
};

const capacityText = (capacity: number, isAppointments: boolean) =>
    isAppointments && capacity === 0
        ? "Sin límite de clientes a la misma hora."
        : `Hasta ${capacity} ${capacity === 1 ? "cliente" : "clientes"} a la misma hora.`;

export const AgendaRulesEditor = <T extends AgendaRulesValue>({ agenda, onChange, isAppointments, weekdayLabels, infoSeal, errors, sub, onSubChange, saving, onSubmit, saveLabel }: {
    agenda: T;
    onChange: (update: (current: T) => T) => void;
    isAppointments: boolean;
    weekdayLabels: Record<string, string>;
    infoSeal: InfoSealContent;
    errors: string[];
    sub: AgendaSubStep;
    onSubChange: (next: AgendaSubStep) => void;
    saving: boolean;
    onSubmit: () => void;
    saveLabel: string;
}) => {
    // Appointments take their hours from each location, so the preview shows a fictitious morning at one location;
    // meetings show their first open weekday.
    const firstOpenDay = agenda.weeklyHours.find((item) => item.enabled);
    const preview = isAppointments
        ? { dayLabel: "una sede de ejemplo", hoursLabel: "09:00 a 12:00", slots: slotStartTimes("09:00", "12:00", agenda.startIntervalMinutes) }
        : firstOpenDay
            ? { dayLabel: weekdayLabels[firstOpenDay.day], hoursLabel: `${firstOpenDay.startTime} a ${firstOpenDay.endTime}`, slots: slotStartTimes(firstOpenDay.startTime, firstOpenDay.endTime, agenda.startIntervalMinutes, agenda.durationMinutes) }
            : null;

    const intervalField = (
        <div className="space-y-2">
            <Label htmlFor="agenda-interval">Cada cuánto empieza una {isAppointments ? "cita" : "reunión"}</Label>
            <Select value={String(agenda.startIntervalMinutes)} onValueChange={(value) => onChange((current) => ({ ...current, startIntervalMinutes: Number(value) as 15 | 30 | 60 }))}>
                <SelectTrigger id="agenda-interval" data-help-id="agenda.interval"><SelectValue /></SelectTrigger>
                <SelectContent>
                    <SelectItem value="15">Cada 15 minutos</SelectItem>
                    <SelectItem value="30">Cada 30 minutos</SelectItem>
                    <SelectItem value="60">Cada hora</SelectItem>
                </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Ej.: cada 30 minutos ofrece 9:00, 9:30, 10:00…</p>
        </div>
    );
    const capacityField = (
        <div className="space-y-2">
            <Label htmlFor="agenda-capacity">Cuántos clientes a la misma hora</Label>
            <Select value={isAppointments && agenda.capacityPerSlot === 0 ? "unlimited" : String(agenda.capacityPerSlot)} onValueChange={(value) => onChange((current) => ({ ...current, capacityPerSlot: value === "unlimited" ? 0 : Number(value) }))}>
                <SelectTrigger id="agenda-capacity" data-help-id="agenda.capacity"><SelectValue /></SelectTrigger>
                <SelectContent>
                    {isAppointments && <SelectItem value="unlimited">Sin límite</SelectItem>}
                    {CAPACITY_OPTIONS.map((capacity) => (
                        <SelectItem key={capacity} value={String(capacity)}>{capacity} {capacity === 1 ? "cliente" : "clientes"}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Si atiendes una persona a la vez, elige 1.</p>
        </div>
    );
    const notesField = (
        <div className="space-y-2">
            <Label htmlFor="agenda-notes">Notas (opcional)</Label>
            <Textarea id="agenda-notes" value={agenda.notes || ""} onChange={(event) => onChange((current) => ({ ...current, notes: event.target.value }))} placeholder="Días especiales, feriados o reglas internas. Ej.: no agendamos el 24 de diciembre." />
        </div>
    );


    return (
            <div className="space-y-5">
                                {!isAppointments && (
                    <SubStepNav
                        current={sub}
                        onSelect={(key) => onSubChange(key as AgendaSubStep)}
                        items={[
                            { key: "horario", label: "Días y horas", done: agenda.weeklyHours.some((item) => item.enabled) },
                            { key: "reglas", label: "Duración y zona horaria", done: Boolean(agenda.timezone && agenda.durationMinutes) },
                        ]}
                    />
                )}

                {isAppointments ? (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-4 pt-6">
                            <div className="flex justify-end"><InfoSeal info={infoSeal} /></div>
                            <div className="grid gap-4 md:grid-cols-2">{intervalField}{capacityField}</div>
                            {notesField}
                        </CardContent>
                    </Card>
                ) : sub === "horario" ? (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="pt-6">
                            <WeeklyScheduleEditor
                                idPrefix="meeting-schedule"
                                value={agenda.weeklyHours}
                                onChange={(weeklyHours) => onChange((current) => ({ ...current, weeklyHours }))}
                            />
                        </CardContent>
                    </Card>
                ) : (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-4 pt-6">
                            <div className="flex justify-end"><InfoSeal info={infoSeal} /></div>
                            <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="agenda-duration">Cuánto dura cada reunión</Label>
                                    <Select value={String(agenda.durationMinutes)} onValueChange={(value) => onChange((current) => ({ ...current, durationMinutes: Number(value) }))}>
                                        <SelectTrigger id="agenda-duration"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            {MEETING_DURATION_OPTIONS.map((minutes) => (
                                                <SelectItem key={minutes} value={String(minutes)}>{minutes === 120 ? "2 horas" : `${minutes} minutos`}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                {intervalField}
                                {capacityField}
                                <div className="space-y-2">
                                    <Label htmlFor="agenda-timezone">Zona horaria de tu negocio</Label>
                                    <Input id="agenda-timezone" value={agenda.timezone} onChange={(event) => onChange((current) => ({ ...current, timezone: event.target.value }))} placeholder="America/Guayaquil" data-help-id="agenda.timezone" />
                                    <p className="text-xs text-muted-foreground">Formato como America/Guayaquil o Europe/Madrid. La sugerimos según tu país; revísala.</p>
                                </div>
                            </div>
                            {notesField}
                        </CardContent>
                    </Card>
                )}

                {isAppointments && (
                    <Alert><MapPin className="h-4 w-4" /><AlertTitle>Tus horarios van en cada sede</AlertTitle><AlertDescription>Como elegiste citas, cada sede tiene su propio horario. Aquí solo defines cada cuánto empieza una cita y cuántos clientes atiendes a la vez.</AlertDescription></Alert>
                )}

                {preview && (
                    <AgendaDayPreview dayLabel={preview.dayLabel} hoursLabel={preview.hoursLabel} slots={preview.slots} capacityLabel={capacityText(agenda.capacityPerSlot, isAppointments)} />
                )}

                {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa tus reglas de tiempo</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}

                <div className="flex flex-wrap items-center justify-between gap-3">
                    {!isAppointments && sub === "reglas" ? (
                        <Button type="button" variant="outline" onClick={() => onSubChange("horario")} className="min-h-11"><ChevronLeft className="mr-1 h-4 w-4" />Días y horas</Button>
                    ) : <span />}
                    {!isAppointments && sub === "horario" ? (
                        <Button type="button" onClick={() => onSubChange("reglas")} className="min-h-11">Siguiente: duración y zona horaria <ChevronRight className="ml-1 h-4 w-4" /></Button>
                    ) : (
                        <Button size="lg" className="min-h-12" disabled={saving} onClick={onSubmit}>
                            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            {saveLabel}
                        </Button>
                    )}
                </div>
            </div>
    );
};
