import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, MapPin, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type BreAgendaConfigV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { OPERATIONAL_INFO_SEALS, WEEKDAY_LABELS, emptyAgendaConfig, inferIanaTimezoneFromContext, validateAgendaConfig } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError, CAPACITY_OPTIONS, MEETING_DURATION_OPTIONS, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const AgendaStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const isAppointments = project.operationalObjective?.objective === "appointments";
    const inferredTimezone = useMemo(
        () => inferIanaTimezoneFromContext(project.contextFields),
        [project.contextFields],
    );
    const [agenda, setAgenda] = useState<BreAgendaConfigV1>(() => ({
        ...emptyAgendaConfig(),
        timezone: inferredTimezone,
        ...(project.agendaConfig || {}),
    }));
    const [errors, setErrors] = useState<string[]>([]);
    useEffect(() => {
        if (!project.agendaConfig && !isAppointments) {
            setAgenda((current) => ({ ...current, timezone: inferredTimezone }));
        }
    }, [inferredTimezone, isAppointments, project.agendaConfig]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveAgendaConfig({
            projectId: project.id,
            agenda: isAppointments
                ? {
                    ...agenda,
                    timezone: agenda.timezone || inferredTimezone,
                    durationMinutes: 0,
                    weeklyHours: emptyAgendaConfig().weeklyHours,
                }
                : { ...agenda, timezone: agenda.timezone.trim() },
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Agenda guardada");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateHour = (index: number, patch: Partial<BreAgendaConfigV1["weeklyHours"][number]>) => setAgenda((current) => ({ ...current, weeklyHours: current.weeklyHours.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) }));
    const submit = () => {
        const agendaToValidate = isAppointments
            ? { ...agenda, timezone: agenda.timezone || inferredTimezone, durationMinutes: 0, weeklyHours: emptyAgendaConfig().weeklyHours }
            : { ...agenda, timezone: agenda.timezone.trim() };
        const nextErrors = validateAgendaConfig(
            agendaToValidate,
            project.operationalObjective?.objective,
        );
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Agenda común</h2><p className="mt-1 text-muted-foreground">{isAppointments ? "Define reglas comunes de agendamiento. Los horarios de atención ya se configuran por sede." : "Define horarios, intervalos, duración, cupos y disponibilidad para reuniones."}</p></div>
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <div className="flex items-start justify-between">
                        <div>
                            <CardTitle>Reglas generales</CardTitle>
                            <CardDescription>Estos valores determinan cómo se calcula la disponibilidad y se evitan los conflictos de horario.</CardDescription>
                        </div>
                        <InfoSeal info={OPERATIONAL_INFO_SEALS.agenda} />
                    </div>
                </CardHeader>
                <CardContent className={`grid gap-3 ${isAppointments ? "md:grid-cols-2" : "md:grid-cols-4"}`}>
                    {!isAppointments && (
                        <div className="space-y-2">
                            <Label>Zona horaria del negocio</Label>
                            <Input
                                value={agenda.timezone}
                                onChange={(event) => setAgenda((current) => ({ ...current, timezone: event.target.value }))}
                                placeholder="America/Guayaquil"
                            />
                            <p className="text-xs text-muted-foreground">
                                Se usa para agendar reuniones. Debe estar en formato IANA, por ejemplo America/Guayaquil o Europe/Madrid.
                            </p>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label>Intervalo</Label>
                        <Select value={String(agenda.startIntervalMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, startIntervalMinutes: Number(value) as 15 | 30 | 60 }))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="15">15 minutos</SelectItem>
                                <SelectItem value="30">30 minutos</SelectItem>
                                <SelectItem value="60">60 minutos</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {!isAppointments && (
                        <div className="space-y-2">
                            <Label>Duración</Label>
                            <Select value={String(agenda.durationMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, durationMinutes: Number(value) }))}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {MEETING_DURATION_OPTIONS.map((minutes) => (
                                        <SelectItem key={minutes} value={String(minutes)}>
                                            {minutes === 120 ? "2 horas" : `${minutes} minutos`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label>Cupos</Label>
                        <Select value={isAppointments && agenda.capacityPerSlot === 0 ? "unlimited" : String(agenda.capacityPerSlot)} onValueChange={(value) => setAgenda((current) => ({ ...current, capacityPerSlot: value === "unlimited" ? 0 : Number(value) }))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {isAppointments && <SelectItem value="unlimited">Ilimitado</SelectItem>}
                                {CAPACITY_OPTIONS.map((capacity) => (
                                    <SelectItem key={capacity} value={String(capacity)}>
                                        {capacity} {capacity === 1 ? "cupo" : "cupos"}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>
            {isAppointments ? (
                <Alert><MapPin className="h-4 w-4" /><AlertTitle>Horarios configurados por sede</AlertTitle><AlertDescription>Como elegiste citas, cada sede tiene su propio horario y zona horaria. Aquí solo se configuran intervalo, cupos y notas comunes.</AlertDescription></Alert>
            ) : (
                <Card className="shadow-card animate-fade-in"><CardHeader><CardTitle>Horarios semanales para reuniones</CardTitle><CardDescription>Estos horarios aplican a la disponibilidad del calendario de reuniones.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{agenda.weeklyHours.map((item, index) => <div key={item.day} className={`grid items-center gap-2 rounded-lg border p-3 transition-colors duration-200 grid-cols-[110px_1fr_1fr] ${item.enabled ? "border-primary/20 bg-primary/5" : ""}`}><label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={item.enabled} onCheckedChange={(checked) => updateHour(index, { enabled: Boolean(checked) })} />{WEEKDAY_LABELS[item.day]}</label><Input type="time" disabled={!item.enabled} value={item.startTime} onChange={(event) => updateHour(index, { startTime: event.target.value })} /><Input type="time" disabled={!item.enabled} value={item.endTime} onChange={(event) => updateHour(index, { endTime: event.target.value })} /></div>)}</CardContent></Card>
            )}
            <Textarea value={agenda.notes || ""} onChange={(event) => setAgenda((current) => ({ ...current, notes: event.target.value }))} placeholder="Notas opcionales: días especiales, restricciones comerciales o reglas internas." />
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa la agenda</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar agenda</Button></div>
        </div>
    );
};
