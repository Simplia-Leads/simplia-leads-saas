import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plug, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/useAuth";
import { listChannels } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { PageHeader } from "@/shared/ui/brand";
import { buildChannelCardModels, resolveEffectiveTier, unknownChannels } from "../model/integrationsModel";
import { ChannelCard } from "./ChannelCard";
import { WidgetSnippetDialog } from "./WidgetSnippetDialog";

const CHANNELS_QUERY_KEY = ["integrations", "channels"];

// /integraciones — canales de Chatwoot (SL-PMO-013). Seis canales en el
// catálogo: WhatsApp, Telegram y Sitio web son autoservicio; Facebook,
// Instagram y TikTok son de conexión asistida porque Chatwoot no permite
// crearlos por API. Free trial: solo Telegram, tope de 1 (SL-PMO-011).
const IntegrationsPage = () => {
    const { planTier } = useAuth();
    const queryClient = useQueryClient();
    const [snippet, setSnippet] = useState<{ websiteToken: string; baseUrl: string } | null>(null);

    const query = useQuery({
        queryKey: CHANNELS_QUERY_KEY,
        queryFn: listChannels,
    });

    const handleChanged = () => {
        void queryClient.invalidateQueries({ queryKey: CHANNELS_QUERY_KEY });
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

    // Chatwoot rechazó o no respondió: antes esto salía como un texto técnico
    // en rojo ("HTTP 403"). Ahora se explica y se ofrece qué hacer.
    if (snapshot.failure) {
        const credentialsRejected = snapshot.failure === "credentials_rejected";
        return (
            <div className="space-y-6">
                <PageHeader eyebrow="Canales" title="Integraciones" description="Conecta a tu asistente los canales por donde tus clientes te escriben." />
                <Alert variant="destructive">
                    <ShieldAlert className="h-4 w-4" />
                    <AlertTitle>
                        {credentialsRejected ? "No podemos leer tus canales" : "Chatwoot no responde ahora mismo"}
                    </AlertTitle>
                    <AlertDescription className="space-y-3">
                        <p>{snapshot.failureMessage}</p>
                        <p className="text-sm">
                            {credentialsRejected
                                ? "Tus conversaciones no se pierden: solo hay que volver a conectar la cuenta. Escríbenos desde Ayuda y lo resolvemos."
                                : "Suele ser temporal. Si sigue igual en unos minutos, avísanos desde Ayuda."}
                        </p>
                        <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
                            Reintentar
                        </Button>
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    const tier = resolveEffectiveTier(snapshot, planTier);
    const cards = buildChannelCardModels(snapshot, tier);
    const others = unknownChannels(snapshot.channels);

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow="Canales"
                title="Integraciones"
                description="Conecta a tu asistente los canales por donde tus clientes te escriben."
            />

            {cards.map((model) => (
                <ChannelCard
                    key={model.entry.slug}
                    model={model}
                    onChanged={handleChanged}
                    onWidgetSnippet={setSnippet}
                />
            ))}

            {/*
              Cualquier inbox cuyo tipo el catálogo no conoce todavía. Se
              muestra en vez de ocultarse: si Chatwoot añade un canal nuevo,
              el negocio lo ve aquí sin esperar a un despliegue nuestro.
            */}
            {others.length > 0 && (
                <Card>
                    <CardHeader>
                        <CardTitle>Otros canales</CardTitle>
                        <CardDescription>
                            Canales activos en tu cuenta que todavía no se configuran desde SimpliaLeads. Funcionan con
                            normalidad; para cambiarlos, escríbenos desde Ayuda.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2">
                        {others.map((channel) => (
                            <div key={channel.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                                <span className="font-medium">{channel.name}</span>
                                <Badge variant="outline" className="text-[10px]">
                                    {channel.unknownChannelLabel ?? channel.chatwootChannelType}
                                </Badge>
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}

            <WidgetSnippetDialog
                snippet={snippet}
                onOpenChange={(open) => { if (!open) setSnippet(null); }}
            />
        </div>
    );
};

export default IntegrationsPage;
