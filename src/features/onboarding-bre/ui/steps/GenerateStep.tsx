import { useEffect, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bot, CalendarClock, ExternalLink, HelpCircle, ListChecks, Loader2, MapPin, Package, Pencil, ShieldCheck, Smile, Target, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import type { WizardStage } from "@/features/onboarding-bre/model/onboardingParts";
import { projectKey, LoadingOverlay, toSpanishError, isEcuadorProject } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { dataProtectionRecommendationForProject } from "@/features/onboarding-bre/ui/shared/dataProtectionRecommendations";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";

const EMOJI_LABEL: Record<string, string> = { moderate: "Emojis moderados", none: "Sin emojis", commercial_only: "Emojis solo en bienvenida y ofertas" };

type SummaryRow = { stage: WizardStage; icon: LucideIcon; title: string; value: string };

export const GenerateStep = ({ project, onReady, onEditStage }: { project: OnboardingBreProjectV1; onReady: () => void; onEditStage?: (stage: WizardStage) => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Bajo "Entrar como administrador" el admin ve exactamente lo que ve el
    // negocio (ver ConnectStep); fuera de eso conserva su atajo de revisión técnica.
    const isTechnicalReviewer = role === "platform_admin" && !isAdminViewingAs;
    const queryClient = useQueryClient();
    const legalRecommendation = useMemo(() => dataProtectionRecommendationForProject(project), [project]);
    const showLegalTextCard = !isEcuadorProject(project);
    const draft = useStepDraft<string>(project.id, "generate", showLegalTextCard ? legalRecommendation?.legalText || "" : "", "legal");
    const legalTextOverride = draft.value;
    const setLegalTextOverride = draft.setValue;
    useEffect(() => {
        if (!showLegalTextCard) {
            setLegalTextOverride("");
            return;
        }
        setLegalTextOverride((current) => current.trim() ? current : legalRecommendation?.legalText || "");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showLegalTextCard, legalRecommendation?.key, legalRecommendation?.legalText]);
    const requiresManualLegalText = showLegalTextCard && legalTextOverride.trim().length < 20;
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.generateBotVersion(project.id, { legalTextOverride: showLegalTextCard ? legalTextOverride.trim() || undefined : undefined }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success("Tu asistente quedó generado");
            onReady();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const alreadyReady = project.status === "ready_for_technical_review";
    const isMeetings = project.operationalObjective?.objective === "meetings";
    const agenda = project.agendaConfig;
    const qualifyingCount = project.qualifyingTree?.config.enabled ? project.qualifyingTree.questions.length : 0;
    const rows: SummaryRow[] = [
        { stage: "catalog", icon: Package, title: "Qué vendes", value: `${project.catalog?.items.length ?? 0} producto(s) o servicio(s)` },
        { stage: "qualifying", icon: HelpCircle, title: "Qué pregunta antes", value: qualifyingCount ? `${qualifyingCount} pregunta(s)` : "Sin preguntas antes de agendar" },
        { stage: "objective", icon: Target, title: "Qué quieres lograr", value: isMeetings ? "Reuniones online" : "Citas presenciales" },
        ...(!isMeetings ? [{ stage: "locations" as WizardStage, icon: MapPin, title: "Tus sedes", value: `${project.locations.length} sede(s)` }] : []),
        { stage: "agenda", icon: CalendarClock, title: "Reglas de tiempo", value: agenda ? `Cada ${agenda.startIntervalMinutes} min · ${agenda.capacityPerSlot === 0 ? "sin límite de clientes" : `${agenda.capacityPerSlot} a la vez`}${isMeetings ? ` · reuniones de ${agenda.durationMinutes} min` : ""}` : "Pendiente" },
        { stage: "lead_fields", icon: ListChecks, title: "Datos que pedirá", value: project.leadCaptureFields.filter((field) => field.enabled).map((field) => field.label).join(", ") || "Ninguno" },
        { stage: "style", icon: Smile, title: "Tono", value: EMOJI_LABEL[project.stylePreference?.emojiMode ?? ""] ?? "Pendiente" },
    ];
    return (
        <StepFrame
            draft={draftStateOf(draft)}
            copy={isTechnicalReviewer ? {
                title: "Revisa y genera el asistente",
                purpose: "Revisa el resumen y genera la versión que pasará a la revisión técnica interna.",
            } : undefined}
        >
            <div className="space-y-5">
                {mutation.isPending && <LoadingOverlay label="Creando tu asistente..." />}
                <Card className="shadow-card animate-fade-in">
                    <CardContent className="divide-y divide-border pt-2">
                        {rows.map(({ stage, icon: Icon, title, value }) => (
                            <div key={stage} className="flex items-center gap-3 py-3">
                                <Icon className="h-5 w-5 flex-none text-primary" aria-hidden />
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-semibold text-[#071D4F]">{title}</p>
                                    <p className="truncate text-sm text-muted-foreground">{value}</p>
                                </div>
                                {onEditStage && !alreadyReady && (
                                    <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={() => onEditStage(stage)} aria-label={`Editar ${title}`}>
                                        <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden />Editar
                                    </Button>
                                )}
                            </div>
                        ))}
                    </CardContent>
                </Card>
                {showLegalTextCard && (
                    <Card className="shadow-card animate-fade-in">
                        <CardHeader>
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <CardTitle className="text-lg">Aviso de protección de datos</CardTitle>
                                    <CardDescription>
                                        {legalRecommendation
                                            ? `Detectamos ${legalRecommendation.countryLabel}. Te dejamos un texto basado en ${legalRecommendation.lawName}; puedes editarlo antes de crear tu asistente.`
                                            : "No encontramos un texto sugerido para tu país. Escribe el aviso legal que aplica a tu negocio antes de crear tu asistente."}
                                    </CardDescription>
                                </div>
                                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {legalRecommendation?.sourceUrl && (
                                <a className="inline-flex items-center gap-1 text-xs text-primary hover:underline" href={legalRecommendation.sourceUrl} target="_blank" rel="noreferrer">
                                    Ver la norma de referencia <ExternalLink className="h-3 w-3" aria-hidden />
                                </a>
                            )}
                            <Textarea
                                aria-label="Aviso de protección de datos"
                                rows={5}
                                value={legalTextOverride}
                                onChange={(event) => setLegalTextOverride(event.target.value)}
                                placeholder="Ej. Al compartir sus datos, autoriza su tratamiento para contacto comercial, seguimiento y agendamiento conforme a la normativa aplicable de su país. Puede solicitar acceso, corrección o eliminación de sus datos por los canales oficiales del negocio."
                            />
                            <p className="text-xs text-muted-foreground">Tu asistente lo mostrará cuando pida datos personales. Revísalo con tu asesor legal antes de atender clientes.</p>
                            {requiresManualLegalText && <p className="text-sm font-medium text-destructive" role="alert">Escribe al menos 20 caracteres para continuar.</p>}
                        </CardContent>
                    </Card>
                )}
                {isTechnicalReviewer ? (
                    <Alert><Bot className="h-4 w-4" /><AlertTitle>Siguiente paso: revisión técnica</AlertTitle><AlertDescription>Después de generar esta versión podrás revisar internamente el prompt y sus reglas antes de continuar con la activación.</AlertDescription></Alert>
                ) : (
                    <Alert><Bot className="h-4 w-4" /><AlertTitle>Crearemos tu asistente</AlertTitle><AlertDescription>La generación puede tardar unos minutos. Cuando termine, pasarás automáticamente a «Conecta y activa».</AlertDescription></Alert>
                )}
                <div className="flex justify-end">
                    {alreadyReady
                        ? <Button size="lg" className="min-h-12" onClick={onReady}>{isTechnicalReviewer ? "Ver revisión técnica" : "Continuar a conectar mis cuentas"}</Button>
                        : <Button size="lg" className="min-h-12" disabled={mutation.isPending || requiresManualLegalText} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bot className="mr-2 h-4 w-4" />}Generar mi asistente</Button>}
                </div>
            </div>
        </StepFrame>
    );
};
