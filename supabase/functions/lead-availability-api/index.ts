/**
 * Apagarse con aprobación y reparto de los leads (decisión del dueño, 2026-12-01, fase B).
 *
 * Un asesor ya no se marca Ausente solo: pide la aprobación de un administrador. Al aprobar, el administrador elige
 * a quién pasan sus «Leads por atender» (todo a uno, parejo, cantidades a mano o aleatorio), y la base mueve los
 * leads y lo deja Ausente en una sola transacción (`approve_lead_availability_request`).
 *
 * Acciones (POST, `body.action`):
 *   - del asesor:          my_status · request_off · cancel_request
 *   - de un administrador: list_pending · preview · approve · reject
 *
 * Aviso: ya no se manda correo a los administradores (2026-12-15). La solicitud aparece en el módulo «Aprobaciones»
 * (pestaña «Disponibilidad») y en su contador de la barra lateral.
 *
 * Administrador = dueño, administrador del negocio, administrador del asistente o Simplia en «Entrar como
 * administrador» (misma lista que `lead_attend_sees_everything`). Cada escritura queda en organization_action_log.
 * Prenderse sigue siendo la RPC `set_my_lead_availability`, que ya no deja apagar.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { resolveRequestOrganization } from "../_shared/request-organization.ts";
import { auditedAction } from "../_shared/organization-action-log.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { memberGroupNames } from "../_shared/member-group-names.ts";
import { memberDisplayName } from "../_shared/lead-workflow-executor.ts";
import { sendLeadAssignedNotice, type LeadNoticeOutcome } from "../_shared/lead-assigned-notice.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { asUntypedRpcClient } from "../_shared/chatwoot-test-instances.ts";

const serve = Deno.serve;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

const MANAGER_ROLES = ["company_owner", "company_admin", "project_admin"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE = 500;

const cleanText = (value: unknown) => String(value ?? "").trim();
const noteOf = (value: unknown): string | null => cleanText(value).slice(0, MAX_NOTE) || null;

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (error && typeof error === "object" && "message" in error) return cleanText((error as UnknownRecord).message);
    return String(error);
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

interface Caller {
    userId: string;
    organizationId: string;
    role: string | null;
    isPlatformAdmin: boolean;
    isManager: boolean;
    isRoutedAdvisor: boolean;
}

const resolveCaller = async (supabase: SupabaseClient, req: Request): Promise<Caller | null> => {
    const resolved = await resolveRequestOrganization(supabase, req);
    if (!resolved?.organizationId) return null;
    const organizationId = resolved.organizationId;
    let role: string | null = null;
    if (!resolved.isPlatformAdmin) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role")
            .eq("organization_id", organizationId)
            .eq("user_id", resolved.userId)
            .eq("status", "active")
            .maybeSingle();
        if (!membership) return null;
        role = cleanText(membership.role) || null;
    }
    const { count: productCount } = await supabase
        .from("organization_member_products")
        .select("user_id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("user_id", resolved.userId);
    return {
        userId: resolved.userId,
        organizationId,
        role,
        isPlatformAdmin: resolved.isPlatformAdmin,
        isManager: resolved.isPlatformAdmin || MANAGER_ROLES.includes(role || ""),
        // Mismo criterio de «asesor» que el reparto: rol operator o con algún producto.
        isRoutedAdvisor: !resolved.isPlatformAdmin && (role === "operator" || (productCount ?? 0) > 0),
    };
};

/** Cada asesor por su grupo («Operador 1», decisión del dueño, 2026-12-23); sin grupo, su nombre. */
const memberNames = async (supabase: SupabaseClient, organizationId: string, userIds: string[]): Promise<Map<string, string>> => {
    const names = new Map<string, string>();
    if (!userIds.length) return names;
    const groups = await memberGroupNames(supabase, organizationId);
    const { data } = await supabase.from("user_profiles").select("id, display_name, email").in("id", userIds);
    for (const row of data || []) {
        names.set(row.id, groups.get(row.id) || cleanText(row.display_name) || cleanText(row.email).split("@")[0] || "Asesor");
    }
    return names;
};

const attendConversationIds = async (supabase: SupabaseClient, organizationId: string, userId: string): Promise<string[]> => {
    const { data, error } = await supabase.rpc("lead_advisor_attend_conversations", {
        p_organization_id: organizationId,
        p_user_id: userId,
    });
    if (error) throw new Error(error.message);
    return (data || []).map((row) => String(row.conversation_id));
};

const pendingLeadCount = async (supabase: SupabaseClient, organizationId: string, userId: string): Promise<number> =>
    (await attendConversationIds(supabase, organizationId, userId)).length;

/**
 * «Avisarle por correo» en el reparto (2026-12-26): un correo por asesor con los leads que le tocaron. A quién quedó
 * cada lead se lee de `lead_assignments` después de aprobar, porque la función SQL reparte por cantidades.
 */
const notifyRedistribution = async (
    supabase: SupabaseClient,
    input: {
        organizationId: string;
        senderUserId: string;
        /** Quien se va: si algún lead suyo no se movió, no se le avisa de su propia bandeja. */
        departingUserId: string;
        conversationIds: string[];
        notifyByEmail: boolean | null;
    },
): Promise<Record<string, number>> => {
    const summary: Record<string, number> = {};
    if (input.conversationIds.length === 0 || input.notifyByEmail === false) return summary;
    const { data, error } = await supabase
        .from("lead_assignments")
        .select("conversation_id, assigned_user_id")
        .eq("organization_id", input.organizationId)
        .eq("status", "open")
        .in("conversation_id", input.conversationIds);
    if (error) {
        console.error("lead-availability-api: leer el reparto para avisar:", error.message);
        return { failed: 1 };
    }
    const byAdvisor = new Map<string, string[]>();
    for (const row of data || []) {
        if (!row.assigned_user_id || row.assigned_user_id === input.departingUserId) continue;
        byAdvisor.set(row.assigned_user_id, [...(byAdvisor.get(row.assigned_user_id) ?? []), String(row.conversation_id)]);
    }
    const senderName = await memberDisplayName(supabase, input.organizationId, input.senderUserId).catch(() => null);
    for (const [advisorUserId, conversationIds] of byAdvisor) {
        const outcome: LeadNoticeOutcome = await sendLeadAssignedNotice({
            db: supabase,
            organizationId: input.organizationId,
            advisorUserId,
            senderUserId: input.senderUserId,
            senderName,
            conversationIds,
            notifyByEmail: input.notifyByEmail,
            reason: "redistributed",
            dashboardUrl: resolveAppBaseUrl(),
        });
        summary[outcome] = (summary[outcome] ?? 0) + 1;
    }
    return summary;
};

const isAvailable = async (supabase: SupabaseClient, organizationId: string, userId: string): Promise<boolean> => {
    const { data } = await supabase
        .from("organization_member_lead_settings")
        .select("available")
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .maybeSingle();
    // Sin fila = disponible: es lo que hace el reparto cuando el dueño nunca configuró nada.
    return data?.available !== false;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return jsonResponse({ ok: false, error: "Método no permitido." }, { status: 405 });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const caller = await resolveCaller(supabase, req);
        if (!caller) return jsonResponse({ ok: false, error: "No autenticado o sin negocio activo." }, { status: 401 });
        const body = await req.json().catch(() => ({} as UnknownRecord)) as UnknownRecord;
        const action = cleanText(body.action);
        const audit = (name: string) => ({
            supabase,
            source: "lead-availability-api",
            action: name,
            organizationId: caller.organizationId,
            actorUserId: caller.userId,
            actorRole: caller.isPlatformAdmin ? "platform_admin" : caller.role,
        });
        const forbidden = () => jsonResponse({ ok: false, error: "Solo un administrador del negocio puede hacer esto." }, { status: 403 });

        // ===== El asesor =====================================================================================
        if (action === "my_status") {
            const [available, { data: requests }] = await Promise.all([
                isAvailable(supabase, caller.organizationId, caller.userId),
                supabase
                    .from("lead_availability_requests")
                    .select("id, status, note, requested_at, decided_at, decision_note")
                    .eq("organization_id", caller.organizationId)
                    .eq("user_id", caller.userId)
                    .order("requested_at", { ascending: false })
                    .limit(1),
            ]);
            const latest = requests?.[0] ?? null;
            return jsonResponse({
                ok: true,
                isAdvisor: caller.isRoutedAdvisor,
                available,
                pendingRequest: latest?.status === "pending" ? latest : null,
                lastDecision: latest && latest.status !== "pending" ? latest : null,
            });
        }

        if (action === "request_off") {
            if (!caller.isRoutedAdvisor) {
                return jsonResponse({ ok: false, error: "Solo los asesores reciben leads." }, { status: 403 });
            }
            return await auditedAction(audit("request_lead_unavailability"), async () => {
                if (!(await isAvailable(supabase, caller.organizationId, caller.userId))) {
                    return { response: jsonResponse({ ok: false, error: "Ya estás como No disponible." }, { status: 409 }) };
                }
                const note = noteOf(body.note);
                const { data: existing } = await supabase
                    .from("lead_availability_requests")
                    .select("id")
                    .eq("organization_id", caller.organizationId)
                    .eq("user_id", caller.userId)
                    .eq("status", "pending")
                    .maybeSingle();
                if (existing) {
                    return { response: jsonResponse({ ok: true, requestId: existing.id, alreadyPending: true }) };
                }
                const { data: created, error: insertError } = await supabase
                    .from("lead_availability_requests")
                    .insert({ organization_id: caller.organizationId, user_id: caller.userId, note })
                    .select("id")
                    .single();
                if (insertError || !created) throw new Error(insertError?.message || "No se pudo registrar la solicitud.");
                const pendingLeads = await pendingLeadCount(supabase, caller.organizationId, caller.userId);
                // Sin correo (2026-12-15): el aviso es la pestaña «Disponibilidad» del módulo Aprobaciones y su contador.
                return {
                    response: jsonResponse({ ok: true, requestId: created.id, pendingLeads }),
                    resourceType: "member",
                    resourceId: caller.userId,
                    newValue: { solicitud: created.id, leads_por_atender: pendingLeads, motivo_indicado: Boolean(note) },
                };
            });
        }

        if (action === "cancel_request") {
            return await auditedAction(audit("cancel_lead_unavailability_request"), async () => {
                const { data: cancelled, error } = await supabase
                    .from("lead_availability_requests")
                    .update({ status: "cancelled", decided_at: new Date().toISOString(), decided_by: caller.userId })
                    .eq("organization_id", caller.organizationId)
                    .eq("user_id", caller.userId)
                    .eq("status", "pending")
                    .select("id");
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true, cancelled: (cancelled || []).length }),
                    resourceType: "member",
                    resourceId: caller.userId,
                };
            });
        }

        // ===== Un administrador ==============================================================================
        if (!caller.isManager) return forbidden();

        if (action === "list_pending") {
            const { data: requests, error } = await supabase
                .from("lead_availability_requests")
                .select("id, user_id, note, requested_at")
                .eq("organization_id", caller.organizationId)
                .eq("status", "pending")
                .order("requested_at", { ascending: true });
            if (error) throw new Error(error.message);
            const names = await memberNames(supabase, caller.organizationId, (requests || []).map((row) => row.user_id));
            const items = await Promise.all((requests || []).map(async (row) => ({
                id: row.id,
                userId: row.user_id,
                name: names.get(row.user_id) || "Asesor",
                note: row.note,
                requestedAt: row.requested_at,
                pendingLeads: await pendingLeadCount(supabase, caller.organizationId, row.user_id),
            })));
            return jsonResponse({ ok: true, requests: items });
        }

        // ===== Carga masiva de leads: entre quiénes se reparte (2026-12-29) ===============================
        // Solo lectura. Los mismos candidatos que el asistente (`lead_import_distribution_pool`); con producto, solo
        // quienes lo tienen. La pantalla reparte (src/domain/assignment/importDistribution.ts) y muestra el plan antes
        // de importar; cada fila viaja después con su asesor a lead-workflow-api, que lo valida como siempre.
        if (action === "import_pool") {
            const product = cleanText(body.product).slice(0, 200) || null;
            const { data, error } = await asUntypedRpcClient(supabase).rpc("lead_import_distribution_pool", {
                p_organization_id: caller.organizationId,
                p_product: product,
            });
            if (error) throw new Error(error.message);
            const rows = (Array.isArray(data) ? data : []) as Array<{ user_id: string; weight: unknown; open_leads: unknown; products: unknown }>;
            const names = await memberNames(supabase, caller.organizationId, rows.map((row) => row.user_id));
            return jsonResponse({
                ok: true,
                product,
                candidates: rows.map((row) => ({
                    userId: row.user_id,
                    name: names.get(row.user_id) || "Asesor",
                    weight: Number(row.weight) > 0 ? Number(row.weight) : 1,
                    openLeads: Number(row.open_leads) || 0,
                    products: Array.isArray(row.products) ? row.products.map(String) : [],
                })),
            });
        }

        /** El asesor de una solicitud pendiente del negocio, o el que pide el administrador desde Equipo. */
        const targetUserId = async (): Promise<{ userId: string; requestId: string | null } | null> => {
            const requestId = cleanText(body.requestId);
            if (requestId) {
                if (!UUID.test(requestId)) return null;
                const { data } = await supabase
                    .from("lead_availability_requests")
                    .select("id, user_id, status")
                    .eq("id", requestId)
                    .eq("organization_id", caller.organizationId)
                    .maybeSingle();
                return data && data.status === "pending" ? { userId: data.user_id, requestId: data.id } : null;
            }
            const userId = cleanText(body.userId);
            if (!UUID.test(userId)) return null;
            const { data: member } = await supabase
                .from("organization_members")
                .select("user_id")
                .eq("organization_id", caller.organizationId)
                .eq("user_id", userId)
                .eq("status", "active")
                .maybeSingle();
            return member ? { userId, requestId: null } : null;
        };

        if (action === "preview") {
            const target = await targetUserId();
            if (!target) return jsonResponse({ ok: false, error: "Esa solicitud ya no está pendiente." }, { status: 404 });
            const { data, error } = await supabase.rpc("lead_redistribution_preview", {
                p_organization_id: caller.organizationId,
                p_user_id: target.userId,
            });
            if (error) throw new Error(error.message);
            const names = await memberNames(supabase, caller.organizationId, [target.userId]);
            return jsonResponse({
                ok: true,
                requestId: target.requestId,
                userId: target.userId,
                name: names.get(target.userId) || "Asesor",
                preview: (data ?? { leads: [], candidates: [] }) as Json,
            });
        }

        if (action === "approve") {
            return await auditedAction(audit("approve_lead_unavailability"), async () => {
                const target = await targetUserId();
                if (!target) {
                    return { response: jsonResponse({ ok: false, error: "Esa solicitud ya no está pendiente." }, { status: 404 }) };
                }
                const plan = body.plan;
                if (!plan || typeof plan !== "object") {
                    return { response: jsonResponse({ ok: false, error: "Falta el reparto." }, { status: 400 }) };
                }
                let requestId = target.requestId;
                if (!requestId) {
                    // Desde Ajustes → Equipo: el administrador apaga a alguien. Se usa su solicitud abierta si la hay.
                    const { data: open } = await supabase
                        .from("lead_availability_requests")
                        .select("id")
                        .eq("organization_id", caller.organizationId)
                        .eq("user_id", target.userId)
                        .eq("status", "pending")
                        .maybeSingle();
                    if (open) {
                        requestId = open.id;
                    } else {
                        const { data: created, error: createError } = await supabase
                            .from("lead_availability_requests")
                            .insert({ organization_id: caller.organizationId, user_id: target.userId, admin_initiated: true })
                            .select("id")
                            .single();
                        if (createError || !created) throw new Error(createError?.message || "No se pudo registrar el cambio.");
                        requestId = created.id;
                    }
                }
                const note = noteOf(body.note);
                const notifyByEmail = typeof body.notifyByEmail === "boolean" ? body.notifyByEmail : null;
                // Los leads que se van a repartir, para avisarle a cada quien de los suyos después.
                const movingIds = notifyByEmail === false
                    ? []
                    : await attendConversationIds(supabase, caller.organizationId, target.userId).catch(() => [] as string[]);
                const { data, error } = await supabase.rpc("approve_lead_availability_request", {
                    p_request_id: requestId,
                    p_plan: plan as Json,
                    p_decided_by: caller.userId,
                    ...(note ? { p_note: note } : {}),
                });
                if (error) {
                    // P0001/22023 son mensajes para la persona (las cantidades no suman, ya no está pendiente…).
                    const status = error.code === "P0001" || error.code === "22023" ? 409 : 500;
                    return {
                        response: jsonResponse({ ok: false, error: error.message }, { status }),
                        resourceType: "member",
                        resourceId: target.userId,
                        errorMessage: error.message,
                    };
                }
                // El reparto ya quedó hecho: un correo que falla no lo deshace.
                const emailNotices = await notifyRedistribution(supabase, {
                    organizationId: caller.organizationId,
                    senderUserId: caller.userId,
                    departingUserId: target.userId,
                    conversationIds: movingIds,
                    notifyByEmail,
                });
                return {
                    response: jsonResponse({ ok: true, result: data as Json, emailNotices }),
                    resourceType: "member",
                    resourceId: target.userId,
                    newValue: {
                        solicitud: requestId,
                        ...(data && typeof data === "object" ? data as UnknownRecord : {}),
                        ...(Object.keys(emailNotices).length ? { avisos_por_correo: emailNotices } : {}),
                    },
                };
            });
        }

        if (action === "reject") {
            return await auditedAction(audit("reject_lead_unavailability"), async () => {
                const target = await targetUserId();
                if (!target?.requestId) {
                    return { response: jsonResponse({ ok: false, error: "Esa solicitud ya no está pendiente." }, { status: 404 }) };
                }
                const note = noteOf(body.note);
                const { error } = await supabase
                    .from("lead_availability_requests")
                    .update({
                        status: "rejected",
                        decided_at: new Date().toISOString(),
                        decided_by: caller.userId,
                        decision_note: note,
                    })
                    .eq("id", target.requestId)
                    .eq("status", "pending");
                if (error) throw new Error(error.message);
                return {
                    response: jsonResponse({ ok: true }),
                    resourceType: "member",
                    resourceId: target.userId,
                    newValue: { solicitud: target.requestId, motivo_indicado: Boolean(note) },
                };
            });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        console.error("lead-availability-api:", errorMessage(error));
        return jsonResponse({ ok: false, error: "No se pudo completar la acción. Intenta de nuevo." }, { status: 500 });
    }
});
