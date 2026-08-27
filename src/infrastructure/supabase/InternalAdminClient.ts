import { supabase } from "@/lib/supabase";
import { invokeAuthenticatedFunction } from "./EdgeFunctionClient";
import type { InternalRoleCode } from "@/domain/auth/internalPermissions";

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

export async function assignInternalRole(
    userId: string,
    roleCode: InternalRoleCode,
    stepUpChallengeId: string,
): Promise<{ userId: string; roleCode: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "assign_internal_role", userId, roleCode, stepUpChallengeId });
}

export async function revokeInternalRole(
    userId: string,
    roleCode: InternalRoleCode,
    stepUpChallengeId: string,
): Promise<{ userId: string; roleCode: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "revoke_internal_role", userId, roleCode, stepUpChallengeId });
}

export async function listAuditEvents(params?: { limit?: number; offset?: number; action?: string; riskLevel?: string }): Promise<{
    events: InternalAuditEventRow[];
    total: number;
    limit: number;
    offset: number;
}> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_audit_events", ...params });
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
