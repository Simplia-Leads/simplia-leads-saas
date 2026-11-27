/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { deriveAssignableProducts } from "../_shared/assignable-products.ts";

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

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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
                .select("user_id, role, status, created_at")
                .eq("organization_id", profile.organizationId);
            if (membersError) throw new Error(membersError.message);

            const { data: rawInvitations, error: invitationsError } = await supabase
                .from("organization_invitations")
                .select("id, email, role, status, created_at")
                .eq("organization_id", profile.organizationId)
                .eq("status", "pending");
            if (invitationsError) throw new Error(invitationsError.message);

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

            const { data: openAssignments } = await supabase
                .from("lead_assignments")
                .select("assigned_user_id")
                .eq("organization_id", profile.organizationId)
                .eq("status", "open");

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

            const enrichedMembers = (members as UnknownRecord[] | null || []).map((m) => ({
                ...m,
                email: profilesById.get(m.user_id)?.email ?? null,
                displayName: profilesById.get(m.user_id)?.display_name ?? null,
                products: (productsByUser.get(String(m.user_id)) || []).sort((a, b) => a.localeCompare(b, "es")),
                openLeads: openLeadsByUser.get(String(m.user_id)) || 0,
            }));

            // Los productos asignables se derivan AQUÍ, con el mismo módulo que
            // usa el reparto, en vez de dejar que el frontend los recomponga.
            // Si los derivaran por separado podrían discrepar, y el admin
            // asignaría un producto que el reparto luego no reconoce.
            let assignableProducts: Array<{ value: string; category: string | null }> = [];
            try {
                const bre = supabase.schema("bre");
                const { data: project } = await bre.from("projects")
                    .select("id").eq("organization_id", profile.organizationId)
                    .order("created_at", { ascending: true }).limit(1).maybeSingle();
                const projectId = cleanText((project as UnknownRecord | null)?.id);
                if (projectId) {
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
                .filter((invitation) => !memberEmails.has(cleanText(invitation.email).toLowerCase()));

            return jsonResponse({
                ok: true,
                members: enrichedMembers,
                pendingInvitations: invitations,
                assignableProducts,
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
                    },
                    { onConflict: "organization_id,email,status" },
                );
            if (recordError) throw new Error(recordError.message);

            const { error: inviteError } = await supabase.auth.admin.inviteUserByEmail(email, {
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

            return jsonResponse({ ok: true });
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
        // Poner o corregir el nombre de alguien del equipo.
        //
        // Hace falta pasar por aquí porque `user_profiles` tiene RLS de «solo yo»: nadie puede
        // escribir el nombre de otra persona desde el navegador. Es lo que hace que las pastillas de
        // asesor digan «Lukas» en vez de su correo.
        if (action === "set_member_display_name") {
            const targetUserId = cleanText(body.userId);
            const displayName = cleanText(body.displayName).slice(0, 120);
            if (!targetUserId) {
                return jsonResponse({ ok: false, error: "Falta el usuario." }, { status: 400 });
            }
            // Sin esta comprobación, un administrador podría renombrar a cualquier usuario de la
            // plataforma: `supabase` aquí es `service_role` y se salta la RLS de `user_profiles`.
            const { data: member, error: memberError } = await supabase
                .from("organization_members")
                .select("user_id")
                .eq("organization_id", profile.organizationId)
                .eq("user_id", targetUserId)
                .maybeSingle();
            if (memberError) throw new Error(memberError.message);
            if (!member) {
                return jsonResponse({ ok: false, error: "Esa persona no es parte de tu equipo." }, { status: 404 });
            }

            const { error: nameError } = await supabase
                .from("user_profiles")
                .update({ display_name: displayName || null })
                .eq("id", targetUserId);
            if (nameError) throw new Error(nameError.message);
            return jsonResponse({ ok: true });
        }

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
        if (action === "set_member_products") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });

            const products = Array.isArray(body.products) ? body.products : [];
            const normalized = [...new Set(
                products.map((value: unknown) => cleanText(value)).filter(Boolean),
            )] as string[];
            if (normalized.some((value) => value.length > 200)) {
                return jsonResponse({ ok: false, error: "Un producto no puede pasar de 200 caracteres." }, { status: 400 });
            }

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

            return jsonResponse({ ok: true, products: normalized });
        }

        // Volver a activar a alguien que se desactivó.
        //
        // Sin esto, "Eliminar" es un callejón sin salida: la membresía queda en
        // `disabled` para siempre y NO se puede reinvitar, porque
        // `inviteUserByEmail` falla si el correo ya existe en auth.users. Un
        // clic por error dejaba a la persona fuera sin arreglo posible desde la
        // interfaz.
        if (action === "reactivate_member") {
            const userId = cleanText(body.userId);
            if (!userId) return jsonResponse({ ok: false, error: "userId es obligatorio." }, { status: 400 });

            const { error } = await supabase
                .from("organization_members")
                .update({ status: "active" })
                .eq("organization_id", profile.organizationId)
                .eq("user_id", userId)
                .eq("status", "disabled");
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
