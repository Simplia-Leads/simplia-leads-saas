import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ONBOARDING_PATH } from "@/app/routes";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { areProvidedSourcesReady } from "@/features/onboarding-bre/model/onboardingBreModel";
import {
    ONBOARDING_PARTS,
    STAGE_SHORT_LABELS,
    applicableStagesForPart,
    entryStageForPart,
    isWizardStage,
    lockedReason,
    partForStage,
    partProgress,
    stageStatus,
    type StageContext,
} from "@/features/onboarding-bre/model/onboardingParts";
import { canVisitWizardStage, isWizardStageFilled } from "@/features/onboarding-bre/model/stageGating";
import { projectKey, STATUS_LABELS } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { hasStoredDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrameProvider } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { SUB_STEP_PARAM } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { ReviewStep } from "@/features/onboarding-bre/ui/admin/aiBrainReview";
import { AppShell } from "@/features/onboarding-bre/ui/AppShell";
import { ProjectList } from "@/features/onboarding-bre/ui/ProjectList";
import { type WizardStage, STAGES } from "@/features/onboarding-bre/ui/wizardStages";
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
import { OnboardingPartsHeader } from "@/shared/ui/onboarding/OnboardingPartsHeader";
import { OnboardingHelpButton } from "@/features/onboarding-bre/ui/help/OnboardingHelpButton";
import { SingleProjectRedirect } from "@/features/onboarding-bre/ui/OnboardingBreRoute";

/** Query parameter holding the active step, so reload / back / forward keep the place. */
const STEP_PARAM = "paso";

export const ProjectWizard = ({ projectId }: { projectId: string }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Ver GenerateStep/ConnectStep: bajo "Entrar como administrador" el admin
    // recorre el wizard igual que el negocio (sin la pestaña de revisión
    // técnica ni el enrutamiento a "review"), no solo el módulo de conexión.
    const isPlatformAdmin = role === "platform_admin" && !isAdminViewingAs;
    const visibleStages = useMemo(() => isPlatformAdmin ? STAGES : STAGES.filter((item) => item.key !== "review"), [isPlatformAdmin]);
    const visibleKeys = useMemo(() => visibleStages.map((item) => item.key), [visibleStages]);
    // Fallback while the URL carries no (valid) step: the stage derived from
    // the project the first time it loads.
    const [fallbackStage, setFallbackStage] = useState<WizardStage>("before_start");
    const [stageHydrated, setStageHydrated] = useState(false);
    const [searchParams, setSearchParams] = useSearchParams();
    const queryClient = useQueryClient();
    const projectQuery = useQuery({
        queryKey: projectKey(projectId),
        queryFn: () => onboardingBreApiClient.getProject(projectId),
        refetchInterval: (query) => query.state.data?.status === "scraping" ? 2500 : false,
    });
    const project = projectQuery.data;
    const sourcesReady = project ? areProvidedSourcesReady(project.sources) : false;

    // The URL is the single source of truth for the active step (2026-10-15):
    // `?paso=<stage>` survives a reload and the browser's back/forward buttons
    // move between steps. A step in the URL the project cannot open yet (or a
    // stage this viewer never sees) is ignored, never forced open.
    const rawUrlStage = searchParams.get(STEP_PARAM);
    const urlStage = isWizardStage(rawUrlStage) && visibleKeys.includes(rawUrlStage) && project && canVisitWizardStage(project, rawUrlStage)
        ? rawUrlStage
        : null;
    const stage: WizardStage = urlStage ?? fallbackStage;

    const goToStage = useCallback((next: WizardStage, options: { replace?: boolean } = {}) => {
        setFallbackStage(next);
        // Other params (`gcal`, `ms` from the OAuth return) are preserved.
        setSearchParams((current) => {
            const params = new URLSearchParams(current);
            // A new step always opens on its first sub-module.
            if (params.get(STEP_PARAM) !== next) params.delete(SUB_STEP_PARAM);
            params.set(STEP_PARAM, next);
            return params;
        }, { replace: Boolean(options.replace) });
    }, [setSearchParams]);

    useEffect(() => {
        setStageHydrated(false);
    }, [projectId]);
    useEffect(() => {
        if (!project) return;
        if (!stageHydrated) {
            setStageHydrated(true);
            if (urlStage) return;
            let next: WizardStage | null = null;
            if (project.sources.length === 0 && project.currentStep === "sources") next = "before_start";
            else if (project.status === "ready_for_technical_review") next = isPlatformAdmin ? "review" : "connect";
            else if (project.status === "generating_bot" || project.currentStep === "generate") next = "generate";
            else if (project.currentStep === "style") next = "style";
            else if (project.currentStep === "lead_fields") next = "lead_fields";
            else if (project.currentStep === "agenda") next = "agenda";
            else if (project.currentStep === "locations") next = "locations";
            else if (project.currentStep === "objective") next = "objective";
            else if (project.status === "base_context_complete") next = "objective";
            // Catálogo/Preguntas filtro no dependen del scraping (no leen
            // context_fields) — si ya guardó Datos internos, al recargar la
            // página lo devolvemos ahí en vez de a "internal" de nuevo.
            else if (project.status === "scraping") next = project.internalData ? "catalog" : "internal";
            else if (project.currentStep === "internal") next = "internal";
            else if (project.currentStep === "gaps") next = "gaps";
            else if (["review_context", "collecting_answers"].includes(project.status) && project.contextFields.length > 0) next = "gaps";
            goToStage(next ?? "before_start", { replace: true });
            return;
        }
        // Automatic hops replace the history entry: going "back" must not land
        // on a step that immediately bounces forward again.
        if (stage === "processing" && sourcesReady && project.contextFields.length > 0) goToStage("gaps", { replace: true });
        else if (stage === "gaps" && project.currentStep === "internal" && project.dynamicQuestions.length === 0) goToStage("internal", { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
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

    const canVisitStage = (target: WizardStage) => canVisitWizardStage(project, target);
    const isStageFilled = (target: WizardStage) => isWizardStageFilled(project, target, stage);

    const stageContext: StageContext = { visibleStages: visibleKeys, objective: project.operationalObjective?.objective };
    const activePart = partForStage(stage);
    const activePartStages = applicableStagesForPart(activePart, stageContext);
    const stepIndex = Math.max(0, activePartStages.indexOf(stage));
    const headerParts = ONBOARDING_PARTS.map((part) => ({
        id: part.id,
        label: part.label,
        summary: part.summary,
        ...partProgress(part, stageContext, isStageFilled),
        active: part.id === activePart.id,
        disabled: entryStageForPart(part, stageContext, canVisitStage, isStageFilled) === null,
    }));
    const headerSteps = activePartStages.map((key) => ({
        key,
        label: STAGE_SHORT_LABELS[key],
        status: stageStatus(key, { active: stage, filled: isStageFilled(key), visitable: canVisitStage(key) }),
        hasDraft: key !== stage && hasStoredDraft(project.id, key),
        lockedReason: lockedReason(key),
    }));
    const selectPart = (partId: string) => {
        const part = ONBOARDING_PARTS.find((item) => item.id === partId);
        const entry = part ? entryStageForPart(part, stageContext, canVisitStage, isStageFilled) : null;
        if (entry) goToStage(entry);
    };
    const selectStep = (key: string) => {
        if (isWizardStage(key) && canVisitStage(key)) goToStage(key);
    };
    const frame = {
        stage,
        objective: project.operationalObjective?.objective ?? null,
        eyebrow: `${activePart.label} · Paso ${stepIndex + 1} de ${activePartStages.length}`,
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
            <OnboardingPartsHeader parts={headerParts} steps={headerSteps} onSelectPart={selectPart} onSelectStep={selectStep} />
            {showBackgroundAnalysisBanner && <BackgroundAnalysisBanner run={project.latestRun} />}
            <StepFrameProvider key={stage} value={frame}>
                {stage === "before_start" && <BeforeStartStep onContinue={() => goToStage("sources")} />}
                {stage === "sources" && <SourcesStep project={project} onStarted={() => goToStage("internal")} />}
                {stage === "processing" && <ProcessingStep project={project} onBack={() => goToStage("sources")} onContinue={() => goToStage("gaps")} />}
                {stage === "gaps" && <GapsStep project={project} onContinue={() => goToStage("internal")} />}
                {stage === "internal" && <InternalStep project={project} onSaved={() => goToStage("catalog")} />}
                {stage === "catalog" && <CatalogStep project={project} onSaved={() => goToStage("qualifying")} />}
                {stage === "qualifying" && <QualifyingStep project={project} onSaved={() => goToStage("objective")} />}
                {stage === "objective" && <ObjectiveStep project={project} onSaved={(savedObjective) => goToStage(savedObjective === "meetings" ? "agenda" : "locations")} />}
                {stage === "locations" && (project.operationalObjective?.objective === "appointments" ? <LocationsStep project={project} onSaved={() => goToStage("agenda")} /> : <AgendaStep project={project} onSaved={() => goToStage("lead_fields")} />)}
                {stage === "agenda" && <AgendaStep project={project} onSaved={() => goToStage("lead_fields")} />}
                {stage === "lead_fields" && <LeadFieldsStep project={project} onSaved={() => goToStage("style")} />}
                {stage === "style" && <StyleStep project={project} onSaved={() => goToStage("generate")} />}
                {stage === "generate" && <GenerateStep project={project} onReady={() => goToStage(isPlatformAdmin ? "review" : "connect")} onEditStage={(target) => { if (canVisitStage(target)) goToStage(target); }} />}
                {stage === "review" && <ReviewStep project={project} onContinue={() => goToStage("connect")} />}
                {stage === "connect" && <ConnectStep project={project} />}
            </StepFrameProvider>
            <OnboardingHelpButton stage={stage} />
            {/* Leaves room so the floating help button never covers the step's last button. */}
            <div className="h-20" aria-hidden />
        </AppShell>
    );
};
