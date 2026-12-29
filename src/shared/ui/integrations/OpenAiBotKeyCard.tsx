import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { OPENAI_BILLING_URL } from "@/domain/lead/leadCard";
import type { OpenAiKeyCheck } from "@/domain/lead/openAiAccountFailure";

export interface OpenAiBotKeyCardProps {
    configured: boolean;
    onSaved: () => void;
    /** Quien la usa pasa el guardado (`saveBotOpenAiKey`): un componente de `shared` no llama a la infraestructura. */
    saveKey: (apiKey: string) => Promise<OpenAiKeyCheck>;
    prominent?: boolean;
    submitLabel?: string;
}

// El negocio trae su PROPIA cuenta de OpenAI para el bot conversacional
// (SL-PMO-010): ese consumo se factura a su cuenta, no a la de Simplia. Todo lo
// del dashboard corre con una clave distinta que crea y paga Simplia.
/**
 * Qué se le dice al negocio después de probar su clave con OpenAI (2026-12-02). Sin saldo la clave se guarda igual
 * (es correcta, basta recargar), pero tiene que saber ya que el asistente no podrá responder, y no cuando un cliente
 * escriba. El aviso se repite como toast largo porque en el onboarding la tarjeta puede desmontarse al avanzar.
 */
const NO_CREDIT_TITLE = "Guardamos tu clave, pero tu cuenta de OpenAI no tiene saldo";
const NO_CREDIT_BODY = "Si tu asistente está encendido y un cliente escribe, no podrá responderle hasta que recargues: el cliente recibirá un mensaje de disculpa, y a ti te avisaremos por correo y con un aviso urgente aquí en la app. Carga saldo en platform.openai.com → Settings → Billing; no hace falta volver a guardar la clave.";
const UNVERIFIED_TITLE = "Guardamos tu clave, pero no pudimos comprobarla con OpenAI";
const UNVERIFIED_BODY = "OpenAI no respondió a tiempo. Revisa que tu cuenta tenga saldo en platform.openai.com → Settings → Billing: sin saldo, el asistente no podrá responder.";

export const OpenAiBotKeyCard = ({ configured, onSaved, saveKey, prominent = false, submitLabel = "Guardar API key" }: OpenAiBotKeyCardProps) => {
    const [apiKey, setApiKey] = useState("");
    const [saving, setSaving] = useState(false);
    const [lastCheck, setLastCheck] = useState<OpenAiKeyCheck | null>(null);

    const handleSave = async () => {
        setSaving(true);
        try {
            const keyCheck = await saveKey(apiKey.trim());
            setApiKey("");
            setLastCheck(keyCheck);
            if (keyCheck === "no_credit") toast.warning(NO_CREDIT_TITLE, { description: NO_CREDIT_BODY, duration: 20_000 });
            else if (keyCheck === "unverified") toast.warning(UNVERIFIED_TITLE, { description: UNVERIFIED_BODY, duration: 12_000 });
            else toast.success("API key de OpenAI guardada y comprobada: funciona y tiene saldo");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo guardar la API key de OpenAI.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">API key de OpenAI</CardTitle>
                <CardDescription>
                    Con esta clave tu asistente redacta las respuestas de tus clientes. La cuenta es tuya y queda a tu
                    nombre: la creas en un par de minutos con la guía de aquí abajo y solo pagas el consumo real de tus
                    conversaciones.
                </CardDescription>
                <IntegrationGuideButton guideId="openai-key" className="mt-2 self-start" />
            </CardHeader>
            <CardContent className="space-y-3">
                {lastCheck === "no_credit" && (
                    <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>{NO_CREDIT_TITLE}</AlertTitle>
                        <AlertDescription>
                            {NO_CREDIT_BODY}{" "}
                            <a href={OPENAI_BILLING_URL} target="_blank" rel="noreferrer" className="font-medium underline">
                                Recargar saldo en OpenAI
                            </a>
                        </AlertDescription>
                    </Alert>
                )}
                {lastCheck === "unverified" && (
                    <Alert>
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>{UNVERIFIED_TITLE}</AlertTitle>
                        <AlertDescription>{UNVERIFIED_BODY}</AlertDescription>
                    </Alert>
                )}
                {configured && (
                    <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>API key de OpenAI configurada</AlertTitle>
                        <AlertDescription>
                            Por seguridad no se muestra. Si necesitas reemplazarla, pega la nueva y guarda.
                        </AlertDescription>
                    </Alert>
                )}
                <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                    <p className="font-medium">Cómo obtenerla</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                        <li>
                            Entra a{" "}
                            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="underline">
                                platform.openai.com/api-keys
                            </a>{" "}
                            y crea tu cuenta si aún no la tienes.
                        </li>
                        <li>Agrega un método de pago y algo de saldo en <span className="font-medium">Billing</span>: sin saldo, el asistente no podrá responder.</li>
                        <li>Crea un proyecto nuevo llamado <span className="font-medium">Simplia Leads - Bot</span> para tener el gasto del asistente separado del resto de tu cuenta.</li>
                        <li>Dentro de ese proyecto, pulsa <span className="font-medium">Create new secret key</span>, nómbrala <span className="font-medium">Simplia Leads - Bot</span> y cópiala.</li>
                        <li>Pégala aquí abajo. Solo se muestra una vez en OpenAI, así que guárdala también en un lugar seguro.</li>
                    </ol>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="openai-bot-key">API key</Label>
                    <PasswordInput
                        id="openai-bot-key"
                        autoComplete="off"
                        value={apiKey}
                        onChange={(event) => setApiKey(event.target.value)}
                        placeholder="sk-..."
                        disabled={saving}
                        required
                    />
                    <p className="text-xs text-muted-foreground">
                        Se guarda cifrada y solo la usa tu asistente para responder conversaciones. El costo de esas
                        respuestas se factura a tu cuenta de OpenAI; el resto de la plataforma lo cubre Simplia.
                    </p>
                </div>
                <Button
                    size={prominent ? "lg" : "sm"}
                    variant={prominent ? "default" : "outline"}
                    className={prominent ? "min-h-12 w-full" : undefined}
                    disabled={saving || !apiKey.trim()}
                    onClick={handleSave}
                >
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    {submitLabel}
                </Button>
            </CardContent>
        </Card>
    );
};
