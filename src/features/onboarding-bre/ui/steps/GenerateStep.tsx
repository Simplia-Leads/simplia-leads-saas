import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bot, CalendarClock, ExternalLink, ListChecks, Loader2, ShieldCheck, Target } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, POLISHED_CARD_CLASS, IconBadge, staggerDelay, LoadingOverlay, toSpanishError, isEcuadorProject } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { dataProtectionRecommendationForProject } from "@/features/onboarding-bre/ui/shared/dataProtectionRecommendations";
import { ConnectStep } from "@/features/onboarding-bre/ui/steps/ConnectStep";

export const GenerateStep = ({ project, onReady }: { project: OnboardingBreProjectV1; onReady: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Bajo "Entrar como administrador" el admin ve exactamente lo que ve el
    // negocio (ver ConnectStep más abajo); fuera de eso conserva su atajo de
    // revisión técnica.
    const isTechnicalReviewer = role === "platform_admin" && !isAdminViewingAs;
    const queryClient = useQueryClient();
    const legalRecommendation = useMemo(() => dataProtectionRecommendationForProject(project), [project]);
    const showLegalTextCard = !isEcuadorProject(project);
    const [legalTextOverride, setLegalTextOverride] = useState(() => showLegalTextCard ? legalRecommendation?.legalText || "" : "");
    useEffect(() => {
        if (!showLegalTextCard) {
            setLegalTextOverride("");
            return;
        }
        setLegalTextOverride((current) => current.trim() ? current : legalRecommendation?.legalText || "");
    }, [showLegalTextCard, legalRecommendation?.key, legalRecommendation?.legalText]);
    const requiresManualLegalText = showLegalTextCard && legalTextOverride.trim().length < 20;
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.generateBotVersion(project.id, { legalTextOverride: showLegalTextCard ? legalTextOverride.trim() || undefined : undefined }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success("Versión candidata generada");
            onReady();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const alreadyReady = project.status === "ready_for_technical_review";
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay label="Generando tu asistente..." />}
            <div><h2 className="text-2xl font-bold">Generar tu asistente</h2><p className="mt-1 text-muted-foreground">Vamos a preparar tu asistente virtual con toda la información que configuraste.</p></div>
            <div className="grid gap-4 md:grid-cols-3">
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(0)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={Target} variant="primary" /><CardTitle className="text-lg">Objetivo</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.operationalObjective?.objective === "meetings" ? "Reuniones" : "Citas"}</p></CardContent></Card>
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(1)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={CalendarClock} variant="primary" /><CardTitle className="text-lg">Agenda</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.agendaConfig ? `${project.agendaConfig.startIntervalMinutes} min · ${project.agendaConfig.capacityPerSlot === 0 ? "cupos ilimitados" : `${project.agendaConfig.capacityPerSlot} cupo(s)`}${project.operationalObjective?.objective === "meetings" ? ` · ${project.agendaConfig.durationMinutes} min` : ""}` : "Pendiente"}</p></CardContent></Card>
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(2)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={ListChecks} variant="primary" /><CardTitle className="text-lg">Campos</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.leadCaptureFields.filter((field) => field.enabled).length} activos</p></CardContent></Card>
            </div>
            {showLegalTextCard && (
                <Card className="shadow-card animate-fade-in">
                    <CardHeader>
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <CardTitle>Texto de protección de datos personales</CardTitle>
                                <CardDescription>
                                    {legalRecommendation
                                        ? `Detectamos ${legalRecommendation.countryLabel}. Se prellenó una recomendación basada en ${legalRecommendation.lawName}; puede editarla antes de generar.`
                                        : "No encontramos una recomendación automática para el país detectado. Ingrese el aviso legal aplicable antes de generar."}
                                </CardDescription>
                            </div>
                            <ShieldCheck className="h-5 w-5 text-primary" />
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {legalRecommendation?.sourceUrl && (
                            <a className="inline-flex items-center gap-1 text-xs text-primary hover:underline" href={legalRecommendation.sourceUrl} target="_blank" rel="noreferrer">
                                Ver referencia normativa <ExternalLink className="h-3 w-3" />
                            </a>
                        )}
                        <Textarea
                            rows={5}
                            value={legalTextOverride}
                            onChange={(event) => setLegalTextOverride(event.target.value)}
                            placeholder="Ej. Al compartir sus datos, autoriza su tratamiento para contacto comercial, seguimiento y agendamiento conforme a la normativa aplicable de su país. Puede solicitar acceso, corrección o eliminación de sus datos por los canales oficiales del negocio."
                        />
                        <p className="text-xs text-muted-foreground">Este texto se insertará en el bloque de protección de datos y quedará auditado dentro de la versión candidata. Debe revisarse legalmente antes de publicar en producción.</p>
                    </CardContent>
                </Card>
            )}
            <Alert><Bot className="h-4 w-4" /><AlertTitle>Revisamos todo antes de activarlo</AlertTitle><AlertDescription>Tu asistente se prepara automáticamente. Nuestro equipo hace una última verificación técnica antes de activarlo con tus clientes.</AlertDescription></Alert>
            <div className="flex justify-end">{alreadyReady ? <Button size="lg" onClick={onReady}>{isTechnicalReviewer ? "Ver revisión técnica" : "Continuar"}</Button> : <Button size="lg" disabled={mutation.isPending || (requiresManualLegalText && legalTextOverride.trim().length < 20)} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bot className="mr-2 h-4 w-4" />}Generar mi asistente</Button>}</div>
        </div>
    );
};
