/* eslint-disable @typescript-eslint/no-explicit-any */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { logOrgActionEvent } from "../_shared/organization-action-log.ts";
import { describeLeadAction } from "./leadActions.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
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
    userId: string,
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
            user_id: userId,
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
    authContext: { userId: string; isPlatformAdmin: boolean },
    method: string,
    path: string,
    data: unknown,
) => {
    try {
        const descriptor = describeLeadAction(method, path, data);
        if (!descriptor) return;

        // De quién era el lead en este momento: la otra mitad de «aunque era de Paolo».
        let assignedUserId: string | null = null;
        if (descriptor.conversationId) {
            const { data: assignment } = await supabase
                .from("lead_assignments")
                .select("assigned_user_id")
                .eq("organization_id", organizationId)
                .eq("conversation_id", descriptor.conversationId)
                .maybeSingle();
            assignedUserId = (assignment as UnknownRecord | null)?.assigned_user_id as string | null ?? null;
        }

        await logOrgActionEvent(supabase, {
            organizationId,
            actorUserId: authContext.userId,
            actorRole: authContext.isPlatformAdmin ? "platform_admin" : null,
            source: "chatwoot-proxy",
            action: descriptor.action,
            resourceType: "lead",
            resourceId: descriptor.conversationId,
            newValue: {
                ...descriptor.summary,
                // Se guarda aunque coincida con el actor: así el registro dice por sí solo si alguien
                // atendió un lead ajeno, sin tener que cruzarlo con el estado de hoy.
                lead_asignado_a: assignedUserId,
                atendio_lead_ajeno: Boolean(assignedUserId) && assignedUserId !== authContext.userId,
            },
        });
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
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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
            await recordHumanReply(supabase, organizationId, path, authContext.userId, responseData);
        }

        // Quién tocó este lead, y de quién era.
        //
        // Este es el único punto que sabe las dos cosas: la identidad sale del JWT y la pertenencia
        // de `lead_assignments`. Un asesor puede atender el lead de otro (decisión del dueño,
        // 2026-11-27), así que el control es este registro, no un impedimento.
        if (chatwootResponse.ok) {
            await auditLeadAction(supabase, organizationId, authContext, method, path, body.data);
        }

        return jsonResponse({ data: responseData }, { status: chatwootResponse.status });
    } catch (error) {
        return jsonResponse({ error: errorMessage(error) }, { status: 500 });
    }
});
