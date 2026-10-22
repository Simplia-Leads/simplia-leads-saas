import { useState } from "react";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";
import { saveBotOpenAiKey } from "@/infrastructure/supabase/OrganizationIntegrationsClient";

export interface OpenAiBotKeyCardProps {
    configured: boolean;
    onSaved: () => void;
    prominent?: boolean;
    submitLabel?: string;
}

// El negocio trae su PROPIA cuenta de OpenAI para el bot conversacional
// (SL-PMO-010): ese consumo se factura a su cuenta, no a la de Simplia. Todo lo
// del dashboard corre con una clave distinta que crea y paga Simplia.
export const OpenAiBotKeyCard = ({ configured, onSaved, prominent = false, submitLabel = "Guardar API key" }: OpenAiBotKeyCardProps) => {
    const [apiKey, setApiKey] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            await saveBotOpenAiKey(apiKey.trim());
            setApiKey("");
            toast.success("API key de OpenAI guardada");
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
