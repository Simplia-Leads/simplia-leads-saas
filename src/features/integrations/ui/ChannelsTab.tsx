import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlanTier } from "@/domain/billing/planTier";
import type { ChannelsSnapshot } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { buildChannelCardModels, unknownChannels } from "../model/integrationsModel";
import { ChannelCard } from "./ChannelCard";
import { ChannelBotSwitch } from "./ChannelBotSwitch";

interface ChannelsTabProps {
    snapshot: ChannelsSnapshot;
    tier: PlanTier;
    onChanged: () => void;
    onWidgetSnippet: (snippet: { websiteToken: string; baseUrl: string }) => void;
    onRetry: () => void;
}

/**
 * Pestaña "Canales": los inboxes de Chatwoot del negocio (SL-PMO-013).
 *
 * El fallo de Chatwoot se muestra AQUÍ y no en la página: antes era un return
 * temprano que escondía todo /integraciones, incluida la configuración de Meta,
 * que no depende para nada de que la API de Chatwoot responda.
 */
export const ChannelsTab = ({ snapshot, tier, onChanged, onWidgetSnippet, onRetry }: ChannelsTabProps) => {
    if (snapshot.failure) {
        const credentialsRejected = snapshot.failure === "credentials_rejected";
        return (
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
                    <Button variant="outline" size="sm" onClick={onRetry}>
                        Reintentar
                    </Button>
                </AlertDescription>
            </Alert>
        );
    }

    const cards = buildChannelCardModels(snapshot, tier);
    const others = unknownChannels(snapshot.channels);

    return (
        <div className="space-y-6">
            <p className="text-sm text-muted-foreground">
                En cada canal conectado puedes encender o apagar el Asistente de Ventas. Apagado, el asistente no
                responde ni manda recordatorios en ese canal y lo atiende tu equipo. Para apagarlo en todos los canales
                a la vez, usa Ajustes → Asistente de Ventas → Disponibilidad.
            </p>
            {cards.map((model) => (
                <ChannelCard
                    key={model.entry.slug}
                    model={model}
                    onChanged={onChanged}
                    onWidgetSnippet={onWidgetSnippet}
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
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium">{channel.name}</span>
                                    <Badge variant="outline" className="text-[10px]">
                                        {channel.unknownChannelLabel ?? channel.chatwootChannelType}
                                    </Badge>
                                </div>
                                <ChannelBotSwitch channel={channel} onChanged={onChanged} />
                            </div>
                        ))}
                    </CardContent>
                </Card>
            )}
        </div>
    );
};
