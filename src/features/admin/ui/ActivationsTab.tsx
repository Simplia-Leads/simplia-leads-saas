import type { ActivationsSubTab, OrgFilter } from "@/features/admin/model/types";

interface ActivationsTabProps {
    orgFilter: OrgFilter | null;
    onClearOrgFilter: () => void;
    subTab: ActivationsSubTab;
    onSubTabChange: (subTab: ActivationsSubTab) => void;
}

// TODO(Task 9): reemplaza este placeholder con la implementación real (sub-tabs "Pagos"/"Chatwoot" reutilizando PaymentsReviewTab/PendingActivationsTab).
export const ActivationsTab = (_props: ActivationsTabProps) => <div>TODO</div>;

export default ActivationsTab;
