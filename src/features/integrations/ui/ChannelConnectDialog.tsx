import { FormEvent, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import {
    createTelegramChannel,
    createWebsiteChannel,
    createWhatsappChannel,
} from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { ChannelSlug } from "@/domain/channels/channelCatalog";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { WebsiteInstallationGuideButton } from "@/shared/ui/integrations/WebsiteInstallationGuideButton";
import { guideIdForChannel } from "@/shared/integration-guides/channelGuides";

interface ChannelConnectDialogProps {
    slug: ChannelSlug;
    label: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConnected: (result: { websiteToken?: string; baseUrl?: string }) => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

/**
 * Un solo diálogo para los tres canales de autoservicio. Lo único que cambia
 * entre ellos son los campos: el ciclo (enviar, error en línea, toast, cerrar)
 * es idéntico y no merece tres componentes.
 */
export const ChannelConnectDialog = ({ slug, label, open, onOpenChange, onConnected }: ChannelConnectDialogProps) => {
    const [name, setName] = useState("");
    const [botToken, setBotToken] = useState("");
    const [websiteUrl, setWebsiteUrl] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [phoneNumberId, setPhoneNumberId] = useState("");
    const [businessAccountId, setBusinessAccountId] = useState("");
    const [apiKey, setApiKey] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const reset = () => {
        setName("");
        setBotToken("");
        setWebsiteUrl("");
        setPhoneNumber("");
        setPhoneNumberId("");
        setBusinessAccountId("");
        setApiKey("");
        setError("");
    };

    const handleOpenChange = (next: boolean) => {
        if (next) reset();
        onOpenChange(next);
    };

    const canSubmit = () => {
        if (slug === "telegram") return botToken.trim().length > 0;
        if (slug === "web_widget") return websiteUrl.trim().length > 0;
        if (slug === "whatsapp") {
            return [phoneNumber, phoneNumberId, businessAccountId, apiKey].every((value) => value.trim().length > 0);
        }
        return false;
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            if (slug === "telegram") {
                await createTelegramChannel(name.trim() || "Telegram", botToken.trim());
                onConnected({});
            } else if (slug === "web_widget") {
                const channel = await createWebsiteChannel({
                    name: name.trim() || "Sitio web",
                    websiteUrl: websiteUrl.trim(),
                });
                onConnected({ websiteToken: channel.websiteToken, baseUrl: channel.baseUrl });
            } else {
                await createWhatsappChannel({
                    name: name.trim() || "WhatsApp",
                    phoneNumber: phoneNumber.trim(),
                    phoneNumberId: phoneNumberId.trim(),
                    businessAccountId: businessAccountId.trim(),
                    apiKey: apiKey.trim(),
                });
                onConnected({});
            }
            toast.success(`Canal de ${label} conectado.`);
            onOpenChange(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="flex max-h-[92dvh] flex-col">
                <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                    <DialogHeader>
                        <DialogTitle>Conectar {label}</DialogTitle>
                        <DialogDescription>
                            {slug === "telegram" && (
                                <>
                                    Crea un bot en{" "}
                                    <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="underline">
                                        @BotFather
                                    </a>{" "}
                                    y pega aquí el token que te entrega (formato <code>123456:ABC-...</code>).
                                </>
                            )}
                            {slug === "web_widget" && "Indica la dirección de tu página y te daremos el fragmento de código para instalarlo."}
                            {slug === "whatsapp" && "Necesitas una cuenta de WhatsApp Business con Meta Cloud API. Copia los datos desde tu panel de Meta for Developers."}
                        </DialogDescription>
                        {guideIdForChannel(slug) && (
                            <IntegrationGuideButton guideId={guideIdForChannel(slug)!} label="¿Primera vez? Ver guía paso a paso" variant="link" className="h-auto justify-start p-0" />
                        )}
                        {slug === "web_widget" && (
                            <WebsiteInstallationGuideButton label="¿Primera vez? Ver manual de instalación" className="h-auto justify-start border-0 p-0 shadow-none" />
                        )}
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2">
                        <div className="space-y-2">
                            <Label htmlFor="channel-name">Nombre del canal</Label>
                            <Input
                                id="channel-name"
                                value={name}
                                onChange={(event) => setName(event.target.value)}
                                placeholder={label}
                            />
                        </div>

                        {slug === "telegram" && (
                            <div className="space-y-2">
                                <Label htmlFor="telegram-token">Token del bot</Label>
                                <Input
                                    id="telegram-token"
                                    value={botToken}
                                    onChange={(event) => setBotToken(event.target.value)}
                                    placeholder="8455651534:AAFa9XKEpO855M0TIne1OcQre0cqCBQ564s"
                                    autoComplete="off"
                                    required
                                />
                            </div>
                        )}

                        {slug === "web_widget" && (
                            <div className="space-y-2">
                                <Label htmlFor="website-url">Dirección de tu sitio web</Label>
                                <Input
                                    id="website-url"
                                    value={websiteUrl}
                                    onChange={(event) => setWebsiteUrl(event.target.value)}
                                    placeholder="www.tunegocio.com"
                                    required
                                />
                            </div>
                        )}

                        {slug === "whatsapp" && (
                            <>
                                <div className="space-y-2">
                                    <Label htmlFor="whatsapp-phone">Número de WhatsApp</Label>
                                    <Input
                                        id="whatsapp-phone"
                                        value={phoneNumber}
                                        onChange={(event) => setPhoneNumber(event.target.value)}
                                        placeholder="+593987654321"
                                        autoComplete="off"
                                        required
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        En formato internacional, empezando por «+».
                                    </p>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="whatsapp-phone-id">Phone Number ID</Label>
                                    <Input
                                        id="whatsapp-phone-id"
                                        value={phoneNumberId}
                                        onChange={(event) => setPhoneNumberId(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="whatsapp-waba">Business Account ID (WABA)</Label>
                                    <Input
                                        id="whatsapp-waba"
                                        value={businessAccountId}
                                        onChange={(event) => setBusinessAccountId(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="whatsapp-token">Token permanente</Label>
                                    <PasswordInput
                                        id="whatsapp-token"
                                        value={apiKey}
                                        onChange={(event) => setApiKey(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Usa el token de un usuario de sistema, no uno temporal: los temporales caducan a las 24 horas.
                                    </p>
                                </div>
                            </>
                        )}

                        {error && (
                            <Alert variant="destructive">
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={saving || !canSubmit()}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Conectar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
