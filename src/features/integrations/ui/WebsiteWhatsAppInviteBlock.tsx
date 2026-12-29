import { useEffect, useId, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    buildWebsiteInviteMessage,
    DEFAULT_WEBSITE_INVITE_MESSAGE,
    EMPTY_WEBSITE_WHATSAPP_INVITE,
    validateWebsiteWhatsAppInvite,
    WEBSITE_INVITE_MESSAGE_MAX_LENGTH,
} from "@/domain/channels/websiteWhatsAppInvite";
import { setWebsiteWhatsAppInvite, type ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

interface WebsiteWhatsAppInviteBlockProps {
    channel: Pick<ChatwootChannel, "id" | "name" | "websiteWhatsAppInvite">;
    onChanged: () => void;
}

const EXPLANATION = [
    "Cuando un visitante te escribe por el chat de tu sitio web, el primer mensaje de la conversación recibe tu invitación con el enlace de WhatsApp, para que pase a escribirte por ahí.",
    "Se manda una sola vez por conversación y nunca más. Después el asistente responde igual que en los demás canales. Si el asistente está apagado en este canal, o una persona de tu equipo ya atiende esa conversación, la invitación no sale.",
] as const;

/**
 * «Invitar a WhatsApp» del canal Sitio web (2026-12-15): interruptor, mensaje editable y enlace de WhatsApp, con
 * una vista previa de lo que ve el visitante. Guardar manda todo junto; el servidor vuelve a validar el enlace
 * (solo wa.me o api.whatsapp.com/send) y el mensaje (texto plano de hasta 300 caracteres).
 */
export const WebsiteWhatsAppInviteBlock = ({ channel, onChanged }: WebsiteWhatsAppInviteBlockProps) => {
    const server = channel.websiteWhatsAppInvite ?? EMPTY_WEBSITE_WHATSAPP_INVITE;
    const switchId = useId();
    const messageId = useId();
    const urlId = useId();
    const [enabled, setEnabled] = useState(server.enabled);
    const [message, setMessage] = useState(server.message);
    const [whatsappUrl, setWhatsappUrl] = useState(server.whatsappUrl);
    const [saving, setSaving] = useState(false);

    // Se recarga la lista con otros valores: manda el servidor.
    useEffect(() => {
        setEnabled(server.enabled);
        setMessage(server.message);
        setWhatsappUrl(server.whatsappUrl);
    }, [server.enabled, server.message, server.whatsappUrl]);

    const validation = validateWebsiteWhatsAppInvite({ enabled, message, whatsappUrl });
    const dirty = enabled !== server.enabled || message.trim() !== server.message || whatsappUrl.trim() !== server.whatsappUrl;
    // Sin `strictNullChecks` el compilador no estrecha la unión por `ok`: se compara con `false`.
    const validationError = validation.ok === false ? validation.error : null;
    const urlError = whatsappUrl.trim() && validationError?.startsWith("El enlace") ? validationError : null;
    const messageError = validationError?.startsWith("El mensaje") || validationError?.startsWith("Escribe el mensaje")
        ? validationError
        : null;

    const previewText = buildWebsiteInviteMessage({
        enabled: true,
        message: message.trim() || DEFAULT_WEBSITE_INVITE_MESSAGE,
        whatsappUrl: validation.ok === true && whatsappUrl.trim() ? whatsappUrl.trim() : "https://wa.me/593000000000",
    }) ?? "";

    const handleToggle = (next: boolean) => {
        setEnabled(next);
        if (next && !message.trim()) setMessage(DEFAULT_WEBSITE_INVITE_MESSAGE);
    };

    const handleSave = async () => {
        if (validation.ok === false) {
            toast.error(validation.error);
            return;
        }
        setSaving(true);
        try {
            await setWebsiteWhatsAppInvite(channel.id, validation.value, channel.name);
            toast.success(validation.value.enabled
                ? `En «${channel.name}» el primer mensaje de cada conversación recibirá tu invitación a WhatsApp.`
                : `En «${channel.name}» ya no se manda la invitación a WhatsApp.`);
            onChanged();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo guardar la invitación a WhatsApp.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="w-full space-y-3 rounded-lg border border-dashed p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <Popover>
                        <PopoverTrigger asChild>
                            <button
                                type="button"
                                className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-[#071D4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                aria-label="Qué hace «Invitar a WhatsApp»"
                            >
                                <Info className="h-4 w-4" aria-hidden />
                            </button>
                        </PopoverTrigger>
                        <PopoverContent align="start" className="max-h-[80dvh] w-[min(24rem,92vw)] space-y-3 overflow-y-auto">
                            <p className="text-sm font-semibold text-[#071D4F]">Invitar a WhatsApp</p>
                            {EXPLANATION.map((paragraph) => (
                                <p key={paragraph} className="text-xs leading-5 text-muted-foreground">{paragraph}</p>
                            ))}
                        </PopoverContent>
                    </Popover>
                    <label htmlFor={switchId} className="flex flex-col leading-tight">
                        <span className="text-xs font-medium text-[#071D4F]">Invitar a WhatsApp</span>
                        <span className="text-[11px] text-muted-foreground">
                            {enabled
                                ? "Activado: el primer mensaje de cada conversación recibe la invitación"
                                : "Desactivado: el chat del sitio web no invita a WhatsApp"}
                        </span>
                    </label>
                </div>
                <Switch
                    id={switchId}
                    checked={enabled}
                    disabled={saving}
                    onCheckedChange={handleToggle}
                    aria-label={`Invitar a WhatsApp desde ${channel.name}`}
                />
            </div>

            {enabled && (
                <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-3">
                        <div className="space-y-1">
                            <label htmlFor={messageId} className="text-xs font-medium text-[#071D4F]">Mensaje de invitación</label>
                            <Textarea
                                id={messageId}
                                value={message}
                                maxLength={WEBSITE_INVITE_MESSAGE_MAX_LENGTH}
                                rows={4}
                                placeholder={DEFAULT_WEBSITE_INVITE_MESSAGE}
                                onChange={(event) => setMessage(event.target.value)}
                                aria-invalid={Boolean(messageError)}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                {message.length}/{WEBSITE_INVITE_MESSAGE_MAX_LENGTH}. No escribas el enlace aquí: se agrega solo debajo del mensaje.
                            </p>
                            {messageError && <p className="text-[11px] text-destructive">{messageError}</p>}
                        </div>
                        <div className="space-y-1">
                            <label htmlFor={urlId} className="text-xs font-medium text-[#071D4F]">Enlace de WhatsApp</label>
                            <Input
                                id={urlId}
                                value={whatsappUrl}
                                inputMode="url"
                                autoComplete="off"
                                placeholder="https://wa.me/593999999999"
                                onChange={(event) => setWhatsappUrl(event.target.value)}
                                aria-invalid={Boolean(urlError)}
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Formato https://wa.me/ y tu número con código de país, solo dígitos y sin el signo +.
                            </p>
                            {urlError && <p className="text-[11px] text-destructive">{urlError}</p>}
                        </div>
                    </div>
                    <div className="space-y-1">
                        <p className="text-xs font-medium text-[#071D4F]">Así lo ve tu visitante</p>
                        <WhatsAppChatPreview
                            messages={[
                                { from: "client", text: "Hola, quisiera información." },
                                { from: "bot", text: previewText },
                            ]}
                            businessName="Tu negocio"
                            caption="Se manda una sola vez, en el primer mensaje; después responde el asistente."
                        />
                    </div>
                </div>
            )}

            <div className="flex justify-end">
                <Button type="button" size="sm" disabled={!dirty || saving || !validation.ok} onClick={() => { void handleSave(); }}>
                    {saving && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden />}
                    Guardar invitación
                </Button>
            </div>
        </div>
    );
};
