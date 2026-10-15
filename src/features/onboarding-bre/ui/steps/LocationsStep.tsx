import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, MapPin, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type BreLocationV1, type BreWeeklyHourV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { WEEKDAY_LABELS, buildSuggestedLocationsFromContext, emptyAgendaConfig, emptyLocation, formatWeeklyHours, hydrateLocationForEditor, validateLocations } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, POLISHED_CARD_CLASS, IconBadge, staggerDelay, LoadingOverlay, toSpanishError, singularLocationLabel } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";

export const summarizeSchedule = (weeklyHours?: BreWeeklyHourV1[] | null) => {
    const enabled = (weeklyHours || []).filter((item) => item.enabled);
    if (!enabled.length) return "Sin horario configurado";
    const [first, ...rest] = enabled;
    const firstLabel = `${WEEKDAY_LABELS[first.day]} ${first.startTime}-${first.endTime}`;
    return rest.length ? `${firstLabel} y ${rest.length} día(s) más` : firstLabel;
};

export const LocationsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const locationTerm = "sedes";
    const locationCardLabel = singularLocationLabel(locationTerm);
    const suggestedLocations = project.locations.length
        ? project.locations.map(hydrateLocationForEditor)
        : buildSuggestedLocationsFromContext(project.contextFields).map(hydrateLocationForEditor);
    const draft = useStepDraft<BreLocationV1[]>(project.id, "locations", suggestedLocations.length ? suggestedLocations : [emptyLocation()]);
    const locations = draft.value;
    const setLocations = draft.setValue;
    const [openLocation, setOpenLocation] = useState<string>("0");
    const [errors, setErrors] = useState<string[]>([]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveLocations({
            projectId: project.id,
            locationTerm,
            locations: locations.map((location) => ({
                ...location,
                status: "confirmed",
                hours: formatWeeklyHours(location.weeklyHours || [], location.scheduleNotes),
            })),
        }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Sedes guardadas");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateLocation = (index: number, patch: Partial<BreLocationV1>) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
    const submit = () => {
        const nextErrors = validateLocations(locations);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    const updateLocationHour = (locationIndex: number, hourIndex: number, patch: Partial<NonNullable<BreLocationV1["weeklyHours"]>[number]>) => setLocations((current) => current.map((location, itemIndex) => {
        if (itemIndex !== locationIndex) return location;
        const weeklyHours = location.weeklyHours || emptyAgendaConfig().weeklyHours.map((item) => ({ ...item }));
        return {
            ...location,
            weeklyHours: weeklyHours.map((hour, currentHourIndex) => currentHourIndex === hourIndex ? { ...hour, ...patch } : hour),
        };
    }));
    // Copies the first open day's hours to every other open day of the same
    // location — the most common case, without typing them seven times.
    const copyFirstDayHours = (locationIndex: number) => setLocations((current) => current.map((location, itemIndex) => {
        if (itemIndex !== locationIndex) return location;
        const hours = location.weeklyHours || [];
        const first = hours.find((hour) => hour.enabled);
        if (!first) return location;
        return { ...location, weeklyHours: hours.map((hour) => hour.enabled ? { ...hour, startTime: first.startTime, endTime: first.endTime } : hour) };
    }));
    return (
        <StepFrame draft={draftStateOf(draft)} wide>
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay label="Guardando sedes..." />}
            <p className="text-sm text-muted-foreground">Abre una sede a la vez y confirma su nombre, dirección y horario. Al guardar, tu asistente aprende a reconocer cada sede por nombre, ciudad y las frases que usan tus clientes.</p>
            {!project.locations.length && suggestedLocations.length > 0 && (
                <Alert>
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Ubicaciones precargadas desde contexto y Google Maps</AlertTitle>
                    <AlertDescription>Ya te dejamos {suggestedLocations.length} {suggestedLocations.length === 1 ? "ubicación sugerida" : "ubicaciones sugeridas"}. Primero usamos lo que encontramos en tu sitio web y redes; si faltaba nombre, dirección, horario o link, lo completamos con Google Maps cuando había información disponible. Puedes editar, quitar o agregar antes de guardar.</AlertDescription>
                </Alert>
            )}
            <Accordion type="single" collapsible value={openLocation} onValueChange={setOpenLocation} className="space-y-3">
                {locations.map((location, index) => (
                    <AccordionItem key={index} value={String(index)} className={`${POLISHED_CARD_CLASS} overflow-hidden`} style={staggerDelay(index)}>
                        <div className="flex items-center gap-2 pl-4 pr-4">
                            <AccordionTrigger className="flex-1 gap-3 py-4 text-left hover:no-underline">
                                <div className="flex min-w-0 items-center gap-3">
                                    <IconBadge icon={MapPin} variant="primary" />
                                    <div className="min-w-0">
                                        <p className="font-semibold">{location.name || `${locationCardLabel} ${index + 1}`}</p>
                                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{location.address || "Sin dirección todavía"} · {summarizeSchedule(location.weeklyHours)}</p>
                                    </div>
                                </div>
                            </AccordionTrigger>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={locations.length === 1}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setLocations((current) => current.filter((_, itemIndex) => itemIndex !== index));
                                }}
                            >
                                Quitar
                            </Button>
                        </div>
                        <AccordionContent className="px-4">
                            <div className="grid gap-3 md:grid-cols-2">
                                <div className="space-y-2"><Label>Nombre</Label><Input value={location.name} onChange={(event) => updateLocation(index, { name: event.target.value })} placeholder="Ej. Sede Norte" /></div>
                                <div className="space-y-2"><Label>Google Maps opcional</Label><Input value={location.googleMapsUrl || ""} onChange={(event) => updateLocation(index, { googleMapsUrl: event.target.value })} placeholder="https://maps.app.goo.gl/..." /></div>
                                <div className="space-y-2 md:col-span-2"><Label>Ubicación</Label><Textarea value={location.address} onChange={(event) => updateLocation(index, { address: event.target.value })} placeholder="Dirección completa, ciudad y referencia" /></div>
                                <div className="space-y-3 md:col-span-2">
                                    <div>
                                        <Label>Horario de esta sede</Label>
                                        <p className="mt-1 text-xs text-muted-foreground">Activa los días que atiende esta sede y define su hora de inicio y fin.</p>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {(location.weeklyHours || []).map((item, hourIndex) => (
                                            <div key={item.day} className={`grid items-center gap-2 rounded-lg border p-3 transition-colors duration-200 grid-cols-[110px_1fr_1fr] ${item.enabled ? "border-primary/20 bg-primary/5" : ""}`}>
                                                <label className="flex items-center gap-2 text-sm font-medium">
                                                    <Checkbox checked={item.enabled} onCheckedChange={(checked) => updateLocationHour(index, hourIndex, { enabled: Boolean(checked) })} />
                                                    {WEEKDAY_LABELS[item.day]}
                                                </label>
                                                <Input type="time" disabled={!item.enabled} value={item.startTime} onChange={(event) => updateLocationHour(index, hourIndex, { startTime: event.target.value })} />
                                                <Input type="time" disabled={!item.enabled} value={item.endTime} onChange={(event) => updateLocationHour(index, hourIndex, { endTime: event.target.value })} />
                                            </div>
                                        ))}
                                    </div>
                                    {(location.weeklyHours || []).filter((hour) => hour.enabled).length > 1 && (
                                        <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => copyFirstDayHours(index)}>
                                            Usar el horario del primer día en todos los días marcados
                                        </Button>
                                    )}
                                    <Textarea aria-label="Notas del horario de esta sede" value={location.scheduleNotes || ""} onChange={(event) => updateLocation(index, { scheduleNotes: event.target.value })} placeholder="Notas opcionales por sede: feriados, almuerzo, atención solo con cita previa, etc." />
                                </div>
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                ))}
            </Accordion>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa las sedes</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-between"><Button variant="outline" onClick={() => setLocations((current) => { setOpenLocation(String(current.length)); return [...current, emptyLocation()]; })}><Plus className="mr-2 h-4 w-4" />Agregar sede</Button><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar mis sedes</Button></div>
        </div>
        </StepFrame>
    );
};
