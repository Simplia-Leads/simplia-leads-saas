import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bot, GitCompare, KeyRound, Loader2, Power, Undo2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/useAuth';
import { getIntegrationsStatus, saveBotOpenAiKey } from '@/infrastructure/supabase/OrganizationIntegrationsClient';
import { getBotCostEstimate } from '@/infrastructure/supabase/BotCostEstimateClient';
import { PlanLockedOverlay } from '@/shared/ui/PlanLockedOverlay';
import { PageHeader } from '@/shared/ui/brand';
import { OpenAiBotKeyCard } from '@/shared/ui/integrations/OpenAiBotKeyCard';
import { ChannelsAssistantOffNotice } from './ChannelsAssistantOffNotice';
import {
    BLOCK_CHANGE_LABELS,
    canRollbackToVersion,
    promptBlockContentForDisplay,
    PROMPT_BLOCK_LABELS,
    type BotSettings,
    type BotSettingsModuleKey,
    type BotVersionComparison,
} from '../domain/botSettings';
import {
    comparePromptVersions,
    getBotSettings,
    publishPromptVersion,
    rollbackPromptVersion,
    toggleBotEnabled,
    updateBotSettingsModule,
    updateServiceHours,
    updateResponseWait,
} from '../infrastructure/BotSettingsClient';
import { BotAssistantConfigSection } from './BotAssistantConfigSection';
import { ObjectiveSwitchCard } from './ObjectiveSwitchCard';
import { ServiceHoursForm } from './ServiceHoursForm';
import { ResponseWaitForm } from './ResponseWaitForm';
import { BotCostEstimateCard } from '@/shared/ui/integrations/BotCostEstimateCard';

interface SaveFeedback {
    changedBlocks: string[];
    warnings: string[];
}

/** `?tab=cuenta` abre «Cuenta y objetivo»: lo usa el aviso urgente de la clave de OpenAI (AssistantIncidentBanner). */
const SALES_ASSISTANT_TABS = ['disponibilidad', 'cuenta', 'asistente'];

export const SalesAssistantPage = () => {
    const { planTier } = useAuth();
    const [searchParams] = useSearchParams();
    const requestedTab = searchParams.get('tab') ?? '';
    const initialTab = SALES_ASSISTANT_TABS.includes(requestedTab) ? requestedTab : 'disponibilidad';
    // `?modulo=objective` abre «Configuración del asistente» directamente en ese módulo.
    const requestedModuleParam = searchParams.get('modulo') ?? '';
    const [topTab, setTopTab] = useState(initialTab);
    const [requestedModule, setRequestedModule] = useState(requestedModuleParam);
    useEffect(() => {
        setTopTab(initialTab);
        setRequestedModule(requestedModuleParam);
    }, [initialTab, requestedModuleParam]);
    const [settings, setSettings] = useState<BotSettings | null>(null);
    const [loading, setLoading] = useState(true);
    const [blockedMessage, setBlockedMessage] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<SaveFeedback | null>(null);
    const [publishOpen, setPublishOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [publishing, setPublishing] = useState(false);
    const [killSwitchOpen, setKillSwitchOpen] = useState(false);
    const [togglingBot, setTogglingBot] = useState(false);
    const [savingHours, setSavingHours] = useState(false);
    const [savingWait, setSavingWait] = useState(false);
    const [diffVersionId, setDiffVersionId] = useState<string | null>(null);
    const [diff, setDiff] = useState<BotVersionComparison | null>(null);
    const [diffLoading, setDiffLoading] = useState(false);
    const [openaiBotConfigured, setOpenaiBotConfigured] = useState(false);

    const loadOpenAiStatus = useCallback(async () => {
        try {
            const status = await getIntegrationsStatus();
            setOpenaiBotConfigured(Boolean(status.openaiBotConfigured));
        } catch {
            // Best-effort: si falla, la tarjeta simplemente se muestra como "no configurada"
            // en vez de bloquear el resto de la pestaña de Disponibilidad.
        }
    }, []);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        setBlockedMessage('');
        try {
            setSettings(await getBotSettings());
        } catch (err) {
            const message = err instanceof Error ? err.message : 'No se pudo cargar la configuración del asistente.';
            // 409/404 del backend: bot no generado o cuenta no activada — estado informativo, no error.
            if (/activa|generado|onboarding|proyecto/i.test(message)) {
                setBlockedMessage(message);
            } else {
                setError(message);
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
        void loadOpenAiStatus();
    }, [load, loadOpenAiStatus]);

    const handleModuleSave = async (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => {
        setSaving(true);
        setError('');
        setFeedback(null);
        try {
            const result = await updateBotSettingsModule(moduleKey, payload);
            setSettings(result.settings);
            setFeedback({ changedBlocks: result.changedBlocks, warnings: result.warnings });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
            throw err;
        } finally {
            setSaving(false);
        }
    };

    const handlePublish = async () => {
        if (!settings?.pendingCandidate) return;
        setPublishing(true);
        setError('');
        try {
            setSettings(await publishPromptVersion(settings.pendingCandidate.id));
            setFeedback(null);
            setPublishOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo publicar la versión.');
        } finally {
            setPublishing(false);
        }
    };

    const handleRollback = async (versionId: string) => {
        setPublishing(true);
        setError('');
        try {
            setSettings(await rollbackPromptVersion(versionId));
            setDiffVersionId(null);
            setDiff(null);
            setHistoryOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo restaurar la versión.');
        } finally {
            setPublishing(false);
        }
    };

    const handleShowDiff = async (versionId: string) => {
        if (diffVersionId === versionId) {
            setDiffVersionId(null);
            setDiff(null);
            return;
        }
        setDiffVersionId(versionId);
        setDiff(null);
        setDiffLoading(true);
        setError('');
        try {
            setDiff(await comparePromptVersions(versionId));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudieron cargar los cambios de esta versión.');
            setDiffVersionId(null);
        } finally {
            setDiffLoading(false);
        }
    };

    const handleToggleBotEnabled = async (enabled: boolean) => {
        setTogglingBot(true);
        setError('');
        try {
            setSettings(await toggleBotEnabled(enabled));
            setKillSwitchOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado del asistente.');
        } finally {
            setTogglingBot(false);
        }
    };

    const handleSaveServiceHours = async (payload: Parameters<typeof updateServiceHours>[0]) => {
        setSavingHours(true);
        setError('');
        try {
            setSettings(await updateServiceHours(payload));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el horario de atención.');
            throw err;
        } finally {
            setSavingHours(false);
        }
    };

    const handleSaveResponseWait = async (seconds: number) => {
        setSavingWait(true);
        setError('');
        try {
            setSettings(await updateResponseWait(seconds));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar la espera.');
        } finally {
            setSavingWait(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card shadow-card p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando configuración del asistente...
            </div>
        );
    }

    if (blockedMessage) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Bot className="h-5 w-5 text-[#071D4F]" />
                        <CardTitle>Asistente de Ventas</CardTitle>
                    </div>
                    <CardDescription>{blockedMessage}</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        Podrás editar tu asistente desde aquí cuando esté generado y tu cuenta esté activada.
                        Si acabas de cambiar el objetivo (citas ↔ reuniones), termina la configuración inicial
                        —completar los datos del objetivo nuevo y generar la versión— y esta pantalla vuelve a
                        habilitarse.
                    </p>
                </CardContent>
            </Card>
        );
    }

    if (!settings) {
        return <p className="text-sm text-destructive">{error || 'No se pudo cargar la configuración del asistente.'}</p>;
    }

    const isAppointments = settings.objective.objective === 'appointments';
    const isTrial = planTier === 'trial';

    const assistantConfigSection = (
        <BotAssistantConfigSection
            settings={settings}
            isAppointments={isAppointments}
            error={error}
            feedback={feedback}
            saving={saving}
            onModuleSave={handleModuleSave}
            onOpenHistory={() => setHistoryOpen(true)}
            onOpenPublish={() => setPublishOpen(true)}
            onReloadSettings={load}
            requestedModule={requestedModule}
        />
    );

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Automatización comercial"
                title="Asistente de Ventas"
                description="Controla cuándo responde y publica el comportamiento que usará en las conversaciones."
            />
            {/* Dos pestañas porque son dos decisiones distintas y se confundían al estar
                apiladas: "Disponibilidad" controla SI y CUÁNDO responde el motor
                conversacional (infraestructura, efecto inmediato); "Configuración del
                asistente" controla QUÉ dice y CÓMO se comporta cuando sí responde
                (contenido versionado, requiere publicar). El indicador de estado va en la
                propia pestaña para que se vea si el asistente está apagado sin tener que
                entrar. */}
            <Tabs value={topTab} onValueChange={setTopTab} className="space-y-6">
                <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:grid-cols-3 lg:w-auto">
                    <TabsTrigger value="disponibilidad" className="gap-2">
                        <span
                            aria-hidden
                            className={`h-2 w-2 rounded-full ${settings.botEnabled ? 'bg-green-600' : 'bg-destructive'}`}
                        />
                        Disponibilidad del asistente
                    </TabsTrigger>
                    <TabsTrigger value="cuenta" className="gap-2">
                        <KeyRound className="h-4 w-4" />
                        Cuenta y objetivo
                    </TabsTrigger>
                    <TabsTrigger value="asistente" className="gap-2">
                        Configuración del asistente
                        {settings.pendingCandidate && (
                            <span
                                aria-hidden
                                className="h-2 w-2 rounded-full bg-amber-500"
                                title="Tienes cambios sin publicar"
                            />
                        )}
                    </TabsTrigger>
                </TabsList>

            {/* SECCIÓN 1: disponibilidad del asistente — kill switch + horario de n8n.
                No confundir con el horario semanal de la pestaña "Agenda" — ese es un dato
                que el asistente usa al conversar, no un interruptor de si contesta o no.
                Disponible también en free trial (docs/business/SL-PMO-011): apagar el asistente
                y su horario de atención son controles operativos básicos, no
                personalización. */}
            <TabsContent value="disponibilidad" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                    Si tu asistente está respondiendo mensajes ahora mismo, y en qué horario lo hace.
                    Se aplica de inmediato, sin publicación.
                </p>

                {/* Kill switch */}
                <Card className={settings.botEnabled ? undefined : 'border-destructive'}>
                    <CardContent className="flex flex-wrap items-center gap-3 pt-6">
                        <div className="flex items-center gap-2">
                            <Power className={`h-5 w-5 ${settings.botEnabled ? 'text-green-600' : 'text-destructive'}`} />
                            <div>
                                <p className="text-sm font-semibold">
                                    {settings.botEnabled ? 'Asistente activo' : 'Asistente apagado'}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {settings.botEnabled
                                        ? 'Tu asistente responde normalmente a los leads.'
                                        : 'Tu asistente no está respondiendo a ningún mensaje.'}
                                </p>
                            </div>
                        </div>
                        <div className="ml-auto">
                            <Switch
                                checked={settings.botEnabled}
                                disabled={togglingBot}
                                onCheckedChange={(checked) => {
                                    if (!checked) {
                                        setKillSwitchOpen(true);
                                    } else {
                                        void handleToggleBotEnabled(true);
                                    }
                                }}
                            />
                        </div>
                    </CardContent>
                </Card>

                <ChannelsAssistantOffNotice botEnabled={settings.botEnabled} />

                <ServiceHoursForm
                    botEnabled={settings.botEnabled}
                    serviceHours={settings.serviceHours}
                    saving={savingHours}
                    onSave={handleSaveServiceHours}
                />
                <ResponseWaitForm
                    seconds={settings.responseWaitSeconds}
                    saving={savingWait}
                    onSave={handleSaveResponseWait}
                />
            </TabsContent>

            {/* SECCIÓN 2: cuenta y objetivo — la credencial de OpenAI del bot y el tipo de
                flujo operativo (citas/reuniones) del negocio. Deliberadamente NO va dentro
                de "Disponibilidad" (esa pestaña es solo encendido/horario, no cuentas ni
                estructura) ni dentro de "Configuración del asistente" (bloqueada en trial —
                una API key rota o un objetivo mal elegido son justo lo que un negocio en
                prueba necesita poder arreglar; además cambiar el objetivo invalida
                operational_completed_at, que es lo mismo que exige el guard de esa otra
                pestaña — poner el botón ahí adentro lo autodestruiría al usarlo). */}
            <TabsContent value="cuenta" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                    La cuenta de OpenAI que paga las respuestas de tu asistente y cuánto cuesta. Disponible también en
                    prueba gratuita.
                </p>

                <OpenAiBotKeyCard configured={openaiBotConfigured} saveKey={saveBotOpenAiKey} onSaved={loadOpenAiStatus} />

                {/* En prueba no aplica: la IA de la prueba la paga Simplia, no su OpenAI. */}
                {!isTrial && <BotCostEstimateCard objective={settings.objective.objective} loadEstimate={getBotCostEstimate} />}

                {isTrial ? (
                    // En prueba, «Configuración del asistente» está bloqueada, y un objetivo mal elegido es justo lo que
                    // una prueba necesita poder corregir: aquí se queda mientras dure.
                    <ObjectiveSwitchCard
                        projectId={settings.projectId}
                        objective={settings.objective.objective}
                    />
                ) : (
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Objetivo operativo</CardTitle>
                            <CardDescription>
                                Tu asistente agenda {isAppointments ? 'citas presenciales' : 'reuniones virtuales'}. El objetivo
                                se cambia ahora en «Configuración del asistente», junto al resto de lo que define cómo trabaja.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Button
                                variant="outline"
                                className="min-h-11"
                                onClick={() => {
                                    setRequestedModule('objective');
                                    setTopTab('asistente');
                                }}
                            >
                                Ir a Objetivo operativo
                            </Button>
                        </CardContent>
                    </Card>
                )}
            </TabsContent>

            {/* SECCIÓN 2: configuración del asistente — versión, objetivo y los módulos
                que arman el prompt (datos del negocio, comportamiento, FAQs, plantillas,
                filtros, datos del lead, sedes, agenda, restricciones). Todo pasa por el ciclo
                candidate → published → archived. Bloqueada en free trial
                (docs/business/SL-PMO-011) — el gate real está en el backend
                (onboarding-bre-api rechaza con 403); esto es solo la vista bloqueada. */}
            <TabsContent value="asistente" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                    Qué dice y cómo se comporta tu asistente cuando responde. Los cambios quedan como
                    borrador hasta que publiques una nueva versión.
                </p>

                {isTrial && !settings.publishedVersion && settings.pendingCandidate && (
                    // 2026-10-27: la prueba puede publicar su PRIMERA versión (la del onboarding);
                    // sin eso su asistente no usa las preguntas filtro ni el agendamiento guiado.
                    // El backend solo lo permite si el proyecto nunca publicó nada.
                    <div className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <p className="text-sm font-semibold">Activa tu asistente</p>
                            <p className="text-sm text-muted-foreground">
                                Publica la versión que creaste en la configuración inicial para que tu asistente
                                haga tus preguntas filtro y agende en las conversaciones.
                            </p>
                        </div>
                        <Button onClick={() => setPublishOpen(true)} disabled={publishing}>
                            Publicar v{settings.pendingCandidate.versionNumber}
                        </Button>
                    </div>
                )}
                {isTrial ? (
                    <PlanLockedOverlay
                        title="Configuración del asistente"
                        description="Editar el comportamiento, FAQs, plantillas y demás del asistente se habilita en el plan completo."
                    >
                        {assistantConfigSection}
                    </PlanLockedOverlay>
                ) : (
                    assistantConfigSection
                )}
            </TabsContent>
            </Tabs>

            {/* Diálogo de publicación */}
            <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Publicar versión del asistente</DialogTitle>
                        <DialogDescription>
                            Se publicará la versión v{settings.pendingCandidate?.versionNumber} y tu asistente empezará
                            a usarla en las próximas conversaciones. La versión actual quedará disponible en el
                            historial para restaurarla si algo no funciona como esperabas.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setPublishOpen(false)} disabled={publishing}>
                            Cancelar
                        </Button>
                        <Button onClick={() => void handlePublish()} disabled={publishing}>
                            {publishing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Publicar ahora
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Historial de versiones */}
            <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Historial de versiones</DialogTitle>
                        <DialogDescription>
                            Puedes restaurar una versión anterior; la actual quedará archivada.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="max-h-[26rem] space-y-2 overflow-y-auto">
                        {settings.versions.map((version) => {
                            const abierta = diffVersionId === version.id;
                            return (
                                <div key={version.id} className="rounded-lg border text-sm">
                                    <div className="flex flex-wrap items-center gap-2 p-3">
                                        <span className="font-medium">v{version.versionNumber}</span>
                                        <Badge
                                            variant={version.status === 'published' ? 'default' : 'secondary'}
                                            className={version.status === 'published' ? 'bg-green-600 hover:bg-green-600' : ''}
                                        >
                                            {version.status === 'published' ? 'Publicada' : version.status === 'candidate' ? 'Borrador' : 'Archivada'}
                                        </Badge>
                                        <span className="text-xs text-muted-foreground">
                                            {version.source === 'settings' ? 'Desde Ajustes' : version.source === 'rollback' ? 'Restauración' : 'Onboarding'}
                                            {' · '}
                                            {new Date(version.createdAt).toLocaleDateString()}
                                        </span>
                                        <div className="ml-auto flex items-center gap-2">
                                            {version.status !== 'published' && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    disabled={diffLoading}
                                                    onClick={() => void handleShowDiff(version.id)}
                                                >
                                                    {diffLoading && abierta
                                                        ? <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                                                        : <GitCompare className="mr-1 h-3 w-3" />}
                                                    {abierta ? 'Ocultar cambios' : 'Ver cambios'}
                                                </Button>
                                            )}
                                            {canRollbackToVersion(version) && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={publishing}
                                                    onClick={() => void handleRollback(version.id)}
                                                >
                                                    <Undo2 className="mr-1 h-3 w-3" />
                                                    Restaurar
                                                </Button>
                                            )}
                                        </div>
                                    </div>

                                    {abierta && diff && (
                                        <div className="space-y-2 border-t bg-muted/20 p-3">
                                            {/* Se listan solo los apartados que configura el negocio.
                                                El prompt ensamblado no se muestra ni se envía (ver
                                                BLOQUES_INTERNOS en onboarding-bre-api): cambia siempre
                                                que cambie cualquier otra cosa y no aporta nada aquí. */}
                                            <p className="text-xs text-muted-foreground">
                                                {diff.baseline
                                                    ? `Comparado con la versión v${diff.baseline.versionNumber}. ${diff.changedCount === 0
                                                        ? 'No hay diferencias en lo que puedes configurar.'
                                                        : `Cambia ${diff.changedCount} ${diff.changedCount === 1 ? 'apartado' : 'apartados'}.`}`
                                                    : 'No hay otra versión con la que comparar: esta es la primera.'}
                                                {' '}Al restaurar se vuelve a esta versión completa, no solo a los apartados listados.
                                            </p>
                                            {diff.blocks.filter((block) => block.change !== 'igual').map((block) => (
                                                <details key={block.blockKey} className="rounded-md border bg-background">
                                                    <summary className="flex cursor-pointer items-center gap-2 p-2 text-xs font-medium">
                                                        <Badge variant="outline" className="border-amber-400 text-amber-700">
                                                            {BLOCK_CHANGE_LABELS[block.change]}
                                                        </Badge>
                                                        {PROMPT_BLOCK_LABELS[block.blockKey] ?? block.blockKey}
                                                    </summary>
                                                    <div className="grid gap-2 border-t p-2 sm:grid-cols-2">
                                                        <div>
                                                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                                Versión publicada
                                                            </p>
                                                            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-2 text-[11px] leading-relaxed">
                                                                {promptBlockContentForDisplay(block.blockKey, block.before) ?? '(no existía)'}
                                                            </pre>
                                                        </div>
                                                        <div>
                                                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                                Esta versión
                                                            </p>
                                                            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted/50 p-2 text-[11px] leading-relaxed">
                                                                {promptBlockContentForDisplay(block.blockKey, block.after) ?? '(se elimina)'}
                                                            </pre>
                                                        </div>
                                                    </div>
                                                </details>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Confirmación para apagar el asistente */}
            <Dialog open={killSwitchOpen} onOpenChange={setKillSwitchOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>¿Apagar el asistente?</DialogTitle>
                        <DialogDescription>
                            Tu asistente dejará de responder absolutamente todos los mensajes hasta que lo vuelvas
                            a activar desde aquí. Los leads seguirán escribiendo, pero nadie les contestará
                            automáticamente.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setKillSwitchOpen(false)} disabled={togglingBot}>
                            Cancelar
                        </Button>
                        <Button
                            variant="destructive"
                            onClick={() => void handleToggleBotEnabled(false)}
                            disabled={togglingBot}
                        >
                            {togglingBot && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Apagar asistente
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};
