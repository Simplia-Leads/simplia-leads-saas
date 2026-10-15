import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Loader2, MapPin, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type BreOperationalObjective, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { OBJECTIVE_OPTIONS, OPERATIONAL_INFO_SEALS } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, SelectableOptionCard, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const ObjectiveStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: (objective: BreOperationalObjective) => void }) => {
    const queryClient = useQueryClient();
    const [objective, setObjective] = useState<BreOperationalObjective>(project.operationalObjective?.objective || "appointments");
    // "Objetivo" (y todo lo que sigue) sí necesita el contexto base cerrado de
    // verdad — a diferencia de Catálogo/Preguntas filtro, esto SÍ lee
    // context_fields para compilar el prompt. Mientras no esté listo, en vez
    // de dejar que el guardado falle con un error genérico del servidor,
    // explicamos la causa real y ofrecemos actualizar en vez de adivinar.
    const baseContextPending = !project.completionEvent;
    const pendingReason = !project.internalData
        ? "Aún falta guardar \"Datos internos\"."
        : project.dynamicQuestions.length > 0
            ? "Aún faltan respuestas en \"Confirmar información\"."
            : project.status === "scraping"
                ? "El análisis del sitio web/redes sigue trabajando en segundo plano."
                : "Terminando de cerrar el contexto base — esto suele tardar solo unos segundos.";
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveOperationalObjective({
            projectId: project.id,
            objective,
            calendarEmail: null,
            locationTerm: objective === "appointments" ? "sedes" : null,
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Objetivo operativo guardado");
            onSaved(objective);
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Objetivo operativo</h2><p className="mt-1 text-muted-foreground">Selecciona si el asistente debe agendar citas presenciales o reuniones comerciales.</p></div>
            {baseContextPending && (
                <Alert>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <AlertTitle>Todavía no puedes guardar el objetivo</AlertTitle>
                    <AlertDescription className="space-y-2">
                        <p>{pendingReason} Este paso sí necesita el contexto base completo (a diferencia de Catálogo y Preguntas filtro, que puedes llenar en cualquier momento).</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: projectKey(project.id) })}>
                            <RefreshCw className="mr-2 h-4 w-4" />Actualizar
                        </Button>
                    </AlertDescription>
                </Alert>
            )}
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Tipo de agendamiento</CardTitle><CardDescription>Esta elección determina las siguientes preguntas del onboarding: agenda, sedes y datos que pedirá el asistente.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.objective} /></div></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">{OBJECTIVE_OPTIONS.map((option) => <SelectableOptionCard key={option.value} selected={objective === option.value} icon={option.value === "meetings" ? CalendarDays : MapPin} label={option.label} description={option.description} onClick={() => setObjective(option.value)} />)}</CardContent></Card>
            {objective === "meetings" && (
                <Alert><CalendarDays className="h-4 w-4" /><AlertTitle>Reuniones con Google Meet</AlertTitle><AlertDescription>Esta rama tiene un costo único adicional de USD 300. La cuenta de Google (Calendar + Gmail) se conecta más adelante, en el paso "Activación".</AlertDescription></Alert>
            )}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending || baseContextPending} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar objetivo</Button></div>
        </div>
    );
};
