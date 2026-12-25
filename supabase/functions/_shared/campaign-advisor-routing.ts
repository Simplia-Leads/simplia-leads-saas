/**
 * Campaña de asesor: las respuestas de los destinatarios pasan a «Leads por atender» de ese asesor
 * (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, docs/campaigns/CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md).
 *
 * `reconcile_campaign_replies` (SQL) deja cada respuesta en `campaign_recipients.advisor_route_state = 'pending'`;
 * esto la reclama (`claim_campaign_advisor_routes`), lee el lead en vivo y, si toca, escribe la etiqueta en Chatwoot y
 * la asignación con las MISMAS reglas que «Enviar a un asesor» (`executeLeadPlan`). Lo llama `campaign-dispatch-worker`
 * después de cruzar las respuestas, dentro del mismo cron: no hay función ni cron nuevos.
 *
 * Mejor esfuerzo por fila: un fallo de Chatwoot devuelve la fila a la cola (hasta 5 intentos) y nunca tumba el envío
 * de campañas.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { resolveOrganizationChatwootAccess, type ChatwootConversationAccess } from "./bot-labels.ts";
import {
    executeLeadPlan,
    isActiveMember,
    leadWorkflowDb,
    readLeadState,
    type LeadActorIds,
} from "./lead-workflow-executor.ts";
import { decideCampaignReplyRoute, planCampaignReplyAssignment } from "./lead-workflow-rules.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

interface ClaimedRoute {
    recipient_id: string;
    organization_id: string;
    campaign_id: string;
    advisor_user_id: string;
    conversation_id: string;
}

export interface CampaignRoutingTotals {
    claimed: number;
    assigned: number;
    skipped: number;
    retried: number;
}

/** El motivo de cada salto, tal como se guarda en `advisor_route_outcome`. */
export type CampaignRouteOutcome =
    | "assigned"
    | "advisor_already_owner"
    | "kept_owner"
    | "in_history"
    | "booked"
    | "advisor_inactive"
    | "conversation_missing";

export const routeCampaignAdvisorReplies = async (
    supabase: SupabaseClient,
    options: { limit?: number; deadlineMs?: number } = {},
): Promise<CampaignRoutingTotals> => {
    const db = leadWorkflowDb(supabase);
    const totals: CampaignRoutingTotals = { claimed: 0, assigned: 0, skipped: 0, retried: 0 };
    const { data, error } = await db.rpc("claim_campaign_advisor_routes", { p_limit: options.limit ?? 100 });
    if (error) throw new Error(`claim_campaign_advisor_routes: ${error.message}`);
    const routes = (Array.isArray(data) ? data : []) as ClaimedRoute[];
    totals.claimed = routes.length;

    // El acceso a Chatwoot se resuelve una vez por negocio.
    const accessByOrganization = new Map<string, ChatwootConversationAccess | null>();
    const accessFor = async (organizationId: string) => {
        if (!accessByOrganization.has(organizationId)) {
            accessByOrganization.set(organizationId, await resolveOrganizationChatwootAccess(db, organizationId));
        }
        return accessByOrganization.get(organizationId) ?? null;
    };

    for (const route of routes) {
        // Si se acaba el tiempo del cron, lo que quede vuelve a la cola para el siguiente.
        if (options.deadlineMs && Date.now() > options.deadlineMs) {
            await db.rpc("finish_campaign_advisor_route", { p_recipient_id: route.recipient_id, p_outcome: null });
            totals.retried += 1;
            continue;
        }
        try {
            const outcome = await routeOne(supabase, route, accessFor);
            if (outcome === null) {
                await db.rpc("finish_campaign_advisor_route", { p_recipient_id: route.recipient_id, p_outcome: null });
                totals.retried += 1;
                continue;
            }
            await db.rpc("finish_campaign_advisor_route", { p_recipient_id: route.recipient_id, p_outcome: outcome });
            if (outcome === "assigned") totals.assigned += 1;
            else totals.skipped += 1;
        } catch (error) {
            console.error("campaign-advisor-routing:", route.conversation_id, error instanceof Error ? error.message : String(error));
            await db.rpc("finish_campaign_advisor_route", { p_recipient_id: route.recipient_id, p_outcome: null });
            totals.retried += 1;
        }
    }
    return totals;
};

/** `null` = no se pudo ahora (sin Chatwoot): vuelve a la cola. */
const routeOne = async (
    supabase: SupabaseClient,
    route: ClaimedRoute,
    accessFor: (organizationId: string) => Promise<ChatwootConversationAccess | null>,
): Promise<CampaignRouteOutcome | null> => {
    if (!(await isActiveMember(supabase, route.organization_id, route.advisor_user_id))) return "advisor_inactive";
    const access = await accessFor(route.organization_id);
    if (!access) return null;
    const state = await readLeadState(supabase, access, route.organization_id, route.conversation_id);
    if (!state) return "conversation_missing";

    const decision = decideCampaignReplyRoute(state.snapshot, route.advisor_user_id);
    if (decision.kind === "skip") return decision.reason;

    const plan = planCampaignReplyAssignment(state.snapshot, route.advisor_user_id);
    // La campaña la armó un administrador y eligió al asesor: lo que se asigna cuenta para el asesor.
    const actor: LeadActorIds = { actorUserId: null, creditedUserId: route.advisor_user_id, onBehalfOfUserId: null };
    await executeLeadPlan({
        supabase,
        access,
        organizationId: route.organization_id,
        conversationId: route.conversation_id,
        state,
        plan,
        actor,
        // Respondió a una campaña de seguimiento: viene de Seguimiento (recordatorio al asesor).
        assignmentOrigin: "followup_queue",
    });
    return "assigned";
};
