// RBAC interno del portal /admin: gestión de personal de Simplia, roles
// finos y auditoría. Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md (Fase A).
//
// `public.user_profiles.role === 'platform_admin'` sigue siendo el gate
// grueso ("es staff de Simplia"); esta función administra los roles FINOS
// (public.internal_role_assignments) que se asignan por encima de ese gate.
//
// Asignar/revocar un rol interno queda restringido a platform_owner AQUÍ,
// más estricto que el documento (que también permite a security_admin
// "gestionar roles y permisos"): el catálogo de acciones críticas (§11) exige
// doble aprobación de platform_owner para "asignar rol administrativo", y ese
// motor de aprobaciones no existe todavía (llega en la Fase C). Hasta
// entonces, restringir la asignación a platform_owner evita que
// security_admin pueda otorgar roles unilateralmente sin ningún control de
// cuatro ojos — se amplía a la regla completa del documento en cuanto el
// motor de aprobaciones exista.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { asInsert, type PublicInsert } from "../_shared/db-typing.ts";
import { logAuditEvent, resolveRequestIp } from "../_shared/audit-log.ts";
import {
    hasInternalCapability,
    internalRoleDescription,
    internalRoleLabel,
    INTERNAL_ROLE_CODES,
    type InternalCapability,
    type InternalRoleCode,
} from "../_shared/internal-permissions.ts";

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
        return { userId: userData.user.id, email: userData.user.email ?? "", isPlatformAdmin: false, roleCodes: [] };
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

    return { userId: userData.user.id, email: userData.user.email ?? "", isPlatformAdmin: true, roleCodes };
};

const requireCapability = (ctx: InternalAuthContext | null, capability: InternalCapability): InternalAuthContext => {
    if (!ctx?.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
    if (!hasInternalCapability(ctx.roleCodes, capability)) {
        throw new Error("Tu rol interno no tiene permiso para esta acción.");
    }
    return ctx;
};

const requirePlatformOwner = (ctx: InternalAuthContext | null): InternalAuthContext => {
    if (!ctx?.isPlatformAdmin || !ctx.roleCodes.includes("platform_owner")) {
        throw new Error("Solo el propietario de plataforma puede realizar esta acción.");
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

    const { data: created, error: createError } = await supabase.auth.admin.createUser({
        email,
        email_confirm: true,
        app_metadata: { platform_admin: true },
        user_metadata: displayName ? { full_name: displayName } : {},
        password: crypto.randomUUID(),
    });
    if (createError) throw new Error(createError.message);
    const newUserId = created.user?.id;
    if (!newUserId) throw new Error("No se pudo crear el usuario interno.");

    const appBaseUrl = cleanText(Deno.env.get("APP_BASE_URL")).replace(/\/$/, "");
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

async function assignInternalRole(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const targetUserId = cleanText(body.userId);
    const roleCode = cleanText(body.roleCode);
    if (!targetUserId) throw new Error("Falta el usuario.");
    if (!isInternalRoleCode(roleCode)) throw new Error("Rol interno inválido.");

    const { data: targetProfile, error: targetError } = await supabase
        .from("user_profiles")
        .select("role")
        .eq("id", targetUserId)
        .maybeSingle();
    if (targetError) throw new Error(targetError.message);
    if (cleanText((targetProfile as UnknownRecord | null)?.role) !== "platform_admin") {
        throw new Error("El usuario destino no es staff interno de Simplia (platform_admin).");
    }

    const { error: insertError } = await supabase
        .from("internal_role_assignments")
        .insert(asInsert<PublicInsert<"internal_role_assignments">>({ user_id: targetUserId, role_code: roleCode, assigned_by: ctx.userId }));
    if (insertError) {
        if (insertError.code === "23505") throw new Error("Ese usuario ya tiene ese rol activo.");
        throw new Error(insertError.message);
    }

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_role.assigned",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        newValue: { roleCode },
        riskLevel: "N2",
        ip,
    });

    return { userId: targetUserId, roleCode };
}

async function revokeInternalRole(supabase: SupabaseClient, ctx: InternalAuthContext, body: UnknownRecord, ip: string | null) {
    const targetUserId = cleanText(body.userId);
    const roleCode = cleanText(body.roleCode);
    if (!targetUserId) throw new Error("Falta el usuario.");
    if (!isInternalRoleCode(roleCode)) throw new Error("Rol interno inválido.");
    if (targetUserId === ctx.userId && roleCode === "platform_owner") {
        throw new Error("No puedes revocarte a ti mismo el rol de propietario de plataforma.");
    }

    const { error: updateError, count } = await supabase
        .from("internal_role_assignments")
        .update({ revoked_at: new Date().toISOString(), revoked_by: ctx.userId }, { count: "exact" })
        .eq("user_id", targetUserId)
        .eq("role_code", roleCode)
        .is("revoked_at", null);
    if (updateError) throw new Error(updateError.message);
    if (!count) throw new Error("Ese usuario no tiene ese rol activo.");

    await logAuditEvent(supabase, {
        actorUserId: ctx.userId,
        action: "internal_role.revoked",
        resourceType: "internal_staff",
        resourceId: targetUserId,
        previousValue: { roleCode },
        riskLevel: "N2",
        ip,
    });

    return { userId: targetUserId, roleCode };
}

async function listAuditEvents(supabase: SupabaseClient, body: UnknownRecord) {
    const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
    const offset = Math.max(0, Number(body.offset) || 0);
    const actorUserId = nullableText(body.actorUserId);
    const action = nullableText(body.action);
    const riskLevel = nullableText(body.riskLevel);

    let query = supabase
        .from("audit_events")
        .select("id, actor_user_id, action, resource_type, resource_id, organization_id, reason, risk_level, result, created_at", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);
    if (actorUserId) query = query.eq("actor_user_id", actorUserId);
    if (action) query = query.eq("action", action);
    if (riskLevel) query = query.eq("risk_level", riskLevel);

    const { data, error, count } = await query;
    if (error) throw new Error(error.message);

    return { events: data ?? [], total: count ?? 0, limit, offset };
}

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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
            requirePlatformOwner(ctx);
            return jsonResponse({ ok: true, ...(await assignInternalRole(supabase, ctx, body, ip)) });
        }

        if (action === "revoke_internal_role") {
            requirePlatformOwner(ctx);
            return jsonResponse({ ok: true, ...(await revokeInternalRole(supabase, ctx, body, ip)) });
        }

        if (action === "list_audit_events") {
            requireCapability(ctx, "view_audit_log");
            return jsonResponse({ ok: true, ...(await listAuditEvents(supabase, body)) });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Error inesperado.";
        return jsonResponse({ ok: false, error: message }, { status: 400 });
    }
});
