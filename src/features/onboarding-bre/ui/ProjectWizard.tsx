import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ONBOARDING_PATH } from "@/app/routes";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuth } from "@/context/useAuth";
import { AdminViewBanner } from "@/components/AdminViewBanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { areProvidedSourcesReady } from "@/features/onboarding-bre/model/onboardingBreModel";
import {
    ONBOARDING_PARTS,
    STAGE_SHORT_LABELS,
    applicableStagesForPart,
    canSeeTechnicalReview,
    entryStageForPart,
    isWizardStage,
    lockedReason,
    partForStage,
    partProgress,
    stageStatus,
    type StageContext,
} from "@/features/onboarding-bre/model/onboardingParts";
import { canVisitWizardStage, isQualifyingEnabled, isWizardStageFilled, wizardStageBlocker } from "@/features/onboarding-bre/model/stageGating";
import {
    isOnboardingStepId,
    isOnboardingRouteApplicable,
    connectSlideRoutesFor,
    normalizeOnboardingRouteId,
    readJourneyProgress,
    routeIdForStage,
    stageForRouteId,
    writeJourneyProgress,
    type OnboardingRouteId,
} from "@/features/onboarding-bre/model/onboardingJourney";
import { projectKey, STATUS_LABELS } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { hasStoredDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrameProvider } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { SUB_STEP_PARAM } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { ReviewStep } from "@/features/onboarding-bre/ui/admin/aiBrainReview";
import { AppShell } from "@/features/onboarding-bre/ui/AppShell";
import { ProjectList } from "@/features/onboarding-bre/ui/ProjectList";
import { type WizardStage, STAGES } from "@/features/onboarding-bre/ui/wizardStages";
import { BeforeStartStep } from "@/features/onboarding-bre/ui/steps/BeforeStartStep";
import { CoordinationStep } from "@/features/onboarding-bre/ui/steps/CoordinationStep";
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
/**
 * Paso al que hay que regresar cuando alguien retrocede a corregir algo ya
 * hecho. Vive en la URL igual que `paso`/`sub`, así sobrevive a una recarga y
 * muere con la pestaña: no es progreso, es el hilo de una corrección puntual.
 */
const RETURN_PARAM = "volver";

export const ProjectWizard = ({ projectId }: { projectId: string }) => {
    const { role, planTier } = useAuth();
    // La revisión técnica pertenece al rol real, no a la organización vista:
    // un platform_admin debe conservarla también al entrar a un negocio con
    // view-as. Las integraciones sí continúan usando isAdminViewingAs dentro
    // de ConnectStep para operar sobre la organización seleccionada.
    const isPlatformAdmin = canSeeTechnicalReview(role);
    const visibleStages = useMemo(() => isPlatformAdmin ? STAGES : STAGES.filter((item) => item.key !== "review"), [isPlatformAdmin]);
    const visibleKeys = useMemo(() => visibleStages.map((item) => item.key), [visibleStages]);
    // Fallback while the URL carries no (valid) step: the route derived from
    // the project the first time it loads.
    const [fallbackRouteId, setFallbackRouteId] = useState<OnboardingRouteId>("welcome");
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
    const rawUrlRoute = searchParams.get(STEP_PARAM);
    const normalizedUrlRoute = normalizeOnboardingRouteId(rawUrlRoute);
    const normalizedUrlStage = normalizedUrlRoute ? stageForRouteId(normalizedUrlRoute) : null;
    const urlRouteId = normalizedUrlRoute && normalizedUrlStage && visibleKeys.includes(normalizedUrlStage) && project
        && isOnboardingRouteApplicable(normalizedUrlRoute, project.operationalObjective?.objective, isQualifyingEnabled(project))
        && canVisitWizardStage(project, normalizedUrlStage)
        ? normalizedUrlRoute
        : null;
    const coordinationRequired = Boolean(project && !project.coordinationRequest);
    const routeId: OnboardingRouteId = coordinationRequired ? "coordination" : (urlRouteId ?? fallbackRouteId);
    const stage: WizardStage = stageForRouteId(routeId);

    useEffect(() => {
        if (isOnboardingStepId(routeId)) writeJourneyProgress(projectId, routeId);
    }, [projectId, routeId]);

    /**
     * `returnTo` guarda a qué paso hay que volver cuando el usuario retrocede
     * a corregir algo. `undefined` deja el parámetro como esté (los saltos
     * automáticos y los retornos de OAuth no deben perderlo), `null` lo borra
     * y una ruta lo fija.
     */
    const goToRoute = useCallback((
        next: OnboardingRouteId,
        options: { replace?: boolean; returnTo?: OnboardingRouteId | null } = {},
    ) => {
        setFallbackRouteId(next);
        if (isOnboardingStepId(next)) writeJourneyProgress(projectId, next);
        // Other params (`gcal`, `ms` from the OAuth return) are preserved.
        setSearchParams((current) => {
            const params = new URLSearchParams(current);
            // A new step always opens on its first sub-module.
            if (params.get(STEP_PARAM) !== next) params.delete(SUB_STEP_PARAM);
            params.set(STEP_PARAM, next);
            if (options.returnTo === null) params.delete(RETURN_PARAM);
            else if (options.returnTo) params.set(RETURN_PARAM, options.returnTo);
            return params;
        }, { replace: Boolean(options.replace) });
    }, [projectId, setSearchParams]);

    const goToStage = useCallback((
        next: WizardStage,
        options: { replace?: boolean; returnTo?: OnboardingRouteId | null } = {},
    ) => {
        goToRoute(routeIdForStage(next), options);
    }, [goToRoute]);

    useEffect(() => {
        setStageHydrated(false);
    }, [projectId]);
    useEffect(() => {
        if (!project) return;
        if (!stageHydrated) {
            setStageHydrated(true);
            if (!project.coordinationRequest) {
                goToRoute("coordination", { replace: true });
                return;
            }
            if (urlRouteId) {
                // Old links such as ?paso=qualifying stay valid, but the URL is
                // rewritten once to the stable customer-facing id.
                if (rawUrlRoute !== urlRouteId) goToRoute(urlRouteId, { replace: true });
                return;
            }
            const storedStep = readJourneyProgress(project.id);
            if (storedStep) {
                const storedStage = stageForRouteId(storedStep);
                if (visibleKeys.includes(storedStage)
                    && isOnboardingRouteApplicable(storedStep, project.operationalObjective?.objective, isQualifyingEnabled(project))
                    && canVisitWizardStage(project, storedStage)) {
                    goToRoute(storedStep, { replace: true });
                    return;
                }
            }
            let next: WizardStage | null = null;
            if (project.sources.length === 0 && project.currentStep === "sources") next = "before_start";
            else if (project.status === "ready_for_technical_review") next = isPlatformAdmin ? "review" : "connect";
            else if (project.status === "generating_bot" || project.currentStep === "generate") next = "generate";
            // Orden 2026-10-26: … agenda → estilo → preguntas (+ datos) → generar.
            else if (project.currentStep === "lead_fields") next = isQualifyingEnabled(project) ? "qualifying" : "lead_fields";
            else if (project.currentStep === "qualifying") next = "qualifying";
            else if (project.currentStep === "style") next = "style";
            else if (project.currentStep === "agenda") next = "agenda";
            else if (project.currentStep === "locations") next = "locations";
            else if (project.currentStep === "objective" || project.status === "base_context_complete") next = "objective";
            // Catálogo/Preguntas filtro no dependen del scraping (no leen
            // context_fields) — si ya guardó Datos internos, al recargar la
            // página lo devolvemos ahí en vez de a "internal" de nuevo.
            else if (project.status === "scraping") next = "internal";
            else if (project.currentStep === "internal") next = "internal";
            else if (project.currentStep === "gaps") next = "gaps";
            else if (["review_context", "collecting_answers"].includes(project.status) && project.contextFields.length > 0) next = "gaps";
            goToStage(next ?? "before_start", { replace: true });
            return;
        }
        // Automatic hops replace the history entry: going "back" must not land
        // on a step that immediately bounces forward again.
        //
        // Antes había un segundo salto (gaps → internal cuando ya no quedaban
        // preguntas pendientes) que hacía IMPOSIBLE volver a "Revisa lo que
        // encontramos": al entrar, el wizard expulsaba de inmediato a "Tus
        // números de venta". Esa pantalla sigue siendo útil después, porque
        // desde ahí se corrige cualquier dato que encontramos. Al responder la
        // última pregunta GapsStep muestra primero ese resumen;
        // el negocio avanza solo cuando pulsa su botón explícito de continuar.
        if (stage === "processing" && sourcesReady && project.contextFields.length > 0) goToStage("gaps", { replace: true });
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

    const qualifyingEnabled = isQualifyingEnabled(project);
    const canVisitStage = (target: WizardStage) => canVisitWizardStage(project, target);
    const isStageFilled = (target: WizardStage) => isWizardStageFilled(project, target, stage);
    const requestStage = (target: WizardStage, options: { returnTo?: OnboardingRouteId | null } = {}) => {
        // Mutations update TanStack Query before invoking their navigation
        // callback. Read that freshest snapshot so the blocker never explains
        // a prerequisite the user has just completed.
        const currentProject = queryClient.getQueryData<OnboardingBreProjectV1>(projectKey(project.id)) ?? project;
        const blocker = wizardStageBlocker(currentProject, target);
        if (!blocker) {
            goToStage(target, options);
            return;
        }
        toast.info(blocker.message, {
            duration: 8000,
            action: {
                label: blocker.actionLabel,
                onClick: () => requestStage(blocker.actionStage, options),
            },
        });
    };

    // El paso al que se vuelve tras corregir, solo si sigue siendo real: puede
    // haber dejado de aplicar (sedes en reuniones), de ser visible para este
    // rol, o de poder abrirse desde que se armó.
    const rawReturnRoute = normalizeOnboardingRouteId(searchParams.get(RETURN_PARAM));
    const returnRoute = rawReturnRoute
        && isOnboardingStepId(rawReturnRoute)
        && rawReturnRoute !== routeId
        && visibleKeys.includes(stageForRouteId(rawReturnRoute))
        && isOnboardingRouteApplicable(rawReturnRoute, project.operationalObjective?.objective, qualifyingEnabled)
        && canVisitStage(stageForRouteId(rawReturnRoute))
        ? rawReturnRoute
        : null;

    /**
     * A dónde ir cuando se termina un paso: al punto del que vino el usuario
     * si estaba corrigiendo algo, y si no, al siguiente de siempre.
     */
    const advanceFrom = (fallback: WizardStage) => {
        if (returnRoute) {
            goToRoute(returnRoute, { returnTo: null });
            return;
        }
        requestStage(fallback);
    };

    const routeSequence: OnboardingRouteId[] = [
        "coordination",
        "welcome",
        "business.website",
        "business.social",
        "business.analysis",
        "business.review",
        "business.internal",
        "business.catalog",
        "funnel.objective",
        ...(project.operationalObjective?.objective === "meetings" ? [] : ["funnel.locations" as const]),
        "funnel.schedule",
        "funnel.style",
        "funnel.qualifying",
        ...(qualifyingEnabled ? [] : ["funnel.lead-data" as const]),
        "funnel.summary",
        ...(isPlatformAdmin ? ["admin.review" as const] : []),
        ...connectSlideRoutesFor(planTier, true),
    ];
    const routeIndex = routeSequence.indexOf(routeId);
    const previousRoute = routeIndex > 0
        ? [...routeSequence.slice(0, routeIndex)].reverse().find((candidate) => {
            const candidateStage = stageForRouteId(candidate);
            return visibleKeys.includes(candidateStage) && canVisitStage(candidateStage);
        }) ?? null
        : null;

    const stageContext: StageContext = { visibleStages: visibleKeys, objective: project.operationalObjective?.objective, qualifyingEnabled };
    const activePart = partForStage(stage);
    const activePartStages = applicableStagesForPart(activePart, stageContext);
    const stepIndex = Math.max(0, activePartStages.indexOf(stage));
    // En prueba el cierre no conecta cuentas: solo Telegram o el sitio web, si quiere.
    const trialClosing = (part: { id: string }) => planTier === "trial" && part.id === "activate";
    const headerParts = ONBOARDING_PARTS.map((part) => ({
        id: part.id,
        label: trialClosing(part) ? "Antes de terminar" : part.label,
        summary: trialClosing(part) ? "Telegram o tu sitio web, si quieres" : part.summary,
        ...partProgress(part, stageContext, isStageFilled),
        active: part.id === activePart.id,
        disabled: entryStageForPart(part, stageContext, canVisitStage, isStageFilled) === null,
    }));
    const headerSteps = activePartStages.map((key) => ({
        key,
        label: key === "generate" && !isPlatformAdmin ? "Crear asistente" : STAGE_SHORT_LABELS[key],
        status: stageStatus(key, { active: stage, filled: isStageFilled(key), visitable: canVisitStage(key) }),
        hasDraft: key !== stage && hasStoredDraft(project.id, key),
        lockedReason: lockedReason(key),
    }));
    /**
     * Saltar hacia atrás desde el menú es "voy a corregir algo": se recuerda
     * desde dónde para devolver al usuario al guardar. Cualquier otro salto
     * (hacia adelante, o el "Anterior" secuencial) borra ese recuerdo.
     */
    const returnToForJump = (target: WizardStage): OnboardingRouteId | null => {
        const targetIndex = routeSequence.indexOf(routeIdForStage(target));
        const goingBack = routeIndex >= 0 && targetIndex >= 0 && targetIndex < routeIndex;
        return goingBack && isOnboardingStepId(routeId) ? routeId : null;
    };
    const selectPart = (partId: string) => {
        const part = ONBOARDING_PARTS.find((item) => item.id === partId);
        const entry = part ? entryStageForPart(part, stageContext, canVisitStage, isStageFilled) : null;
        if (entry) {
            goToStage(entry, { returnTo: returnToForJump(entry) });
            return;
        }
        const firstApplicable = part ? applicableStagesForPart(part, stageContext)[0] : null;
        if (firstApplicable) requestStage(firstApplicable, { returnTo: returnToForJump(firstApplicable) });
    };
    const selectStep = (key: string) => {
        if (isWizardStage(key)) requestStage(key, { returnTo: returnToForJump(key) });
    };
    const frame = {
        stage,
        objective: project.operationalObjective?.objective ?? null,
        eyebrow: stage === "before_start"
            ? routeId === "coordination" ? "Empecemos con el pie derecho" : "Antes de comenzar"
            : stage === "review"
                ? "Revisión interna de Simplia"
                : `${activePart.label} · Paso ${stepIndex + 1} de ${activePartStages.length}`,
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
            {/* Simplia en «Entrar como administrador»: ver de qué negocio es y poder volver al portal. */}
            <div className="mb-5 overflow-hidden rounded-2xl border empty:hidden"><AdminViewBanner /></div>
            <div className="mb-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1">
                    {previousRoute ? (
                        // Retroceder paso a paso es recorrido normal, no una
                        // corrección puntual: limpia el punto de regreso.
                        <Button type="button" variant="ghost" className="min-h-11" onClick={() => goToRoute(previousRoute, { returnTo: null })}><ArrowLeft className="mr-2 h-4 w-4" />Anterior</Button>
                    ) : (
                        <Button variant="ghost" className="min-h-11" asChild><Link to={isPlatformAdmin ? "/admin" : ONBOARDING_PATH}><ArrowLeft className="mr-2 h-4 w-4" />Volver</Link></Button>
                    )}
                </div>
                <Badge variant={["base_context_complete", "ready_for_technical_review"].includes(project.status) ? "default" : "secondary"}>{STATUS_LABELS[project.status]}</Badge>
            </div>
            {stage !== "before_start" && (
                <OnboardingPartsHeader parts={headerParts} steps={headerSteps} onSelectPart={selectPart} onSelectStep={selectStep} />
            )}
            {returnRoute && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3">
                    <p className="text-sm text-[#071D4F]">
                        Estás corrigiendo un paso anterior. Al guardar, vuelves a «{STAGE_SHORT_LABELS[stageForRouteId(returnRoute)]}».
                    </p>
                    <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => goToRoute(returnRoute, { returnTo: null })}>
                        Volver ahora
                    </Button>
                </div>
            )}
            {showBackgroundAnalysisBanner && <BackgroundAnalysisBanner run={project.latestRun} />}
            <StepFrameProvider key={routeId} value={frame}>
                {routeId === "coordination" && (
                    <CoordinationStep
                        projectId={project.id}
                        onCompleted={(updated) => {
                            queryClient.setQueryData(projectKey(project.id), updated);
                            goToRoute("welcome", { returnTo: null });
                        }}
                    />
                )}
                {routeId === "welcome" && <BeforeStartStep onContinue={() => goToRoute("business.website")} />}
                {stage === "sources" && (
                    <SourcesStep
                        project={project}
                        screen={routeId === "business.social" ? "social" : "website"}
                        onBack={() => goToRoute(routeId === "business.social" ? "business.website" : "welcome")}
                        onWebsiteContinue={() => goToRoute("business.social")}
                        onStarted={() => goToRoute("business.internal")}
                    />
                )}
                {stage === "processing" && <ProcessingStep project={project} onBack={() => goToRoute("business.social")} onContinue={() => advanceFrom("gaps")} />}
                {stage === "gaps" && (
                    <GapsStep
                        project={project}
                        onContinue={() => advanceFrom("internal")}
                        continueLabel={returnRoute ? `Volver a «${STAGE_SHORT_LABELS[stageForRouteId(returnRoute)]}»` : undefined}
                    />
                )}
                {stage === "internal" && <InternalStep project={project} onSaved={() => advanceFrom("catalog")} />}
                {stage === "catalog" && <CatalogStep project={project} onSaved={() => advanceFrom("objective")} />}
                {stage === "objective" && <ObjectiveStep project={project} onSaved={(savedObjective) => advanceFrom(savedObjective === "meetings" ? "agenda" : "locations")} />}
                {stage === "locations" && (project.operationalObjective?.objective === "appointments" ? <LocationsStep project={project} onSaved={() => advanceFrom("agenda")} /> : <AgendaStep project={project} onSaved={() => advanceFrom("style")} />)}
                {stage === "agenda" && <AgendaStep project={project} onSaved={() => advanceFrom("style")} />}
                {stage === "style" && <StyleStep project={project} onSaved={() => advanceFrom("qualifying")} />}
                {/* Con preguntas, los datos se guardan dentro del mismo paso y se va directo a crear. */}
                {stage === "qualifying" && <QualifyingStep project={project} onSaved={(enabled) => advanceFrom(enabled ? "generate" : "lead_fields")} />}
                {stage === "lead_fields" && <LeadFieldsStep project={project} onSaved={() => advanceFrom("generate")} />}
                {stage === "generate" && (
                    <GenerateStep
                        project={project}
                        onReady={() => goToStage(isPlatformAdmin ? "review" : "connect")}
                        // "Editar" desde el resumen es la misma corrección puntual que
                        // saltar hacia atrás desde el menú: se recuerda el resumen como
                        // destino de vuelta, igual que `selectPart`/`selectStep`.
                        onEditStage={(target) => { if (canVisitStage(target)) goToStage(target, { returnTo: returnToForJump(target) }); }}
                    />
                )}
                {stage === "review" && <ReviewStep project={project} onContinue={() => goToStage("connect")} />}
                {stage === "connect" && <ConnectStep project={project} routeId={routeId} onRouteChange={goToRoute} />}
            </StepFrameProvider>
            <OnboardingHelpButton stage={stage} />
            {/* Leaves room so the floating help button never covers the step's last button. */}
            <div className="h-20" aria-hidden />
        </AppShell>
    );
};
