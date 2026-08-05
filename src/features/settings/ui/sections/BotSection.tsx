import { useCallback, useEffect, useState } from 'react';
import { Bot, Loader2, Power, Undo2 } from 'lucide-react';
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
import { PlanLockedOverlay } from '@/shared/ui/PlanLockedOverlay';
import {
    canRollbackToVersion,
    type BotSettings,
    type BotSettingsModuleKey,
} from '../../domain/botSettings';
import {
    getBotSettings,
    publishPromptVersion,
    rollbackPromptVersion,
    toggleBotEnabled,
    updateBotSettingsModule,
    updateServiceHours,
} from '../../infrastructure/BotSettingsClient';
import { BotAssistantConfigSection } from '../bot/BotAssistantConfigSection';
import { ServiceHoursForm } from '../bot/ServiceHoursForm';

interface SaveFeedback {
    changedBlocks: string[];
    warnings: string[];
}

export const BotSection = () => {
    const { planTier } = useAuth();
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

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        setBlockedMessage('');
        try {
            setSettings(await getBotSettings());
        } catch (err) {
            const message = err instanceof Error ? err.message : 'No se pudo cargar la configuración del bot.';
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
    }, [load]);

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
            setHistoryOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo restaurar la versión.');
        } finally {
            setPublishing(false);
        }
    };

    const handleToggleBotEnabled = async (enabled: boolean) => {
        setTogglingBot(true);
        setError('');
        try {
            setSettings(await toggleBotEnabled(enabled));
            setKillSwitchOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado del bot.');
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

    if (loading) {
        return (
            <div className="flex items-center gap-2 rounded-lg border bg-card p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando configuración del bot...
            </div>
        );
    }

    if (blockedMessage) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Bot className="h-5 w-5 text-[#152252]" />
                        <CardTitle>Configuración del bot</CardTitle>
                    </div>
                    <CardDescription>{blockedMessage}</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        Podrás editar tu asistente desde aquí cuando el bot esté generado y tu cuenta activada.
                    </p>
                </CardContent>
            </Card>
        );
    }

    if (!settings) {
        return <p className="text-sm text-destructive">{error || 'No se pudo cargar la configuración del bot.'}</p>;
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
        />
    );

    return (
        <div className="space-y-6">
            {/* Dos pestañas porque son dos decisiones distintas y se confundían al estar
                apiladas: "Disponibilidad" controla SI y CUÁNDO responde el motor
                conversacional (infraestructura, efecto inmediato); "Configuración del
                asistente" controla QUÉ dice y CÓMO se comporta cuando sí responde
                (contenido versionado, requiere publicar). El indicador de estado va en la
                propia pestaña para que se vea si el bot está apagado sin tener que
                entrar. */}
            <Tabs defaultValue="disponibilidad" className="space-y-6">
                <TabsList>
                    <TabsTrigger value="disponibilidad" className="gap-2">
                        <span
                            aria-hidden
                            className={`h-2 w-2 rounded-full ${settings.botEnabled ? 'bg-green-600' : 'bg-destructive'}`}
                        />
                        Disponibilidad del bot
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

            {/* SECCIÓN 1: disponibilidad del bot — kill switch + horario de n8n.
                No confundir con el horario semanal de la pestaña "Agenda" — ese es un dato
                que el asistente usa al conversar, no un interruptor de si contesta o no.
                Disponible también en free trial (docs/business/SL-PMO-011): apagar el bot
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
                                    {settings.botEnabled ? 'Bot activo' : 'Bot apagado'}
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

                <ServiceHoursForm
                    botEnabled={settings.botEnabled}
                    serviceHours={settings.serviceHours}
                    saving={savingHours}
                    onSave={handleSaveServiceHours}
                />
            </TabsContent>

            {/* SECCIÓN 2: configuración del asistente — versión, objetivo y los módulos
                que arman el prompt (comportamiento, FAQs, plantillas, filtros, datos del
                lead, sedes, agenda, restricciones). Todo esto pasa por el ciclo
                candidate → published → archived. Bloqueada en free trial
                (docs/business/SL-PMO-011) — el gate real está en el backend
                (onboarding-bre-api rechaza con 403); esto es solo la vista bloqueada. */}
            <TabsContent value="asistente" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                    Qué dice y cómo se comporta tu asistente cuando responde. Los cambios quedan como
                    borrador hasta que publiques una nueva versión.
                </p>

                {isTrial ? (
                    <PlanLockedOverlay
                        title="Configuración del asistente"
                        description="Editar el comportamiento, FAQs, plantillas y demás del bot se habilita en el plan completo."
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
                        <DialogTitle>Publicar versión del bot</DialogTitle>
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
                    <div className="max-h-80 space-y-2 overflow-y-auto">
                        {settings.versions.map((version) => (
                            <div key={version.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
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
                                {canRollbackToVersion(version) && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="ml-auto"
                                        disabled={publishing}
                                        onClick={() => void handleRollback(version.id)}
                                    >
                                        <Undo2 className="mr-1 h-3 w-3" />
                                        Restaurar
                                    </Button>
                                )}
                            </div>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Confirmación para apagar el bot */}
            <Dialog open={killSwitchOpen} onOpenChange={setKillSwitchOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>¿Apagar el bot?</DialogTitle>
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
                            Apagar bot
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};
