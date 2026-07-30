import { useCallback, useEffect, useState } from 'react';
import { Bot, CheckCircle2, History, Loader2, Power, Rocket, TriangleAlert, Undo2 } from 'lucide-react';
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
import {
    canPublishVersion,
    canRollbackToVersion,
    PROMPT_BLOCK_LABELS,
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
import { BehaviorForm, FaqsForm, RestrictionsForm, TemplatesForm, FiltersForm } from '../bot/BotTextForms';
import { AgendaForm, LeadFieldsForm, LocationsForm } from '../bot/BotStructuredForms';
import { ServiceHoursForm } from '../bot/ServiceHoursForm';

interface SaveFeedback {
    changedBlocks: string[];
    warnings: string[];
}

export const BotSection = () => {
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

    return (
        <div className="space-y-8">
            {/* SECCIÓN 1: disponibilidad del bot — kill switch + horario de n8n.
                Deliberadamente separada de "Configuración del asistente": esto controla
                SI y CUÁNDO el motor conversacional responde en absoluto (infraestructura,
                efecto inmediato); lo de abajo controla QUÉ dice y CÓMO se comporta cuando
                sí responde (contenido versionado). No confundir con el horario semanal de
                la pestaña "Agenda" — ese es un dato que el asistente usa al conversar, no
                un interruptor de si contesta o no. */}
            <div className="space-y-4">
                <div>
                    <h2 className="text-base font-semibold text-[#152252]">Disponibilidad del bot</h2>
                    <p className="text-sm text-muted-foreground">
                        Si tu asistente está respondiendo mensajes ahora mismo, y en qué horario lo hace.
                        Se aplica de inmediato, sin publicación.
                    </p>
                </div>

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
            </div>

            <div className="border-t" />

            {/* SECCIÓN 2: configuración del asistente — versión, objetivo y los módulos
                que arman el prompt (comportamiento, FAQs, plantillas, filtros, datos del
                lead, sedes, agenda, restricciones). Todo esto pasa por el ciclo
                candidate → published → archived. */}
            <div className="space-y-4">
                <div>
                    <h2 className="text-base font-semibold text-[#152252]">Configuración del asistente</h2>
                    <p className="text-sm text-muted-foreground">
                        Qué dice y cómo se comporta tu asistente cuando responde. Los cambios quedan como
                        borrador hasta que publiques una nueva versión.
                    </p>
                </div>

            {/* Barra de versión */}
            <Card>
                <CardContent className="flex flex-wrap items-center gap-3 pt-6">
                    <div className="flex items-center gap-2">
                        <Bot className="h-5 w-5 text-[#152252]" />
                        <span className="text-sm font-semibold">Versión del bot</span>
                    </div>
                    {settings.publishedVersion ? (
                        <Badge className="bg-green-600 hover:bg-green-600">
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                            Publicada: v{settings.publishedVersion.versionNumber}
                        </Badge>
                    ) : (
                        <Badge variant="secondary">Sin versión publicada</Badge>
                    )}
                    {settings.pendingCandidate && (
                        <Badge variant="outline" className="border-amber-400 text-amber-700">
                            Cambios sin publicar (v{settings.pendingCandidate.versionNumber})
                        </Badge>
                    )}
                    <div className="ml-auto flex gap-2">
                        <Button variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
                            <History className="mr-1 h-4 w-4" />
                            Historial
                        </Button>
                        <Button
                            size="sm"
                            disabled={!canPublishVersion(settings.pendingCandidate)}
                            onClick={() => setPublishOpen(true)}
                        >
                            <Rocket className="mr-1 h-4 w-4" />
                            Publicar
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {error && <p className="text-sm text-destructive">{error}</p>}

            {feedback && (
                <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm">
                    <p className="font-medium text-[#152252]">
                        Cambio guardado como borrador. Bloques del prompt afectados:{' '}
                        {feedback.changedBlocks.length
                            ? feedback.changedBlocks.map((key) => PROMPT_BLOCK_LABELS[key] ?? key).join(', ')
                            : 'ninguno (sin diferencias)'}
                        .
                    </p>
                    {feedback.warnings.map((warning) => (
                        <p key={warning} className="flex items-start gap-2 text-amber-700">
                            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                            {warning}
                        </p>
                    ))}
                    <p className="text-muted-foreground">
                        El bot seguirá usando la versión publicada hasta que pulses «Publicar».
                    </p>
                </div>
            )}

            {/* Objetivo (inmutable) */}
            <Card>
                <CardHeader className="pb-3">
                    <div className="flex items-center gap-2">
                        <CardTitle className="text-base">Objetivo del bot</CardTitle>
                        <Badge variant="secondary">{isAppointments ? 'Citas presenciales' : 'Reuniones virtuales'}</Badge>
                    </div>
                    <CardDescription>
                        Definido al crear el proyecto; no se puede cambiar porque determina el flujo operativo y
                        las integraciones de tu asistente.
                    </CardDescription>
                </CardHeader>
            </Card>

            {/* Módulos editables */}
            <Tabs defaultValue="behavior">
                <div className="overflow-x-auto pb-1">
                    <TabsList className="inline-flex h-auto flex-wrap justify-start">
                        <TabsTrigger value="behavior">Comportamiento</TabsTrigger>
                        <TabsTrigger value="faqs">FAQs</TabsTrigger>
                        <TabsTrigger value="templates">Plantillas</TabsTrigger>
                        <TabsTrigger value="filters">Filtros</TabsTrigger>
                        <TabsTrigger value="lead_fields">Datos del lead</TabsTrigger>
                        {isAppointments && <TabsTrigger value="locations">Sedes y horarios</TabsTrigger>}
                        <TabsTrigger value="agenda">Agenda</TabsTrigger>
                        <TabsTrigger value="restrictions">Restricciones</TabsTrigger>
                    </TabsList>
                </div>
                <TabsContent value="behavior">
                    <BehaviorForm behavior={settings.behavior} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                <TabsContent value="faqs">
                    <FaqsForm faqs={settings.faqs} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                <TabsContent value="templates">
                    <TemplatesForm templates={settings.templates} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                <TabsContent value="filters">
                    <FiltersForm filters={settings.filters} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                <TabsContent value="lead_fields">
                    <LeadFieldsForm leadFields={settings.leadFields} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                {isAppointments && (
                    <TabsContent value="locations">
                        <LocationsForm locations={settings.locations} saving={saving} onSave={handleModuleSave} />
                    </TabsContent>
                )}
                <TabsContent value="agenda">
                    <AgendaForm agenda={settings.agenda} isAppointments={isAppointments} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
                <TabsContent value="restrictions">
                    <RestrictionsForm restrictions={settings.restrictions} saving={saving} onSave={handleModuleSave} />
                </TabsContent>
            </Tabs>
            </div>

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
