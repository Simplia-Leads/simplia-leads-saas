import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plug } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { listChannels } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { PageHeader } from "@/shared/ui/brand";
import { isFeatureLockedForTier } from "@/domain/billing/planTier";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";
import { resolveEffectiveTier } from "../model/integrationsModel";
import {
    INTEGRATIONS_TAB_PARAM,
    integrationsTabLabel,
    parseIntegrationsTab,
    type IntegrationsTab,
} from "../model/integrationsTabs";
import { ChannelsTab } from "./ChannelsTab";
import { EmailCalendarIntegrationsTab } from "./EmailCalendarIntegrationsTab";
import { MetaIntegrationsTab } from "./MetaIntegrationsTab";
import { CobrosTab } from "./CobrosTab";
import { WidgetSnippetDialog } from "./WidgetSnippetDialog";

const CHANNELS_QUERY_KEY = ["integrations", "channels"];

// /integraciones tiene dos pestañas:
//  - "Canales": los inboxes de Chatwoot (SL-PMO-013). Seis en el catálogo:
//    WhatsApp, Telegram y Sitio web son autoservicio; Facebook, Instagram y
//    TikTok son de conexión asistida porque Chatwoot no permite crearlos por
//    API. Free trial: solo Telegram, tope de 1 (SL-PMO-011).
//  - "Meta Ads y CAPI": publicidad y eventos de conversión (SL-PMO-014), que
//    NO son canales de conversación y son completamente opcionales.
const IntegrationsPage = () => {
    const { planTier } = useAuth();
    const queryClient = useQueryClient();
    const [searchParams, setSearchParams] = useSearchParams();
    const [snippet, setSnippet] = useState<{ websiteToken: string; baseUrl: string } | null>(null);

    const query = useQuery({
        queryKey: CHANNELS_QUERY_KEY,
        queryFn: listChannels,
    });

    const handleChanged = () => {
        void queryClient.invalidateQueries({ queryKey: CHANNELS_QUERY_KEY });
    };

    // La pestaña vive en la URL para que "Configurar en Integraciones" desde
    // Tendencias pueda enlazar directo a /integraciones?tab=meta.
    const activeTab = parseIntegrationsTab(searchParams.get(INTEGRATIONS_TAB_PARAM));
    const handleTabChange = (value: string) => {
        const next = parseIntegrationsTab(value);
        const params = new URLSearchParams(searchParams);
        params.set(INTEGRATIONS_TAB_PARAM, next);
        setSearchParams(params, { replace: true });
    };

    if (query.isLoading) {
        return (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-card shadow-card p-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Cargando integraciones...
            </div>
        );
    }

    if (query.isError) {
        return (
            <p className="text-sm text-destructive">
                {query.error instanceof Error ? query.error.message : "No se pudieron cargar las integraciones."}
            </p>
        );
    }

    const snapshot = query.data;
    if (!snapshot) return null;

    // Sin cuenta de Chatwoot no hay account_id, y tanto los canales como la
    // configuración de Meta se guardan contra él: no hay nada usable todavía.
    if (!snapshot.chatwootConfigured) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Plug className="h-5 w-5 text-[#071D4F]" />
                        <CardTitle>Integraciones</CardTitle>
                    </div>
                    <CardDescription>
                        Conecta los canales por donde te escriben tus clientes. Se habilita cuando Simplia active tu
                        cuenta de Chatwoot.
                    </CardDescription>
                </CardHeader>
            </Card>
        );
    }

    const tier = resolveEffectiveTier(snapshot, planTier);

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Canales e integraciones"
                title="Integraciones"
                description="Conecta a tu asistente los canales por donde tus clientes te escriben y, si anuncias en Meta, tu publicidad."
            />

            <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
                <TabsList className="grid h-auto w-full grid-cols-1 gap-1 sm:grid-cols-4 lg:w-auto">
                    {(["canales", "correo", "meta", "cobros"] as IntegrationsTab[]).map((tab) => (
                        <TabsTrigger key={tab} value={tab}>
                            {integrationsTabLabel(tab)}
                        </TabsTrigger>
                    ))}
                </TabsList>

                <TabsContent value="canales" className="space-y-6">
                    <ChannelsTab
                        snapshot={snapshot}
                        tier={tier}
                        onChanged={handleChanged}
                        onWidgetSnippet={setSnippet}
                        onRetry={() => void query.refetch()}
                    />
                </TabsContent>

                <TabsContent value="meta" className="space-y-6">
                    <MetaIntegrationsTab tier={tier} />
                </TabsContent>

                <TabsContent value="correo" className="space-y-6">
                    <EmailCalendarIntegrationsTab />
                </TabsContent>

                <TabsContent value="cobros" className="space-y-6">
                    {/*
                      El candado es solo la vista bloqueada: el control real es
                      la RLS de organization_payment_settings, que rechaza la
                      escritura de una organización en prueba aunque llame
                      directo a PostgREST.
                    */}
                    {isFeatureLockedForTier(tier, "lead_payments") ? (
                        <PlanLockedOverlay
                            title="Cobros en el chat"
                            description="Cobrar a tus clientes dentro de la conversación se habilita en el plan completo."
                        >
                            <CobrosTab />
                        </PlanLockedOverlay>
                    ) : (
                        <CobrosTab />
                    )}
                </TabsContent>
            </Tabs>

            <WidgetSnippetDialog
                snippet={snippet}
                onOpenChange={(open) => { if (!open) setSnippet(null); }}
            />
        </div>
    );
};

export default IntegrationsPage;
