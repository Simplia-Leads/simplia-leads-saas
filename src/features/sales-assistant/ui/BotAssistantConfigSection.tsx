import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, History, Rocket, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    canPublishVersion,
    PROMPT_BLOCK_LABELS,
    type BotSettings,
    type BotSettingsModuleKey,
} from '../domain/botSettings';
import { BehaviorForm, FaqsForm, RestrictionsForm, TemplatesForm, FiltersForm } from './BotTextForms';
import { AgendaForm, LeadFieldsForm } from './BotStructuredForms';
import { LeadMessagesForm } from './LeadMessagesForm';
import { ContactOfferForm } from './ContactOfferForm';
import { BusinessDataForm } from './BusinessDataForm';
import { BusinessContextForm } from './BusinessContextForm';
import { ObjectiveSwitchCard } from './ObjectiveSwitchCard';
import { CatalogForm, QualifyingForm } from './BotCatalogForms';
import { useAuth } from '@/context/useAuth';

/**
 * Orden de «Configuración del asistente» (decisión del dueño, 2026-12-21): el mismo recorrido y los mismos nombres que
 * el onboarding, y después lo que solo existe en Ajustes. «Reglas de tiempo» es la pestaña de Agenda.
 */
const CONFIG_MODULES = [
    { key: 'business_context', label: 'Datos del negocio' },
    { key: 'internal_data', label: 'Tus números de venta' },
    { key: 'catalog', label: 'Productos' },
    { key: 'objective', label: 'Objetivo operativo' },
    { key: 'agenda', label: 'Reglas de tiempo' },
    { key: 'behavior', label: 'Tono y emojis' },
    { key: 'qualifying', label: 'Qué preguntar antes' },
    { key: 'restrictions', label: 'Restricciones' },
    { key: 'faqs', label: 'FAQs' },
    { key: 'templates', label: 'Plantillas' },
    { key: 'filters', label: 'Filtros' },
    { key: 'lead_fields', label: 'Datos del lead' },
] as const;
/**
 * «Filtros» solo lo ve Simplia en «Entrar como administrador» (decisión del dueño, 2026-12-22): son reglas técnicas que
 * el sistema arma solo desde «Qué preguntar antes» y «Datos del lead», y al negocio lo confundían. Ocultarlo no borra
 * nada: `bre.filter_rules` se conserva y `filters_block` se sigue compilando en el prompt.
 */
const SIMPLIA_ONLY_MODULES: readonly string[] = ['filters'];
const visibleModules = (isAdminViewingAs: boolean) =>
    CONFIG_MODULES.filter((module) => isAdminViewingAs || !SIMPLIA_ONLY_MODULES.includes(module.key));

interface SaveFeedback {
    changedBlocks: string[];
    warnings: string[];
}

interface BotAssistantConfigSectionProps {
    settings: BotSettings;
    isAppointments: boolean;
    error: string;
    feedback: SaveFeedback | null;
    saving: boolean;
    onModuleSave: (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;
    onOpenHistory: () => void;
    onOpenPublish: () => void;
    /** Recarga los ajustes tras subir o borrar un documento del catálogo. */
    onReloadSettings?: () => Promise<void> | void;
    /** Módulo que se debe abrir (por ejemplo `objective`, desde «Cuenta y objetivo»). */
    requestedModule?: string;
}

// Version bar + objective + the 9 prompt module tabs — "Configuración del
// asistente" (Asistente de Ventas §2). Extracted out of SalesAssistantPage so it can be
// rendered once for real and once inside PlanLockedOverlay for a free trial
// (docs/business/SL-PMO-011) without duplicating this markup.
export const BotAssistantConfigSection = ({
    settings,
    isAppointments,
    error,
    feedback,
    saving,
    onModuleSave,
    onOpenHistory,
    onOpenPublish,
    onReloadSettings,
    requestedModule,
}: BotAssistantConfigSectionProps) => {
    const { isAdminViewingAs } = useAuth();
    const modules = visibleModules(isAdminViewingAs);
    const moduleKeys: string[] = modules.map((module) => module.key);
    // Controlado: «Qué preguntar antes» lleva a «Productos» cuando una respuesta necesita relacionar uno.
    const [tab, setTab] = useState(requestedModule && moduleKeys.includes(requestedModule) ? requestedModule : 'business_context');
    useEffect(() => {
        if (requestedModule && moduleKeys.includes(requestedModule)) setTab(requestedModule);
        // moduleKeys solo cambia al entrar o salir de «Entrar como administrador», que recarga la página.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [requestedModule]);
    return (
    <>
        {/* Barra de versión */}
        <Card>
            <CardContent className="flex flex-wrap items-center gap-3 pt-6">
                <div className="flex items-center gap-2">
                    <Bot className="h-5 w-5 text-[#071D4F]" />
                    <span className="text-sm font-semibold">Versión del asistente</span>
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
                {settings.candidateOutdated && (
                    <span className="text-sm text-amber-800">
                        Cambiaste datos del onboarding. Regenera el candidato y publícalo para actualizar el asistente en vivo.
                    </span>
                )}
                <div className="ml-auto flex gap-2">
                    <Button variant="outline" size="sm" onClick={onOpenHistory}>
                        <History className="mr-1 h-4 w-4" />
                        Historial
                    </Button>
                    <Button
                        size="sm"
                        disabled={!canPublishVersion(settings.pendingCandidate)}
                        onClick={onOpenPublish}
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
                {/*
                  * La lista es el diff contra la versión PUBLICADA, no contra lo
                  * que había antes de este cambio: responde "qué cambiará cuando
                  * publiques". Sin versión publicada no hay contra qué comparar y
                  * el backend devuelve todos los bloques, así que decir "afectados"
                  * hacía creer que editar una plantilla había tocado el prompt
                  * entero.
                  */}
                <p className="font-medium text-[#071D4F]">
                    {settings.publishedVersion ? (
                        <>
                            Cambio guardado como borrador. Al publicar cambiarán estos bloques respecto a la
                            versión v{settings.publishedVersion.versionNumber}:{' '}
                            {feedback.changedBlocks.length
                                ? feedback.changedBlocks.map((key) => PROMPT_BLOCK_LABELS[key] ?? key).join(', ')
                                : 'ninguno (el borrador es idéntico a la versión publicada)'}
                            .
                        </>
                    ) : (
                        <>
                            Cambio guardado como borrador. Todavía no hay ninguna versión publicada, así que al
                            publicar se activará el prompt completo, no solo lo que acabas de editar.
                        </>
                    )}
                </p>
                {feedback.warnings.map((warning) => (
                    <p key={warning} className="flex items-start gap-2 text-amber-700">
                        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                        {warning}
                    </p>
                ))}
                <p className="text-muted-foreground">
                    El asistente seguirá usando la versión publicada hasta que pulses «Publicar».
                </p>
            </div>
        )}

        {/* Módulos editables */}
        <Tabs value={tab} onValueChange={setTab}>
            <div className="overflow-x-auto pb-1">
                <TabsList className="inline-flex h-auto flex-wrap justify-start">
                    {modules.map((module) => (
                        <TabsTrigger key={module.key} value={module.key} className="min-h-11 sm:min-h-9">{module.label}</TabsTrigger>
                    ))}
                </TabsList>
            </div>
            <TabsContent value="business_context">
                <BusinessContextForm fields={settings.businessContext ?? []} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="objective">
                <Card>
                    <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                            <CardTitle className="text-base">Objetivo operativo</CardTitle>
                            <Badge variant="secondary">{isAppointments ? 'Citas presenciales' : 'Reuniones virtuales'}</Badge>
                        </div>
                        <CardDescription>
                            Determina el flujo operativo y las integraciones de tu asistente. Cambiarlo implica volver a
                            configurar la agenda y generar una versión nueva.
                        </CardDescription>
                    </CardHeader>
                </Card>
                <ObjectiveSwitchCard projectId={settings.projectId} objective={settings.objective.objective} />
            </TabsContent>
            <TabsContent value="internal_data">
                <BusinessDataForm internalData={settings.internalData} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="behavior">
                <BehaviorForm behavior={settings.behavior} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="faqs">
                <FaqsForm faqs={settings.faqs} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="templates">
                <TemplatesForm templates={settings.templates} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="catalog">
                <CatalogForm settings={settings} saving={saving} onSave={onModuleSave} onDocumentsChanged={onReloadSettings} />
            </TabsContent>
            {isAdminViewingAs ? (
                <TabsContent value="filters">
                    <FiltersForm filters={settings.filters} saving={saving} onSave={onModuleSave} />
                </TabsContent>
            ) : null}
            <TabsContent value="qualifying">
                <QualifyingForm settings={settings} saving={saving} onSave={onModuleSave} onOpenProducts={() => setTab('catalog')} />
            </TabsContent>
            <TabsContent value="lead_fields">
                {settings.qualifying?.config.enabled ? (
                    // Con preguntas filtro, los datos (generales y de cada ruta) se editan
                    // junto a las preguntas: un solo editor, igual que en el onboarding.
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Datos del lead</CardTitle>
                            <CardDescription>
                                Como tu asistente hace preguntas antes de agendar, los datos se eligen en la pestaña
                                «Qué preguntar antes»: los datos generales se piden en todas las rutas y, en cada respuesta
                                que lleva a la agenda, puedes sumar datos extra solo para esa ruta.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                ) : (
                    <LeadFieldsForm
                        leadFields={settings.leadFields}
                        qualifying={settings.qualifying}
                        objective={settings.objective.objective}
                        saving={saving}
                        onSave={onModuleSave}
                    />
                )}
                {/* Con o sin preguntas filtro: es la forma de pedir los datos, no cuáles se piden. */}
                <LeadMessagesForm settings={settings} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="agenda">
                <AgendaForm agenda={settings.agenda} isAppointments={isAppointments} saving={saving} onSave={onModuleSave} />
                <ContactOfferForm settings={settings} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="restrictions">
                <RestrictionsForm restrictions={settings.restrictions} templates={settings.templates} saving={saving} onSave={onModuleSave} />
            </TabsContent>
        </Tabs>
    </>
    );
};
