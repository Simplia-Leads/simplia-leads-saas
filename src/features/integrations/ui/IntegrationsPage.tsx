import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plug } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/useAuth";
import { listChannels } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { telegramChannels, websiteChannels } from "../model/integrationsModel";
import { TelegramChannelCard } from "./TelegramChannelCard";
import { WebsiteChannelCard } from "./WebsiteChannelCard";

const CHANNELS_QUERY_KEY = ["integrations", "channels"];

// /integraciones — canales self-service de Chatwoot. Free trial: solo
// Telegram (tope de 1). Plan completo: Telegram + Sitio web, ilimitados
// (docs/business/SL-PMO-011).
const IntegrationsPage = () => {
    const { planTier } = useAuth();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: CHANNELS_QUERY_KEY,
        queryFn: listChannels,
    });

    const handleChanged = () => {
        void queryClient.invalidateQueries({ queryKey: CHANNELS_QUERY_KEY });
    };

    if (query.isLoading) {
        return (
            <div className="flex items-center gap-2 rounded-lg border bg-card p-6 text-sm text-muted-foreground">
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

    const { channels, chatwootConfigured } = query.data ?? { channels: [], chatwootConfigured: false };

    if (!chatwootConfigured) {
        return (
            <Card>
                <CardHeader>
                    <div className="flex items-center gap-2">
                        <Plug className="h-5 w-5 text-[#152252]" />
                        <CardTitle>Integraciones</CardTitle>
                    </div>
                    <CardDescription>
                        Conecta tu asistente a Telegram y a tu sitio web. Se habilita cuando Simplia active tu cuenta de Chatwoot.
                    </CardDescription>
                </CardHeader>
            </Card>
        );
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="font-display text-xl font-semibold text-[#152252]">Integraciones</h1>
                <p className="text-sm text-muted-foreground">
                    Conecta a tu asistente los canales por donde tus clientes te escriben.
                </p>
            </div>
            <TelegramChannelCard planTier={planTier} channels={telegramChannels(channels)} onChanged={handleChanged} />
            <WebsiteChannelCard planTier={planTier} channels={websiteChannels(channels)} onChanged={handleChanged} />
        </div>
    );
};

export default IntegrationsPage;
