import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ONBOARDING_PATH } from "@/app/routes";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { areProvidedSourcesReady } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, STATUS_LABELS } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { ReviewStep } from "@/features/onboarding-bre/ui/admin/aiBrainReview";
import { AppShell } from "@/features/onboarding-bre/ui/AppShell";
import { ProjectList } from "@/features/onboarding-bre/ui/ProjectList";
import { type WizardStage, STAGES, WizardProgress } from "@/features/onboarding-bre/ui/wizardStages";
import { BeforeStartStep } from "@/features/onboarding-bre/ui/steps/BeforeStartStep";
import { SourcesStep } from "@/features/onboarding-bre/ui/steps/SourcesStep";
import { ProcessingStep } from "@/features/onboarding-bre/ui/steps/ProcessingStep";
import { GapsStep } from "@/features/onboarding-bre/ui/steps/GapsStep";
import { InternalStep } from "@/features/onboarding-bre/ui/steps/InternalStep";
import { CatalogStep } from "@/features/onboarding-bre/ui/steps/CatalogStep";
import { QualifyingStep } from "@/features/onboarding-bre/ui/steps/QualifyingStep";
import { ObjectiveStep } from "@/features/onboarding-bre/ui/steps/ObjectiveStep";
import { LocationsStep } from "@/features/onboarding-bre/ui/steps/LocationsStep";
import { AgendaStep } from "@/features/onboarding-bre/ui/steps/AgendaStep";
import { LeadFieldsStep } from "@/features/onboarding-bre/ui/steps/LeadFieldsStep";
import { StyleStep } from "@/features/onboarding-bre/ui/steps/StyleStep";
import { GenerateStep } from "@/features/onboarding-bre/ui/steps/GenerateStep";
import { ConnectStep } from "@/features/onboarding-bre/ui/steps/ConnectStep";
import { BackgroundAnalysisBanner } from "@/features/onboarding-bre/ui/BackgroundAnalysisBanner";
import { SingleProjectRedirect, OnboardingBreRoute } from "@/features/onboarding-bre/ui/OnboardingBreRoute";

export const ProjectWizard = ({ projectId }: { projectId: string }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Ver GenerateStep/ConnectStep: bajo "Entrar como administrador" el admin
    // recorre el wizard igual que el negocio (sin la pestaña de revisión
    // técnica ni el enrutamiento a "review"), no solo el módulo de conexión.
    const isPlatformAdmin = role === "platform_admin" && !isAdminViewingAs;
    const visibleStages = useMemo(() => isPlatformAdmin ? STAGES : STAGES.filter((item) => item.key !== "review"), [isPlatformAdmin]);
    const [stage, setStage] = useState<WizardStage>("before_start");
    const [stageHydrated, setStageHydrated] = useState(false);
    const queryClient = useQueryClient();
    const projectQuery = useQuery({
        queryKey: projectKey(projectId),
        queryFn: () => onboardingBreApiClient.getProject(projectId),
        refetchInterval: (query) => query.state.data?.status === "scraping" ? 2500 : false,
    });
    const project = projectQuery.data;
    const sourcesReady = project ? areProvidedSourcesReady(project.sources) : false;
    useEffect(() => {
        setStageHydrated(false);
    }, [projectId]);
    useEffect(() => {
        if (!project) return;
        if (!stageHydrated) {
            if (project.sources.length === 0 && project.currentStep === "sources") setStage("before_start");
            else if (project.status === "ready_for_technical_review") setStage(isPlatformAdmin ? "review" : "connect");
            else if (project.status === "generating_bot" || project.currentStep === "generate") setStage("generate");
            else if (project.currentStep === "style") setStage("style");
            else if (project.currentStep === "lead_fields") setStage("lead_fields");
            else if (project.currentStep === "agenda") setStage("agenda");
            else if (project.currentStep === "locations") setStage("locations");
            else if (project.currentStep === "objective") setStage("objective");
            else if (project.status === "base_context_complete") setStage("objective");
            // Catálogo/Preguntas filtro no dependen del scraping (no leen
            // context_fields) — si ya guardó Datos internos, al recargar la
            // página lo devolvemos ahí en vez de a "internal" de nuevo.
            else if (project.status === "scraping") setStage(project.internalData ? "catalog" : "internal");
            else if (project.currentStep === "internal") setStage("internal");
            else if (project.currentStep === "gaps") setStage("gaps");
            else if (["review_context", "collecting_answers"].includes(project.status) && project.contextFields.length > 0) setStage("gaps");
            setStageHydrated(true);
            return;
        }
        if (stage === "processing" && sourcesReady && project.contextFields.length > 0) setStage("gaps");
        else if (stage === "gaps" && project.currentStep === "internal" && project.dynamicQuestions.length === 0) setStage("internal");
    }, [project?.id, project?.status, project?.currentStep, project?.contextFields.length, project?.dynamicQuestions.length, sourcesReady, stage, stageHydrated]);

    // Intenta finalize_base_context en segundo plano en cuanto se cumplen sus
    // condiciones (contexto normalizado sin vacíos pendientes, scraping ya no
    // "scraping", Datos internos ya guardados), sin importar en qué paso esté
    // el usuario parado — antes esto SOLO se intentaba al enviar el formulario
    // de "Datos internos", así que si el usuario ya había avanzado a Catálogo
    // o Preguntas filtro (ahora posible, ver assertBaseCompleted removido de
    // esas dos acciones en onboarding-bre-api), el contexto base se quedaba
    // sin cerrar para siempre y "Objetivo" nunca se desbloqueaba.
    const finalizeBaseContextMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.finalizeBaseContext(projectId),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(projectId), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
        },
    });
    useEffect(() => {
        if (!project) return;
        if (project.completionEvent) return;
        if (project.status === "scraping") return;
        if (project.contextFields.length === 0) return;
        if (project.dynamicQuestions.length > 0) return;
        if (!project.internalData) return;
        if (finalizeBaseContextMutation.isPending) return;
        finalizeBaseContextMutation.mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [project?.id, project?.status, project?.contextFields.length, project?.dynamicQuestions.length, project?.internalData, project?.completionEvent]);

    if (projectQuery.isLoading) return <AppShell><div className="flex items-center justify-center gap-2 py-24 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando onboarding...</div></AppShell>;
    // El projectId de la URL puede ser de OTRO negocio (pestaña vieja de una
    // sesión anterior, link copiado, etc.) — en vez de un callejón sin salida,
    // se autocorrige hacia el proyecto real del usuario que quedó logueado en
    // esta pestaña, igual que ya hace la URL sin id (SingleProjectRedirect /
    // ProjectList, mismo criterio que usa OnboardingBreRoute más abajo).
    if (projectQuery.error || !project) return isPlatformAdmin ? <ProjectList /> : <SingleProjectRedirect />;

    const canVisitStage = (target: WizardStage) => {
        const baseDone = Boolean(project.completionEvent);
        if (target === "before_start") return true;
        if (target === "sources") return true;
        if (target === "processing") return project.sources.length > 0;
        if (target === "gaps") return project.contextFields.length > 0 && project.status !== "scraping";
        if (target === "internal") return baseDone || Boolean(project.internalData) || project.currentStep === "internal" || (project.sources.length > 0 && (project.status === "scraping" || project.dynamicQuestions.length === 0));
        // Catálogo y preguntas filtro no leen context_fields (2026-09-16), así
        // que se abren en cuanto hay Datos internos guardados — no hace falta
        // esperar a que el contexto base esté cerrado.
        if (target === "catalog" || target === "qualifying") return baseDone || Boolean(project.internalData);
        if (target === "objective") return baseDone;
        if (target === "locations") return project.operationalObjective?.objective === "appointments";
        if (target === "agenda") return Boolean(project.operationalObjective);
        if (target === "lead_fields") return Boolean(project.agendaConfig);
        if (target === "style") return project.leadCaptureFields.length > 0;
        if (target === "generate") return Boolean(project.stylePreference);
        if (target === "review") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        if (target === "connect") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        return false;
    };

    // Verde/gris real por sección (2026-09-16), no por posición respecto al
    // paso activo — antes "completado" era literalmente `index < active`, así
    // que saltar hacia atrás (ya posible: Catálogo/Preguntas filtro no
    // dependen del scraping) mostraba pasos ya llenados como grises solo por
    // estar "después" del paso activo, y podía mostrar pasos nunca llenados
    // como verdes solo por estar "antes". Cada caso mira el dato real de esa
    // sección específica.
    const isStageFilled = (target: WizardStage): boolean => {
        switch (target) {
            case "before_start": return stage !== "before_start";
            case "sources": return project.sources.length > 0;
            case "processing": return project.status !== "scraping" && project.contextFields.length > 0;
            case "gaps": return project.contextFields.length > 0 && project.dynamicQuestions.length === 0;
            case "internal": return Boolean(project.internalData);
            case "catalog": return (project.catalog?.items.length ?? 0) > 0;
            case "qualifying": return (project.qualifyingTree?.questions.length ?? 0) > 0;
            case "objective": return Boolean(project.operationalObjective);
            case "locations": return project.locations.length > 0;
            case "agenda": return Boolean(project.agendaConfig);
            case "lead_fields": return project.leadCaptureFields.length > 0;
            case "style": return Boolean(project.stylePreference);
            case "generate": return Boolean(project.promptVersion);
            case "review": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
            case "connect": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
            default: return false;
        }
    };

    // Se muestra en TODAS las pestañas alcanzables mientras el scraping sigue
    // corriendo (gaps/internal/catalog/qualifying) — antes solo vivía duplicado
    // dentro de InternalStep y ProcessingStep, así que en cualquier otra
    // pestaña el usuario no tenía ninguna señal de que seguía trabajando en
    // segundo plano. "processing"/"sources"/"before_start" quedan fuera:
    // ProcessingStep ya tiene su propia vista detallada por fuente, y las
    // otras dos son anteriores a que exista una corrida.
    const showBackgroundAnalysisBanner = project.status === "scraping"
        && !["processing", "sources", "before_start"].includes(stage);
    return (
        <AppShell projectName={project.name}>
            <div className="mb-5 flex items-center justify-between gap-3"><Button variant="ghost" asChild><Link to={isPlatformAdmin ? "/admin" : ONBOARDING_PATH}><ArrowLeft className="mr-2 h-4 w-4" />Volver</Link></Button><Badge variant={["base_context_complete", "ready_for_technical_review"].includes(project.status) ? "default" : "secondary"}>{STATUS_LABELS[project.status]}</Badge></div>
            <WizardProgress stage={stage} stages={visibleStages} canVisitStage={canVisitStage} isStageFilled={isStageFilled} onSelectStage={setStage} />
            {showBackgroundAnalysisBanner && <BackgroundAnalysisBanner run={project.latestRun} />}
            {stage === "before_start" && <BeforeStartStep onContinue={() => setStage("sources")} />}
            {stage === "sources" && <SourcesStep project={project} onStarted={() => setStage("internal")} />}
            {stage === "processing" && <ProcessingStep project={project} onBack={() => setStage("sources")} onContinue={() => setStage("gaps")} />}
            {stage === "gaps" && <GapsStep project={project} onContinue={() => setStage("internal")} />}
            {stage === "internal" && <InternalStep project={project} onSaved={() => setStage("catalog")} />}
            {stage === "catalog" && <CatalogStep project={project} onSaved={() => setStage("qualifying")} />}
            {stage === "qualifying" && <QualifyingStep project={project} onSaved={() => setStage("objective")} />}
            {stage === "objective" && <ObjectiveStep project={project} onSaved={(savedObjective) => setStage(savedObjective === "meetings" ? "agenda" : "locations")} />}
            {stage === "locations" && (project.operationalObjective?.objective === "appointments" ? <LocationsStep project={project} onSaved={() => setStage("agenda")} /> : <AgendaStep project={project} onSaved={() => setStage("lead_fields")} />)}
            {stage === "agenda" && <AgendaStep project={project} onSaved={() => setStage("lead_fields")} />}
            {stage === "lead_fields" && <LeadFieldsStep project={project} onSaved={() => setStage("style")} />}
            {stage === "style" && <StyleStep project={project} onSaved={() => setStage("generate")} />}
            {stage === "generate" && <GenerateStep project={project} onReady={() => setStage(isPlatformAdmin ? "review" : "connect")} />}
            {stage === "review" && <ReviewStep project={project} onContinue={() => setStage("connect")} />}
            {stage === "connect" && <ConnectStep project={project} />}
        </AppShell>
    );
};
