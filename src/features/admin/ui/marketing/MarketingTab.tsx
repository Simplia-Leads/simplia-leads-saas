import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { ContactsPanel } from "./ContactsPanel";
import { SegmentsPanel } from "./SegmentsPanel";
import { TemplatesPanel } from "./TemplatesPanel";
import { SenderDomainsPanel } from "./SenderDomainsPanel";
import { CampaignsPanel } from "./CampaignsPanel";

type MarketingSubTab = "contacts" | "segments" | "templates" | "senders" | "campaigns";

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
