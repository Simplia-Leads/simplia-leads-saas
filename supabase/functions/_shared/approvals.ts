// Motor de aprobaciones maker/checker — Fase C del RBAC interno
// (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md, doc §9/§14.3).
//
// Una acción crítica ya NO se ejecuta al llamarla: crea una `approval_request`
// congelada (payload + hash) y espera que alguien MÁS (nunca el mismo
// solicitante) la apruebe con su propia reautenticación reforzada. Aprobar
// ejecuta de inmediato, atómicamente, usando el payload CONGELADO — nunca uno
// nuevo que el aprobador pudiera alterar.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { asInsert, type PublicInsert } from "./db-typing.ts";
import { computePayloadHash } from "./step-up.ts";
import { hasInternalCapability, INTERNAL_ROLE_CODES, type InternalRoleCode } from "./internal-permissions.ts";
import { getResendEnv, renderSimpliaEmail, sendResendEmail } from "./resend.ts";

// deno-lint-ignore no-explicit-any
type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

export interface ApprovalRequestInput {
    actionType: string;
    resourceType?: string | null;
    resourceId?: string | null;
    payload: unknown;
    riskLevel?: "N1" | "N2" | "N3";
    reason: string;
    evidence?: unknown;
    requestStepUpChallengeId: string;
}

export interface ApprovalExecutorContext {
    resourceId: string | null;
    payload: UnknownRecord;
    requestedBy: string;
    /**
     * La Request HTTP que llamó a `decide_approval_request`, cuando el
     * caller la pasa (payments-onboarding-api la necesita para
     * `reviewPayment`, que arma URLs con `publicOrigin(req)`). `undefined`
     * para quien no la pase (p. ej. internal-admin-api, cuyos ejecutores no
     * la usan) — nunca asumir que está presente sin comprobarlo.
     */
    req?: Request;
}

export type ApprovalExecutor = (supabase: SupabaseClient, ctx: ApprovalExecutorContext) => Promise<UnknownRecord>;

/**
 * Catálogo de acciones que pasan por aprobación. Registrar una acción aquí
 * es lo único que hace falta para que `decide_approval_request` sepa
 * ejecutarla — el resto del motor (congelar payload, verificar step-up,
 * exigir aprobador ≠ solicitante) es genérico.
 */
export const APPROVAL_EXECUTORS: Record<string, ApprovalExecutor> = {};

export function registerApprovalExecutor(actionType: string, executor: ApprovalExecutor) {
    APPROVAL_EXECUTORS[actionType] = executor;
}

/** Roles cuyo catálogo de capacidades otorga approve_critical_action — hoy solo platform_owner. */
const APPROVER_ROLE_CODES: InternalRoleCode[] = INTERNAL_ROLE_CODES.filter((code) =>
    hasInternalCapability([code], "approve_critical_action")
);

/**
 * ¿Es `userId` el ÚNICO usuario con una capacidad que otorgue
 * `approve_critical_action` en todo el sistema en este momento?
 *
 * Base de la excepción de arranque (migración 20260827140000): sin esto, un
 * platform_owner solitario queda bloqueado PARA SIEMPRE — no puede aprobar
 * ni su propia solicitud ni ninguna otra, así que dar de alta al segundo
 * aprobador solo sería posible con una intervención manual por SQL. La
 * excepción deja de aplicar en cuanto exista un segundo aprobador activo —
 * se recalcula en cada decisión, nunca se "recuerda".
 */
export async function isSoleActiveApprover(supabase: SupabaseClient, userId: string): Promise<boolean> {
    if (APPROVER_ROLE_CODES.length === 0) return false;
    const { data, error } = await supabase
        .from("internal_role_assignments")
        .select("user_id")
        .in("role_code", APPROVER_ROLE_CODES)
        .is("revoked_at", null);
    if (error) throw new Error(error.message);
    const distinctApprovers = new Set(((data ?? []) as UnknownRecord[]).map((row) => String(row.user_id)));
    return distinctApprovers.size === 1 && distinctApprovers.has(userId);
}

/**
 * Aviso por correo al crear una solicitud — antes NO existía ninguno: la
 * única señal de que algo esperaba aprobación era entrar a mirar el panel
 * "Aprobaciones" en /admin. Nunca lanza: un correo que falla no debe tumbar
 * la creación real de la solicitud (mismo principio que logAuditEvent()).
 */
async function notifyApprovers(supabase: SupabaseClient, request: { id: string; actionType: string; reason: string; riskLevel: string; expiresAt: string }) {
    try {
        if (APPROVER_ROLE_CODES.length === 0) return;
        const { data: assignments } = await supabase
            .from("internal_role_assignments")
            .select("user_id")
            .in("role_code", APPROVER_ROLE_CODES)
            .is("revoked_at", null);
        const approverIds = Array.from(new Set(((assignments ?? []) as UnknownRecord[]).map((row) => String(row.user_id))));
        if (approverIds.length === 0) return;

        const { data: profiles } = await supabase
            .from("user_profiles")
            .select("email")
            .in("id", approverIds);
        const emails = Array.from(new Set(((profiles ?? []) as UnknownRecord[])
            .map((row) => String(row.email ?? "").trim())
            .filter(Boolean)));
        if (emails.length === 0) return;

        const resendEnv = getResendEnv();
        if (!resendEnv) return;

        await sendResendEmail({
            apiKey: resendEnv.apiKey,
            from: resendEnv.from,
            to: emails,
            subject: `[SimpliaLeads][Aprobación pendiente] ${request.actionType}`,
            html: renderSimpliaEmail({
                templateId: "RBAC-APPROVAL-CREATED",
                audience: "internal",
                senderRole: "operations",
                brandMode: "internal",
                preheader: "Una acción crítica quedó esperando aprobación de otra persona.",
                eyebrow: "RBAC · APROBACIÓN PENDIENTE",
                title: "Una solicitud espera tu aprobación",
                paragraphsHtml: [
                    `<strong>Acción:</strong> ${request.actionType} (riesgo ${request.riskLevel})`,
                    `<strong>Motivo:</strong> ${request.reason}`,
                    `Vence el ${new Date(request.expiresAt).toLocaleString("es-EC")} — si nadie decide antes, quedará marcada como expirada y habrá que solicitarla de nuevo.`,
                    "Solo puede decidirla alguien distinto de quien la solicitó, desde /admin → Seguridad → Aprobaciones.",
                ],
            }),
        });
    } catch (error) {
        console.error("notifyApprovers: no se pudo enviar el aviso", error instanceof Error ? error.message : String(error));
    }
}

export async function createApprovalRequest(supabase: SupabaseClient, requestedBy: string, input: ApprovalRequestInput) {
    const reason = String(input.reason ?? "").trim();
    if (reason.length < 4) throw new Error("Debes indicar el motivo de la solicitud (mínimo 4 caracteres).");
    if (!APPROVAL_EXECUTORS[input.actionType]) throw new Error(`No existe un ejecutor de aprobación registrado para "${input.actionType}".`);

    const payloadHash = await computePayloadHash(input.payload ?? {});
    const { data, error } = await supabase
        .from("approval_requests")
        .insert(asInsert<PublicInsert<"approval_requests">>({
            action_type: input.actionType,
            resource_type: input.resourceType ?? null,
            resource_id: input.resourceId ?? null,
            payload: input.payload as never,
            payload_hash: payloadHash,
            risk_level: input.riskLevel ?? "N2",
            requested_by: requestedBy,
            request_step_up_challenge_id: input.requestStepUpChallengeId,
            reason,
            evidence: (input.evidence ?? null) as never,
        }))
        .select("id, expires_at")
        .single();
    if (error) throw new Error(error.message);

    const row = data as UnknownRecord;
    const approvalRequestId = String(row.id);
    const expiresAt = String(row.expires_at);

    await notifyApprovers(supabase, {
        id: approvalRequestId,
        actionType: input.actionType,
        reason,
        riskLevel: input.riskLevel ?? "N2",
        expiresAt,
    });

    return { approvalRequestId, expiresAt };
}

export async function listApprovalRequests(supabase: SupabaseClient, filters: { status?: string; onlyMine?: string }) {
    let query = supabase
        .from("approval_requests")
        .select("id, action_type, resource_type, resource_id, payload, risk_level, requested_by, reason, status, decided_by, decided_at, self_approved_bootstrap, executed_at, execution_error, expires_at, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
    if (filters.status) query = query.eq("status", filters.status);
    if (filters.onlyMine) query = query.eq("requested_by", filters.onlyMine);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
}

/**
 * Decide (aprueba o rechaza) una solicitud y, si se aprueba, la ejecuta en
 * el mismo paso — doc §14.3.8: "El backend aplica el cambio de forma
 * atómica." `deciderId` viene del JWT ya validado del llamador, nunca del
 * body — así la regla "no puedes aprobar tu propia solicitud" no depende de
 * que el cliente diga la verdad.
 */
export async function decideApprovalRequest(
    supabase: SupabaseClient,
    deciderId: string,
    input: { approvalRequestId: string; decision: "approved" | "rejected" },
    req?: Request,
) {
    const { data, error } = await supabase
        .from("approval_requests")
        .select("*")
        .eq("id", input.approvalRequestId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    const request = data as UnknownRecord | null;
    if (!request) throw new Error("Solicitud de aprobación no encontrada.");
    if (request.status !== "pending") throw new Error(`Esa solicitud ya no está pendiente (estado: ${request.status}).`);
    if (new Date(String(request.expires_at)).getTime() < Date.now()) {
        await supabase.from("approval_requests").update({ status: "expired", updated_at: new Date().toISOString() }).eq("id", request.id).eq("status", "pending");
        throw new Error("La solicitud venció. El solicitante debe crear una nueva.");
    }
    let selfApprovedBootstrap = false;
    if (String(request.requested_by) === deciderId) {
        if (!(await isSoleActiveApprover(supabase, deciderId))) {
            throw new Error("No puedes aprobar ni rechazar tu propia solicitud.");
        }
        // Excepción de arranque: es el único aprobador posible en todo el
        // sistema. Se permite, pero queda marcado para siempre — ver el
        // comentario de isSoleActiveApprover y la migración 20260827140000.
        selfApprovedBootstrap = true;
    }

    if (input.decision === "rejected") {
        const { error: updateError } = await supabase
            .from("approval_requests")
            .update({
                status: "rejected",
                decided_by: deciderId,
                decided_at: new Date().toISOString(),
                self_approved_bootstrap: selfApprovedBootstrap,
                updated_at: new Date().toISOString(),
            })
            .eq("id", request.id)
            .eq("status", "pending");
        if (updateError) throw new Error(updateError.message);
        return { approvalRequestId: request.id, status: "rejected", selfApprovedBootstrap };
    }

    // Aprobar: marca approved+decided_by ANTES de ejecutar (atómico por el
    // filtro `.eq("status","pending")`, que actúa como compare-and-swap —
    // dos aprobadores en carrera nunca ejecutan la misma solicitud dos veces).
    const { error: approveError, count } = await supabase
        .from("approval_requests")
        .update({
            status: "approved",
            decided_by: deciderId,
            decided_at: new Date().toISOString(),
            self_approved_bootstrap: selfApprovedBootstrap,
            updated_at: new Date().toISOString(),
        }, { count: "exact" })
        .eq("id", request.id)
        .eq("status", "pending");
    if (approveError) throw new Error(approveError.message);
    if (!count) throw new Error("Otra persona ya decidió esta solicitud.");

    const executor = APPROVAL_EXECUTORS[String(request.action_type)];
    if (!executor) {
        await supabase.from("approval_requests").update({ status: "failed", execution_error: "Sin ejecutor registrado.", updated_at: new Date().toISOString() }).eq("id", request.id);
        throw new Error(`No existe un ejecutor de aprobación registrado para "${request.action_type}".`);
    }

    try {
        const result = await executor(supabase, {
            resourceId: request.resource_id ? String(request.resource_id) : null,
            payload: (request.payload ?? {}) as UnknownRecord,
            requestedBy: String(request.requested_by),
            req,
        });
        await supabase
            .from("approval_requests")
            .update({ status: "executed", executed_at: new Date().toISOString(), execution_result: result as never, updated_at: new Date().toISOString() })
            .eq("id", request.id);
        return { approvalRequestId: request.id, status: "executed", result, selfApprovedBootstrap };
    } catch (executionError) {
        const message = executionError instanceof Error ? executionError.message : String(executionError);
        await supabase
            .from("approval_requests")
            .update({ status: "failed", execution_error: message, updated_at: new Date().toISOString() })
            .eq("id", request.id);
        throw new Error(`La solicitud se aprobó pero falló al ejecutarse: ${message}`);
    }
}
