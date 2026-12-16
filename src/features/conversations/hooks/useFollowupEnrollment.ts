import { useCallback, useState } from "react";
import { toast } from "sonner";
import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";

/**
 * Inscribe un lead del Historial en el seguimiento automático (`enroll_followup` de lead-workflow-api). Si el
 * servidor dice que no se puede, su mensaje trae el porqué y se muestra tal cual.
 */
export const useFollowupEnrollment = () => {
    const [busy, setBusy] = useState(false);

    const enroll = useCallback(async (conversationId: string): Promise<boolean> => {
        setBusy(true);
        try {
            await leadWorkflowClient.enrollFollowup(conversationId);
            toast.success("Listo: el lead entró al seguimiento automático. Si responde, vuelve al Listado.");
            return true;
        } catch (error) {
            console.error("[useFollowupEnrollment]", error);
            toast.error(error instanceof Error && error.message ? error.message : "No se pudo inscribir el lead.");
            return false;
        } finally {
            setBusy(false);
        }
    }, []);

    return { enroll, busy };
};
