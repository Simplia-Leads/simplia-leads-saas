/**
 * Inscribir un lead del Historial en el seguimiento automático: lee el contexto (`followup_enrollment_context`),
 * evalúa la elegibilidad con las reglas puras (`followup-enrollment-rules.ts`) e inscribe
 * (`lead_workflow_enroll_followup`). Lo comparten `lead-workflow-api` y `chatwoot-label-webhook`.
 *
 * Las funciones SQL todavía no están en `database.types.ts` (se regenera DESPUÉS de aplicar la migración
 * 20261217210000, con `node scripts/gen-database-types.mjs`): se llaman por `LeadWorkflowDb`.
 */
import type { LeadWorkflowDb } from "./lead-workflow-executor.ts";
import {
    evaluateFollowupEligibility,
    type FollowupEligibility,
    type FollowupEligibilityInput,
} from "./followup-enrollment-rules.ts";

type UnknownRecord = Record<string, unknown>;

const asNumber = (value: unknown, fallback: number): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const asMs = (value: unknown): number | null => {
    if (typeof value !== "string" || !value) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
};

/** Convierte la fila de `followup_enrollment_context` en la entrada de las reglas. */
export const followupInputFromContext = (
    row: UnknownRecord,
    exitLabel: string | null,
    nowMs: number,
): FollowupEligibilityInput => ({
    nowMs,
    exitLabel,
    alreadyEnrolled: row.already_enrolled === true,
    campaignEnabled: row.campaign_enabled === true,
    enabledAtMs: asMs(row.enabled_at),
    step1DelayMinutes: asNumber(row.step_1_delay_minutes, 20),
    step2DelayMinutes: asNumber(row.step_2_delay_minutes, 180),
    graceMinutes: asNumber(row.grace_minutes, 10),
    quietRecentMinutes: asNumber(row.quiet_recent_minutes, 15),
    hasStep1Message: row.has_step_1_message === true,
    hasStep2Message: row.has_step_2_message === true,
    channelKind: typeof row.channel_kind === "string" && row.channel_kind ? row.channel_kind : "other",
    channelBotEnabled: row.channel_bot_enabled !== false,
    lastIncomingAtMs: asMs(row.last_incoming_at),
    sentKeys: Array.isArray(row.sent_keys) ? row.sent_keys.filter((key): key is string => typeof key === "string") : [],
    deliveryAvailable: row.delivery_available === true,
});

export interface FollowupEvaluation {
    eligibility: FollowupEligibility;
    input: FollowupEligibilityInput;
}

/** Evalúa un lead: `exitLabel` es la etiqueta con la que está (o va a quedar) en el Historial. */
export const evaluateFollowupForLead = async (
    db: LeadWorkflowDb,
    organizationId: string,
    conversationId: string,
    exitLabel: string | null,
    nowMs: number = Date.now(),
): Promise<FollowupEvaluation> => {
    const { data, error } = await db.rpc("followup_enrollment_context", {
        p_organization_id: organizationId,
        p_conversation_id: conversationId,
    });
    if (error) throw new Error(error.message);
    const row = ((Array.isArray(data) ? data[0] : data) ?? {}) as UnknownRecord;
    const input = followupInputFromContext(row, exitLabel, nowMs);
    return { eligibility: evaluateFollowupEligibility(input), input };
};

export interface EnrollFollowupInput {
    organizationId: string;
    conversationId: string;
    evaluation: FollowupEvaluation;
    enrolledBy: string | null;
    ownerUserId: string | null;
    onBehalfOfUserId: string | null;
}

/** Inscribe. Solo se llama con una evaluación que `canEnroll`. Devuelve el id de la inscripción vigente. */
export const enrollFollowup = async (db: LeadWorkflowDb, input: EnrollFollowupInput): Promise<string | null> => {
    const { eligibility, input: facts } = input.evaluation;
    if (!eligibility.canEnroll || facts.lastIncomingAtMs === null || eligibility.expiresAtMs === null || !facts.exitLabel) return null;
    const { data, error } = await db.rpc("lead_workflow_enroll_followup", {
        p_organization_id: input.organizationId,
        p_conversation_id: input.conversationId,
        p_exit_label: facts.exitLabel,
        p_enrolled_by: input.enrolledBy,
        p_owner_user_id: input.ownerUserId,
        p_on_behalf_of_user_id: input.onBehalfOfUserId,
        p_channel_kind: facts.channelKind,
        p_last_incoming_at: new Date(facts.lastIncomingAtMs).toISOString(),
        p_expires_at: new Date(eligibility.expiresAtMs).toISOString(),
        // Evidencia de lo que vio quien inscribió: pasos y motivos. Nunca datos del cliente.
        p_eligibility: {
            headline: eligibility.headline,
            reasons: eligibility.reasons,
            steps: eligibility.steps.map((step) => ({ key: step.key, status: step.status, dueAtMs: step.dueAtMs })),
        },
    });
    if (error) throw new Error(error.message);
    return data ? String(data) : null;
};

/** ¿Tiene una inscripción vigente (no vencida)? Una consulta barata por índice parcial. */
export const hasActiveFollowupEnrollment = async (
    db: LeadWorkflowDb,
    organizationId: string,
    conversationId: string,
): Promise<boolean> => {
    const { data, error } = await db.from("followup_enrollments")
        .select("id")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString())
        .limit(1);
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data.length > 0;
};
