/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { logOrgActionEvent } from "../_shared/organization-action-log.ts";
import { describeLeadAction, leadAttendOutcome, type LeadActionDescriptor } from "./leadActions.ts";
import { ACTING_FOR_HEADER, ACTING_FOR_ROLES, decideLeadActor, parseActingForHeader } from "../_shared/lead-actor.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { redactChatwootSecrets } from "../_shared/chatwoot-secrets.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    // x-acting-for-user: Simplia en «Entrar como administrador» registra a nombre de un miembro (2026-12-01). Si
    // falta aquí, el preflight lo rechaza y TODA llamada desde view-as falla (`actingForHeaderScope.test.mjs`).
    "Access-Control-Allow-Headers": `authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization, ${ACTING_FOR_HEADER}`,
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, any>;

const ALLOWED_METHODS = ["GET", "POST", "PUT", "DELETE"];

// Envío de un mensaje al cliente: la única ruta con gate de plan (ver abajo).
const SEND_MESSAGE_PATH = /^\/conversations\/\d+\/messages\/?$/;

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

// "Ver dashboard" (/admin → Suscripciones): platform_admin no tiene
// organización propia, así que cuando manda x-admin-view-organization (solo
// esa vista lo hace) se le resuelve la organización objetivo en vez de la
// suya. Cualquier otro rol ignora este header por completo.
const getAuthOrganizationId = async (
    supabase: SupabaseClient,
    authHeader: string | null,
    adminViewOrganizationId: string | null,
): Promise<{ organizationId: string; isPlatformAdmin: boolean; userId: string } | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;

    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;

    const { data: profile } = await supabase
        .from("user_profiles")
        .select("current_organization_id, role")
        .eq("id", userData.user.id)
        .maybeSingle();

    const record = profile as UnknownRecord | null;
    const isPlatformAdmin = cleanText(record?.role) === "platform_admin";
    // `userId` se usa para registrar QUIÉN respondió: este es el único punto del sistema que lo
    // sabe, porque Chatwoot recibe el token del negocio, no la identidad de quien pulsó enviar.
    const userId = userData.user.id;
    if (adminViewOrganizationId && isPlatformAdmin) {
        return { organizationId: adminViewOrganizationId, isPlatformAdmin: true, userId };
    }

    const organizationId = cleanText(record?.current_organization_id);
    return organizationId ? { organizationId, isPlatformAdmin, userId } : null;
};

/**
 * Deja constancia de que una PERSONA respondió a este lead, y quién.
 *
 * Es la única oportunidad de saberlo: aguas abajo el mensaje sale con el token de Chatwoot del
 * negocio y queda indistinguible del asistente y de las campañas (ver el comentario de la migración
 * 20261126160000). Sin esto no hay tiempo de respuesta por asesor.
 *
 * Nunca interrumpe el envío: el mensaje ya salió hacia el cliente, y perder la métrica es
 * preferible a devolver un error por algo que ya ocurrió.
 */
const recordHumanReply = async (
    supabase: SupabaseClient,
    organizationId: string,
    path: string,
    actor: { creditedUserId: string; actorUserId: string; onBehalfOfUserId: string | null },
    responseData: unknown,
) => {
    try {
        const conversationId = path.match(/^\/conversations\/(\d+)\/messages\/?$/)?.[1];
        if (!conversationId) return;
        const sentMessage = responseData as UnknownRecord | null;
        const messageId = Number(sentMessage?.id);
        await supabase.from("lead_human_replies").insert({
            organization_id: organizationId,
            conversation_id: conversationId,
            // La respuesta cuenta para el miembro; si la escribió Simplia a su nombre, queda quién la envió.
            user_id: actor.creditedUserId,
            recorded_by_user_id: actor.onBehalfOfUserId ? actor.actorUserId : null,
            chatwoot_message_id: Number.isFinite(messageId) && messageId > 0 ? messageId : null,
        } as never);
    } catch (error) {
        console.error("No se pudo registrar la respuesta humana (no bloqueante):", errorMessage(error));
    }
};

/**
 * Registra en `organization_action_log` qué persona actuó sobre qué lead, y de quién era ese lead.
 *
 * Hasta hoy ninguna acción sobre un lead quedaba registrada: las 20 acciones que hay en producción
 * son todas de configuración, integraciones y campañas. Cambiar la etapa de un lead —la acción más
 * frecuente del producto— era anónima.
 *
 * No se registra desde el navegador porque el cliente elegiría el actor. Aquí la identidad sale del
 * JWT ya verificado y la pertenencia del lead, de `lead_assignments`.
 *
 * `logOrgActionEvent` nunca lanza, y aun así se envuelve: perder el registro es preferible a tumbar
 * una acción que el cliente ya vio aplicada en Chatwoot.
 */
const auditLeadAction = async (
    supabase: SupabaseClient,
    organizationId: string,
    authContext: { isPlatformAdmin: boolean },
    actor: { actorUserId: string; creditedUserId: string; onBehalfOfUserId: string | null },
    descriptor: LeadActionDescriptor,
) => {
    try {
        // De quién era el lead en este momento: la otra mitad de «aunque era de Paolo».
        let assignedUserId: string | null = null;
        let claimed = false;
        if (descriptor.conversationId) {
            const { data: assignment } = await supabase
                .from("lead_assignments")
                .select("assigned_user_id")
                .eq("organization_id", organizationId)
                .eq("conversation_id", descriptor.conversationId)
                .maybeSingle();
            assignedUserId = (assignment as UnknownRecord | null)?.assigned_user_id as string | null ?? null;

            // Un lead sin asesor pasa a ser de quien lo toca (decisión del dueño, 2026-12-01). La función nunca le
            // quita el lead a otro asesor y solo cuenta a miembros activos.
            if (!assignedUserId) {
                const { data: claimResult, error: claimError } = await supabase.rpc("claim_lead_on_action", {
                    p_organization_id: organizationId,
                    p_conversation_id: descriptor.conversationId,
                    p_user_id: actor.creditedUserId,
                });
                if (claimError) console.error("No se pudo asignar el lead a quien lo tocó (no bloqueante):", claimError.message);
                claimed = claimResult === "claimed";
            }
        }

        await logOrgActionEvent(supabase, {
            organizationId,
            actorUserId: actor.actorUserId,
            actorRole: authContext.isPlatformAdmin ? "platform_admin" : null,
            source: "chatwoot-proxy",
            action: descriptor.action,
            resourceType: "lead",
            resourceId: descriptor.conversationId,
            onBehalfOfUserId: actor.onBehalfOfUserId,
            newValue: {
                ...descriptor.summary,
                // Se guarda aunque coincida con el actor: así el registro dice por sí solo si alguien
                // atendió un lead ajeno, sin tener que cruzarlo con el estado de hoy.
                lead_asignado_a: assignedUserId,
                atendio_lead_ajeno: Boolean(assignedUserId) && assignedUserId !== actor.creditedUserId,
                paso_a_ser_suyo: claimed,
            },
        });

        // Una cita o una venta registrada por una persona saca al lead de «Leads por atender»: queda en el
        // Historial de leads a nombre de quien lo registró, y su asignación se cierra (libera al asesor en el reparto).
        const outcome = leadAttendOutcome(descriptor.action);
        if (outcome && descriptor.conversationId) {
            const { error: outcomeError } = await supabase.rpc("close_lead_to_history", {
                p_organization_id: organizationId,
                p_conversation_id: descriptor.conversationId,
                p_outcome: outcome,
                p_credited_user_id: actor.creditedUserId,
                p_actor_user_id: actor.actorUserId,
                ...(actor.onBehalfOfUserId ? { p_on_behalf_of_user_id: actor.onBehalfOfUserId } : {}),
            });
            if (outcomeError) console.error("No se pudo pasar el lead al historial (no bloqueante):", outcomeError.message);
        }
    } catch (error) {
        console.error("No se pudo auditar la acción sobre el lead (no bloqueante):", errorMessage(error));
    }
};

const buildQueryString = (params?: UnknownRecord) => {
    if (!params) return "";
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === "") continue;
        if (Array.isArray(value)) {
            search.set(key, value.join(","));
        } else {
            search.set(key, String(value));
        }
    }
    const query = search.toString();
    return query ? `?${query}` : "";
};

// Every Chatwoot API call the frontend needs (conversations, contacts,
// labels, custom attributes...) is proxied through here so the org's
// Chatwoot API token never leaves the server. The frontend only ever sees
// its own Supabase JWT; this function resolves the caller's organization,
// fetches ITS Chatwoot credentials from the vault, and makes the real call.
serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const authContext = await getAuthOrganizationId(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!authContext) {
            return jsonResponse({ error: "No autenticado o sin organización activa." }, { status: 401 });
        }
        const { organizationId } = authContext;
        if (!authContext.isPlatformAdmin) {
            const { data: operationalAccess, error: operationalAccessError } = await supabase.rpc(
                "organization_has_operational_access",
                { p_organization_id: organizationId },
            );
            if (operationalAccessError) throw new Error(operationalAccessError.message);
            if (!operationalAccess) {
                return jsonResponse({ error: "El acceso operativo de esta organización está bloqueado." }, { status: 403 });
            }
        }

        const method = cleanText(body.method || "GET").toUpperCase();
        const path = cleanText(body.path);
        if (!ALLOWED_METHODS.includes(method)) {
            return jsonResponse({ error: `Método no permitido: ${method}` }, { status: 400 });
        }
        if (!path.startsWith("/")) {
            return jsonResponse({ error: "path debe empezar con /." }, { status: 400 });
        }

        // Qué acción sobre un lead es esta petición (null = lectura o algo que no toca a un lead), y a nombre de
        // quién cuenta. Se decide ANTES de reenviar: Simplia mirando el negocio sin haber elegido miembro no debe
        // dejar en Chatwoot un cambio que después no se pueda atribuir a nadie del equipo.
        const descriptor = describeLeadAction(method, path, body.data, cleanText(body.leadConversationId) || null);
        const actingForHeader = req.headers.get(ACTING_FOR_HEADER);
        const actingFor = parseActingForHeader(actingForHeader);
        // Solo a nombre de un administrador activo (2026-12-27, `ACTING_FOR_ROLES`).
        let actingForIsActiveAdmin = false;
        if (actingFor) {
            const { data: member, error: memberError } = await supabase
                .from("organization_members")
                .select("user_id")
                .eq("organization_id", organizationId)
                .eq("user_id", actingFor)
                .eq("status", "active")
                .in("role", [...ACTING_FOR_ROLES])
                .maybeSingle();
            if (memberError) throw new Error(memberError.message);
            actingForIsActiveAdmin = Boolean(member);
        }
        const actor = decideLeadActor({
            realUserId: authContext.userId,
            isPlatformAdmin: authContext.isPlatformAdmin,
            viewingAs: Boolean(adminViewOrganizationId) && authContext.isPlatformAdmin,
            actingForHeader,
            actingForIsActiveAdmin,
            isLeadWrite: Boolean(descriptor),
        });
        if (!actor.ok) {
            return jsonResponse({ error: actor.error, code: actor.status === 409 ? "acting_for_required" : "acting_for_invalid" }, { status: actor.status });
        }

        // Responder a un lead es una superficie de PAGO (SL-PMO-011): una
        // organización en prueba gratuita ve todo el historial pero no escribe.
        // Este proxy es un passthrough genérico sin allowlist de rutas, así que
        // el candado de la UI no basta: sin este chequeo, un usuario en trial
        // puede hacer el POST a mano desde devtools. Se bloquea SOLO el envío
        // de mensajes; las escrituras que ya existían (/labels,
        // /custom_attributes, PUT /contacts/:id — el flujo humano de la pestaña
        // Seguimiento) se dejan intactas para no romper de rebote lo que un
        // negocio en prueba ya podía hacer antes.
        // Simplia entrando como administrador no tiene las restricciones de la prueba (2026-10-27).
        if (method === "POST" && SEND_MESSAGE_PATH.test(path) && !authContext.isPlatformAdmin) {
            const { data: planTier, error: planTierError } = await supabase.rpc(
                "organization_plan_tier",
                { p_organization_id: organizationId },
            );
            if (planTierError) throw new Error(planTierError.message);
            if (cleanText(planTier) === "trial") {
                return jsonResponse({
                    error: "Responder a un lead desde el dashboard está disponible en los planes de pago. Durante la prueba gratuita puedes ver todo el historial.",
                }, { status: 403 });
            }
        }

        const { data: mapping } = await supabase
            .from("organization_chatwoot_accounts")
            .select("chatwoot_account_id, chatwoot_base_url")
            .eq("organization_id", organizationId)
            .maybeSingle();
        const accountId = (mapping as UnknownRecord | null)?.chatwoot_account_id;
        if (!accountId) {
            return jsonResponse({ error: "Esta organización todavía no configuró Chatwoot." }, { status: 409 });
        }

        const { data: apiToken } = await supabase.rpc("get_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "chatwoot_api_token",
        });
        if (!apiToken) {
            return jsonResponse({ error: "No se encontró el token de Chatwoot de esta organización." }, { status: 409 });
        }

        const chatwootBaseUrl = resolveOrganizationChatwootBaseUrl(
            (mapping as UnknownRecord | null)?.chatwoot_base_url,
            Deno.env.get("CHATWOOT_BASE_URL"),
        );
        const targetUrl = `${chatwootBaseUrl}/api/v1/accounts/${accountId}${path}${buildQueryString(body.params)}`;

        const chatwootResponse = await fetch(targetUrl, {
            method,
            headers: {
                api_access_token: apiToken as string,
                ...(body.data ? { "Content-Type": "application/json" } : {}),
            },
            body: body.data ? JSON.stringify(body.data) : undefined,
        });

        const responseText = await chatwootResponse.text();
        const responseData = responseText ? JSON.parse(responseText) : null;

        // Solo una respuesta pública que de verdad salió: una nota privada (`private: true`) no es
        // una respuesta al cliente y no debe contar como tiempo de atención.
        if (
            method === "POST"
            && SEND_MESSAGE_PATH.test(path)
            && chatwootResponse.ok
            && !(body.data as UnknownRecord | undefined)?.private
        ) {
            await recordHumanReply(supabase, organizationId, path, actor, responseData);
        }

        // Quién tocó este lead, y de quién era.
        //
        // Este es el único punto que sabe las dos cosas: la identidad sale del JWT y la pertenencia
        // de `lead_assignments`. Un asesor puede atender el lead de otro (decisión del dueño,
        // 2026-11-27), así que el control es este registro, no un impedimento.
        if (chatwootResponse.ok && descriptor) {
            await auditLeadAction(supabase, organizationId, authContext, actor, descriptor);
        }

        // El token es de administrador, así que Chatwoot incluye secretos (el token de WhatsApp Cloud en
        // GET /inboxes, entre otros). Nunca llegan al navegador, sea cual sea el rol de quien pregunta.
        return jsonResponse({ data: redactChatwootSecrets(responseData) }, { status: chatwootResponse.status });
    } catch (error) {
        return jsonResponse({ error: errorMessage(error) }, { status: 500 });
    }
});
