import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, MapPin, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type BreAgendaConfigV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { OPERATIONAL_INFO_SEALS, WEEKDAY_LABELS, emptyAgendaConfig, inferIanaTimezoneFromContext, validateAgendaConfig } from "@/features/onboarding-bre/model/onboardingBreModel";
import { slotStartTimes } from "@/features/onboarding-bre/model/agendaPreview";
import { projectKey, LoadingOverlay, toSpanishError, CAPACITY_OPTIONS, MEETING_DURATION_OPTIONS, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { AgendaDayPreview } from "@/shared/ui/onboarding/examples/AgendaDayPreview";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";

const MEETING_SUB_STEPS = ["horario", "reglas"] as const;

const capacityText = (capacity: number, isAppointments: boolean) =>
    isAppointments && capacity === 0
        ? "Sin límite de clientes a la misma hora."
        : `Hasta ${capacity} ${capacity === 1 ? "cliente" : "clientes"} a la misma hora.`;

export const AgendaStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const isAppointments = project.operationalObjective?.objective === "appointments";
    const inferredTimezone = useMemo(() => inferIanaTimezoneFromContext(project.contextFields), [project.contextFields]);
    const draft = useStepDraft<BreAgendaConfigV1>(project.id, "agenda", {
        ...emptyAgendaConfig(),
        timezone: inferredTimezone,
        ...(project.agendaConfig || {}),
    });
    const agenda = draft.value;
    const setAgenda = draft.setValue;
    const sub = useSubStep(MEETING_SUB_STEPS);
    const [errors, setErrors] = useState<string[]>([]);
    useEffect(() => {
        if (!project.agendaConfig && !isAppointments && !agenda.timezone) {
            setAgenda((current) => ({ ...current, timezone: inferredTimezone }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inferredTimezone, isAppointments, project.agendaConfig]);

    // Same normalization as before the redesign: appointments take their hours
    // from each location, so duration and weekly hours are not theirs to save.
    const agendaToSave = (): BreAgendaConfigV1 => isAppointments
        ? { ...agenda, timezone: agenda.timezone || inferredTimezone, durationMinutes: 0, weeklyHours: emptyAgendaConfig().weeklyHours }
        : { ...agenda, timezone: agenda.timezone.trim() };

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveAgendaConfig({ projectId: project.id, agenda: agendaToSave() }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Reglas de tiempo guardadas");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateHour = (index: number, patch: Partial<BreAgendaConfigV1["weeklyHours"][number]>) => setAgenda((current) => ({ ...current, weeklyHours: current.weeklyHours.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) }));
    const submit = () => {
        const nextErrors = validateAgendaConfig(agendaToSave(), project.operationalObjective?.objective);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };

    // Preview: appointments show a fictitious morning at one location (their
    // real hours live in Sedes); meetings show their first open weekday.
    const firstOpenDay = agenda.weeklyHours.find((item) => item.enabled);
    const preview = isAppointments
        ? { dayLabel: "una sede de ejemplo", hoursLabel: "09:00 a 12:00", slots: slotStartTimes("09:00", "12:00", agenda.startIntervalMinutes) }
        : firstOpenDay
            ? { dayLabel: WEEKDAY_LABELS[firstOpenDay.day], hoursLabel: `${firstOpenDay.startTime} a ${firstOpenDay.endTime}`, slots: slotStartTimes(firstOpenDay.startTime, firstOpenDay.endTime, agenda.startIntervalMinutes, agenda.durationMinutes) }
            : null;

    const intervalField = (
        <div className="space-y-2">
            <Label htmlFor="agenda-interval">Cada cuánto empieza una {isAppointments ? "cita" : "reunión"}</Label>
            <Select value={String(agenda.startIntervalMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, startIntervalMinutes: Number(value) as 15 | 30 | 60 }))}>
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
            <Select value={isAppointments && agenda.capacityPerSlot === 0 ? "unlimited" : String(agenda.capacityPerSlot)} onValueChange={(value) => setAgenda((current) => ({ ...current, capacityPerSlot: value === "unlimited" ? 0 : Number(value) }))}>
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
            <Textarea id="agenda-notes" value={agenda.notes || ""} onChange={(event) => setAgenda((current) => ({ ...current, notes: event.target.value }))} placeholder="Días especiales, feriados o reglas internas. Ej.: no agendamos el 24 de diciembre." />
        </div>
    );

    return (
        <StepFrame
            draft={draftStateOf(draft)}
            copy={isAppointments ? undefined : {
                title: "¿Cuándo puedes tener reuniones?",
                purpose: "Elige tus días y horas, cuánto dura cada reunión y cada cuánto puede empezar una, para que tu asistente solo ofrezca horas en las que de verdad puedes atender.",
                example: "Lunes a viernes de 9:00 a 17:00, reuniones de 30 minutos que empiezan cada 30 minutos, zona horaria America/Guayaquil.",
            }}
        >
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay />}
                {!isAppointments && (
                    <SubStepNav
                        current={sub.current}
                        onSelect={(key) => sub.go(key as (typeof MEETING_SUB_STEPS)[number])}
                        items={[
                            { key: "horario", label: "Días y horas", done: agenda.weeklyHours.some((item) => item.enabled) },
                            { key: "reglas", label: "Duración y zona horaria", done: Boolean(agenda.timezone && agenda.durationMinutes) },
                        ]}
                    />
                )}

                {isAppointments ? (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-4 pt-6">
                            <div className="flex justify-end"><InfoSeal info={OPERATIONAL_INFO_SEALS.agenda} /></div>
                            <div className="grid gap-4 md:grid-cols-2">{intervalField}{capacityField}</div>
                            {notesField}
                        </CardContent>
                    </Card>
                ) : sub.current === "horario" ? (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-3 pt-6">
                            <p className="text-sm font-semibold text-[#071D4F]">Marca los días que atiendes y su horario</p>
                            {/* One day per row: this step is narrow, and two columns left each
                                row too tight for two time inputs with AM/PM (they overflowed). */}
                            <div className="grid gap-3">
                                {agenda.weeklyHours.map((item, index) => (
                                    <div key={item.day} className={`grid grid-cols-[110px_1fr_1fr] items-center gap-2 rounded-lg border p-3 ${item.enabled ? "border-primary/20 bg-primary/5" : ""}`}>
                                        <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={item.enabled} onCheckedChange={(checked) => updateHour(index, { enabled: Boolean(checked) })} />{WEEKDAY_LABELS[item.day]}</label>
                                        <Input type="time" aria-label={`${WEEKDAY_LABELS[item.day]}: abre`} disabled={!item.enabled} value={item.startTime} onChange={(event) => updateHour(index, { startTime: event.target.value })} />
                                        <Input type="time" aria-label={`${WEEKDAY_LABELS[item.day]}: cierra`} disabled={!item.enabled} value={item.endTime} onChange={(event) => updateHour(index, { endTime: event.target.value })} />
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                ) : (
                    <Card className="shadow-card animate-fade-in">
                        <CardContent className="space-y-4 pt-6">
                            <div className="flex justify-end"><InfoSeal info={OPERATIONAL_INFO_SEALS.agenda} /></div>
                            <div className="grid gap-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="agenda-duration">Cuánto dura cada reunión</Label>
                                    <Select value={String(agenda.durationMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, durationMinutes: Number(value) }))}>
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
                                    <Input id="agenda-timezone" value={agenda.timezone} onChange={(event) => setAgenda((current) => ({ ...current, timezone: event.target.value }))} placeholder="America/Guayaquil" data-help-id="agenda.timezone" />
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
                    {!isAppointments && sub.current === "reglas" ? (
                        <Button type="button" variant="outline" onClick={() => sub.go("horario")} className="min-h-11"><ChevronLeft className="mr-1 h-4 w-4" />Días y horas</Button>
                    ) : <span />}
                    {!isAppointments && sub.current === "horario" ? (
                        <Button type="button" onClick={() => sub.go("reglas")} className="min-h-11">Siguiente: duración y zona horaria <ChevronRight className="ml-1 h-4 w-4" /></Button>
                    ) : (
                        <Button size="lg" className="min-h-12" disabled={mutation.isPending} onClick={submit}>
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Guardar mis reglas de tiempo
                        </Button>
                    )}
                </div>
            </div>
        </StepFrame>
    );
};
