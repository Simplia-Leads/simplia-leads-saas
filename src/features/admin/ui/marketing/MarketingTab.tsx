import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { listSegments, listSenderDomains, listTemplates } from "@/infrastructure/supabase/MarketingClient";
import { ContactsPanel } from "./ContactsPanel";
import { SegmentsPanel } from "./SegmentsPanel";
import { TemplatesPanel } from "./TemplatesPanel";
import { SenderDomainsPanel } from "./SenderDomainsPanel";
import { CampaignsPanel } from "./CampaignsPanel";

type MarketingSubTab = "contacts" | "segments" | "templates" | "senders" | "campaigns";

/**
 * Lista de pasos en el orden en que hace falta hacerlos para poder mandar
 * un correo: sin remitente verificado nada se envía, sin plantilla ni
 * segmento no hay con qué crear una campaña. Antes cada panel vacío solo
 * decía "No hay X" sin decir a dónde ir — esto no reemplaza esos estados
 * vacíos, los conecta entre sí.
 */
const GettingStartedChecklist = ({ canManage, onJump }: { canManage: boolean; onJump: (tab: MarketingSubTab) => void }) => {
    const senders = useQuery({ queryKey: ["marketing", "sender-domains"], queryFn: listSenderDomains });
    const templates = useQuery({ queryKey: ["marketing", "templates"], queryFn: listTemplates });
    const segments = useQuery({ queryKey: ["marketing", "segments"], queryFn: listSegments });

    const hasVerifiedSender = (senders.data ?? []).some((s) => s.is_verified);
    const hasTemplate = (templates.data ?? []).length > 0;
    const hasSegment = (segments.data ?? []).length > 0;

    if (hasVerifiedSender && hasTemplate && hasSegment) return null;

    const steps: { tab: MarketingSubTab; label: string; done: boolean; hidden?: boolean }[] = [
        { tab: "senders", label: "1. Un remitente verificado", done: hasVerifiedSender, hidden: !canManage },
        { tab: "templates", label: "2. Una plantilla con el contenido del correo", done: hasTemplate },
        { tab: "segments", label: "3. Un segmento (a quién le llega)", done: hasSegment },
        { tab: "campaigns", label: "4. Una campaña que junte los tres anteriores", done: false },
    ];

    return (
        <div className="mb-5 rounded-lg border border-border bg-muted/40 p-4">
            <p className="mb-3 text-sm font-medium">Para mandar tu primer correo, en este orden:</p>
            <div className="flex flex-wrap gap-4">
                {steps.filter((s) => !s.hidden).map((step) => (
                    <button
                        key={step.tab}
                        type="button"
                        onClick={() => onJump(step.tab)}
                        className="flex items-center gap-1.5 text-sm hover:underline"
                    >
                        {step.done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
                        <span className={step.done ? "text-muted-foreground line-through" : ""}>{step.label}</span>
                    </button>
                ))}
            </div>
        </div>
    );
};

/**
 * "Marketing" (Fase E) — plataforma de correo de Simplia hacia sus propios
 * prospectos/clientes. operate_marketing cubre el trabajo cotidiano
 * (Bases, Segmentos, Plantillas, Campañas en borrador); manage_marketing
 * añade Remitentes; approve_marketing_campaign decide campañas masivas
 * (dentro de Campañas, ver CampaignsPanel). view_analytics ve todo en
 * solo lectura (igual que Empresas/Finanzas).
 */
export const MarketingTab = () => {
    const { internalRoles } = useAuth();
    const canManage = hasInternalCapability(internalRoles, "manage_marketing");
    const [subTab, setSubTab] = useState<MarketingSubTab>("contacts");

    return (
        <Tabs value={subTab} onValueChange={(value) => setSubTab(value as MarketingSubTab)}>
            <GettingStartedChecklist canManage={canManage} onJump={setSubTab} />
            <TabsList className="mb-5 h-auto flex-wrap justify-start">
                <TabsTrigger value="contacts">Bases</TabsTrigger>
                <TabsTrigger value="segments">Segmentos</TabsTrigger>
                <TabsTrigger value="templates">Plantillas</TabsTrigger>
                {canManage && <TabsTrigger value="senders">Remitentes</TabsTrigger>}
                <TabsTrigger value="campaigns">Campañas</TabsTrigger>
            </TabsList>
            <TabsContent value="contacts"><ContactsPanel /></TabsContent>
            <TabsContent value="segments"><SegmentsPanel /></TabsContent>
            <TabsContent value="templates"><TemplatesPanel /></TabsContent>
            {canManage && <TabsContent value="senders"><SenderDomainsPanel /></TabsContent>}
            <TabsContent value="campaigns"><CampaignsPanel /></TabsContent>
        </Tabs>
    );
};

export default MarketingTab;
