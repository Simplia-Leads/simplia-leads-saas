import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Megaphone, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/useAuth';
import { PlanLockedOverlay } from '@/shared/ui/PlanLockedOverlay';
import { PageHeader } from '@/shared/ui/brand';
import type { FollowUpCampaignSettings } from '@/domain/campaigns/followUpCampaign';
import {
    fetchCampaignSettings,
    fetchFollowUpDeliveries,
    saveCampaignSettings,
} from '@/infrastructure/supabase/CampaignSettingsClient';
import { FollowUpCampaignForm } from './FollowUpCampaignForm';
import { FollowUpHistoryTable } from './FollowUpHistoryTable';

/**
 * /campanas — módulo Campañas.
 *
 * Hoy tiene un solo submódulo real, "Seguimiento automático" (las *campañas
 * activas de seguimiento* de la spec en docs/outbound/): vuelve a escribirle al
 * lead que dejó de responder y, si sigue sin contestar, lo pasa a seguimiento
 * humano. Las *campañas puntuales* de esa misma spec (audiencias por CSV,
 * plantillas aprobadas de Meta, Resend) no están construidas y se anuncian aquí
 * en vez de en el sidebar, para que el menú no tenga entradas muertas.
 */
const CampaignsPage = () => {
    const { organizationId, planTier } = useAuth();
    const queryClient = useQueryClient();
    const isTrial = planTier === 'trial';

    const settingsQuery = useQuery({
        queryKey: ['campaigns', 'settings', organizationId],
        queryFn: () => fetchCampaignSettings(organizationId as string),
        enabled: Boolean(organizationId),
    });

    const deliveriesQuery = useQuery({
        queryKey: ['campaigns', 'deliveries', organizationId],
        queryFn: () => fetchFollowUpDeliveries(organizationId as string),
        enabled: Boolean(organizationId),
    });

    const saveMutation = useMutation({
        mutationFn: (settings: FollowUpCampaignSettings) =>
            saveCampaignSettings(organizationId as string, settings),
        onSuccess: (saved) => {
            queryClient.setQueryData(['campaigns', 'settings', organizationId], saved);
        },
    });

    if (!organizationId) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Megaphone className="h-5 w-5 text-[#071D4F]" />
                        <CardTitle>Campañas</CardTitle>
                    </div>
                    <CardDescription>
                        No encontramos tu negocio en esta sesión. Vuelve a entrar e inténtalo de nuevo.
                    </CardDescription>
                </CardHeader>
            </Card>
        );
    }

    if (settingsQuery.isLoading) {
        return (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card shadow-card p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando campañas...
            </div>
        );
    }

    if (settingsQuery.isError || !settingsQuery.data) {
        return (
            <p className="text-sm text-destructive">
                {settingsQuery.error instanceof Error
                    ? settingsQuery.error.message
                    : 'No se pudieron cargar las campañas.'}
            </p>
        );
    }

    const settings = settingsQuery.data;

    const followUpSection = (
        <div className="space-y-4">
            <FollowUpCampaignForm
                settings={settings}
                saving={saveMutation.isPending}
                onSave={async (next) => {
                    await saveMutation.mutateAsync(next);
                }}
            />
            <FollowUpHistoryTable deliveries={deliveriesQuery.data ?? []} />
        </div>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Recuperación de oportunidades"
                title="Campañas"
                description="Automatiza el seguimiento de leads que dejaron la conversación a medias y revisa cada entrega."
            />
            <Tabs defaultValue="seguimiento" className="space-y-6">
                <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:grid-cols-2 lg:w-auto">
                    <TabsTrigger value="seguimiento" className="gap-2">
                        <span
                            aria-hidden
                            className={`h-2 w-2 rounded-full ${settings.enabled ? 'bg-green-600' : 'bg-muted-foreground/40'}`}
                        />
                        Seguimiento automático
                    </TabsTrigger>
                    <TabsTrigger value="puntuales">Campañas puntuales</TabsTrigger>
                </TabsList>

                <TabsContent value="seguimiento" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                        Recupera al lead que se quedó a medias: si deja de responder, tu asistente le vuelve a
                        escribir y, si aun así no contesta, lo pasa a tu equipo.
                    </p>

                    {isTrial ? (
                        <PlanLockedOverlay
                            title="Campañas de seguimiento"
                            description="Recuperar automáticamente a los leads que no responden se habilita en el plan completo."
                        >
                            {followUpSection}
                        </PlanLockedOverlay>
                    ) : (
                        followUpSection
                    )}
                </TabsContent>

                <TabsContent value="puntuales">
                    <Card>
                        <CardHeader>
                            <div className="flex items-center gap-2">
                                <Upload className="h-5 w-5 text-[#071D4F]" />
                                <CardTitle className="text-base">Campañas puntuales</CardTitle>
                                <Badge variant="secondary" className="text-[10px]">Próximamente</Badge>
                            </div>
                            <CardDescription>
                                Enviar una comunicación puntual a una lista de contactos por WhatsApp o correo:
                                subir la audiencia desde un archivo o elegirla entre tus leads, armar la plantilla
                                con variables y ver el resultado de cada envío.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <p className="text-sm text-muted-foreground">
                                A diferencia del seguimiento automático, que reacciona solo, estas campañas las
                                lanzas tú cuando quieres. Te avisaremos en cuanto estén disponibles.
                            </p>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
};

export default CampaignsPage;
