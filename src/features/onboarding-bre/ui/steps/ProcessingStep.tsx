import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CheckCircle2, ChevronRight, Clock3, Facebook, Instagram, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, POLISHED_CARD_CLASS, type IconBadgeVariant, IconBadge, staggerDelay, sourceTypeLabel, toSpanishError } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { StepFrame } from "@/features/onboarding-bre/ui/shared/StepFrame";

export const FriendlyProgressCard = ({
    state,
    title,
    description,
    action,
}: {
    state: "working" | "attention" | "done";
    title: string;
    description: string;
    action?: ReactNode;
}) => {
    const Icon = state === "working" ? Loader2 : state === "attention" ? AlertCircle : CheckCircle2;
    const iconClass = state === "working" ? "animate-spin" : "";
    const badgeVariant: IconBadgeVariant = state === "working" ? "primary" : state === "attention" ? "destructive" : "success";
    return (
        <Card className={`shadow-card animate-fade-in ${state === "working" ? "animate-pulse-glow" : ""}`}>
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
                <IconBadge key={state} icon={Icon} variant={badgeVariant} className="h-16 w-16 animate-scale-in rounded-full" iconClassName={`h-8 w-8 ${iconClass}`} />
                <div>
                    <p className="text-lg font-semibold">{title}</p>
                    <p className="mt-1 text-muted-foreground">{description}</p>
                </div>
                {action}
            </CardContent>
        </Card>
    );
};

export const formatDurationMs = (durationMs: number) => {
    const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
};

// Cuenta desde que se encoló (createdAt), no desde que el worker de Cloud Run
// efectivamente arrancó (startedAt) — ese arranque en frío puede tardar
// varios minutos, y durante esa ventana "tiempo transcurrido" debe seguir
// avanzando igual (incidente 2026-09-16: se quedaba mudo/"en cola" esos
// minutos porque usaba startedAt, que sigue null hasta que el contenedor
// arranca de verdad).
export const formatElapsedFrom = (anchor?: string | null) => {
    if (!anchor) return "0s";
    const elapsedMs = Date.now() - new Date(anchor).getTime();
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return "0s";
    return formatDurationMs(elapsedMs);
};

// Estimados calibrados con corridas reales (2026-09-16, Test 4/Prodeseg,
// dos mediciones live vía Cloud Run + bre.scrape_runs): arranque en frío del
// contenedor 2m48s y 4m13s; sitio web ~59s; redes sociales en PARALELO
// (Instagram y Facebook arrancaron con 0.3s de diferencia y terminaron con
// 0.06s de diferencia) ~49s cada una — el tiempo de redes NO se suma entre
// sí porque corren a la vez, solo se suma una vez al de sitio web.
export const analysisPhaseLabel = (run: OnboardingBreProjectV1["latestRun"]) => {
    if (!run) return "Preparando cola de análisis.";
    if (run.finishedAt) return "Análisis terminado.";
    if (!run.startedAt) return "Arrancando el contenedor de análisis en la nube (normalmente tarda 2 a 4 minutos en arrancar — esto es lo más lento del proceso).";
    if (run.sourcesCompleted <= 0) return "Revisando tu sitio web (normalmente ~1 minuto).";
    if (run.sourcesCompleted < run.sourcesTotal) return "Revisando tus redes sociales, todas en paralelo a la vez (normalmente ~1 minuto más).";
    return "Guardando los resultados.";
};

export const analysisTimingLabel = (run: OnboardingBreProjectV1["latestRun"]) => {
    if (!run) return "Preparando cola de análisis.";
    const elapsedAnchor = run.createdAt || run.startedAt;
    if (run.finishedAt) return `Terminado en ${formatElapsedFrom(elapsedAnchor)}.`;
    const progress = run.sourcesTotal > 0 ? `${run.sourcesCompleted} de ${run.sourcesTotal} fuentes listas.` : "";
    return `Tiempo transcurrido: ${formatElapsedFrom(elapsedAnchor)}. ${analysisPhaseLabel(run)} ${progress}`;
};

export const ProcessingStep = ({
    project,
    onBack,
    onContinue,
}: {
    project: OnboardingBreProjectV1;
    onBack: () => void;
    onContinue: () => void;
}) => {
    const queryClient = useQueryClient();
    const [, setClockTick] = useState(0);
    const retryMutation = useMutation({
        mutationFn: (sourceId: string) => onboardingBreApiClient.retrySource(project.id, sourceId, crypto.randomUUID()),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(project.id) }),
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const run = project.latestRun;
    const website = project.sources.find((source) => source.type === "website");
    const websiteComplete = website?.status === "completed";
    const processing = project.status === "scraping";
    const progressBySource = new Map((run?.sourceProgress || []).map((source) => [source.sourceId, source]));
    const displaySources = project.sources.map((source) => ({
        ...source,
        sourceId: source.id,
        sourceType: source.type,
        ...(source.id ? progressBySource.get(source.id) : {}),
    }));
    const unresolvedProvidedSources = project.sources.filter((source) =>
        source.origin === "user"
        && ["failed", "platform_blocked"].includes(source.status)
        && !source.retryLimitReached
    );
    const canContinueToContext = !processing
        && websiteComplete
        && unresolvedProvidedSources.length === 0
        && project.contextFields.length > 0;
    const isPreparing = processing || (websiteComplete && project.contextFields.length === 0);
    const needsAttention = !isPreparing && (!websiteComplete || unresolvedProvidedSources.length > 0);
    const friendlyState: "working" | "attention" | "done" = isPreparing ? "working" : needsAttention ? "attention" : "done";
    const friendlyTitle = isPreparing ? "Estamos preparando tu negocio" : needsAttention ? "Necesitamos tu ayuda con una fuente" : "Todo listo para continuar";
    const friendlyDescription = isPreparing
        ? "Estamos leyendo tu sitio web y tus redes para preparar tu asistente. Esto puede tardar unos minutos."
        : needsAttention
            ? "Revisa las fuentes marcadas abajo e inténtalo de nuevo."
            : "Ya revisamos tu información pública. Continúa para revisar los datos de tu negocio.";
    useEffect(() => {
        if (!processing) return undefined;
        const interval = window.setInterval(() => setClockTick((current) => current + 1), 1000);
        return () => window.clearInterval(interval);
    }, [processing]);
    return (
        <StepFrame>
        <div className="space-y-6">
            <FriendlyProgressCard state={friendlyState} title={friendlyTitle} description={friendlyDescription} />
            <Alert>
                <Clock3 className="h-4 w-4" />
                <AlertTitle>Tiempo de análisis</AlertTitle>
                <AlertDescription>{analysisTimingLabel(run)}</AlertDescription>
            </Alert>
            <div className="space-y-3">
                {displaySources.map((source: any, index: number) => {
                    const sourceDone = source.status === "completed" || source.status === "partial" || source.retryLimitReached;
                    const sourceNeedsAttention = ["failed", "platform_blocked"].includes(source.status) && !source.retryLimitReached;
                    return (
                        <Card key={source.sourceId || source.id} className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(index)}>
                            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-center gap-2">
                                    {sourceNeedsAttention ? <AlertCircle className="h-4 w-4 flex-shrink-0 text-destructive" /> : sourceDone ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-success" /> : <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-muted-foreground" />}
                                    <p className="truncate font-medium">{sourceTypeLabel(source.sourceType || source.type)}</p>
                                </div>
                                {["failed", "platform_blocked", "partial"].includes(source.status) && source.sourceId && !source.retryLimitReached && (
                                    <Button variant="outline" size="sm" disabled={retryMutation.isPending || project.status === "scraping"} onClick={() => retryMutation.mutate(source.sourceId)}><RefreshCw className="mr-2 h-4 w-4" />Reintentar</Button>
                                )}
                            </CardContent>
                        </Card>
                    );
                })}
            </div>
            {website && ["failed", "platform_blocked", "partial"].includes(website.status) && (
                <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>El sitio web es obligatorio</AlertTitle><AlertDescription>Corrige la fuente o reintenta. El sitio oficial debe producir contenido público utilizable.</AlertDescription></Alert>
            )}
            {websiteComplete && unresolvedProvidedSources.length > 0 && (
                <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Hay fuentes proporcionadas sin evidencia</AlertTitle><AlertDescription>Reintenta estas fuentes o vuelve a Fuentes para retirarlas.</AlertDescription></Alert>
            )}
            {project.status !== "scraping" && (
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
                    <Button variant="outline" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Revisar mi web y redes</Button>
                    {canContinueToContext && <Button onClick={onContinue}>Revisar lo que encontramos <ChevronRight className="ml-2 h-4 w-4" /></Button>}
                </div>
            )}
        </div>
        </StepFrame>
    );
};
