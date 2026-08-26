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

export async function assignInternalRole(userId: string, roleCode: InternalRoleCode): Promise<{ userId: string; roleCode: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "assign_internal_role", userId, roleCode });
}

export async function revokeInternalRole(userId: string, roleCode: InternalRoleCode): Promise<{ userId: string; roleCode: string }> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "revoke_internal_role", userId, roleCode });
}

export async function listAuditEvents(params?: { limit?: number; offset?: number; action?: string; riskLevel?: string }): Promise<{
    events: InternalAuditEventRow[];
    total: number;
    limit: number;
    offset: number;
}> {
    return invokeAuthenticatedFunction(FUNCTION_NAME, { action: "list_audit_events", ...params });
}
