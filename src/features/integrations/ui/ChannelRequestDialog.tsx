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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supportClient } from "@/infrastructure/supabase/SupportClient";
import type { ChannelSlug } from "@/domain/channels/channelCatalog";
import { buildChannelRequestDescription, channelRequestModule } from "../model/integrationsModel";

interface ChannelRequestDialogProps {
    slug: ChannelSlug;
    label: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onRequested: () => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

/**
 * Conexión asistida de Facebook, Instagram y TikTok.
 *
 * Chatwoot no permite crear esos canales por API (POST /inboxes solo acepta
 * web_widget, api, email, line, telegram, whatsapp y sms): dependen de un
 * handshake OAuth con la Meta App del propio Chatwoot. Así que el negocio lo
 * solicita y Simplia lo conecta.
 *
 * No hay mecanismo nuevo detrás: es un ticket de soporte de los de siempre,
 * con su número, su SLA, su aviso por correo a Simplia y su seguimiento en
 * Ayuda -> Mis solicitudes.
 */
export const ChannelRequestDialog = ({ slug, label, open, onOpenChange, onRequested }: ChannelRequestDialogProps) => {
    const [detail, setDetail] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const handleOpenChange = (next: boolean) => {
        if (next) {
            setDetail("");
            setError("");
        }
        onOpenChange(next);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            const { ticketNumber } = await supportClient.submitSupportRequest({
                module: channelRequestModule(slug),
                category: "configuration",
                urgency: "p3",
                problem: buildChannelRequestDescription(slug, detail),
            });
            toast.success(`Solicitud ${ticketNumber} enviada. Te escribimos para conectarlo.`);
            onOpenChange(false);
            onRequested();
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
                        <DialogTitle>Solicitar conexión de {label}</DialogTitle>
                        <DialogDescription>
                            {label} exige una autorización de {slug === "tiktok" ? "TikTok" : "Meta"} que debemos hacer
                            nosotros. Cuéntanos qué cuenta quieres conectar y lo dejamos listo.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2">
                        <div className="space-y-2">
                            <Label htmlFor="channel-request-detail">
                                {slug === "facebook" && "Nombre o enlace de tu página de Facebook"}
                                {slug === "instagram" && "Usuario de tu cuenta de Instagram"}
                                {slug === "tiktok" && "Usuario de tu cuenta de TikTok"}
                            </Label>
                            <Textarea
                                id="channel-request-detail"
                                value={detail}
                                onChange={(event) => setDetail(event.target.value)}
                                rows={4}
                                placeholder={
                                    slug === "facebook"
                                        ? "facebook.com/tunegocio"
                                        : slug === "instagram"
                                            ? "@tunegocio"
                                            : "@tunegocio"
                                }
                            />
                            <p className="text-xs text-muted-foreground">
                                Podrás seguir tu solicitud en Ayuda → Mis solicitudes.
                            </p>
                        </div>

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
                        <Button type="submit" disabled={saving}>
                            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Enviar solicitud
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
