import { supabase } from "@/lib/supabase";
import { invokeAuthenticatedFunction } from "./EdgeFunctionClient";
import type { InternalCapability, InternalRoleCode } from "@/domain/auth/internalPermissions";

const FUNCTION_NAME = "internal-admin-api";

export interface InternalRoleCatalogEntry {
    code: InternalRoleCode;
    label: string;
    description: string;
}

export interface InternalStaffRow {
    userId: string;
    email: string;
    displayName: string | null;
    createdAt: string;
    roleCodes: InternalRoleCode[];
}

export interface InternalAuditEventRow {
    id: string;
    actor_user_id: string | null;
    action: string;
    resource_type: string | null;
    resource_id: string | null;
    organization_id: string | null;
    reason: string | null;
    risk_level: "N0" | "N1" | "N2" | "N3";
    result: "success" | "failure" | "denied";
    created_at: string;
}

/** Roles internos activos del usuario autenticado (public.get_my_internal_roles). */
export async function getMyInternalRoles(): Promise<InternalRoleCode[]> {
    const { data, error } = await supabase.rpc("get_my_internal_roles");
    if (error) throw new Error(error.message);
    return (data ?? []) as InternalRoleCode[];
}

export async function listInternalStaff(): Promise<{ staff: InternalStaffRow[]; roleCatalog: InternalRoleCatalogEntry[] }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_internal_staff" });
}

export async function createInternalStaff(email: string, displayName: string): Promise<{ userId: string; email: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "create_internal_staff", email, displayName });
}

export async function deactivateInternalStaff(userId: string): Promise<{ userId: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "deactivate_internal_staff", userId });
}

/** Ya no ejecuta directamente: crea una solicitud de aprobación (Fase C). */
export async function assignInternalRole(
    userId: string,
    roleCode: InternalRoleCode,
    stepUpChallengeId: string,
    reason: string,
): Promise<{ approvalRequestId: string; expiresAt: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "assign_internal_role", userId, roleCode, stepUpChallengeId, reason });
}

export async function revokeInternalRole(
    userId: string,
    roleCode: InternalRoleCode,
    stepUpChallengeId: string,
    reason: string,
): Promise<{ approvalRequestId: string; expiresAt: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "revoke_internal_role", userId, roleCode, stepUpChallengeId, reason });
}

export async function listAuditEvents(params?: { limit?: number; offset?: number; action?: string; riskLevel?: string }): Promise<{
    events: InternalAuditEventRow[];
    total: number;
    limit: number;
    offset: number;
}> {
    // El filtro `action` viaja como `actionFilter`: `action` a secas es el campo
    // que el router de la Edge Function usa para despachar la acción misma
    // ("list_audit_events") — reusarlo aquí filtraría por ese literal y nunca
    // devolvería una fila real.
    const { action, ...rest } = params ?? {};
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_audit_events", actionFilter: action, ...rest });
}

export interface OrganizationActionLogRow {
    id: string;
    organization_id: string;
    actor_user_id: string | null;
    actor_role: string | null;
    source: string;
    action: string;
    resource_type: string | null;
    resource_id: string | null;
    previous_value: unknown;
    new_value: unknown;
    result: "success" | "failure" | "denied";
    error_message: string | null;
    created_at: string;
}

export interface OrganizationActionLogFilters {
    limit?: number;
    offset?: number;
    organizationId?: string;
    actorUserId?: string;
    action?: string;
    resourceType?: string;
    result?: string;
    dateFrom?: string;
    dateTo?: string;
}

/** Portal detallado ("Negocios" en Seguridad → Auditoría) — requiere view_audit_log. */
export async function listOrganizationActionLog(params?: OrganizationActionLogFilters): Promise<{
    events: OrganizationActionLogRow[];
    total: number;
    limit: number;
    offset: number;
}> {
    // Mismo cuidado que listAuditEvents(): `action` viaja como `actionFilter`.
    const { action, ...rest } = params ?? {};
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_organization_action_log", actionFilter: action, ...rest });
}

export interface CronJobHeartbeatRow {
    job_name: string;
    expected_interval_minutes: number;
    last_started_at: string | null;
    last_success_at: string | null;
    last_failure_at: string | null;
    last_error: string | null;
    last_result: unknown;
    consecutive_failures: number;
    last_alerted_at: string | null;
    updated_at: string;
}

/** docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md — panel de solo lectura del dead man's switch. */
export async function listCronHeartbeats(): Promise<{ jobs: CronJobHeartbeatRow[] }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_cron_heartbeats" });
}

export interface MfaFactorStatus {
    factor_id: string;
    factor_type: string;
    status: "verified" | "unverified";
    created_at: string;
}

/** Factores MFA (TOTP) del usuario autenticado — nunca incluye el secreto. */
export async function getMyMfaStatus(): Promise<MfaFactorStatus[]> {
    const { data, error } = await supabase.rpc("get_my_mfa_status");
    if (error) throw new Error(error.message);
    return (data ?? []) as MfaFactorStatus[];
}

export interface StaffMfaStatusRow {
    user_id: string;
    has_verified_mfa: boolean;
    verified_factor_count: number;
}

/** Para security_admin/platform_owner: quién de su staff ya activó MFA. */
export async function listInternalStaffMfaStatus(): Promise<StaffMfaStatusRow[]> {
    const { data, error } = await supabase.rpc("list_internal_staff_mfa_status");
    if (error) throw new Error(error.message);
    return (data ?? []) as StaffMfaStatusRow[];
}

export interface MySessionRow {
    id: string;
    created_at: string;
    updated_at: string | null;
    aal: string | null;
    not_after: string | null;
    user_agent: string | null;
    ip: string | null;
}

export async function listMySessions(): Promise<MySessionRow[]> {
    const { data, error } = await supabase.rpc("list_my_sessions");
    if (error) throw new Error(error.message);
    return (data ?? []) as MySessionRow[];
}

export async function revokeMySession(sessionId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc("revoke_my_session", { p_session_id: sessionId });
    if (error) throw new Error(error.message);
    return Boolean(data);
}

export interface StepUpTarget {
    actionType: string;
    resourceType?: string;
    resourceId?: string;
    payload: unknown;
}

/** Crea un reto de step-up atado a una acción/recurso/payload concretos (vence en 5 min). */
export async function createStepUpChallenge(target: StepUpTarget): Promise<{ challengeId: string; expiresAt: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "create_step_up_challenge", ...target });
}

/** Confirma un reto ya creado tras una reautenticación MFA fresca (aal2 + amr reciente en el JWT actual). */
export async function confirmStepUpChallenge(challengeId: string): Promise<{ challengeId: string; verified: boolean }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "confirm_step_up_challenge", challengeId });
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "canceled" | "executed" | "failed";

export interface ApprovalRequestRow {
    id: string;
    action_type: string;
    resource_type: string | null;
    resource_id: string | null;
    payload: Record<string, unknown>;
    risk_level: "N1" | "N2" | "N3";
    requested_by: string;
    reason: string;
    status: ApprovalStatus;
    decided_by: string | null;
    decided_at: string | null;
    self_approved_bootstrap: boolean;
    executed_at: string | null;
    execution_error: string | null;
    expires_at: string;
    created_at: string;
}

/**
 * Bandeja de aprobaciones (Fase C). Quien no tenga approve_critical_action
 * solo ve sus propias solicitudes. `soleApproverBootstrap` indica si HOY el
 * llamador puede decidir su propia solicitud porque es, de momento, el
 * único aprobador posible en todo el sistema — deja de ser cierto en cuanto
 * exista un segundo aprobador (ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §12).
 */
export async function listApprovalRequests(status?: ApprovalStatus): Promise<{ requests: ApprovalRequestRow[]; soleApproverBootstrap: boolean }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_approval_requests", status });
}

/**
 * Candado ligero de "Entrar como administrador" (view-as) — step-up +
 * auditoría, sin maker/checker (ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md
 * §15). Debe llamarse ANTES de armar el contexto de view-as; si falla, nunca
 * se arma.
 */
/**
 * Registra «Entrar como administrador». `confirmStepUp`: el servidor confirma el reto 2FA en esta misma petición
 * (`StepUpDialog` con `deferConfirmation`), en vez de una llamada aparte a `confirm_step_up_challenge`.
 */
export async function logViewAsAccess(organizationId: string, stepUpChallengeId: string, options: { confirmStepUp?: boolean } = {}): Promise<void> {
    const result = await invokeAuthenticatedFunction<{ ok: boolean; error?: string }>(FUNCTION_NAME, {
        action: "log_view_as_access", organizationId, stepUpChallengeId, confirmStepUp: options.confirmStepUp === true,
    });
    if (!result.ok) throw new Error(result.error || "No se pudo registrar el acceso.");
}

export async function decideApprovalRequest(
    approvalRequestId: string,
    decision: "approved" | "rejected",
    stepUpChallengeId: string,
): Promise<{ approvalRequestId: string; status: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "decide_approval_request", approvalRequestId, decision, stepUpChallengeId });
}

/** Capacidades autoconcedibles por acceso de emergencia — jamás las de control del propio sistema. */
export const BREAK_GLASS_ELIGIBLE_CAPABILITIES: InternalCapability[] = [
    "manage_clients", "edit_clients_commercial", "manage_finance", "manage_plans", "manage_discounts",
    "manage_operations", "manage_support", "agent_support", "manage_marketing", "operate_marketing", "view_analytics",
];

export interface BreakGlassGrantRow {
    id: string;
    capability: InternalCapability;
    reason: string;
    started_at: string;
    expires_at: string;
    revoked_at: string | null;
    reviewed_at: string | null;
}

export interface BreakGlassGrantAdminRow extends BreakGlassGrantRow {
    user_id: string;
    userEmail: string;
    userDisplayName: string | null;
    revoked_by: string | null;
    reviewed_by: string | null;
    review_notes: string | null;
    created_at: string;
}

/** Acceso de emergencia autoservicio (Fase F) — nunca ejecuta sin step-up, vence solo, máximo 30 min. */
export async function requestBreakGlassAccess(
    capability: InternalCapability,
    reason: string,
    stepUpChallengeId: string,
    durationMinutes = 30,
): Promise<{ grantId: string; capability: InternalCapability; expiresAt: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "request_break_glass_access", capability, reason, stepUpChallengeId, durationMinutes });
}

export async function listMyBreakGlassGrants(): Promise<{ grants: BreakGlassGrantRow[] }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_my_break_glass_grants" });
}

/** Requiere view_audit_log (platform_owner/security_admin/auditor). */
export async function listAllBreakGlassGrants(): Promise<{ grants: BreakGlassGrantAdminRow[] }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_break_glass_grants" });
}

/** Revocación anticipada — requiere manage_internal_staff (security_admin/platform_owner). */
export async function revokeBreakGlassGrant(grantId: string, revokeReason: string): Promise<void> {
    const result = await invokeAuthenticatedFunction<{ ok: boolean; error?: string }>(FUNCTION_NAME, { action: "revoke_break_glass_grant", grantId, revokeReason });
    if (!result.ok) throw new Error(result.error || "No se pudo revocar la concesión.");
}

/** Revisión posterior obligatoria — requiere view_audit_log. */
export async function reviewBreakGlassGrant(grantId: string, reviewNotes: string): Promise<void> {
    const result = await invokeAuthenticatedFunction<{ ok: boolean; error?: string }>(FUNCTION_NAME, { action: "review_break_glass_grant", grantId, reviewNotes });
    if (!result.ok) throw new Error(result.error || "No se pudo registrar la revisión.");
}
