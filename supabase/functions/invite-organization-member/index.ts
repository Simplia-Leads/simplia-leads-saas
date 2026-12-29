/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { deriveAssignableProducts } from "../_shared/assignable-products.ts";
import { auditedAction } from "../_shared/organization-action-log.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { readAllPages } from "../_shared/read-all-pages.ts";
import { BLOCKED_IN_STAGING_ID_PREFIX } from "../_shared/staging-email-guard.ts";
import { isRetainedForTeam, trustStagingTeamEmail } from "../_shared/staging-team-recipients.ts";
import { maskEmailAddress, normalizeEmailAddress } from "../_shared/email-address.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import {
    emailChangeConfirmLink,
    emailChangeExpiresAt,
    isEmailChangeExpired,
    newEmailChangeToken,
    renderEmailChangeRequestEmail,
} from "../_shared/member-email-change.ts";

const WEEK_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
type WeekDay = (typeof WEEK_DAYS)[number];
// Mismos cuatro valores que el CHECK de `organization_member_lead_settings.weight`.
const ADVISOR_WEIGHTS = [0.5, 1, 2, 3];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** `time` llega de Postgres como «09:00:00»; la pantalla trabaja con «09:00». */
const hhmm = (value: unknown): string => cleanText(value).slice(0, 5);

/** Fila de `organization_member_lead_settings` → lo que ve la pantalla de Equipo. Sin fila = valores por defecto. */
const toLeadSettings = (row: UnknownRecord | null | undefined) => ({
    weight: row ? Number(row.weight) : 1,
    available: row ? row.available !== false : true,
    availabilityChangedAt: row?.availability_changed_at ?? null,
    schedule: row?.has_schedule
        ? Object.fromEntries(WEEK_DAYS.map((day) => [day, {
            enabled: row[`${day}_enabled`] === true,
            start: hhmm(row[`${day}_start`]),
            end: hhmm(row[`${day}_end`]),
        }]))
        : null,
});

const serve = Deno.serve;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const ADMIN_ROLES = ["company_owner", "company_admin"];
// `as const` + InvitableRole: el guard de más abajo pasa a estrechar el tipo,
// así el rol que llega a la base ya no es un string cualquiera.
const INVITABLE_ROLES = ["company_admin", "project_admin", "marketing", "operator", "viewer"] as const;
type InvitableRole = (typeof INVITABLE_ROLES)[number];
const isInvitableRole = (value: string): value is InvitableRole =>
    (INVITABLE_ROLES as readonly string[]).includes(value);

const cleanText = (value: unknown) => String(value ?? "").trim();

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface AuthProfile {
    userId: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo para poder
// listar/invitar equipo de ese negocio.
const getAuthProfile = async (
    supabase: SupabaseClient,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
): Promise<AuthProfile | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("role, current_organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
    if (profileError) return null;

    const profileRole = cleanText((profile as UnknownRecord | null)?.role) || null;
    const isPlatformAdmin = profileRole === "platform_admin";
    const organizationId = (isPlatformAdmin && adminViewOrganizationId)
        ? adminViewOrganizationId
        : cleanText((profile as UnknownRecord | null)?.current_organization_id) || null;

    let membershipRole: string | null = null;
    if (organizationId && !(isPlatformAdmin && adminViewOrganizationId)) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role")
            .eq("organization_id", organizationId)
            .eq("user_id", userData.user.id)
            .maybeSingle();
        membershipRole = cleanText((membership as UnknownRecord | null)?.role) || null;
    }

    return {
        userId: userData.user.id,
        organizationId,
        role: membershipRole || profileRole,
        isPlatformAdmin,
    };
};

const requireOrgAdmin = (profile: AuthProfile | null): profile is AuthProfile & { organizationId: string } => {
    if (!profile || !profile.organizationId) return false;
    if (profile.isPlatformAdmin) return true;
    return ADMIN_ROLES.includes(profile.role || "");
};

// Grupos del equipo (2026-12-08): misma regla que src/domain/team/memberGroups.ts.
const GROUP_NAME_MAX_LENGTH = 80;

const groupNameProblem = (name: string): string | null => {
    if (!name) return "Escribe el nombre del grupo.";
    if (name.length > GROUP_NAME_MAX_LENGTH) return `El nombre no puede pasar de ${GROUP_NAME_MAX_LENGTH} caracteres.`;
    return null;
};

const isUniqueViolation = (error: { code?: string } | null | undefined) => error?.code === "23505";

type GroupCheck = { ok: true; name: string } | { ok: false; status: number; error: string };

/**
 * El grupo es del negocio y está libre: sin persona activa y sin invitación pendiente (hoy cabe una sola persona por
 * grupo). `exceptUserId` es quien ya está en él (al reactivarlo o reemplazarlo); `exceptEmail`, a quien se vuelve a
 * invitar al mismo grupo.
 */
const checkGroupIsFree = async (
    supabase: SupabaseClient,
    organizationId: string,
    groupId: string,
    options: { exceptUserId?: string; exceptEmail?: string } = {},
): Promise<GroupCheck> => {
    const { data: group, error } = await supabase
        .from("organization_member_groups")
        .select("id, name")
        .eq("organization_id", organizationId)
        .eq("id", groupId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!group) return { ok: false, status: 404, error: "Ese grupo no existe en tu negocio." };
    const name = String((group as UnknownRecord).name);

    const { data: occupants, error: occupantsError } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("group_id", groupId)
        .eq("status", "active");
    if (occupantsError) throw new Error(occupantsError.message);
    if (((occupants as UnknownRecord[] | null) || []).some((row) => String(row.user_id) !== options.exceptUserId)) {
        return {
            ok: false,
            status: 409,
            error: `El grupo «${name}» ya tiene a una persona. Para cambiarla usa «Actualizar contacto», o elige otro grupo.`,
        };
    }

    const { data: pending, error: pendingError } = await supabase
        .from("organization_invitations")
        .select("email")
        .eq("organization_id", organizationId)
        .eq("group_id", groupId)
        .eq("status", "pending");
    if (pendingError) throw new Error(pendingError.message);
    const waiting = ((pending as UnknownRecord[] | null) || [])
        .map((row) => cleanText(row.email).toLowerCase())
        .find((email) => email !== (options.exceptEmail || ""));
    if (waiting) {
        return {
            ok: false,
            status: 409,
            error: `El grupo «${name}» ya espera a ${waiting}. Revoca esa invitación o elige otro grupo.`,
        };
    }
    return { ok: true, name };
};

/** Una cuenta de SimpliaLeads que ya existe con ese correo, y su membresía en este negocio (null si no tiene). */
interface ExistingAccount {
    userId: string;
    membershipStatus: string | null;
    /** Ya creó su contraseña o entró alguna vez: no necesita otro enlace (misma regla que «Reenviar invitación»). */
    hasSignedIn: boolean;
}

/**
 * `inviteUserByEmail` solo da de alta cuentas NUEVAS: a una que ya existe le reenvía el correo y nada más, porque
 * `handle_new_user()` no vuelve a correr. Así quedó atascada una persona de Metrovalores (2026-12-28): membresía
 * desactivada, invitación pendiente para siempre y, al entrar, «Pago inicial pendiente». Por eso, antes de invitar o
 * de actualizar un contacto, se mira si el correo ya tiene cuenta.
 */
const findExistingAccount = async (
    supabase: SupabaseClient,
    organizationId: string,
    email: string,
): Promise<ExistingAccount | null> => {
    const { data: profiles, error } = await supabase
        .from("user_profiles")
        .select("id")
        .eq("email", email)
        .limit(1);
    if (error) throw new Error(error.message);
    const userId = cleanText(((profiles as UnknownRecord[] | null) || [])[0]?.id);
    if (!userId) return null;

    const [{ data: member, error: memberError }, { data: authUser, error: authError }] = await Promise.all([
        supabase
            .from("organization_members")
            .select("status")
            .eq("organization_id", organizationId)
            .eq("user_id", userId)
            .maybeSingle(),
        supabase.auth.admin.getUserById(userId),
    ]);
    if (memberError) throw new Error(memberError.message);
    if (authError) throw new Error(authError.message);
    return {
        userId,
        membershipStatus: member ? cleanText((member as UnknownRecord).status) || null : null,
        hasSignedIn: Boolean(authUser?.user?.email_confirmed_at || authUser?.user?.last_sign_in_at),
    };
};

const ACCOUNT_IN_ANOTHER_BUSINESS =
    "Ese correo ya tiene una cuenta de SimpliaLeads que no es de tu negocio. Usa otro correo para esta persona.";

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!requireOrgAdmin(profile)) {
            return jsonResponse({ ok: false, error: "Solo el administrador del negocio puede invitar usuarios." }, { status: 403 });
        }

        const action = cleanText(body.action || "invite") || "invite";
        if (!profile.isPlatformAdmin) {
            const { data: subscription, error: subscriptionError } = await supabase
                .from("organization_subscriptions")
                .select("status")
                .eq("organization_id", profile.organizationId)
                .maybeSingle();
            if (subscriptionError) throw new Error(subscriptionError.message);
            if (!subscription || !["active", "past_due"].includes(cleanText((subscription as UnknownRecord).status))) {
                return jsonResponse({
                    ok: false,
                    error: "La gestión de Equipo se habilita después de activar un plan pagado.",
                }, { status: 403 });
            }
        }

        if (action === "list") {
            const { data: members, error: membersError } = await supabase
                .from("organization_members")
                .select("user_id, role, status, created_at, group_id")
                .eq("organization_id", profile.organizationId);
            if (membersError) throw new Error(membersError.message);

            const { data: rawInvitations, error: invitationsError } = await supabase
                .from("organization_invitations")
                .select("id, email, role, status, created_at, group_id")
                .eq("organization_id", profile.organizationId)
                .eq("status", "pending");
            if (invitationsError) throw new Error(invitationsError.message);

            const { data: groupRows, error: groupsError } = await supabase
                .from("organization_member_groups")
                .select("id, name, created_at")
                .eq("organization_id", profile.organizationId)
                .order("created_at", { ascending: true });
            if (groupsError) throw new Error(groupsError.message);
            const groupNameById = new Map(((groupRows as UnknownRecord[] | null) || []).map((group) => [String(group.id), String(group.name)]));

            const userIds = (members as UnknownRecord[] | null)?.map((m) => m.user_id) || [];
            const { data: memberProfiles } = userIds.length
                ? await supabase.from("user_profiles").select("id, email, display_name").in("id", userIds)
                : { data: [] as UnknownRecord[] };

            const profilesById = new Map((memberProfiles as UnknownRecord[] | null || []).map((p) => [p.id, p]));

            // Productos que cubre cada asesor y cuántos leads tiene abiertos.
            // La carga abierta se devuelve aquí porque el diálogo de eliminar la
            // necesita para decir cuántos leads va a mover, y pedirla aparte
            // sería una llamada más para el mismo render.
            const { data: memberProducts } = await supabase
                .from("organization_member_products")
                .select("user_id, product_value")
                .eq("organization_id", profile.organizationId);

            // Todas, por páginas (`conversation_id` es único por negocio): sin paginar, el conteo se cortaba en 1000.
            const openAssignments = await readAllPages((from, to) => supabase.from("lead_assignments").select("assigned_user_id")
                .eq("organization_id", profile.organizationId).eq("status", "open")
                .order("conversation_id", { ascending: true }).range(from, to)).catch(() => null);

            // Cómo recibe leads cada asesor: peso, disponibilidad y turno (migración 20261130110000).
            const { data: leadSettingsRows } = await supabase
                .from("organization_member_lead_settings")
                .select("*")
                .eq("organization_id", profile.organizationId);
            const leadSettingsByUser = new Map(
                ((leadSettingsRows as UnknownRecord[] | null) || []).map((row) => [String(row.user_id), row]),
            );

            const productsByUser = new Map<string, string[]>();
            for (const row of (memberProducts as UnknownRecord[] | null) || []) {
                const userId = String(row.user_id);
                const list = productsByUser.get(userId) || [];
                list.push(String(row.product_value));
                productsByUser.set(userId, list);
            }

            const openLeadsByUser = new Map<string, number>();
            for (const row of (openAssignments as UnknownRecord[] | null) || []) {
                const userId = cleanText(row.assigned_user_id);
                if (!userId) continue;
                openLeadsByUser.set(userId, (openLeadsByUser.get(userId) || 0) + 1);
            }

            // Quién entró alguna vez (2026-12-23). `handle_new_user` da de alta la membresía al invitar, así que un
            // invitado figura como activo aunque nunca haya abierto el correo: solo `auth.users` lo sabe. Se pregunta
            // solo por los activos (un equipo es pequeño) y un fallo deja el dato en null, sin tumbar la lista.
            const accessConfirmedByUser = new Map<string, boolean | null>();
            await Promise.all(((members as UnknownRecord[] | null) || [])
                .filter((m) => cleanText(m.status) === "active")
                .map(async (m) => {
                    const id = String(m.user_id);
                    const { data, error } = await supabase.auth.admin.getUserById(id);
                    accessConfirmedByUser.set(
                        id,
                        error || !data?.user ? null : Boolean(data.user.email_confirmed_at || data.user.last_sign_in_at),
                    );
                }));

            // Cambios de correo que esperan que la persona confirme desde el correo nuevo (2026-12-23). Solo el correo
            // enmascarado: la pantalla no necesita el completo.
            const { data: pendingChanges, error: pendingChangesError } = await supabase
                .from("organization_member_email_changes")
                .select("user_id, new_email, expires_at")
                .eq("organization_id", profile.organizationId)
                .eq("status", "pending");
            if (pendingChangesError) throw new Error(pendingChangesError.message);
            const pendingEmailChangeByUser = new Map((pendingChanges || []).map((change) => [String(change.user_id), {
                maskedEmail: maskEmailAddress(change.new_email),
                expiresAt: change.expires_at,
                expired: isEmailChangeExpired(change.expires_at),
            }]));

            const enrichedMembers = (members as UnknownRecord[] | null || []).map((m) => ({
                ...m,
                user_id: String(m.user_id),
                status: cleanText(m.status),
                accessConfirmed: accessConfirmedByUser.get(String(m.user_id)) ?? null,
                pendingEmailChange: pendingEmailChangeByUser.get(String(m.user_id)) ?? null,
                email: profilesById.get(m.user_id)?.email ?? null,
                displayName: profilesById.get(m.user_id)?.display_name ?? null,
                groupId: cleanText(m.group_id) || null,
                groupName: groupNameById.get(cleanText(m.group_id)) ?? null,
                products: (productsByUser.get(String(m.user_id)) || []).sort((a, b) => a.localeCompare(b, "es")),
                openLeads: openLeadsByUser.get(String(m.user_id)) || 0,
                leadSettings: toLeadSettings(leadSettingsByUser.get(String(m.user_id))),
            }));

            // Los productos asignables se derivan AQUÍ, con el mismo módulo que
            // usa el reparto, en vez de dejar que el frontend los recomponga.
            // Si los derivaran por separado podrían discrepar, y el admin
            // asignaría un producto que el reparto luego no reconoce.
            let assignableProducts: Array<{ value: string; category: string | null }> = [];
            // El huso en el que se leen los turnos: el de la agenda del negocio, el mismo que usa
            // `assign_lead_to_advisor`. No el de bre.service_hours (en Test 3 son distintos).
            let timezone = "America/Guayaquil";
            try {
                const bre = supabase.schema("bre");
                const { data: project } = await bre.from("projects")
                    .select("id").eq("organization_id", profile.organizationId)
                    .order("created_at", { ascending: true }).limit(1).maybeSingle();
                const projectId = cleanText((project as UnknownRecord | null)?.id);
                if (projectId) {
                    const { data: agenda } = await bre.from("agenda_configs")
                        .select("timezone").eq("project_id", projectId).maybeSingle();
                    timezone = cleanText((agenda as UnknownRecord | null)?.timezone) || timezone;
                    const [items, options] = await Promise.all([
                        bre.from("catalog_items").select("name, category, is_active").eq("project_id", projectId),
                        bre.from("qualifying_options").select("capture_value")
                            .eq("project_id", projectId).eq("capture_variable", "producto_interes"),
                    ]);
                    assignableProducts = deriveAssignableProducts({
                        catalogItems: ((items.data as UnknownRecord[] | null) || []).map((row) => ({
                            name: row.name as string,
                            category: row.category as string | null,
                            isActive: row.is_active as boolean,
                        })),
                        qualifyingCaptureValues: ((options.data as UnknownRecord[] | null) || [])
                            .map((row) => row.capture_value as string),
                    }).map((product) => ({ value: product.value, category: product.category }));
                }
            } catch (productsError) {
                // Un negocio sin proyecto BRE todavía es normal (aún no hizo la
                // configuración inicial). La lista vacía es la respuesta correcta.
                console.warn("No se pudieron derivar los productos asignables:", productsError);
            }

            // Una invitación de alguien que YA es miembro no es "pendiente": la
            // aceptó. Se filtra aquí además de arreglar el orden en `invite`,
            // porque las filas que quedaron mal de antes siguen en la tabla y no
            // hay por qué mostrarle a nadie una duplicidad histórica.
            const memberEmails = new Set(
                enrichedMembers
                    .map((member) => cleanText(member.email).toLowerCase())
                    .filter(Boolean),
            );
            const invitations = ((rawInvitations as UnknownRecord[] | null) || [])
                .filter((invitation) => !memberEmails.has(cleanText(invitation.email).toLowerCase()))
                .map((invitation) => ({
                    ...invitation,
                    email: cleanText(invitation.email),
                    groupId: cleanText(invitation.group_id) || null,
                    groupName: groupNameById.get(cleanText(invitation.group_id)) ?? null,
                }));

            // Cada grupo con quién lo ocupa hoy. Un grupo con historial (alguien estuvo, aunque ya no tenga acceso)
            // no se borra: se renombra, para que lo que hizo esa persona siga diciendo de qué grupo era.
            const groups = ((groupRows as UnknownRecord[] | null) || []).map((group) => {
                const groupId = String(group.id);
                const active = enrichedMembers.find((member) => member.groupId === groupId && member.status === "active");
                const pending = invitations.find((invitation) => invitation.groupId === groupId);
                return {
                    id: groupId,
                    name: String(group.name),
                    memberUserId: active ? String(active.user_id) : null,
                    memberName: active?.displayName ?? null,
                    memberEmail: active?.email ?? null,
                    pendingInvitationEmail: pending ? cleanText(pending.email) : null,
                    hasHistory: enrichedMembers.some((member) => member.groupId === groupId),
                };
            });

            return jsonResponse({
                ok: true,
                members: enrichedMembers,
                pendingInvitations: invitations,
                groups,
                assignableProducts,
                timezone,
                unassignedLeads: (openAssignments as UnknownRecord[] | null || [])
                    .filter((row) => !cleanText(row.assigned_user_id)).length,
            });
        }

        if (action === "invite") {
            const email = cleanText(body.email).toLowerCase();
            const role = cleanText(body.role) || "operator";
            const displayName = cleanText(body.displayName).slice(0, 120);

            if (!email || !email.includes("@")) {
                return jsonResponse({ ok: false, error: "Ingresa un correo válido." }, { status: 400 });
            }
            if (!isInvitableRole(role)) {
                return jsonResponse({ ok: false, error: `Rol inválido: ${role}` }, { status: 400 });
            }

            // Invitar exige grupo (2026-12-08): el administrador crea el grupo primero y la persona entra a él. Se
            // valida aquí y no solo en la pantalla, porque esta función acepta cualquier cliente con sesión.
            const groupId = cleanText(body.groupId);
            if (!groupId) {
                return jsonResponse({
                    ok: false,
                    error: "Elige el grupo de esta persona. Si no hay ninguno libre, crea uno primero.",
                }, { status: 400 });
            }
            // Una cuenta que ya existe: si ya está en el equipo o es de otro negocio, se rechaza antes de crear nada; si
            // tuvo acceso a este negocio, se le devuelve más abajo (`accept_member_invitation`).
            const existing = await findExistingAccount(supabase, profile.organizationId, email);
            if (existing?.membershipStatus === "active") {
                return jsonResponse({ ok: false, error: "Esa persona ya es parte de tu equipo." }, { status: 409 });
            }
            if (existing && !existing.membershipStatus) {
                return jsonResponse({ ok: false, error: ACCOUNT_IN_ANOTHER_BUSINESS }, { status: 409 });
            }

            const groupCheck = await checkGroupIsFree(supabase, profile.organizationId, groupId, {
                exceptEmail: email,
                exceptUserId: existing?.userId,
            });
            if (!groupCheck.ok) return jsonResponse({ ok: false, error: groupCheck.error }, { status: groupCheck.status });

            const { data: orgData } = await supabase
                .from("organizations")
                .select("name")
                .eq("id", profile.organizationId)
                .maybeSingle();
            const businessName = (orgData as UnknownRecord | null)?.name ?? "tu negocio";

            // ORDEN CRÍTICO: la fila de invitación se crea ANTES de invitar.
            //
            // `inviteUserByEmail` crea la fila de `auth.users` en el acto, y eso
            // dispara `handle_new_user`, que da de alta la membresía y ADEMÁS
            // marca la invitación como `accepted`. Si la fila no existe todavía,
            // ese UPDATE no encuentra nada y la invitación se queda `pending`
            // para siempre: la persona aparecía a la vez como miembro activo y
            // como invitación pendiente, duplicada en las dos tablas de la
            // pantalla de Equipo.
            const { error: recordError } = await supabase
                .from("organization_invitations")
                .upsert(
                    {
                        organization_id: profile.organizationId,
                        email,
                        role,
                        status: "pending",
                        invited_by: profile.userId,
                        // El nombre lo escribe quien invita, porque es el único que lo sabe. Sin esto
                        // ningún miembro tenía nombre (los 14 de producción lo tenían vacío) y las
                        // pastillas de asesor mostraban el correo entero en vez de «Lukas».
                        metadata: displayName ? { display_name: displayName } : {},
                        group_id: groupId,
                    },
                    { onConflict: "organization_id,email,status" },
                );
            if (isUniqueViolation(recordError)) {
                return jsonResponse({ ok: false, error: "Ese grupo ya espera a otra persona. Elige otro grupo." }, { status: 409 });
            }
            if (recordError) throw new Error(recordError.message);

            if (existing) {
                // Tuvo acceso a este negocio y se lo quitaron: se le devuelve con el grupo, el rol y el nombre de esta
                // invitación, en una sola transacción (la misma función que usa el inicio de sesión), y la invitación
                // queda aceptada. El registro de Actividad lo deja esa función («reinvite_member»).
                const { data: accepted, error: acceptError } = await supabase.rpc("accept_member_invitation", {
                    p_organization_id: profile.organizationId,
                    p_user_id: existing.userId,
                    p_actor_user_id: profile.userId,
                });
                if (acceptError) throw new Error(acceptError.message);
                if ((accepted as UnknownRecord | null)?.claimed !== true) {
                    await supabase
                        .from("organization_invitations")
                        .delete()
                        .eq("organization_id", profile.organizationId)
                        .eq("email", email)
                        .eq("status", "pending");
                    const reason = cleanText((accepted as UnknownRecord | null)?.reason);
                    return jsonResponse({
                        ok: false,
                        error: reason === "group_taken"
                            ? "Ese grupo ya tiene a una persona. Elige otro grupo."
                            : "No se pudo devolverle el acceso a esa persona. Intenta de nuevo.",
                    }, { status: 409 });
                }
                // Ya creó su contraseña: entra con la de siempre, sin otro correo.
                if (existing.hasSignedIn) return jsonResponse({ ok: true, reactivated: true, emailSent: false });
            }

            // En pruebas, el correo que el administrador escribió queda permitido antes de enviar: Auth manda la
            // invitación dentro de esta misma llamada (staging-team-recipients.ts). En producción no hace nada.
            const emailRetainedInStaging = await trustStagingTeamEmail({
                email: email,
                organizationId: profile.organizationId,
                addedBy: profile.userId,
                source: "invite",
            });

            // Una cuenta nueva se crea aquí; a una que existe y nunca creó su contraseña, el enlace le vuelve a salir.
            const { data: invited, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
                data: {
                    invited_organization_id: profile.organizationId,
                    invited_role: role,
                    invited_by: profile.userId,
                    business_name: businessName,
                    // `handle_new_user()` ya lee `raw_user_meta_data->>'full_name'` al aceptar la
                    // invitación: esta clave que faltaba es TODA la razón de que nadie tuviera nombre.
                    ...(displayName ? { full_name: displayName } : {}),
                },
                redirectTo: cleanText(body.redirectTo) || undefined,
            });
            if (inviteError && existing) {
                // Ya tiene su acceso: solo faltó el correo, que se puede reenviar desde Equipo.
                return jsonResponse({ ok: true, reactivated: true, emailSent: false, emailError: inviteError.message });
            }
            if (inviteError) {
                // El correo no salió: se retira la invitación recién creada para
                // no dejar una fila fantasma que nadie podrá aceptar nunca.
                await supabase
                    .from("organization_invitations")
                    .update({ status: "revoked" })
                    .eq("organization_id", profile.organizationId)
                    .eq("email", email)
                    .eq("status", "pending");
                throw new Error(inviteError.message);
            }

            // `inviteUserByEmail` ya creó la membresía (handle_new_user corre en el mismo INSERT de auth.users): se le
            // pone el grupo aquí, para no tocar handle_new_user, que es el alta de todo registro.
            const invitedUserId = cleanText(invited?.user?.id);
            if (invitedUserId && !existing) {
                const { error: groupError } = await supabase
                    .from("organization_members")
                    .update({ group_id: groupId })
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", invitedUserId);
                if (groupError) {
                    throw new Error(`Se envió la invitación, pero no se pudo asignar el grupo: ${groupError.message}`);
                }
            }

            // En pruebas, Auth da la invitación por enviada aunque la guarda retenga el correo: la pantalla lo avisa.
            return jsonResponse({
                ok: true,
                reactivated: Boolean(existing),
                emailSent: true,
                emailRetainedInStaging,
            });
        }

        if (action === "revoke_invitation") {
            const invitationId = cleanText(body.invitationId);
            if (!invitationId) return jsonResponse({ ok: false, error: "invitationId es obligatorio." }, { status: 400 });

            const { error } = await supabase
                .from("organization_invitations")
                .update({ status: "revoked" })
                .eq("id", invitationId)
                .eq("organization_id", profile.organizationId);
            if (error) throw new Error(error.message);

            return jsonResponse({ ok: true });
        }

        // Cambiar el rol de un miembro que ya existe. Hasta ahora no se podía:
        // solo se invitaba o se eliminaba, y la única escritura de rol ocurría en
        // `handle_new_user` la primera vez.
        //
        // Se escriben LAS DOS tablas a propósito. El frontend lee
        // `user_profiles.role` y las Edge Functions leen `organization_members.role`;
        // actualizar solo una deja al usuario con permisos distintos según por
        // dónde entre, que es un bug ya existente para el fundador y que no
        // conviene multiplicar.
        if (action === "update_member_role") {
            const userId = cleanText(body.userId);
            const role = cleanText(body.role);
            if (!userId || !role) {
                return jsonResponse({ ok: false, error: "userId y role son obligatorios." }, { status: 400 });
            }
            if (!isInvitableRole(role)) {
                return jsonResponse({ ok: false, error: `Rol inválido: ${role}` }, { status: 400 });
            }
            if (userId === profile.userId) {
                return jsonResponse(
                    { ok: false, error: "No puedes cambiar tu propio rol." },
                    { status: 400 },
                );
            }

            // El propietario no se degrada desde aquí: es la cuenta fundadora y
            // dejar al negocio sin propietario lo bloquearía fuera de facturación.
            const { data: current } = await supabase
                .from("organization_members")
                .select("role")
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId)
                .maybeSingle();
            if (cleanText((current as UnknownRecord | null)?.role) === "company_owner") {
                return jsonResponse(
                    { ok: false, error: "El propietario del negocio no puede cambiar de rol." },
                    { status: 400 },
                );
            }

            const { error: memberError } = await supabase
                .from("organization_members")
                .update({ role })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId);
            if (memberError) throw new Error(memberError.message);

            const { error: profileError } = await supabase
                .from("user_profiles")
                .update({ role })
                .eq("id", userId);
            if (profileError) throw new Error(profileError.message);

            return jsonResponse({ ok: true });
        }

        // Qué productos atiende un asesor. Reemplazo completo (borrar + insertar),
        // igual que el guardado del árbol de preguntas filtro: el payload es la
        // lista entera, así que no hay que razonar sobre diffs parciales.
        //
        // Auditado desde el 2026-11-30: con productos EXCLUSIVOS, quitarle uno a un asesor cambia a quién le
        // llegan esos leads, y el dueño tiene que poder ver quién lo cambió.
        if (action === "set_member_products") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });

            return await auditedAction({
                supabase,
                source: "invite-organization-member",
                action: "set_member_products",
                organizationId: profile.organizationId,
                actorUserId: profile.userId,
                actorRole: profile.role,
            }, async () => {
                // Misma comprobación que `set_member_display_name`, y el mismo agujero: esto corre como
                // `service_role`, así que sin ella se podían escribir productos para cualquier usuario.
                const { data: member, error: memberError } = await supabase
                    .from("organization_members").select("user_id")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
                if (memberError) throw new Error(memberError.message);
                if (!member) {
                    return { response: jsonResponse({ ok: false, error: "Esa persona no es parte de tu equipo." }, { status: 404 }) };
                }

                const products = Array.isArray(body.products) ? body.products : [];
                const normalized = [...new Set(
                    products.map((value: unknown) => cleanText(value)).filter(Boolean),
                )] as string[];
                if (normalized.some((value) => value.length > 200)) {
                    return { response: jsonResponse({ ok: false, error: "Un producto no puede pasar de 200 caracteres." }, { status: 400 }) };
                }

                const { data: previousRows } = await supabase
                    .from("organization_member_products").select("product_value")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId);
                const previous = ((previousRows as UnknownRecord[] | null) || []).map((row) => String(row.product_value)).sort();

                const { error: deleteError } = await supabase
                    .from("organization_member_products")
                    .delete()
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", userId);
                if (deleteError) throw new Error(deleteError.message);

                if (normalized.length) {
                    const { error: insertError } = await supabase
                        .from("organization_member_products")
                        .insert(normalized.map((product_value) => ({
                            organization_id: profile.organizationId,
                            user_id: userId,
                            product_value,
                            created_by: profile.userId,
                        })));
                    if (insertError) throw new Error(insertError.message);
                }

                return {
                    response: jsonResponse({ ok: true, products: normalized }),
                    resourceType: "member",
                    resourceId: userId,
                    previousValue: { products: previous },
                    newValue: { products: [...normalized].sort() },
                };
            });
        }

        // Cómo recibe leads un asesor (2026-11-30): peso, disponible/ausente y turno semanal. Lo lee
        // `assign_lead_to_advisor`. Solo el dueño o un administrador; el asesor solo puede marcarse
        // disponible/ausente él mismo, por la RPC `set_my_lead_availability`.
        if (action === "set_member_lead_settings") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });

            return await auditedAction({
                supabase,
                source: "invite-organization-member",
                action: "set_member_lead_settings",
                organizationId: profile.organizationId,
                actorUserId: profile.userId,
                actorRole: profile.role,
            }, async () => {
                const reject = (error: string, status = 400) => ({ response: jsonResponse({ ok: false, error }, { status }) });

                const { data: member, error: memberError } = await supabase
                    .from("organization_members").select("user_id")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
                if (memberError) throw new Error(memberError.message);
                if (!member) return reject("Esa persona no es parte de tu equipo.", 404);

                const weight = Number(body.weight);
                if (!ADVISOR_WEIGHTS.includes(weight)) return reject("El peso debe ser la mitad, normal, el doble o el triple.");
                if (typeof body.available !== "boolean") return reject("Falta indicar si está disponible.");

                // Sin horario = siempre en turno. Con horario: los siete días, horas válidas y al menos un día;
                // un asesor que no trabaja ningún día se marca como Ausente, no con un horario vacío.
                const rawSchedule = body.schedule;
                const dayColumns: Record<string, unknown> = {};
                if (rawSchedule !== null && rawSchedule !== undefined) {
                    if (typeof rawSchedule !== "object") return reject("Horario inválido.");
                    let enabledDays = 0;
                    for (const day of WEEK_DAYS as readonly WeekDay[]) {
                        const window = (rawSchedule as UnknownRecord)[day] as UnknownRecord | undefined;
                        const enabled = window?.enabled === true;
                        const start = cleanText(window?.start);
                        const end = cleanText(window?.end);
                        if (enabled) {
                            if (!HHMM.test(start) || !HHMM.test(end)) return reject(`Revisa las horas del ${day}.`);
                            if (start === end) return reject(`El turno del ${day} empieza y termina a la misma hora.`);
                            enabledDays += 1;
                        }
                        dayColumns[`${day}_enabled`] = enabled;
                        dayColumns[`${day}_start`] = HHMM.test(start) ? start : null;
                        dayColumns[`${day}_end`] = HHMM.test(end) ? end : null;
                    }
                    if (!enabledDays) return reject("Elige al menos un día de turno, o márcalo como No disponible.");
                }

                const { data: previousRow } = await supabase
                    .from("organization_member_lead_settings").select("*")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
                const previous = toLeadSettings(previousRow as UnknownRecord | null);
                const availabilityChanged = previous.available !== body.available;

                const { error: upsertError } = await supabase
                    .from("organization_member_lead_settings")
                    .upsert({
                        organization_id: profile.organizationId,
                        user_id: userId,
                        weight,
                        available: body.available,
                        has_schedule: Object.keys(dayColumns).length > 0,
                        ...dayColumns,
                        ...(availabilityChanged
                            ? { availability_changed_at: new Date().toISOString(), availability_changed_by: profile.userId }
                            : {}),
                        updated_by: profile.userId,
                    }, { onConflict: "organization_id,user_id" });
                if (upsertError) throw new Error(upsertError.message);

                const { data: savedRow } = await supabase
                    .from("organization_member_lead_settings").select("*")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
                const saved = toLeadSettings(savedRow as UnknownRecord | null);
                return {
                    response: jsonResponse({ ok: true, leadSettings: saved }),
                    resourceType: "member",
                    resourceId: userId,
                    previousValue: previous,
                    newValue: saved,
                };
            });
        }

        // Volver a activar a alguien que se desactivó.
        //
        // Sin esto, "Eliminar" es un callejón sin salida: la membresía queda en
        // `disabled` para siempre y NO se puede reinvitar, porque
        // `inviteUserByEmail` falla si el correo ya existe en auth.users. Un
        // clic por error dejaba a la persona fuera sin arreglo posible desde la
        // interfaz.
        // ── Grupos del equipo (2026-12-08) ──────────────────────────────────────────────────────────────────────
        // Cada persona pertenece a un grupo; hoy cabe una sola persona activa por grupo. Crear, renombrar y borrar
        // grupos es del dueño o un administrador, igual que invitar.
        const auditContext = (auditAction: string) => ({
            supabase,
            source: "invite-organization-member",
            action: auditAction,
            organizationId: profile.organizationId,
            actorUserId: profile.userId,
            actorRole: profile.role,
        });
        const rejectWith = (error: string, status = 400) => ({
            response: jsonResponse({ ok: false, error }, { status }),
            errorMessage: error,
        });

        // Reenviar la invitación a alguien que todavía no entra (2026-12-23).
        //
        // `handle_new_user` da de alta la membresía en el mismo instante en que se invita, así que un invitado que
        // nunca abrió el correo ya figura como miembro activo y no había cómo volver a mandárselo: en pruebas, la
        // guarda de correos lo retenía si su dirección no estaba permitida, y después de permitirla quedaba fuera.
        // Supabase reenvía la invitación a un usuario sin confirmar y la rechaza si ya confirmó; se comprueba antes
        // para dar un motivo claro. No pasa por `handle_new_user` otra vez (no hay INSERT): grupo y rol se conservan.
        if (action === "resend_invitation") {
            const targetUserId = cleanText(body.userId);
            return await auditedAction(auditContext("resend_member_invitation"), async () => {
                if (!targetUserId) return rejectWith("Falta el usuario.");
                const { data: member, error: memberError } = await supabase
                    .from("organization_members")
                    .select("role, status")
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", targetUserId)
                    .maybeSingle();
                if (memberError) throw new Error(memberError.message);
                if (!member) return rejectWith("Esa persona no es parte de tu equipo.", 404);
                if (cleanText((member as UnknownRecord).status) !== "active") {
                    return rejectWith("Esa persona no tiene acceso. Devuélvele el acceso antes de reenviar la invitación.", 409);
                }

                const { data: authUser, error: authError } = await supabase.auth.admin.getUserById(targetUserId);
                if (authError || !authUser?.user) throw new Error(authError?.message || "No se encontró la cuenta.");
                if (authUser.user.email_confirmed_at || authUser.user.last_sign_in_at) {
                    return rejectWith(
                        "Esta persona ya entró a la app: no necesita otra invitación. Si olvidó su contraseña, "
                        + "puede usar «¿Olvidaste tu contraseña?» al iniciar sesión.",
                        409,
                    );
                }
                const email = cleanText(authUser.user.email).toLowerCase();
                if (!email) return rejectWith("Esa cuenta no tiene correo.", 409);

                const [{ data: orgData }, { data: targetProfile }] = await Promise.all([
                    supabase.from("organizations").select("name").eq("id", profile.organizationId).maybeSingle(),
                    supabase.from("user_profiles").select("display_name").eq("id", targetUserId).maybeSingle(),
                ]);
                const displayName = cleanText((targetProfile as UnknownRecord | null)?.display_name);
                // En pruebas, el correo que el administrador escribió queda permitido antes de enviar: Auth manda la
                // invitación dentro de esta misma llamada (staging-team-recipients.ts). En producción no hace nada.
                const emailRetainedInStaging = await trustStagingTeamEmail({
                    email: email,
                    organizationId: profile.organizationId,
                    addedBy: profile.userId,
                    source: "resend_invitation",
                });
                const { error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
                    data: {
                        invited_organization_id: profile.organizationId,
                        invited_role: cleanText((member as UnknownRecord).role),
                        invited_by: profile.userId,
                        business_name: (orgData as UnknownRecord | null)?.name ?? "tu negocio",
                        ...(displayName ? { full_name: displayName } : {}),
                    },
                    redirectTo: cleanText(body.redirectTo) || undefined,
                });
                if (inviteError) throw new Error(inviteError.message);

                return {
                    response: jsonResponse({ ok: true, emailRetainedInStaging }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                };
            });
        }

        // ── Nombre, correo y contraseña de una persona del equipo (2026-12-23) ─────────────────────────────────────
        // Decisión del dueño (2026-12-22): el administrador edita el nombre y el correo de la MISMA persona (que otra
        // persona ocupe el grupo es «Actualizar contacto») y le manda el correo para cambiar la contraseña. El correo
        // no cambia hasta que la persona confirma desde el correo nuevo (`member-email-change-confirm`), salvo que nunca
        // haya entrado: entonces se corrige y se le reinvita al nuevo. Lo histórico conserva el nombre y el correo de su
        // momento (`user_identity_history`). Doc: docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter.
        type TeamTarget =
            | { ok: true; role: string; email: string; displayName: string; accessConfirmed: boolean }
            | { ok: false; outcome: ReturnType<typeof rejectWith> };
        const loadTeamTarget = async (targetUserId: string): Promise<TeamTarget> => {
            if (!targetUserId) return { ok: false, outcome: rejectWith("Falta el usuario.") };
            const { data: member, error: memberError } = await supabase
                .from("organization_members")
                .select("role, status")
                .eq("organization_id", profile.organizationId)
                .eq("user_id", targetUserId)
                .maybeSingle();
            if (memberError) throw new Error(memberError.message);
            if (!member) return { ok: false, outcome: rejectWith("Esa persona no es parte de tu equipo.", 404) };
            if (cleanText(member.status) !== "active") {
                return { ok: false, outcome: rejectWith("Esa persona no tiene acceso. Devuélvele el acceso antes de editarla.", 409) };
            }
            const { data: targetProfile } = await supabase
                .from("user_profiles")
                .select("role, display_name")
                .eq("id", targetUserId)
                .maybeSingle();
            // Nunca se edita una cuenta de Simplia desde un negocio.
            if (cleanText(targetProfile?.role) === "platform_admin") {
                return { ok: false, outcome: rejectWith("Las cuentas de Simplia no se editan desde aquí.", 403) };
            }
            const { data: authUser, error: authError } = await supabase.auth.admin.getUserById(targetUserId);
            if (authError || !authUser?.user) throw new Error(authError?.message || "No se encontró la cuenta.");
            return {
                ok: true,
                role: cleanText(member.role),
                email: cleanText(authUser.user.email).toLowerCase(),
                displayName: cleanText(targetProfile?.display_name),
                accessConfirmed: Boolean(authUser.user.email_confirmed_at || authUser.user.last_sign_in_at),
            };
        };
        const organizationName = async (): Promise<string> => {
            const { data } = await supabase.from("organizations").select("name").eq("id", profile.organizationId).maybeSingle();
            return cleanText((data as UnknownRecord | null)?.name) || "tu negocio";
        };
        /** Manda el enlace al correo nuevo. Devuelve si en pruebas quedó retenido (no saldrá). */
        const sendEmailChangeLink = async (newEmail: string, token: string): Promise<boolean> => {
            // En pruebas, el correo nuevo que escribió el administrador queda permitido (staging-team-recipients.ts).
            await trustStagingTeamEmail({
                email: newEmail,
                organizationId: profile.organizationId,
                addedBy: profile.userId,
                source: "email_change",
            });
            const message = renderEmailChangeRequestEmail({
                businessName: await organizationName(),
                link: emailChangeConfirmLink(resolveAppBaseUrl(), token),
            });
            const sent = await sendSimpliaEmail({
                role: "account",
                to: [newEmail],
                subject: message.subject,
                html: message.html,
                text: message.text,
            });
            return sent.id.startsWith(BLOCKED_IN_STAGING_ID_PREFIX);
        };
        const cancelPendingEmailChanges = async (targetUserId: string) => {
            const { data, error } = await supabase
                .from("organization_member_email_changes")
                .update({ status: "cancelled", resolved_at: new Date().toISOString() })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", targetUserId)
                .eq("status", "pending")
                .select("id");
            if (error) throw new Error(error.message);
            return (data || []).length;
        };

        // Poner o corregir el nombre de alguien del equipo.
        //
        // Pasa por aquí porque `user_profiles` tiene RLS de «solo yo»: nadie escribe el nombre de otra persona desde el
        // navegador. Va por `set_member_display_name_as` para que la historia diga quién lo cambió.
        if (action === "set_member_display_name") {
            const targetUserId = cleanText(body.userId);
            const displayName = cleanText(body.displayName).slice(0, 120);
            return await auditedAction(auditContext("update_member_display_name"), async () => {
                if (!targetUserId) return rejectWith("Falta el usuario.");
                // Sin esta comprobación, un administrador podría renombrar a cualquier usuario de la plataforma:
                // `supabase` aquí es `service_role` y se salta la RLS de `user_profiles`.
                const { data: member, error: memberError } = await supabase
                    .from("organization_members")
                    .select("user_id")
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", targetUserId)
                    .maybeSingle();
                if (memberError) throw new Error(memberError.message);
                if (!member) return rejectWith("Esa persona no es parte de tu equipo.", 404);
                const { data: targetProfile } = await supabase
                    .from("user_profiles")
                    .select("role, display_name")
                    .eq("id", targetUserId)
                    .maybeSingle();
                if (cleanText(targetProfile?.role) === "platform_admin") {
                    return rejectWith("Las cuentas de Simplia no se editan desde aquí.", 403);
                }
                const previous = cleanText(targetProfile?.display_name) || null;
                const { error: nameError } = await supabase.rpc("set_member_display_name_as", {
                    p_user_id: targetUserId,
                    p_display_name: displayName,
                    p_changed_by: profile.userId,
                });
                if (nameError) return rejectWith(nameError.message);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                    previousValue: { display_name: previous },
                    newValue: { display_name: displayName || null },
                };
            });
        }

        // Pedir el cambio de correo: manda el enlace al correo nuevo (o, si nunca entró, lo corrige y lo reinvita).
        if (action === "request_member_email_change") {
            const targetUserId = cleanText(body.userId);
            return await auditedAction(auditContext("request_member_email_change"), async () => {
                const normalized = normalizeEmailAddress(body.email);
                if (!normalized.ok) return rejectWith("Escribe un correo válido.");
                const newEmail = normalized.email;
                if (targetUserId && targetUserId === profile.userId) {
                    return rejectWith("Tu propio correo lo cambias en Ajustes → Cuenta.");
                }
                const target = await loadTeamTarget(targetUserId);
                if (!target.ok) return target.outcome;
                // El correo del propietario es el de la cuenta fundadora: solo él lo cambia, desde su perfil.
                if (target.role === "company_owner") {
                    return rejectWith("El correo del propietario solo lo cambia él mismo, desde Ajustes → Cuenta.", 403);
                }
                if (newEmail === target.email) return rejectWith("Ese ya es su correo.");
                const { data: taken, error: takenError } = await supabase
                    .from("user_profiles")
                    .select("id")
                    .eq("email", newEmail)
                    .neq("id", targetUserId)
                    .limit(1);
                if (takenError) throw new Error(takenError.message);
                if ((taken || []).length) return rejectWith("Ese correo ya lo usa otra cuenta de SimpliaLeads.", 409);

                // Vale la última solicitud: lo que hubiera pendiente se cancela.
                await cancelPendingEmailChanges(targetUserId);

                if (!target.accessConfirmed) {
                    // Nunca entró: no hay cuenta que proteger. Se corrige el correo y se le invita al nuevo (Supabase
                    // reenvía la invitación a un usuario sin confirmar).
                    const { error: updateError } = await supabase.auth.admin.updateUserById(targetUserId, { email: newEmail });
                    if (updateError) {
                        return rejectWith(
                            /already|registered|exists/i.test(updateError.message)
                                ? "Ese correo ya lo usa otra cuenta de SimpliaLeads."
                                : updateError.message,
                            409,
                        );
                    }
                    // En pruebas, el correo que el administrador escribió queda permitido antes de enviar: Auth manda la
                    // invitación dentro de esta misma llamada (staging-team-recipients.ts). En producción no hace nada.
                    const emailRetainedInStaging = await trustStagingTeamEmail({
                        email: newEmail,
                        organizationId: profile.organizationId,
                        addedBy: profile.userId,
                        source: "email_change",
                    });
                    const { error: inviteError } = await supabase.auth.admin.inviteUserByEmail(newEmail, {
                        data: {
                            invited_organization_id: profile.organizationId,
                            invited_role: target.role,
                            invited_by: profile.userId,
                            business_name: await organizationName(),
                            ...(target.displayName ? { full_name: target.displayName } : {}),
                        },
                        redirectTo: cleanText(body.redirectTo) || undefined,
                    });
                    if (inviteError) throw new Error(inviteError.message);
                    return {
                        response: jsonResponse({
                            ok: true,
                            mode: "reinvited",
                            maskedEmail: maskEmailAddress(newEmail),
                            emailRetainedInStaging,
                        }),
                        resourceType: "organization_member",
                        resourceId: targetUserId,
                        previousValue: { email: maskEmailAddress(target.email) },
                        newValue: { email: maskEmailAddress(newEmail), mode: "reinvited" },
                    };
                }

                const { token, tokenHash } = await newEmailChangeToken();
                const expiresAt = emailChangeExpiresAt();
                const { error: insertError } = await supabase.from("organization_member_email_changes").insert({
                    organization_id: profile.organizationId,
                    user_id: targetUserId,
                    old_email: target.email,
                    new_email: newEmail,
                    token_hash: tokenHash,
                    requested_by: profile.userId,
                    expires_at: expiresAt,
                });
                if (insertError) throw new Error(insertError.message);
                const linkRetainedInStaging = await sendEmailChangeLink(newEmail, token);
                return {
                    response: jsonResponse({
                        ok: true,
                        mode: "link_sent",
                        maskedEmail: maskEmailAddress(newEmail),
                        expiresAt,
                        linkRetainedInStaging,
                    }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                    previousValue: { email: maskEmailAddress(target.email) },
                    newValue: { email: maskEmailAddress(newEmail), mode: "link_sent" },
                };
            });
        }

        // Reenviar el enlace: token nuevo (el anterior deja de servir) y otras 48 horas.
        if (action === "resend_member_email_change") {
            const targetUserId = cleanText(body.userId);
            return await auditedAction(auditContext("resend_member_email_change"), async () => {
                const target = await loadTeamTarget(targetUserId);
                if (!target.ok) return target.outcome;
                const { data: pending, error: pendingError } = await supabase
                    .from("organization_member_email_changes")
                    .select("id, new_email")
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", targetUserId)
                    .eq("status", "pending")
                    .maybeSingle();
                if (pendingError) throw new Error(pendingError.message);
                if (!pending) return rejectWith("No hay un cambio de correo pendiente para esta persona.", 404);
                const { token, tokenHash } = await newEmailChangeToken();
                const expiresAt = emailChangeExpiresAt();
                const { error: updateError } = await supabase
                    .from("organization_member_email_changes")
                    .update({ token_hash: tokenHash, expires_at: expiresAt })
                    .eq("id", pending.id)
                    .eq("status", "pending");
                if (updateError) throw new Error(updateError.message);
                const linkRetainedInStaging = await sendEmailChangeLink(pending.new_email, token);
                return {
                    response: jsonResponse({
                        ok: true,
                        maskedEmail: maskEmailAddress(pending.new_email),
                        expiresAt,
                        linkRetainedInStaging,
                    }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                };
            });
        }

        if (action === "cancel_member_email_change") {
            const targetUserId = cleanText(body.userId);
            return await auditedAction(auditContext("cancel_member_email_change"), async () => {
                if (!targetUserId) return rejectWith("Falta el usuario.");
                const cancelled = await cancelPendingEmailChanges(targetUserId);
                if (!cancelled) return rejectWith("No hay un cambio de correo pendiente para esta persona.", 404);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                };
            });
        }

        // «Enviar correo para cambiar contraseña»: el mismo correo de «¿Olvidaste tu contraseña?», al correo registrado.
        // Sale por `auth-email-hook` (plantilla de recuperación) y su guarda de pruebas.
        if (action === "send_member_password_reset") {
            const targetUserId = cleanText(body.userId);
            return await auditedAction(auditContext("send_member_password_reset"), async () => {
                const target = await loadTeamTarget(targetUserId);
                if (!target.ok) return target.outcome;
                if (!target.accessConfirmed) {
                    return rejectWith("Esta persona aún no entra a la app: usa «Reenviar invitación».", 409);
                }
                if (!target.email) return rejectWith("Esa cuenta no tiene correo.", 409);
                const redirectTo = cleanText(body.redirectTo) || `${resolveAppBaseUrl()}/reset-password`;
                const { error: resetError } = await supabase.auth.resetPasswordForEmail(target.email, { redirectTo });
                if (resetError) {
                    return rejectWith(
                        /security purposes|seconds|rate limit/i.test(resetError.message)
                            ? "Ya se le envió hace un momento. Espera un minuto antes de volver a enviarlo."
                            : resetError.message,
                        429,
                    );
                }
                return {
                    response: jsonResponse({
                        ok: true,
                        maskedEmail: maskEmailAddress(target.email),
                        resetRetainedInStaging: await isRetainedForTeam(target.email),
                    }),
                    resourceType: "organization_member",
                    resourceId: targetUserId,
                };
            });
        }

        if (action === "create_group") {
            const name = cleanText(body.name);
            return await auditedAction(auditContext("create_member_group"), async () => {
                const problem = groupNameProblem(name);
                if (problem) return rejectWith(problem);
                const { data, error } = await supabase
                    .from("organization_member_groups")
                    .insert({ organization_id: profile.organizationId, name, created_by: profile.userId })
                    .select("id, name")
                    .single();
                if (isUniqueViolation(error)) return rejectWith("Ya hay un grupo con ese nombre.", 409);
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true, group: data }),
                    resourceType: "member_group",
                    resourceId: String(data.id),
                    newValue: { name },
                };
            });
        }

        if (action === "rename_group") {
            const groupId = cleanText(body.groupId);
            const name = cleanText(body.name);
            return await auditedAction(auditContext("rename_member_group"), async () => {
                if (!groupId) return rejectWith("Falta el grupo.");
                const problem = groupNameProblem(name);
                if (problem) return rejectWith(problem);
                const { data: current, error: currentError } = await supabase
                    .from("organization_member_groups").select("name")
                    .eq("organization_id", profile.organizationId).eq("id", groupId).maybeSingle();
                if (currentError) throw new Error(currentError.message);
                if (!current) return rejectWith("Ese grupo no existe en tu negocio.", 404);
                const { error } = await supabase
                    .from("organization_member_groups")
                    .update({ name })
                    .eq("organization_id", profile.organizationId)
                    .eq("id", groupId);
                if (isUniqueViolation(error)) return rejectWith("Ya hay un grupo con ese nombre.", 409);
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "member_group",
                    resourceId: groupId,
                    previousValue: { name: (current as UnknownRecord).name },
                    newValue: { name },
                };
            });
        }

        if (action === "delete_group") {
            const groupId = cleanText(body.groupId);
            return await auditedAction(auditContext("delete_member_group"), async () => {
                if (!groupId) return rejectWith("Falta el grupo.");
                const { data: current, error: currentError } = await supabase
                    .from("organization_member_groups").select("name")
                    .eq("organization_id", profile.organizationId).eq("id", groupId).maybeSingle();
                if (currentError) throw new Error(currentError.message);
                if (!current) return rejectWith("Ese grupo no existe en tu negocio.", 404);
                // Con historial (alguien estuvo, aunque ya no tenga acceso) no se borra: lo que hizo esa persona tiene
                // que seguir diciendo de qué grupo era. La llave de la base también lo impide.
                const { count: memberCount, error: membersError } = await supabase
                    .from("organization_members").select("user_id", { count: "exact", head: true })
                    .eq("organization_id", profile.organizationId).eq("group_id", groupId);
                if (membersError) throw new Error(membersError.message);
                if ((memberCount ?? 0) > 0) {
                    return rejectWith("Este grupo tiene o tuvo a una persona: renómbralo en vez de borrarlo.", 409);
                }
                const { count: pendingCount, error: pendingError } = await supabase
                    .from("organization_invitations").select("id", { count: "exact", head: true })
                    .eq("organization_id", profile.organizationId).eq("group_id", groupId).eq("status", "pending");
                if (pendingError) throw new Error(pendingError.message);
                if ((pendingCount ?? 0) > 0) {
                    return rejectWith("Este grupo espera a una persona invitada: revoca la invitación primero.", 409);
                }
                const { error } = await supabase
                    .from("organization_member_groups")
                    .delete()
                    .eq("organization_id", profile.organizationId)
                    .eq("id", groupId);
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "member_group",
                    resourceId: groupId,
                    previousValue: { name: (current as UnknownRecord).name },
                };
            });
        }

        // Poner en un grupo a alguien que no tiene (el propietario de un negocio nuevo) o moverlo a otro grupo libre.
        if (action === "set_member_group") {
            const userId = cleanText(body.userId);
            const groupId = cleanText(body.groupId);
            return await auditedAction(auditContext("set_member_group"), async () => {
                if (!userId || !groupId) return rejectWith("Faltan la persona o el grupo.");
                const { data: member, error: memberError } = await supabase
                    .from("organization_members").select("user_id, status, group_id")
                    .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
                if (memberError) throw new Error(memberError.message);
                if (!member) return rejectWith("Esa persona no es parte de tu equipo.", 404);
                if ((member as UnknownRecord).status !== "active") return rejectWith("Esa persona no tiene acceso.");
                const check = await checkGroupIsFree(supabase, profile.organizationId, groupId, { exceptUserId: userId });
                if (!check.ok) return rejectWith(check.error, check.status);
                const { error } = await supabase
                    .from("organization_members")
                    .update({ group_id: groupId })
                    .eq("organization_id", profile.organizationId)
                    .eq("user_id", userId);
                if (isUniqueViolation(error)) return rejectWith("Ese grupo ya tiene a una persona.", 409);
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "member",
                    resourceId: userId,
                    previousValue: { groupId: (member as UnknownRecord).group_id ?? null },
                    newValue: { groupId, groupName: check.name },
                };
            });
        }

        // «Actualizar contacto» (2026-12-08): cuando alguien se va, entra otra persona a su grupo. Se la invita con
        // el mismo rol; recibe sus «Leads por atender» y cómo recibía leads (productos, peso, turno). La anterior
        // pierde el acceso y TODO lo que hizo (historial, ventas, citas, auditoría) sigue a su nombre.
        if (action === "replace_member") {
            const oldUserId = cleanText(body.userId);
            const email = cleanText(body.email).toLowerCase();
            const displayName = cleanText(body.displayName).slice(0, 120);
            return await auditedAction(auditContext("replace_group_member"), async () => {
                if (!oldUserId) return rejectWith("Falta la persona.");
                if (!displayName) return rejectWith("Escribe el nombre de la persona nueva.");
                if (!email || !email.includes("@")) return rejectWith("Ingresa un correo válido.");
                if (oldUserId === profile.userId) return rejectWith("No puedes reemplazarte a ti mismo.");

                const { data: oldMember, error: oldError } = await supabase
                    .from("organization_members").select("user_id, role, status, group_id")
                    .eq("organization_id", profile.organizationId).eq("user_id", oldUserId).maybeSingle();
                if (oldError) throw new Error(oldError.message);
                if (!oldMember) return rejectWith("Esa persona no es parte de tu equipo.", 404);
                const old = oldMember as UnknownRecord;
                if (old.status !== "active") return rejectWith("Esa persona ya no tiene acceso.");
                if (old.role === "company_owner") return rejectWith("El contacto del propietario no se reemplaza desde aquí.");
                const groupId = cleanText(old.group_id);
                if (!groupId) return rejectWith("Esa persona no tiene grupo. Asígnale uno antes de actualizar el contacto.");
                const role = cleanText(old.role);
                if (!isInvitableRole(role)) return rejectWith(`Rol inválido: ${role}`);

                const { data: oldProfile } = await supabase
                    .from("user_profiles").select("email, display_name").eq("id", oldUserId).maybeSingle();
                const oldEmail = cleanText((oldProfile as UnknownRecord | null)?.email).toLowerCase();
                if (oldEmail === email) {
                    return rejectWith(
                        "Ese es el correo de la persona actual. Si solo quieres corregir su nombre, usa «Cambiar nombre».",
                    );
                }
                // Una cuenta que ya existe no se puede invitar (ver `findExistingAccount`): se rechaza antes de tocar nada.
                const existing = await findExistingAccount(supabase, profile.organizationId, email);
                if (existing?.membershipStatus === "active") {
                    return rejectWith(
                        "Esa persona ya es parte de tu equipo. Escribe el correo de alguien que aún no tenga cuenta.",
                        409,
                    );
                }
                if (existing?.membershipStatus) {
                    return rejectWith(
                        "Esa persona ya tuvo acceso a tu equipo. Para devolvérselo, quita el acceso a la persona actual "
                            + "y usa «Devolver acceso» con ella en este grupo.",
                        409,
                    );
                }
                if (existing) return rejectWith(ACCOUNT_IN_ANOTHER_BUSINESS, 409);

                const check = await checkGroupIsFree(supabase, profile.organizationId, groupId, {
                    exceptUserId: oldUserId,
                    exceptEmail: email,
                });
                if (!check.ok) return rejectWith(check.error, check.status);

                const { data: orgData } = await supabase
                    .from("organizations").select("name").eq("id", profile.organizationId).maybeSingle();
                const businessName = (orgData as UnknownRecord | null)?.name ?? "tu negocio";

                // Mismo orden crítico que `invite`: la fila de invitación antes de invitar.
                const { error: recordError } = await supabase
                    .from("organization_invitations")
                    .upsert({
                        organization_id: profile.organizationId,
                        email,
                        role,
                        status: "pending",
                        invited_by: profile.userId,
                        group_id: groupId,
                        metadata: { display_name: displayName, replaces_user_id: oldUserId },
                    }, { onConflict: "organization_id,email,status" });
                if (isUniqueViolation(recordError)) return rejectWith("Ese grupo ya espera a otra persona.", 409);
                if (recordError) throw new Error(recordError.message);

                // En pruebas, el correo que el administrador escribió queda permitido antes de enviar: Auth manda la
                // invitación dentro de esta misma llamada (staging-team-recipients.ts). En producción no hace nada.
                const emailRetainedInStaging = await trustStagingTeamEmail({
                    email: email,
                    organizationId: profile.organizationId,
                    addedBy: profile.userId,
                    source: "replace_member",
                });
                const { data: invited, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
                    data: {
                        invited_organization_id: profile.organizationId,
                        invited_role: role,
                        invited_by: profile.userId,
                        business_name: businessName,
                        full_name: displayName,
                    },
                    redirectTo: cleanText(body.redirectTo) || undefined,
                });
                if (inviteError) {
                    await supabase
                        .from("organization_invitations")
                        .update({ status: "revoked" })
                        .eq("organization_id", profile.organizationId)
                        .eq("email", email)
                        .eq("status", "pending");
                    // Nada cambió: la persona anterior sigue en su grupo con sus leads.
                    return rejectWith(`No se pudo invitar a ${email}: ${inviteError.message}`);
                }

                const newUserId = cleanText(invited?.user?.id);
                if (!newUserId) throw new Error(`Se invitó a ${email}, pero no se pudo identificar su cuenta.`);

                const { data: replaced, error: replaceError } = await supabase.rpc("replace_group_member", {
                    p_organization_id: profile.organizationId,
                    p_old_user_id: oldUserId,
                    p_new_user_id: newUserId,
                    p_actor_user_id: profile.userId,
                });
                if (replaceError) {
                    throw new Error(`Se invitó a ${email}, pero no se pudo completar el cambio: ${replaceError.message}`);
                }
                const outcome = (replaced ?? {}) as UnknownRecord;
                const transferredLeads = Number(outcome.transferredLeads) || 0;

                return {
                    response: jsonResponse({ ok: true, transferredLeads, emailRetainedInStaging }),
                    resourceType: "member",
                    resourceId: oldUserId,
                    previousValue: {
                        userId: oldUserId,
                        email: oldEmail || null,
                        displayName: (oldProfile as UnknownRecord | null)?.display_name ?? null,
                        groupId,
                        groupName: check.name,
                    },
                    newValue: { userId: newUserId, email, displayName, groupId, groupName: check.name, transferredLeads },
                };
            });
        }

        if (action === "reactivate_member") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });

            const { data: member, error: memberError } = await supabase
                .from("organization_members").select("status, group_id")
                .eq("organization_id", profile.organizationId).eq("user_id", userId).maybeSingle();
            if (memberError) throw new Error(memberError.message);
            if (!member) return jsonResponse({ ok: false, error: "Esa persona no es parte de tu equipo." }, { status: 404 });

            // Vuelve a SU grupo si sigue libre; si alguien ya lo ocupa, el administrador elige otro (`groupId`).
            const groupId = cleanText(body.groupId) || cleanText((member as UnknownRecord).group_id);
            if (!groupId) {
                return jsonResponse({ ok: false, error: "Elige el grupo al que vuelve.", needsGroup: true }, { status: 409 });
            }
            const check = await checkGroupIsFree(supabase, profile.organizationId, groupId, { exceptUserId: userId });
            if (!check.ok) {
                return jsonResponse({ ok: false, error: check.error, needsGroup: true }, { status: check.status });
            }

            const { error } = await supabase
                .from("organization_members")
                .update({ status: "active", group_id: groupId })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId)
                .eq("status", "disabled");
            if (isUniqueViolation(error)) {
                return jsonResponse({ ok: false, error: "Ese grupo ya tiene a una persona.", needsGroup: true }, { status: 409 });
            }
            if (error) throw new Error(error.message);

            // Los productos se borraron al eliminarle, asi que vuelve sin
            // ninguno: el admin decide de nuevo qué atiende. Reactivarlo con sus
            // productos viejos lo metería en el reparto sin que nadie lo pida.
            return jsonResponse({ ok: true });
        }

        if (action === "remove_member") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });
            if (userId === profile.userId) {
                return jsonResponse({ ok: false, error: "No puedes eliminarte a ti mismo." }, { status: 400 });
            }

            // ORDEN CRÍTICO: primero se desactiva la membresía, luego se
            // traspasa. `assign_lead_to_advisor` solo considera miembros
            // 'active', así que desactivar ANTES es lo que garantiza que el
            // reparto automático no le devuelva sus propios leads.
            const { error } = await supabase
                .from("organization_members")
                .update({ status: "disabled" })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId);
            if (error) throw new Error(error.message);

            // `transferTo` vacío = devolver al reparto automático. Se OMITE el
            // argumento en vez de mandar null: así el tipo generado
            // (`p_to_user_id?: string`) vale tal cual y una regeneración de
            // database.types.ts no rompe esta llamada. La función SQL ya tiene
            // `default null`, que es exactamente ese caso.
            const transferTo = cleanText(body.transferTo);
            const { data: moved, error: transferError } = await supabase.rpc("transfer_lead_assignments", {
                p_organization_id: profile.organizationId,
                p_from_user_id: userId,
                ...(transferTo ? { p_to_user_id: transferTo } : {}),
            });
            if (transferError) throw new Error(`Miembro desactivado, pero el traspaso falló: ${transferError.message}`);

            // Sus productos dejan de existir: si vuelve, se le vuelven a asignar.
            // Mantenerlos haría que reactivarlo lo devolviera al reparto sin que
            // nadie lo decidiera.
            await supabase
                .from("organization_member_products")
                .delete()
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId);

            return jsonResponse({ ok: true, transferredLeads: Number(moved) || 0 });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
