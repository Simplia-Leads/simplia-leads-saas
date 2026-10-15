import { useState } from "react";
import { Copy, ExternalLink, Loader2 } from "lucide-react";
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
import { prepareChannelOauthHandoff, claimChannelOauthHandoff } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { ChannelSlug } from "@/domain/channels/channelCatalog";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { guideIdForChannel } from "@/shared/integration-guides/channelGuides";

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
 * alternativa al formulario manual). No hay OAuth creable por API — el alta
 * solo existe en la pantalla de "Agregar bandeja" de la propia plataforma.
 * Este diálogo no hace ese OAuth: pide al backend un enlace de la cuenta
 * administradora que Simplia ya tiene en ese Chatwoot (self-hosted: SSO sin
 * password vía Platform API; Cloud: la misma cuenta reutilizada como agente,
 * con su correo/password listos para copiar si Chatwoot pide login en un
 * navegador nuevo), lo abre en una pestaña nueva, y al volver reclama el
 * canal que haya creado. Nunca se crea una cuenta nueva por conexión ni hay
 * ticket de soporte de por medio.
 */
export const ChannelOAuthHandoffDialog = ({ slug, label, open, onOpenChange, onConnected }: ChannelOAuthHandoffDialogProps) => {
    const [step, setStep] = useState<"intro" | "waiting">("intro");
    const [preparing, setPreparing] = useState(false);
    const [verifying, setVerifying] = useState(false);
    const [error, setError] = useState("");
    const [loginEmail, setLoginEmail] = useState("");
    const [loginPassword, setLoginPassword] = useState<string | null>(null);

    const handleOpenChange = (next: boolean) => {
        if (next) {
            setStep("intro");
            setError("");
            setLoginEmail("");
            setLoginPassword(null);
        }
        onOpenChange(next);
    };

    const handleCopy = async (value: string, what: string) => {
        try {
            await navigator.clipboard.writeText(value);
            toast.success(`${what} copiado.`);
        } catch {
            toast.error("No se pudo copiar automáticamente. Selecciona el texto y copia manualmente.");
        }
    };

    const handleOpenChatwoot = async () => {
        setPreparing(true);
        setError("");
        try {
            const result = await prepareChannelOauthHandoff(slug);
            setLoginEmail(result.agentEmail);
            setLoginPassword(result.adminPasswordForDisplay);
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
                setError("Todavía no encontramos un canal nuevo. Si ya terminaste de conectarlo, espera unos segundos y vuelve a intentar.");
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
                        {label} se conecta iniciando sesión con tu propia cuenta — se abre una pestaña nueva para eso.
                    </DialogDescription>
                    {guideIdForChannel(slug) && (
                        <IntegrationGuideButton guideId={guideIdForChannel(slug)!} label="¿Primera vez? Ver guía paso a paso" variant="link" className="h-auto justify-start p-0" />
                    )}
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto py-2 text-sm">
                    {step === "intro" && (
                        <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
                            <li>Pulsa "Conectar cuenta" — se abre una pestaña nueva.</li>
                            <li>Ahí, ve a <strong>Configuración → Bandejas → Agregar bandeja</strong> y elige {label}.</li>
                            <li>Inicia sesión y autoriza con tu propia cuenta de {slug === "tiktok" ? "TikTok" : slug === "whatsapp" ? "Facebook (elige tu WhatsApp Business al final)" : "Facebook/Instagram"}.</li>
                            <li>Vuelve aquí y pulsa "Ya conecté, verificar".</li>
                        </ol>
                    )}

                    {step === "waiting" && (
                        <div className="space-y-3">
                            <p className="text-muted-foreground">
                                Termina de conectar {label} en la pestaña que abrimos.
                                {loginPassword
                                    ? " Si te pide iniciar sesión, usa estos datos:"
                                    : " Si te pide iniciar sesión, espera unos segundos — normalmente queda resuelto solo."}
                            </p>
                            {loginPassword && (
                                <div className="space-y-2 rounded-md border p-3">
                                    <div className="space-y-1">
                                        <Label htmlFor="handoff-login-email" className="text-xs text-muted-foreground">Correo</Label>
                                        <div className="flex items-center gap-2">
                                            <Input id="handoff-login-email" readOnly value={loginEmail} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
                                            <Button type="button" variant="outline" size="icon" onClick={() => void handleCopy(loginEmail, "Correo")}>
                                                <Copy className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="handoff-login-password" className="text-xs text-muted-foreground">Contraseña</Label>
                                        <div className="flex items-center gap-2">
                                            <Input id="handoff-login-password" readOnly value={loginPassword} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
                                            <Button type="button" variant="outline" size="icon" onClick={() => void handleCopy(loginPassword, "Contraseña")}>
                                                <Copy className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => void handleOpenChatwoot()}
                                disabled={preparing}
                            >
                                <ExternalLink className="mr-1 h-4 w-4" />
                                Abrir de nuevo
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
                            Conectar cuenta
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
