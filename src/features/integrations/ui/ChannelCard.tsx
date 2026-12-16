import { useState } from "react";
import { Code2, Facebook, Globe, Instagram, Loader2, MessageCircle, Music2, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { WebsiteInstallationGuideButton } from "@/shared/ui/integrations/WebsiteInstallationGuideButton";
import { extraGuidesForChannel, guideIdForChannel } from "@/shared/integration-guides/channelGuides";
import { deleteChannel, type ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { ChannelSlug } from "@/domain/channels/channelCatalog";
import type { ChannelCardModel } from "../model/integrationsModel";
import { ChannelHealthBadge } from "./ChannelHealthBadge";
import { ChannelConnectDialog } from "./ChannelConnectDialog";
import { ChannelReconnectDialog } from "./ChannelReconnectDialog";
import { ChannelOAuthHandoffDialog } from "./ChannelOAuthHandoffDialog";
import { ChannelBotSwitch } from "./ChannelBotSwitch";
import { WebsiteWhatsAppInviteBlock } from "./WebsiteWhatsAppInviteBlock";
import { isOauthHandoffChannel } from "../model/integrationsModel";

const CHANNEL_ICONS: Record<ChannelSlug, typeof Globe> = {
    whatsapp: MessageCircle,
    telegram: Send,
    web_widget: Globe,
    facebook: Facebook,
    instagram: Instagram,
    tiktok: Music2,
    otro: Globe,
};

interface ChannelCardProps {
    model: ChannelCardModel;
    onChanged: () => void;
    onWidgetSnippet: (snippet: { websiteToken: string; baseUrl: string }) => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

const ChannelCardContent = ({ model, onChanged, onWidgetSnippet }: ChannelCardProps) => {
    const [connectOpen, setConnectOpen] = useState(false);
    const [handoffOpen, setHandoffOpen] = useState(false);
    const [reconnecting, setReconnecting] = useState<ChatwootChannel | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(null);

    const { entry, channels, health, quotaReached, oauthHandoffReady } = model;
    const Icon = CHANNEL_ICONS[entry.slug];
    const selfService = entry.connection === "self_service";
    const isHandoff = isOauthHandoffChannel(entry.slug);
    const guideId = guideIdForChannel(entry.slug);

    const handleDelete = async (channel: ChatwootChannel) => {
        setDeletingId(channel.id);
        try {
            await deleteChannel(channel.id);
            toast.success(`Canal "${channel.name}" eliminado.`);
            onChanged();
        } catch (err) {
            toast.error(getErrorMessage(err));
        } finally {
            setDeletingId(null);
        }
    };

    const handleConnected = (result: { websiteToken?: string; baseUrl?: string }) => {
        if (result.websiteToken && result.baseUrl) {
            onWidgetSnippet({ websiteToken: result.websiteToken, baseUrl: result.baseUrl });
        }
        onChanged();
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Icon className="h-5 w-5 text-[#071D4F]" aria-hidden />
                        <CardTitle>{entry.label}</CardTitle>
                        <ChannelHealthBadge health={health} />
                    </div>

                    {entry.slug === "whatsapp" ? (
                        // WhatsApp es el único canal con dos caminos reales: igual que en
                        // Chatwoot, el principal es iniciar sesión con Facebook (Embedded
                        // Signup, misma pantalla real de Chatwoot) — el formulario manual
                        // con IDs de Meta Cloud API queda como alternativa, no al revés.
                        // Si el enlace a Chatwoot no está listo (self-hosted sin la Meta
                        // App registrada todavía), el botón principal cae al formulario
                        // manual, que no depende de eso.
                        <Button
                            size="sm"
                            onClick={() => (oauthHandoffReady ? setHandoffOpen(true) : setConnectOpen(true))}
                            disabled={quotaReached}
                        >
                            <Plus className="mr-1 h-4 w-4" />
                            Conectar
                        </Button>
                    ) : selfService ? (
                        <Button size="sm" onClick={() => setConnectOpen(true)} disabled={quotaReached}>
                            <Plus className="mr-1 h-4 w-4" />
                            Conectar
                        </Button>
                    ) : (
                        <Button
                            size="sm"
                            variant={channels.length ? "outline" : "default"}
                            onClick={() => setHandoffOpen(true)}
                            disabled={!oauthHandoffReady}
                            title={oauthHandoffReady ? undefined : "Todavía no está habilitado para tu cuenta. Escríbenos desde Ayuda."}
                        >
                            <Plus className="mr-1 h-4 w-4" />
                            Conectar
                        </Button>
                    )}
                </div>
                <CardDescription>
                    {entry.description}
                    {quotaReached && selfService && " La prueba gratuita permite un solo canal."}
                    {isHandoff && !oauthHandoffReady && " Este canal todavía no está habilitado para tu cuenta."}
                </CardDescription>
                {entry.slug === "whatsapp" && oauthHandoffReady && (
                    <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto justify-start p-0 text-xs"
                        onClick={() => setConnectOpen(true)}
                    >
                        o ingresa tus credenciales de Meta Cloud API manualmente
                    </Button>
                )}
                {guideId && <IntegrationGuideButton guideId={guideId} className="self-start" />}
                {extraGuidesForChannel(entry.slug).map((extra) => (
                    <IntegrationGuideButton
                        key={extra.guideId}
                        guideId={extra.guideId}
                        label={extra.label}
                        className="self-start"
                    />
                ))}
                {entry.slug === "web_widget" && <WebsiteInstallationGuideButton className="self-start" />}
            </CardHeader>

            <CardContent className="space-y-2">
                <p className="text-sm text-muted-foreground">{health.reason}</p>

                {channels.map((channel) => (
                    <div key={channel.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{channel.name}</span>
                            {channel.phoneNumber && (
                                <span className="text-muted-foreground">{channel.phoneNumber}</span>
                            )}
                            {channel.websiteUrl && (
                                <span className="text-muted-foreground">{channel.websiteUrl}</span>
                            )}
                            {channel.reauthorizationRequired && (
                                <Badge variant="destructive" className="text-[10px]">Requiere reconexión</Badge>
                            )}
                            {!channel.createdBySimpliaLeads && (
                                <Badge variant="outline" className="text-[10px]">Lo conectó Simplia</Badge>
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                            <ChannelBotSwitch channel={channel} onChanged={onChanged} />
                            {entry.slug === "web_widget" && channel.websiteToken && channel.baseUrl && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => onWidgetSnippet({ websiteToken: channel.websiteToken!, baseUrl: channel.baseUrl! })}
                                >
                                    <Code2 className="mr-1 h-4 w-4" aria-hidden />
                                    Ver código de instalación
                                </Button>
                            )}
                            {selfService && entry.slug !== "web_widget" && channel.createdBySimpliaLeads && (
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setReconnecting(channel)}
                                    title="Reconectar con credenciales nuevas"
                                >
                                    <RefreshCw className="h-4 w-4" />
                                </Button>
                            )}
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={deletingId === channel.id}
                                title="Eliminar canal"
                                onClick={() => void handleDelete(channel)}
                            >
                                {deletingId === channel.id
                                    ? <Loader2 className="h-4 w-4 animate-spin" />
                                    : <Trash2 className="h-4 w-4 text-destructive" />}
                            </Button>
                        </div>
                        {entry.slug === "web_widget" && (
                            <WebsiteWhatsAppInviteBlock channel={channel} onChanged={onChanged} />
                        )}
                    </div>
                ))}
            </CardContent>

            {selfService && (
                <ChannelConnectDialog
                    slug={entry.slug}
                    label={entry.label}
                    open={connectOpen}
                    onOpenChange={setConnectOpen}
                    onConnected={handleConnected}
                />
            )}
            {(isHandoff || entry.slug === "whatsapp") && (
                <ChannelOAuthHandoffDialog
                    slug={entry.slug}
                    label={entry.label}
                    open={handoffOpen}
                    onOpenChange={setHandoffOpen}
                    onConnected={onChanged}
                />
            )}
            <ChannelReconnectDialog
                channel={reconnecting}
                label={entry.label}
                onOpenChange={(open) => { if (!open) setReconnecting(null); }}
                onReconnected={onChanged}
            />
        </Card>
    );
};

export const ChannelCard = (props: ChannelCardProps) => {
    // El candado es solo la vista bloqueada: el control real es el 403 del
    // backend (SL-PMO-011 §4).
    if (props.model.locked) {
        return (
            <PlanLockedOverlay
                title={props.model.entry.label}
                description={`Conectar ${props.model.entry.label} se habilita en el plan completo.`}
            >
                <ChannelCardContent {...props} />
            </PlanLockedOverlay>
        );
    }
    return <ChannelCardContent {...props} />;
};
