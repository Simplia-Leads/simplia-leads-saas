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
import { reconnectChannel, type ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";

interface ChannelReconnectDialogProps {
    channel: ChatwootChannel | null;
    label: string;
    onOpenChange: (open: boolean) => void;
    onReconnected: () => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

/**
 * Renueva las credenciales de un canal SIN borrar el inbox, para no perder
 * conversaciones ni historial. El número de WhatsApp no se edita: Chatwoot lo
 * usa como clave única del inbox.
 */
export const ChannelReconnectDialog = ({ channel, label, onOpenChange, onReconnected }: ChannelReconnectDialogProps) => {
    const [botToken, setBotToken] = useState("");
    const [phoneNumberId, setPhoneNumberId] = useState("");
    const [businessAccountId, setBusinessAccountId] = useState("");
    const [apiKey, setApiKey] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const isTelegram = channel?.channelType === "telegram";

    const canSubmit = isTelegram
        ? botToken.trim().length > 0
        : [phoneNumberId, businessAccountId, apiKey].every((value) => value.trim().length > 0);

    const handleOpenChange = (next: boolean) => {
        if (next) {
            setBotToken("");
            setPhoneNumberId("");
            setBusinessAccountId("");
            setApiKey("");
            setError("");
        }
        onOpenChange(next);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (!channel) return;
        setSaving(true);
        setError("");
        try {
            await reconnectChannel({
                inboxId: channel.id,
                channelType: channel.channelType,
                ...(isTelegram
                    ? { botToken: botToken.trim() }
                    : {
                        phoneNumberId: phoneNumberId.trim(),
                        businessAccountId: businessAccountId.trim(),
                        apiKey: apiKey.trim(),
                    }),
            });
            toast.success(`Canal "${channel.name}" reconectado.`);
            onOpenChange(false);
            onReconnected();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    return (
        <Dialog open={Boolean(channel)} onOpenChange={handleOpenChange}>
            <DialogContent className="flex max-h-[92dvh] flex-col">
                <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                    <DialogHeader>
                        <DialogTitle>Reconectar {label}</DialogTitle>
                        <DialogDescription>
                            Vuelve a introducir las credenciales. No se pierde ninguna conversación: el canal y su
                            historial se conservan.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2">
                        {isTelegram ? (
                            <div className="space-y-2">
                                <Label htmlFor="reconnect-telegram-token">Token del bot</Label>
                                <Input
                                    id="reconnect-telegram-token"
                                    value={botToken}
                                    onChange={(event) => setBotToken(event.target.value)}
                                    autoComplete="off"
                                    required
                                />
                            </div>
                        ) : (
                            <>
                                {channel?.phoneNumber && (
                                    <p className="text-sm text-muted-foreground">
                                        Número: <span className="font-medium text-foreground">{channel.phoneNumber}</span>
                                        {" "}(no se puede cambiar al reconectar).
                                    </p>
                                )}
                                <div className="space-y-2">
                                    <Label htmlFor="reconnect-phone-id">Phone Number ID</Label>
                                    <Input
                                        id="reconnect-phone-id"
                                        value={phoneNumberId}
                                        onChange={(event) => setPhoneNumberId(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="reconnect-waba">Business Account ID (WABA)</Label>
                                    <Input
                                        id="reconnect-waba"
                                        value={businessAccountId}
                                        onChange={(event) => setBusinessAccountId(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="reconnect-token">Token permanente</Label>
                                    <PasswordInput
                                        id="reconnect-token"
                                        value={apiKey}
                                        onChange={(event) => setApiKey(event.target.value)}
                                        autoComplete="off"
                                        required
                                    />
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
                        <Button type="submit" disabled={saving || !canSubmit}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Reconectar
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
