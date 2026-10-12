import { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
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
import { prepareChannelOauthHandoff, claimChannelOauthHandoff } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { ChannelSlug } from "@/domain/channels/channelCatalog";

interface ChannelOAuthHandoffDialogProps {
    slug: ChannelSlug;
    label: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onConnected: () => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

/**
 * Conexión de Facebook, Instagram, TikTok (y WhatsApp Embedded Signup como
 * alternativa al formulario manual). Chatwoot no permite crear esos canales
 * por API — el alta es un OAuth que solo existe en su propia pantalla de
 * "Agregar bandeja". Este diálogo no hace ese OAuth: prepara el acceso
 * (eleva al usuario a administrador en Chatwoot, solo mientras dura esto),
 * lo manda a hacerlo él mismo en una pestaña nueva, y al volver reclama el
 * canal que haya creado y degrada el acceso de vuelta. Nunca hay ticket de
 * soporte de por medio.
 */
export const ChannelOAuthHandoffDialog = ({ slug, label, open, onOpenChange, onConnected }: ChannelOAuthHandoffDialogProps) => {
    const [step, setStep] = useState<"intro" | "waiting">("intro");
    const [preparing, setPreparing] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [agentEmail, setAgentEmail] = useState("");
    const [isNewAgent, setIsNewAgent] = useState(false);
    const [error, setError] = useState("");

    const handleOpenChange = (next: boolean) => {
        if (next) {
            setStep("intro");
            setError("");
        }
        onOpenChange(next);
    };

    const handleOpenChatwoot = async () => {
        setPreparing(true);
        setError("");
        try {
            const result = await prepareChannelOauthHandoff(slug);
            setAgentEmail(result.agentEmail);
            setIsNewAgent(result.isNewAgent);
            window.open(result.inboxWizardUrl, "_blank", "noopener,noreferrer");
            setStep("waiting");
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setPreparing(false);
        }
    };

    const handleVerify = async () => {
        setVerifying(true);
        setError("");
        try {
            const claimed = await claimChannelOauthHandoff(slug);
            if (claimed.length) {
                toast.success(`Conectamos ${label}.`);
                onOpenChange(false);
                onConnected();
            } else {
                setError("Todavía no encontramos un canal nuevo. Si ya terminaste de conectarlo en Chatwoot, espera unos segundos y vuelve a intentar.");
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setVerifying(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent className="flex max-h-[92dvh] flex-col">
                <DialogHeader>
                    <DialogTitle>Conectar {label}</DialogTitle>
                    <DialogDescription>
                        {label} se conecta directamente en Chatwoot, iniciando sesión con tu propia cuenta — nosotros
                        solo te llevamos a esa pantalla.
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2 text-sm">
                    {step === "intro" && (
                        <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
                            <li>Pulsa "Abrir Chatwoot" — se abre una pestaña nueva.</li>
                            <li>Ve a <strong>Configuración → Bandejas → Agregar bandeja</strong> y elige {label}.</li>
                            <li>Inicia sesión y autoriza con tu propia cuenta de {slug === "tiktok" ? "TikTok" : slug === "whatsapp" ? "Facebook (elige tu WhatsApp Business al final)" : "Facebook/Instagram"}.</li>
                            <li>Vuelve aquí y pulsa "Ya conecté, verificar".</li>
                        </ol>
                    )}

                    {step === "waiting" && (
                        <div className="space-y-3">
                            <p className="text-muted-foreground">
                                Termina de conectar {label} en la pestaña que abrimos, con la cuenta correcta y
                                completando el inicio de sesión que pida Chatwoot.
                            </p>
                            {isNewAgent && (
                                <Alert>
                                    <AlertDescription>
                                        Es la primera vez que conectas un canal así: Chatwoot te mandó un correo de
                                        invitación a <strong>{agentEmail}</strong>. Acéptalo y crea tu contraseña antes
                                        de continuar — después de eso, la sesión queda guardada en esa pestaña.
                                    </AlertDescription>
                                </Alert>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleOpenChatwoot()}
                                disabled={preparing}
                            >
                                <ExternalLink className="mr-1 h-4 w-4" />
                                Abrir Chatwoot de nuevo
                            </Button>
                        </div>
                    )}

                    {error && (
                        <Alert variant="destructive">
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={preparing || verifying}>
                        Cancelar
                    </Button>
                    {step === "intro" ? (
                        <Button type="button" onClick={() => void handleOpenChatwoot()} disabled={preparing}>
                            {preparing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Abrir Chatwoot
                        </Button>
                    ) : (
                        <Button type="button" onClick={() => void handleVerify()} disabled={verifying}>
                            {verifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Ya conecté, verificar
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
