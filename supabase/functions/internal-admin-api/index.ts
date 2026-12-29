// RBAC interno del portal /admin: gestión de personal de Simplia, roles
// finos y auditoría. Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md (Fases A-C).
//
// `public.user_profiles.role === 'platform_admin'` sigue siendo el gate
// grueso ("es staff de Simplia"); esta función administra los roles FINOS
// (public.internal_role_assignments) que se asignan por encima de ese gate.
//
// Asignar/revocar un rol interno (§11 del documento: N2, requiere doble
// aprobación de platform_owner) pasa por el motor maker/checker desde la
// Fase C (`_shared/approvals.ts`): `assign_internal_role`/`revoke_internal_role`
// ya NO ejecutan directamente — crean una `approval_requests` congelada, y
// `decide_approval_request` (solo `approve_critical_action` = platform_owner)
// la aprueba/rechaza y, si aprueba, ejecuta de inmediato. Por eso ambas
// acciones pasaron de exigir `platform_owner` a exigir solo
// `manage_internal_staff` (que `security_admin` también tiene, igual que
// dice el documento) — ya no hace falta la restricción temporal de la Fase
// A/B, el motor de aprobación es el control de cuatro ojos real.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { asInsert, type PublicInsert } from "../_shared/db-typing.ts";
import { logAuditEvent, resolveRequestIp } from "../_shared/audit-log.ts";
import {
    hasInternalCapability,
    internalRoleDescription,
    internalRoleLabel,
    INTERNAL_ROLE_CODES,
    isInternalCapability,
    type InternalCapability,
    type InternalRoleCode,
} from "../_shared/internal-permissions.ts";
import { computePayloadHash, hasFreshStepUpAssurance, requireVerifiedStepUp } from "../_shared/step-up.ts";
import { createApprovalRequest, decideApprovalRequest, isSoleActiveApprover, listApprovalRequests, registerApprovalExecutor } from "../_shared/approvals.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

/** Capacidades que break-glass puede conceder — jamás las que controlan quién tiene poder sobre el propio sistema. */
const BREAK_GLASS_ELIGIBLE_CAPABILITIES: InternalCapability[] = [
    "manage_clients", "edit_clients_commercial", "manage_finance", "manage_plans", "manage_discounts",
    "manage_operations", "manage_support", "agent_support", "manage_marketing", "operate_marketing", "view_analytics",
];
/** Vigencia máxima de un break-glass (doc Fase F): 30 minutos, sin excepción. */
const BREAK_GLASS_MAX_MINUTES = 30;
/** Roles cuyos titulares deben enterarse de inmediato de cualquier break-glass. */
const BREAK_GLASS_NOTIFY_ROLES: InternalRoleCode[] = ["platform_owner", "security_admin", "auditor"];

/** Vigencia de un reto de step-up sin verificar (doc §8.2: "Durar máximo cinco minutos"). */
const STEP_UP_CHALLENGE_TTL_MS = 5 * 60 * 1000;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// deno-lint-ignore no-explicit-any
type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const cleanText = (value: unknown, max = 2000) => String(value ?? "").trim().slice(0, max);
const nullableText = (value: unknown, max = 2000) => cleanText(value, max) || null;

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface InternalAuthContext {
    userId: string;
    email: string;
    isPlatformAdmin: boolean;
    roleCodes: InternalRoleCode[];
    /** El JWT de esta misma request — confirmStepUpChallenge lee su aal/amr. */
    jwt: string;
}

const isInternalRoleCode = (value: string): value is InternalRoleCode =>
    (INTERNAL_ROLE_CODES as string[]).includes(value);

const getInternalAuthContext = async (
    supabase: SupabaseClient,
    authHeader: string | null,
): Promise<InternalAuthContext | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    const isPlatformAdmin = cleanText((profile as UnknownRecord | null)?.role) === "platform_admin";
    if (!isPlatformAdmin) {
        return { userId: userData.user.id, email: userData.user.email ?? "", isPlatformAdmin: false, roleCodes: [], jwt };
    }

    const { data: assignments, error: assignmentsError } = await supabase
        .from("internal_role_assignments")
        .select("role_code")
        .eq("user_id", userData.user.id)
        .is("revoked_at", null);
    if (assignmentsError) return null;

    const roleCodes = ((assignments ?? []) as UnknownRecord[])
        .map((row) => cleanText(row.role_code))
        .filter(isInternalRoleCode);

    return { userId: userData.user.id, email: userData.user.email ?? "", isPlatformAdmin: true, roleCodes, jwt };
};

const requireCapability = (ctx: InternalAuthContext | null, capability: InternalCapability): InternalAuthContext => {
    if (!ctx?.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
    if (!hasInternalCapability(ctx.roleCodes, capability)) {
        throw new Error("Tu rol interno no tiene permiso para esta acción.");
    }
    return ctx;
};

async function listInternalStaff(supabase: SupabaseClient) {
    const { data: staff, error: staffError } = await supabase
        .from("user_profiles")
        .select("id, email, display_name, created_at")
        .eq("role", "platform_admin")
        .order("created_at", { ascending: true });
    if (staffError) throw new Error(staffError.message);

    const { data: assignments, error: assignmentsError } = await supabase
        .from("internal_role_assignments")
        .select("user_id, role_code, assigned_at")
        .is("revoked_at", null);
    if (assignmentsError) throw new Error(assignmentsError.message);

    const rolesByUser = new Map<string, string[]>();
    for (const row of (assignments ?? []) as UnknownRecord[]) {
        const userId = cleanText(row.user_id);
        const list = rolesByUser.get(userId) ?? [];
        list.push(cleanText(row.role_code));
        rolesByUser.set(userId, list);
    }

    const rows = ((staff ?? []) as UnknownRecord[]).map((row) => ({
        userId: cleanText(row.id),
        email: cleanText(row.email),
        displayName: nullableText(row.display_name),
        createdAt: cleanText(row.created_at),
        roleCodes: rolesByUser.get(cleanText(row.id)) ?? [],
    }));

    const roleCatalog = INTERNAL_ROLE_CODES.map((code) => ({
        code,
        label: internalRoleLabel(code),
        description: internalRoleDescription(code),
    }));

    return { staff: rows, roleCatalog };
}

async function createInternalStaff(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const email = cleanText(body.email, 320).toLowerCase();
    const displayName = nullableText(body.displayName, 200);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo inválido.");

    // `app_metadata.platform_admin` se manda igual (defensa en profundidad,
    // por si una futura versión de GoTrue vuelve a aplicarlo en el INSERT),
    // pero el mecanismo real es el token de un solo uso: verificado en vivo
    // (2026-08-26/27) que `app_metadata` NO llega al trigger que crea el
    // perfil — ver la migración 20260827120000_platform_admin_bootstrap_token.sql.
    const { data: tokenRow, error: tokenError } = await supabase
        .from("platform_admin_bootstrap_tokens")
        .insert(asInsert<PublicInsert<"platform_admin_bootstrap_tokens">>({ created_by: ctx.userId }))
        .select("token")
        .single();
    if (tokenError) throw new Error(tokenError.message);
    const bootstrapToken = cleanText((tokenRow as UnknownRecord).token);

    const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { platform_admin: true },
        user_metadata: {
            ...(displayName ? { full_name: displayName } : {}),
            platform_admin_bootstrap_token: bootstrapToken,
        },
        password: crypto.randomUUID(),
    });
    if (createError) throw new Error(createError.message);
    const newUserId = created.user?.id;
    if (!newUserId) throw new Error("No se pudo crear el usuario interno.");

    const appBaseUrl = resolveAppBaseUrl();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: appBaseUrl ? `${appBaseUrl}/reset-password` : undefined,
    });
    if (resetError) console.error("createInternalStaff: no se pudo enviar el correo de acceso", resetError.message);

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_staff.created",
        resourceType: "internal_staff",
        resourceId: newUserId,
        newValue: { email, displayName },
        riskLevel: "N2",
        ip,
    });

    return { userId: newUserId, email };
}

async function deactivateInternalStaff(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const targetUserId = cleanText(body.userId);
    if (!targetUserId) throw new Error("Falta el usuario a desactivar.");
    if (targetUserId === ctx.userId) throw new Error("No puedes desactivarte a ti mismo.");

    // Revoca todo rol activo y bloquea el acceso (ban de larga duración) en
    // vez de borrar la cuenta — conserva su historial de auditoría intacto.
    const { error: revokeError } = await supabase
        .from("internal_role_assignments")
        .update({ revoked_at: new Date().toISOString(), revoked_by: ctx.userId })
        .eq("user_id", targetUserId)
        .is("revoked_at", null);
    if (revokeError) throw new Error(revokeError.message);

    const { error: banError } = await supabase.auth.admin.updateUserById(targetUserId, {
        ban_duration: "876000h",
    });
    if (banError) throw new Error(banError.message);

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_staff.deactivated",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        riskLevel: "N2",
        ip,
    });

    return { userId: targetUserId };
}

// Ejecutores registrados en el motor de aprobaciones (_shared/approvals.ts)
// — corren SOLO dentro de decideApprovalRequest, tras aprobar, nunca
// directamente desde el dispatcher de abajo.
registerApprovalExecutor("assign_internal_role", async (supabase, { resourceId, payload, requestedBy }) => {
    const targetUserId = resourceId;
    const roleCode = cleanText(payload.roleCode);
    if (!targetUserId || !isInternalRoleCode(roleCode)) throw new Error("Solicitud de rol inválida.");

    const { error: insertError } = await supabase
        .from("internal_role_assignments")
        .insert(asInsert<PublicInsert<"internal_role_assignments">>({ user_id: targetUserId, role_code: roleCode, assigned_by: requestedBy }));
    if (insertError) {
        if (insertError.code === "23505") throw new Error("Ese usuario ya tiene ese rol activo.");
        throw new Error(insertError.message);
    }

    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "internal_role.assigned",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        newValue: { roleCode },
        riskLevel: "N2",
    });

    return { userId: targetUserId, roleCode };
});

registerApprovalExecutor("revoke_internal_role", async (supabase, { resourceId, payload, requestedBy }) => {
    const targetUserId = resourceId;
    const roleCode = cleanText(payload.roleCode);
    if (!targetUserId || !isInternalRoleCode(roleCode)) throw new Error("Solicitud de rol inválida.");

    const { error: updateError, count } = await supabase
        .from("internal_role_assignments")
        .update({ revoked_at: new Date().toISOString(), revoked_by: requestedBy }, { count: "exact" })
        .eq("user_id", targetUserId)
        .eq("role_code", roleCode)
        .is("revoked_at", null);
    if (updateError) throw new Error(updateError.message);
    if (!count) throw new Error("Ese usuario no tiene ese rol activo.");

    await logAuditEvent(supabase, {
        actorUserId: requestedBy,
        action: "internal_role.revoked",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        previousValue: { roleCode },
        riskLevel: "N2",
    });

    return { userId: targetUserId, roleCode };
});

async function requestAssignInternalRole(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const targetUserId = cleanText(body.userId);
    const roleCode = cleanText(body.roleCode);
    const stepUpChallengeId = cleanText(body.stepUpChallengeId);
    const reason = cleanText(body.reason, 2000);
    if (!targetUserId) throw new Error("Falta el usuario.");
    if (!isInternalRoleCode(roleCode)) throw new Error("Rol interno inválido.");
    if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
    await requireVerifiedStepUp(supabase, ctx.userId, stepUpChallengeId, {
        actionType: "assign_internal_role",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        payload: { roleCode },
    });

    const { data: targetProfile, error: targetError } = await supabase
        .from("user_profiles")
        .select("role")
        .eq("id", targetUserId)
        .maybeSingle();
    if (targetError) throw new Error(targetError.message);
    if (cleanText((targetProfile as UnknownRecord | null)?.role) !== "platform_admin") {
        throw new Error("El usuario destino no es staff interno de Simplia (platform_admin).");
    }

    const request = await createApprovalRequest(supabase, ctx.userId, {
        actionType: "assign_internal_role",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        payload: { roleCode },
        riskLevel: "N2",
        reason,
        requestStepUpChallengeId: stepUpChallengeId,
    });

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_role.assign_requested",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        newValue: { roleCode },
        reason,
        riskLevel: "N2",
        approvalRequestId: request.approvalRequestId,
        ip,
    });

    return request;
}

async function requestRevokeInternalRole(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const targetUserId = cleanText(body.userId);
    const roleCode = cleanText(body.roleCode);
    const stepUpChallengeId = cleanText(body.stepUpChallengeId);
    const reason = cleanText(body.reason, 2000);
    if (!targetUserId) throw new Error("Falta el usuario.");
    if (!isInternalRoleCode(roleCode)) throw new Error("Rol interno inválido.");
    if (targetUserId === ctx.userId && roleCode === "platform_owner") {
        throw new Error("No puedes revocarte a ti mismo el rol de propietario de plataforma.");
    }
    if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
    await requireVerifiedStepUp(supabase, ctx.userId, stepUpChallengeId, {
        actionType: "revoke_internal_role",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        payload: { roleCode },
    });

    const request = await createApprovalRequest(supabase, ctx.userId, {
        actionType: "revoke_internal_role",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        payload: { roleCode },
        riskLevel: "N2",
        reason,
        requestStepUpChallengeId: stepUpChallengeId,
    });

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_role.revoke_requested",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        previousValue: { roleCode },
        reason,
        riskLevel: "N2",
        approvalRequestId: request.approvalRequestId,
        ip,
    });

    return request;
}

async function listAuditEvents(supabase: SupabaseClient, body: UnknownRecord) {
    const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
    const offset = Math.max(0, Number(body.offset) || 0);
    const actorUserId = nullableText(body.actorUserId);
    // NUNCA leer body.action aquí: es el campo que el router usa para
    // despachar ("list_audit_events"), así que este filtro viaja bajo un
    // nombre distinto (actionFilter) — de lo contrario esta consulta filtra
    // por action = "list_audit_events" y no devuelve nunca ninguna fila real.
    // Bug real encontrado 2026-08-28 verificando en vivo la Fase 1 de
    // docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md: el panel "Auditoría" de
    // Seguridad llevaba mostrando 0 eventos desde que existe pese a haber
    // filas reales en audit_events.
    const action = nullableText(body.actionFilter);
    const riskLevel = nullableText(body.riskLevel);

    let query = supabase
        .from("audit_events")
        .select("id, actor_user_id, action, resource_type, resource_id, organization_id, reason, risk_level, result, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + limit - 1);
    if (actorUserId) query = query.eq("actor_user_id", actorUserId);
    if (action) query = query.eq("action", action);
    if (riskLevel) query = query.eq("risk_level", riskLevel);

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);

    return { events: data ?? [], total: count ?? 0, limit, offset };
}

// Portal detallado de docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md — filtros más
// ricos que listAuditEvents porque esta vista cruza organizaciones (Simplia
// necesita poder acotar por negocio, no solo por actor/acción).
async function listOrganizationActionLog(supabase: SupabaseClient, body: UnknownRecord) {
    const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
    const offset = Math.max(0, Number(body.offset) || 0);
    const organizationId = nullableText(body.organizationId);
    const actorUserId = nullableText(body.actorUserId);
    // Mismo cuidado que en listAuditEvents(): body.action es el campo de
    // despacho ("list_organization_action_log"), nunca el filtro.
    const action = nullableText(body.actionFilter);
    const resourceType = nullableText(body.resourceType);
    const result = nullableText(body.result);
    const dateFrom = nullableText(body.dateFrom);
    const dateTo = nullableText(body.dateTo);

    let query = supabase
        .from("organization_action_log")
        .select("id, organization_id, actor_user_id, actor_role, source, action, resource_type, resource_id, previous_value, new_value, result, error_message, created_at", { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + limit - 1);
    if (organizationId) query = query.eq("organization_id", organizationId);
    if (actorUserId) query = query.eq("actor_user_id", actorUserId);
    if (action) query = query.eq("action", action);
    if (resourceType) query = query.eq("resource_type", resourceType);
    if (result) query = query.eq("result", result);
    if (dateFrom) query = query.gte("created_at", dateFrom);
    if (dateTo) query = query.lte("created_at", dateTo);

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);

    return { events: data ?? [], total: count ?? 0, limit, offset };
}

// Panel de solo lectura para docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md
// (dead man's switch) — la tabla ya tiene RLS de platform_admin, pero se
// expone vía este action (en vez de lectura directa desde el frontend) para
// mantener el mismo patrón de auditoría/capacidad que listAuditEvents()/
// listOrganizationActionLog() en esta misma "Seguridad" tab.
async function listCronHeartbeats(supabase: SupabaseClient) {
    const { data, error } = await supabase
        .from("cron_job_heartbeats")
        .select("job_name, expected_interval_minutes, last_started_at, last_success_at, last_failure_at, last_error, last_result, consecutive_failures, last_alerted_at, updated_at")
        .order("job_name", { ascending: true });
    if (error) throw new Error(error.message);
    return { jobs: data ?? [] };
}

async function createStepUpChallenge(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord) {
    const actionType = cleanText(body.actionType);
    if (!actionType) throw new Error("Falta el tipo de acción.");
    const payloadHash = await computePayloadHash(body.payload ?? {});

    const { data, error } = await supabase
        .from("step_up_challenges")
        .insert(asInsert<PublicInsert<"step_up_challenges">>({
            user_id: ctx.userId,
            action_type: actionType,
            resource_type: nullableText(body.resourceType),
            resource_id: nullableText(body.resourceId),
            payload_hash: payloadHash,
        }))
        .select("id, expires_at")
        .single();
    if (error) throw new Error(error.message);

    const row = data as UnknownRecord;
    return { challengeId: cleanText(row.id), expiresAt: cleanText(row.expires_at) };
}

async function confirmStepUpChallenge(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord) {
    const challengeId = cleanText(body.challengeId);
    if (!challengeId) throw new Error("Falta el reto de reautenticación.");

    if (!hasFreshStepUpAssurance(ctx.jwt, STEP_UP_CHALLENGE_TTL_MS / 1000)) {
        throw new Error("No se detectó una verificación MFA reciente. Vuelve a intentar el código.");
    }

    const { data, error } = await supabase
        .from("step_up_challenges")
        .select("id, user_id, expires_at, verified_at, consumed_at")
        .eq("id", challengeId)
        .eq("user_id", ctx.userId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    const challenge = data as UnknownRecord | null;
    if (!challenge) throw new Error("Reto de reautenticación no encontrado.");
    if (challenge.consumed_at) throw new Error("Ese reto ya fue utilizado.");
    if (new Date(cleanText(challenge.expires_at)).getTime() < Date.now()) {
        throw new Error("El reto de reautenticación venció. Vuelve a intentarlo.");
    }

    const { error: updateError } = await supabase
        .from("step_up_challenges")
        .update({ verified_at: new Date().toISOString() })
        .eq("id", challengeId);
    if (updateError) throw new Error(updateError.message);

    return { challengeId, verified: true };
}

// ------------------------------------------------------------------
// Break-glass (Fase F, doc §18): acceso de emergencia autoservicio a UNA
// capacidad puntual, máximo 30 minutos, sin aprobación previa (esa es la
// naturaleza de "romper el vidrio") pero con notificación inmediata y
// revisión posterior obligatoria. Nunca para manage_internal_staff/
// approve_critical_action/view_audit_log — el CHECK de la tabla ya lo
// impide en el origen, y BREAK_GLASS_ELIGIBLE_CAPABILITIES es la segunda
// barrera en el código.
// ------------------------------------------------------------------

/** Best-effort: nunca bloquea la concesión de emergencia si el correo falla. */
async function notifyBreakGlassGranted(supabase: SupabaseClient, params: { requesterEmail: string; capability: InternalCapability; reason: string; expiresAt: string }) {
    try {
        const { data: assignments } = await supabase
            .from("internal_role_assignments")
            .select("user_id")
            .in("role_code", BREAK_GLASS_NOTIFY_ROLES)
            .is("revoked_at", null);
        const notifyUserIds = Array.from(new Set(((assignments ?? []) as UnknownRecord[]).map((row) => cleanText(row.user_id))));
        if (!notifyUserIds.length) return;

        const { data: profiles } = await supabase.from("user_profiles").select("id, email").in("id", notifyUserIds);
        const recipients = ((profiles ?? []) as UnknownRecord[]).map((row) => cleanText(row.email)).filter(Boolean);
        if (!recipients.length) return;

        if (!hasEmailCredentials()) return;

        await sendSimpliaEmail({
            role: "default",
            to: recipients,
            subject: `Acceso de emergencia activado: ${params.requesterEmail}`,
            html: renderSimpliaEmail({
                templateId: "SEC-BREAK-GLASS-GRANTED",
                audience: "internal",
                preheader: `${params.requesterEmail} activó acceso de emergencia a "${params.capability}"`,
                eyebrow: "SEGURIDAD — ACCESO DE EMERGENCIA",
                senderRole: "default",
                brandMode: "security",
                title: "Se activó un acceso de emergencia (break-glass)",
                paragraphsHtml: [
                    `<strong>${params.requesterEmail}</strong> se autoconcedió la capacidad <strong>${params.capability}</strong> hasta las ${new Date(params.expiresAt).toISOString()}.`,
                    `Motivo declarado: "${params.reason}".`,
                    "Este acceso vence automáticamente y queda pendiente de revisión en Seguridad → Acceso de emergencia.",
                ],
                footnote: "Aviso automático de SimpliaLeads — RBAC interno.",
            }),
        });
    } catch (error) {
        console.error("notifyBreakGlassGranted: no se pudo enviar el aviso", error instanceof Error ? error.message : String(error));
    }
}

async function requestBreakGlassAccess(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const capability = cleanText(body.capability);
    const reason = cleanText(body.reason, 2000);
    const stepUpChallengeId = cleanText(body.stepUpChallengeId);
    const requestedMinutes = Math.min(BREAK_GLASS_MAX_MINUTES, Math.max(1, Number(body.durationMinutes) || BREAK_GLASS_MAX_MINUTES));
    if (!isInternalCapability(capability) || !BREAK_GLASS_ELIGIBLE_CAPABILITIES.includes(capability)) {
        throw new Error("Esa capacidad no se puede conceder por acceso de emergencia.");
    }
    if (reason.trim().length < 10) throw new Error("Describe el motivo de la emergencia (mínimo 10 caracteres) — queda auditado y se notifica de inmediato.");
    if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
    await requireVerifiedStepUp(supabase, ctx.userId, stepUpChallengeId, {
        actionType: "request_break_glass_access",
        resourceType: "internal_staff",
        resourceId: ctx.userId,
        payload: { capability },
    });

    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + requestedMinutes * 60 * 1000);
    const { data, error } = await supabase
        .from("break_glass_grants")
        .insert({
            user_id: ctx.userId,
            capability,
            reason,
            started_at: startedAt.toISOString(),
            expires_at: expiresAt.toISOString(),
        })
        .select("id, expires_at")
        .single();
    if (error) throw new Error(error.message);
    const grant = data as UnknownRecord;

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "break_glass.granted",
        resourceType: "break_glass_grant",
        resourceId: cleanText(grant.id),
        newValue: { capability, expiresAt: grant.expires_at },
        reason,
        riskLevel: "N3",
        ip,
    });

    await notifyBreakGlassGranted(supabase, { requesterEmail: ctx.email, capability, reason, expiresAt: cleanText(grant.expires_at) });

    return { grantId: cleanText(grant.id), capability, expiresAt: cleanText(grant.expires_at) };
}

async function listMyBreakGlassGrants(supabase: SupabaseClient, ctx: InternalAuthContext) {
    const { data, error } = await supabase
        .from("break_glass_grants")
        .select("id, capability, reason, started_at, expires_at, revoked_at, reviewed_at")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(50);
    if (error) throw new Error(error.message);
    return { grants: data ?? [] };
}

async function listAllBreakGlassGrants(supabase: SupabaseClient) {
    const { data, error } = await supabase
        .from("break_glass_grants")
        .select("id, user_id, capability, reason, started_at, expires_at, revoked_at, revoked_by, reviewed_at, reviewed_by, review_notes, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
    if (error) throw new Error(error.message);
    const grants = (data ?? []) as UnknownRecord[];

    // user_id referencia auth.users, no user_profiles — PostgREST no puede
    // embeber esa relación (mismo motivo por el que listInternalStaff arma
    // el mapa a mano en vez de un join).
    const userIds = Array.from(new Set(grants.map((row) => cleanText(row.user_id)).filter(Boolean)));
    const { data: profiles } = userIds.length
        ? await supabase.from("user_profiles").select("id, email, display_name").in("id", userIds)
        : { data: [] as UnknownRecord[] };
    const profileByUserId = new Map(((profiles ?? []) as UnknownRecord[]).map((row) => [cleanText(row.id), row]));

    return {
        grants: grants.map((row) => ({
            ...row,
            userEmail: cleanText((profileByUserId.get(cleanText(row.user_id)) as UnknownRecord | undefined)?.email),
            userDisplayName: nullableText((profileByUserId.get(cleanText(row.user_id)) as UnknownRecord | undefined)?.display_name),
        })),
    };
}

async function revokeBreakGlassGrant(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const grantId = cleanText(body.grantId);
    const revokeReason = cleanText(body.revokeReason, 2000);
    if (!grantId) throw new Error("Falta la concesión.");
    const { error, count } = await supabase
        .from("break_glass_grants")
        .update({ revoked_at: new Date().toISOString(), revoked_by: ctx.userId, revoke_reason: revokeReason || null }, { count: "exact" })
        .eq("id", grantId)
        .is("revoked_at", null);
    if (error) throw new Error(error.message);
    if (!count) throw new Error("Esa concesión ya no está activa.");
    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "break_glass.revoked",
        resourceType: "break_glass_grant",
        resourceId: grantId,
        reason: revokeReason,
        riskLevel: "N2",
        ip,
    });
    return { grantId };
}

async function reviewBreakGlassGrant(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord) {
    const grantId = cleanText(body.grantId);
    const reviewNotes = cleanText(body.reviewNotes, 4000);
    if (!grantId) throw new Error("Falta la concesión.");
    if (reviewNotes.length < 4) throw new Error("Describe brevemente la revisión (mínimo 4 caracteres).");
    const { error, count } = await supabase
        .from("break_glass_grants")
        .update({ reviewed_at: new Date().toISOString(), reviewed_by: ctx.userId, review_notes: reviewNotes }, { count: "exact" })
        .eq("id", grantId)
        .is("reviewed_at", null);
    if (error) throw new Error(error.message);
    if (!count) throw new Error("Esa concesión ya fue revisada.");
    return { grantId };
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Faltan variables de entorno de Supabase.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const body = (await req.json().catch(() => ({}))) as UnknownRecord;
        const action = cleanText(body.action);

        const ctx = await getInternalAuthContext(supabase, req.headers.get("Authorization"));
        if (!ctx) return jsonResponse({ ok: false, error: "Sesión no válida." }, { status: 401 });
        const ip = resolveRequestIp(req);

        if (action === "get_role_catalog") {
            const roleCatalog = INTERNAL_ROLE_CODES.map((code) => ({
                code,
                label: internalRoleLabel(code),
                description: internalRoleDescription(code),
            }));
            return jsonResponse({ ok: true, roleCatalog, myRoleCodes: ctx.roleCodes });
        }

        if (action === "list_internal_staff") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, ...(await listInternalStaff(supabase)) });
        }

        if (action === "create_internal_staff") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, ...(await createInternalStaff(supabase, ctx, body, ip)) });
        }

        if (action === "deactivate_internal_staff") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, ...(await deactivateInternalStaff(supabase, ctx, body, ip)) });
        }

        if (action === "assign_internal_role") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, pending: true, ...(await requestAssignInternalRole(supabase, ctx, body, ip)) });
        }

        if (action === "revoke_internal_role") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, pending: true, ...(await requestRevokeInternalRole(supabase, ctx, body, ip)) });
        }

        if (action === "list_approval_requests") {
            const canSeeAll = hasInternalCapability(ctx.roleCodes, "approve_critical_action");
            return jsonResponse({
                ok: true,
                requests: await listApprovalRequests(supabase, {
                    status: nullableText(body.status) ?? undefined,
                    onlyMine: canSeeAll ? undefined : ctx.userId,
                }),
                // Solo relevante si el llamador podría aprobar: le dice al
                // frontend si HOY puede decidir su propia solicitud porque
                // es, de momento, el único aprobador posible en el sistema
                // (ver isSoleActiveApprover). Se recalcula en cada llamada,
                // nunca se cachea — deja de ser cierto en cuanto exista un
                // segundo aprobador.
                soleApproverBootstrap: canSeeAll && (await isSoleActiveApprover(supabase, ctx.userId)),
            });
        }

        if (action === "decide_approval_request") {
            requireCapability(ctx, "approve_critical_action");
            const approvalRequestId = cleanText(body.approvalRequestId);
            const decision = cleanText(body.decision);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!approvalRequestId) throw new Error("Falta la solicitud de aprobación.");
            if (decision !== "approved" && decision !== "rejected") throw new Error("Decisión inválida.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
            await requireVerifiedStepUp(supabase, ctx.userId, stepUpChallengeId, {
                actionType: "decide_approval_request",
                resourceType: "approval_request",
                resourceId: approvalRequestId,
                payload: { decision },
            });

            const result = await decideApprovalRequest(supabase, ctx.userId, { approvalRequestId, decision });
            // Autoaprobación de arranque (único aprobador posible): se
            // registra con un nombre de acción distinto y riesgo N3 para que
            // nunca se confunda con una decisión normal de cuatro ojos en
            // ninguna auditoría futura — ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §12.
            const isBootstrap = Boolean((result as UnknownRecord).selfApprovedBootstrap);
            await logAuditEvent(supabase, {
                actorUserId: ctx.userId,
                action: isBootstrap ? `approval_request.self_approved_bootstrap_${decision}` : `approval_request.${decision}`,
                resourceType: "approval_request",
                resourceId: approvalRequestId,
                newValue: result,
                riskLevel: isBootstrap ? "N3" : "N2",
                approvalRequestId,
                ip,
            });
            return jsonResponse({ ok: true, ...result });
        }

        if (action === "list_audit_events") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await listAuditEvents(supabase, body)) });
        }

        if (action === "list_organization_action_log") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await listOrganizationActionLog(supabase, body)) });
        }

        if (action === "list_cron_heartbeats") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await listCronHeartbeats(supabase)) });
        }

        // "Entrar como administrador" (view-as): candado ligero — step-up +
        // auditoría, SIN maker/checker. Gatearlo con aprobación asíncrona
        // (hasta 24h) rompería un flujo que se usa muchas veces al día para
        // soporte/onboarding; ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md §15.
        // El frontend llama esto justo antes de armar el contexto de view-as
        // (AdminOrgDashboardView.tsx) — si esta llamada falla, nunca se arma.
        if (action === "log_view_as_access") {
            if (!ctx.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
            const targetOrganizationId = cleanText(body.organizationId);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!targetOrganizationId) throw new Error("Falta la organización.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
            // La pantalla puede pedir que el reto se confirme aquí mismo (2026-12-27): una petición en vez de dos al
            // entrar. Son las mismas comprobaciones de `confirm_step_up_challenge` (aal2 con un MFA reciente en ESTE
            // JWT, reto propio, vigente y sin usar); después se exige y se consume igual que siempre.
            if (body.confirmStepUp === true) {
                await confirmStepUpChallenge(supabase, ctx, { challengeId: stepUpChallengeId });
            }
            await requireVerifiedStepUp(supabase, ctx.userId, stepUpChallengeId, {
                actionType: "view_as_organization",
                resourceType: "organization",
                resourceId: targetOrganizationId,
                payload: {},
            });
            await logAuditEvent(supabase, {
                actorUserId: ctx.userId,
                action: "organization.viewed_as_admin",
                resourceType: "organization",
                resourceId: targetOrganizationId,
                organizationId: targetOrganizationId,
                riskLevel: "N1",
                ip,
            });
            return jsonResponse({ ok: true });
        }

        // Break-glass (Fase F, doc §18) — cualquier platform_admin puede
        // pedirse a sí mismo acceso de emergencia (esa es la naturaleza de
        // autoservicio del mecanismo); solo view_audit_log puede listar
        // TODAS las concesiones y revisarlas, y solo manage_internal_staff
        // puede revocar una anticipadamente.
        if (action === "request_break_glass_access") {
            if (!ctx.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
            return jsonResponse({ ok: true, ...(await requestBreakGlassAccess(supabase, ctx, body, ip)) });
        }

        if (action === "list_my_break_glass_grants") {
            if (!ctx.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
            return jsonResponse({ ok: true, ...(await listMyBreakGlassGrants(supabase, ctx)) });
        }

        if (action === "list_break_glass_grants") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await listAllBreakGlassGrants(supabase)) });
        }

        if (action === "revoke_break_glass_grant") {
            requireCapability(ctx, "manage_internal_staff");
            return jsonResponse({ ok: true, ...(await revokeBreakGlassGrant(supabase, ctx, body, ip)) });
        }

        if (action === "review_break_glass_grant") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await reviewBreakGlassGrant(supabase, ctx, body)) });
        }

        if (action === "create_step_up_challenge") {
            if (!ctx.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
            return jsonResponse({ ok: true, ...(await createStepUpChallenge(supabase, ctx, body)) });
        }

        if (action === "confirm_step_up_challenge") {
            if (!ctx.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
            return jsonResponse({ ok: true, ...(await confirmStepUpChallenge(supabase, ctx, body)) });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Error inesperado.";
        return jsonResponse({ ok: false, error: message }, { status: 400 });
    }
});
