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
import { AgendaForm, LeadFieldsForm, LocationsForm } from './BotStructuredForms';
import { LeadMessagesForm } from './LeadMessagesForm';
import { ContactOfferForm } from './ContactOfferForm';
import { BusinessDataForm } from './BusinessDataForm';
import { CatalogForm, QualifyingForm } from './BotCatalogForms';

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
}: BotAssistantConfigSectionProps) => (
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

        {/* Objetivo: de solo lectura AQUÍ. Se cambia desde "Disponibilidad del asistente"
            (ObjectiveSwitchCard), porque cambiarlo invalida sedes/agenda/campos del lead/
            estilo/prompt y manda al negocio de vuelta a la configuración inicial. */}
        <Card>
            <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                    <CardTitle className="text-base">Objetivo del asistente</CardTitle>
                    <Badge variant="secondary">{isAppointments ? 'Citas presenciales' : 'Reuniones virtuales'}</Badge>
                </div>
                <CardDescription>
                    Determina el flujo operativo y las integraciones de tu asistente. Puedes cambiarlo desde
                    "Cuenta y objetivo", pero implica volver a configurar {isAppointments ? 'agenda y datos del lead' : 'sedes, agenda y datos del lead'} y
                    generar una versión nueva.
                </CardDescription>
            </CardHeader>
        </Card>

        {/* Módulos editables */}
        <Tabs defaultValue="internal_data">
            <div className="overflow-x-auto pb-1">
                <TabsList className="inline-flex h-auto flex-wrap justify-start">
                    <TabsTrigger value="internal_data">Datos del negocio</TabsTrigger>
                    <TabsTrigger value="behavior">Comportamiento</TabsTrigger>
                    <TabsTrigger value="faqs">FAQs</TabsTrigger>
                    <TabsTrigger value="templates">Plantillas</TabsTrigger>
                    <TabsTrigger value="catalog">Productos</TabsTrigger>
                    <TabsTrigger value="filters">Filtros</TabsTrigger>
                    <TabsTrigger value="qualifying">Preguntas filtro</TabsTrigger>
                    <TabsTrigger value="lead_fields">Datos del lead</TabsTrigger>
                    {isAppointments && <TabsTrigger value="locations">Sedes y horarios</TabsTrigger>}
                    <TabsTrigger value="agenda">Agenda</TabsTrigger>
                    <TabsTrigger value="restrictions">Restricciones</TabsTrigger>
                </TabsList>
            </div>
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
            <TabsContent value="filters">
                <FiltersForm filters={settings.filters} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="qualifying">
                <QualifyingForm settings={settings} saving={saving} onSave={onModuleSave} />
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
                                «Preguntas filtro»: los datos generales se piden en todas las rutas y, en cada respuesta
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
            {isAppointments && (
                <TabsContent value="locations">
                    <LocationsForm locations={settings.locations} saving={saving} onSave={onModuleSave} />
                </TabsContent>
            )}
            <TabsContent value="agenda">
                <AgendaForm agenda={settings.agenda} isAppointments={isAppointments} saving={saving} onSave={onModuleSave} />
                <ContactOfferForm settings={settings} saving={saving} onSave={onModuleSave} />
            </TabsContent>
            <TabsContent value="restrictions">
                <RestrictionsForm restrictions={settings.restrictions} saving={saving} onSave={onModuleSave} />
            </TabsContent>
        </Tabs>
    </>
);
