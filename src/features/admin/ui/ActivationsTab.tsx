import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ActivationsSubTab, OrgFilter } from "@/features/admin/model/types";
import { PaymentsReviewTab } from "./PaymentsReviewTab";
import { PendingActivationsTab } from "./PendingActivationsTab";

interface ActivationsTabProps {
    orgFilter: OrgFilter | null;
    onClearOrgFilter: () => void;
    subTab: ActivationsSubTab;
    onSubTabChange: (subTab: ActivationsSubTab) => void;
}

export const ActivationsTab = ({ orgFilter, onClearOrgFilter, subTab, onSubTabChange }: ActivationsTabProps) => (
    <Tabs value={subTab} onValueChange={(value) => onSubTabChange(value as ActivationsSubTab)}>
        <TabsList className="mb-4">
            <TabsTrigger value="payments">Revisión de pago</TabsTrigger>
            <TabsTrigger value="chatwoot">Conexiones técnicas</TabsTrigger>
        </TabsList>
        <TabsContent value="payments">
            <PaymentsReviewTab orgFilter={orgFilter} onClearOrgFilter={onClearOrgFilter} />
        </TabsContent>
        <TabsContent value="chatwoot">
            <PendingActivationsTab orgFilter={orgFilter} onClearOrgFilter={onClearOrgFilter} />
        </TabsContent>
    </Tabs>
);

export default ActivationsTab;
