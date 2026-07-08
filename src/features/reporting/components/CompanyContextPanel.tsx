import { useEffect, useState } from "react";
import { ChevronDown, Loader2, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { useDashboardContext } from "@/context/useDashboardContext";
import { canConfigureReportContext } from "@/domain/auth/permissions";
import { getIntegrationsStatus, saveReportsOpenAiKey } from "@/infrastructure/supabase/OrganizationIntegrationsClient";

const COMPANY_CONTEXT_PLACEHOLDER = `Ejemplo:
Somos Simplia, una empresa de automatización comercial para negocios que reciben leads por WhatsApp, Meta Ads, Google Ads y formularios web.
Vendemos soluciones de chatbot, CRM conversacional y seguimiento comercial para empresas B2B y B2C en Ecuador y Latinoamérica.
Nuestro cliente ideal es una empresa con alto volumen de leads, equipo comercial interno y necesidad de mejorar conversión, velocidad de respuesta y calidad de seguimiento.
Objetivo comercial principal: aumentar citas calificadas, ventas cerradas y control de rendimiento por canal, campaña y asesor.
Ciclo de ventas aproximado: contacto inicial, calificación, cita o demo, seguimiento, cierre y postventa.`;

export function CompanyContextPanel() {
    const { role } = useAuth();
    const { tagSettings, updateTagSettings } = useDashboardContext();
    const [draft, setDraft] = useState(tagSettings.companyContext || "");
    const [saving, setSaving] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const [openaiKeyDraft, setOpenaiKeyDraft] = useState("");
    const [openaiConfigured, setOpenaiConfigured] = useState(false);
    const [savingOpenaiKey, setSavingOpenaiKey] = useState(false);

    useEffect(() => {
        setDraft(tagSettings.companyContext || "");
    }, [tagSettings.companyContext]);

    const canConfigure = canConfigureReportContext(role);

    useEffect(() => {
        if (!canConfigure || !isOpen) return;
        getIntegrationsStatus()
            .then((status) => setOpenaiConfigured(status.openaiConfigured))
            .catch((error) => console.error("Failed to load integrations status:", error));
    }, [canConfigure, isOpen]);

    if (!canConfigure) return null;

    const handleSaveOpenaiKey = async () => {
        try {
            setSavingOpenaiKey(true);
            await saveReportsOpenAiKey(openaiKeyDraft.trim());
            setOpenaiConfigured(true);
            setOpenaiKeyDraft("");
            toast.success("API key de OpenAI guardada");
        } catch (error) {
            console.error("OpenAI key save failed:", error);
            toast.error(error instanceof Error ? error.message : "No se pudo guardar la API key de OpenAI");
        } finally {
            setSavingOpenaiKey(false);
        }
    };

    const handleSave = async () => {
        try {
            setSaving(true);
            await updateTagSettings({
                ...tagSettings,
                companyContext: draft.trim(),
            });
            toast.success("Contexto empresarial guardado");
        } catch (error) {
            console.error("Company context save failed:", error);
            toast.error("No se pudo guardar el contexto empresarial");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <Collapsible open={isOpen} onOpenChange={setIsOpen}>
                <CardHeader className="pb-3">
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="space-y-1">
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Settings2 className="h-5 w-5 text-primary" />
                                Configurar contexto empresarial
                            </CardTitle>
                            {isOpen ? (
                                <CardDescription>
                                    Este contexto se agrega al inicio del prompt de los reportes IA para adaptar el análisis al negocio.
                                </CardDescription>
                            ) : null}
                        </div>
                        <CollapsibleTrigger asChild>
                            <Button variant="outline" size="sm" className="gap-2 self-start">
                                {isOpen ? "Ocultar configuración" : "Abrir configuración"}
                                <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                            </Button>
                        </CollapsibleTrigger>
                    </div>
                </CardHeader>

                <CollapsibleContent>
                    <CardContent className="space-y-4 pt-0">
                        <div className="space-y-2">
                            <Label htmlFor="company-report-context">Contexto de la empresa</Label>
                            <Textarea
                                id="company-report-context"
                                value={draft}
                                onChange={(event) => setDraft(event.target.value)}
                                placeholder={COMPANY_CONTEXT_PLACEHOLDER}
                                className="min-h-[220px]"
                            />
                            <p className="text-xs text-muted-foreground">
                                Incluye nombre de empresa, industria, mercado, cliente ideal, oferta, canales comerciales, objetivos, equipo y ciclo de ventas.
                            </p>
                        </div>
                        <div className="flex justify-end">
                            <Button onClick={handleSave} disabled={saving || draft.trim() === (tagSettings.companyContext || "").trim()} className="gap-2">
                                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                                Guardar contexto
                            </Button>
                        </div>
                        <div className="space-y-2 border-t pt-4">
                            <Label htmlFor="reports-openai-key">API key de OpenAI de tu negocio</Label>
                            <p className="text-xs text-muted-foreground">
                                {openaiConfigured
                                    ? "Tu negocio ya tiene su API key configurada; el consumo de IA se factura a tu cuenta de OpenAI."
                                    : "Tu plan incluye la IA conectada a TU propia cuenta de OpenAI: el consumo se factura directo a tu cuenta. Ingresa aquí tu API key (sk-...)."}
                            </p>
                            <div className="flex flex-col gap-2 sm:flex-row">
                                <Input
                                    id="reports-openai-key"
                                    type="password"
                                    autoComplete="off"
                                    value={openaiKeyDraft}
                                    onChange={(event) => setOpenaiKeyDraft(event.target.value)}
                                    placeholder={openaiConfigured ? "Reemplazar API key (sk-...)" : "sk-..."}
                                />
                                <Button
                                    variant="outline"
                                    onClick={handleSaveOpenaiKey}
                                    disabled={savingOpenaiKey || !openaiKeyDraft.trim().startsWith("sk-")}
                                    className="gap-2 sm:shrink-0"
                                >
                                    {savingOpenaiKey && <Loader2 className="h-4 w-4 animate-spin" />}
                                    Guardar API key
                                </Button>
                            </div>
                        </div>
                    </CardContent>
                </CollapsibleContent>
            </Collapsible>
        </Card>
    );
}
