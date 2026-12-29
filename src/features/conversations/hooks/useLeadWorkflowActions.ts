import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { LeadActionInput, LeadActionResult } from "@/application/lead-workflow/ports";
import { leadActionNotice } from "@/domain/conversation/leadViewActions";
import type { LeadWorkflowAction } from "@/domain/lead/leadWorkflowRules";
import { EdgeFunctionError } from "@/infrastructure/supabase/EdgeFunctionClient";
import { leadWorkflowClient } from "@/infrastructure/supabase/LeadWorkflowClient";
import { ACTING_FOR_REQUIRED_MESSAGE } from "@/hooks/useActingForMember";
import { describeMetaSaleOutcome } from "@/domain/lead/metaSaleNotice";
import { describeLeadNoticeOutcome } from "@/domain/lead/leadAssignmentNotice";
import { showToastNotice } from "@/shared/ui/toastNotice";

/** Los códigos con los que `lead-workflow-api` dice que falta (o no vale) a nombre de quién registra Simplia. */
export const ACTING_FOR_REQUIRED_CODE = "acting_for_required";
export const ACTING_FOR_INVALID_CODE = "acting_for_invalid";

/**
 * Las acciones de bandejas y aprobaciones sobre un lead (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5), llamando a
 * `lead-workflow-api` por su puerto. Dice al usuario si quedó hecho o «Enviado a aprobación».
 *
 * «A nombre de»: no se pregunta de antemano. El servidor decide quién cuenta (un lead con dueño cuenta para su
 * dueño; uno sin dueño le pide a Simplia elegir un miembro) y, si hace falta elegir, responde con el código
 * `acting_for_required`: entonces `actingForRequired` queda en `true` y la ventana muestra el selector, solo a
 * Simplia en «Entrar como administrador».
 */
export const useLeadWorkflowActions = () => {
    const [busy, setBusy] = useState(false);
    const [actingForRequired, setActingForRequired] = useState(false);

    const run = useCallback(async (action: LeadWorkflowAction, input: LeadActionInput): Promise<LeadActionResult | null> => {
        setBusy(true);
        try {
            const result = await leadWorkflowClient.performLeadAction(action, input);
            setActingForRequired(false);
            toast.success(leadActionNotice(action, result));
            // The server sends the sale to Meta; here we only report what happened.
            if (result.mode === "direct") showToastNotice(describeMetaSaleOutcome(result.metaSale));
            // «Avisarle por correo»: si el asesor no recibió el aviso, quien lo envió lo sabe.
            if (result.mode === "direct") showToastNotice(describeLeadNoticeOutcome(result.emailNotice));
            return result;
        } catch (error) {
            if (error instanceof EdgeFunctionError && (error.code === ACTING_FOR_REQUIRED_CODE || error.code === ACTING_FOR_INVALID_CODE)) {
                setActingForRequired(true);
                toast.error(ACTING_FOR_REQUIRED_MESSAGE);
            } else {
                console.error(`[useLeadWorkflowActions] ${action}:`, error);
                toast.error(error instanceof Error && error.message ? error.message : "No se pudo completar la acción.");
            }
            return null;
        } finally {
            setBusy(false);
        }
    }, []);

    return { run, busy, actingForRequired, clearActingForRequired: () => setActingForRequired(false) };
};
