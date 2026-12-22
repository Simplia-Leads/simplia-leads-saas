/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PublicUpdate, asInsert } from "../_shared/db-typing.ts";
import type { Database } from "../_shared/database.types.ts";
import { hasEmailCredentials, renderSimpliaEmail, sendSimpliaEmail } from "../_shared/ses-email.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { withPostgrestRetry } from "../_shared/postgrest-retry.ts";
import { isAllowedHelpVideoUrl, HELP_VIDEO_URL_ERROR_MESSAGE } from "../_shared/help-video-url.ts";
import {
    applyStatusTransition,
    businessMinutesBetween,
    SUPPORT_AUTO_CLOSE_MINUTES,
    SUPPORT_REMINDER_MINUTES,
    ticketDueDates,
} from "../_shared/support-sla.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

// Fase D del RBAC interno: support_lead administra contenido/canales/ajustes;
// support_lead o support_agent atienden tickets. Ver
// docs/admin/RBAC_INTERNO_SIMPLIALEADS.md — admin_get_support_workspace
// devuelve un panel monolítico (ajustes+staff+canales+tickets en una sola
// respuesta) que un agente también necesita para trabajar su cola, así que
// se deja en el nivel amplio en vez de bloquearlo del todo; es un límite
// conocido, más grueso que el ideal del documento, no un descuido.
const SUPPORT_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_get_support_workspace: ["manage_support", "agent_support"],
    admin_update_help_settings: ["manage_support"],
    admin_save_help_video: ["manage_support"],
    admin_save_help_faq: ["manage_support"],
    admin_save_support_channel: ["manage_support"],
    admin_create_support_ticket: ["manage_support", "agent_support"],
    admin_update_support_ticket: ["manage_support", "agent_support"],
    admin_reply_ticket: ["manage_support", "agent_support"],
    admin_add_ticket_note: ["manage_support", "agent_support"],
    admin_create_attachment_upload: ["manage_support", "agent_support"],
    admin_register_ticket_attachment: ["manage_support", "agent_support"],
    admin_get_attachment_url: ["manage_support", "agent_support"],
    admin_list_sql_objections: ["manage_support", "agent_support", "manage_finance"],
    // Aceptarla quita un cobro, asi que no basta con atender tickets.
    admin_resolve_sql_objection: ["manage_support", "manage_finance"],
};

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const HELP_EVENTS = new Set([
    "help_center_viewed",
    "tutorial_video_clicked",
    "faq_category_opened",
    "faq_item_opened",
    "support_contact_clicked",
]);
const CONTENT_STATUSES = new Set(["draft", "published", "future", "archived"]);
const HELP_CATEGORIES = new Set(["start", "onboarding", "integrations", "dashboard", "zero_data", "sql", "billing", "team", "settings", "support", "campaigns"]);
// Categorías con cobertura mínima obligatoria (C08) antes de encender FAQs.
const HELP_FAQ_MINIMUM_CATEGORIES = ["start", "dashboard", "zero_data", "sql", "billing", "support"] as const;
const HELP_PRIORITIES = new Set(["critical", "high", "medium", "low"]);
const TICKET_PRIORITIES = new Set(["p0", "p1", "p2", "p3"]);
const TICKET_STATUSES = new Set(["new", "in_review", "waiting_customer", "escalated_technical", "escalated_commercial", "resolved", "closed"]);
const TICKET_CATEGORIES = new Set([
    "platform_usage", "data_metrics", "reports", "conversations", "followup",
    "billing", "payments", "plan_change", "cancellation", "technical_error",
    "configuration", "feature_request",
]);
const CHANNEL_TYPES = new Set(["whatsapp_group", "whatsapp_general", "email"]);
const CHANNEL_STATUSES = new Set(["active", "migrated", "archived"]);
const SUPPORT_MODULES = new Set(["Acceso", "Dashboard", "Seguimiento", "Conversaciones", "Reportes", "Facturación", "Equipo", "Integraciones", "Onboarding", "Otro"]);
const SUPPORT_EMAIL_FALLBACK = "justin.gomezcoello@simpliaconsulting.com";
// Dirección PÚBLICA que se imprime en el pie de los correos al cliente. Es
// distinta del fallback de arriba a propósito: ese es un DESTINATARIO interno
// (a dónde llega el aviso si no hay canal configurado) y es una cuenta
// personal, que nunca debe aparecer en la copia que lee el cliente.
const SUPPORT_PUBLIC_EMAIL = "soporte@simplialeads.com";
const ALLOWED_ATTACHMENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "video/mp4"]);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
// 1 hora: la UI resuelve las URLs firmadas al abrir el ticket y las deja como
// enlaces reales (ver SupportAttachmentGallery). Con los 300s de antes, un panel
// abierto un rato dejaba de servir las vistas previas sin ninguna señal.
const ATTACHMENT_URL_TTL_SECONDS = 3600;

interface AuthProfile {
    userId: string;
    organizationId: string | null;
    role: string | null;
    isPlatformAdmin: boolean;
}

const cleanText = (value: unknown, max = 10000) => String(value ?? "").trim().slice(0, max);
const nullableText = (value: unknown, max = 10000) => cleanText(value, max) || null;
const asBoolean = (value: unknown) => value === true;
const asNumber = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const maybeIsoDate = (value: unknown, endOfDay = false) => {
    const text = cleanText(value, 40);
    if (!text) return null;
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) throw new Error("Rango de fechas inválido.");
    if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(text)) date.setUTCHours(23, 59, 59, 999);
    return date.toISOString();
};
const escapeHtml = (value: unknown) => cleanText(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

// "Ver dashboard" (view-as): un platform_admin no tiene organización propia,
// así que cuando manda x-admin-view-organization (solo esa sesión lo hace) se
// resuelve la organización objetivo en vez de la propia — mismo patrón que
// organization-integrations-api/invite-organization-member.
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
    const isPlatformAdminProfile = profileRole === "platform_admin";
    let organizationId = (isPlatformAdminProfile && adminViewOrganizationId)
        ? adminViewOrganizationId
        : cleanText((profile as UnknownRecord | null)?.current_organization_id) || null;
    let membershipRole: string | null = null;

    if (organizationId && !(isPlatformAdminProfile && adminViewOrganizationId)) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role, status")
            .eq("organization_id", organizationId)
            .eq("user_id", userData.user.id)
            .eq("status", "active")
            .maybeSingle();
        membershipRole = cleanText((membership as UnknownRecord | null)?.role) || null;
        // Un miembro DESACTIVADO no cae en el select de arriba (status='active'),
        // así que membershipRole queda null — pero antes organizationId seguía
        // apuntando a la organización igual, dejando que un usuario dado de baja
        // conservara acceso a sus tickets/soporte vía current_organization_id.
        // Sin membresía activa, tratamos al usuario como sin organización.
        if (!membershipRole) organizationId = null;
    }

    return {
        userId: userData.user.id,
        organizationId,
        role: membershipRole || (isPlatformAdminProfile ? profileRole : null),
        isPlatformAdmin: profileRole === "platform_admin",
    };
};

const requirePlatformAdmin = (profile: AuthProfile | null): AuthProfile => {
    if (!profile?.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
    return profile;
};

const sanitizeEventMetadata = (metadata: unknown): Record<string, string> => {
    const source = metadata && typeof metadata === "object" ? metadata as UnknownRecord : {};
    const allowedKeys = ["videoId", "videoSlug", "faqId", "faqSlug", "category", "module", "urgency", "channelType"];
    return Object.fromEntries(allowedKeys
        .map((key) => [key, cleanText(source[key], 120)] as const)
        .filter(([, value]) => Boolean(value)));
};

const resolveSupportChannels = async (supabase: SupabaseClient, organizationId: string) => {
    const { data, error } = await supabase
        .from("support_channels")
        .select("*")
        .eq("status", "active")
        .or(`organization_id.eq.${organizationId},organization_id.is.null`)
        .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as UnknownRecord[];
    const pick = (types: string[]) => rows.find((row) =>
        cleanText(row.organization_id) === organizationId && types.includes(cleanText(row.channel_type)))
        ?? rows.find((row) => !cleanText(row.organization_id) && types.includes(cleanText(row.channel_type)))
        ?? null;

    return {
        whatsapp: pick(["whatsapp_group", "whatsapp_general"]),
        email: pick(["email"]),
    };
};

const listHelpCenter = async (supabase: SupabaseClient, profile: AuthProfile) => {
    if (!profile.organizationId || !profile.role) throw new Error("No se encontró una organización activa para el usuario.");

    const [{ data: settings, error: settingsError }, { data: organization }, channels] = await Promise.all([
        supabase.from("help_center_settings").select("*").eq("id", "default").maybeSingle(),
        supabase.from("organizations").select("name").eq("id", profile.organizationId).maybeSingle(),
        resolveSupportChannels(supabase, profile.organizationId),
    ]);
    if (settingsError) throw new Error(settingsError.message);

    const settingsRow = settings as UnknownRecord | null;
    const faqsEnabled = Boolean(settingsRow?.faqs_enabled);
    const videosEnabled = Boolean(settingsRow?.videos_enabled);
    // OJO con el `.map(cleanText)` de la versión anterior: `Array.prototype.map`
    // pasa (elemento, índice, array) al callback, y `cleanText(value, max)` toma
    // ese índice como `max`, así que cada rol quedaba truncado a `índice`
    // caracteres ("company_owner" → "" en la posición 0, "c" en la 1, …). El
    // filtro nunca coincidía con NINGÚN rol: /ayuda mostraba 0 FAQs y 0 videos
    // para todo el mundo, aunque el contenido estuviera publicado y el rol
    // fuera el correcto. Por eso el callback va explícito aquí.
    const roleFilter = (row: UnknownRecord) => {
        // El equipo de Simplia ve todo el contenido, también cuando entra a la
        // app de un negocio con "Entrar como administrador" — necesita poder
        // revisar exactamente lo que se publicó.
        if (profile.isPlatformAdmin) return true;
        const audienceRoles = asArray(row.audience_roles).map((value) => cleanText(value));
        // Sin audiencia declarada = visible para todos: un registro cargado sin
        // roles no debe desaparecer en silencio.
        if (!audienceRoles.length) return true;
        return audienceRoles.includes(profile.role || "");
    };

    const [{ data: videos, error: videosError }, { data: faqs, error: faqsError }] = await Promise.all([
        videosEnabled
            ? supabase.from("help_videos").select("*").eq("status", "published").order("display_order")
            : Promise.resolve({ data: [] as UnknownRecord[], error: null }),
        faqsEnabled
            ? supabase.from("help_faq_items").select("*").eq("status", "published").order("display_order")
            : Promise.resolve({ data: [] as UnknownRecord[], error: null }),
    ]);
    if (videosError) throw new Error(videosError.message);
    if (faqsError) throw new Error(faqsError.message);

    return {
        // `enabled` se conserva por compatibilidad con clientes viejos que no
        // conozcan los dos flags nuevos; refleja "hay algo prendido".
        enabled: faqsEnabled || videosEnabled,
        faqs_enabled: faqsEnabled,
        videos_enabled: videosEnabled,
        minimum_published_videos: asNumber(settingsRow?.minimum_published_videos, 12),
        organization_name: cleanText((organization as UnknownRecord | null)?.name),
        videos: ((videos ?? []) as UnknownRecord[]).filter(roleFilter),
        faqs: ((faqs ?? []) as UnknownRecord[]).filter(roleFilter),
        // El cliente siempre puede enviar una solicitud: si no hay canal de
        // correo configurado, `submitSupportRequest` cae al destino interno por
        // defecto. La UI no debe bloquear el envío por esto (antes lo hacía).
        support_available: true,
        channel: channels,
    };
};

const submitSupportRequest = async (
    supabase: SupabaseClient,
    profile: AuthProfile,
    body: UnknownRecord,
) => {
    if (!profile.organizationId) throw new Error("No se encontró una organización activa para el usuario.");

    const module = cleanText(body.module, 80);
    const urgency = cleanText(body.urgency, 20);
    const problem = cleanText(body.problem, 4000);
    if (!SUPPORT_MODULES.has(module)) throw new Error("Selecciona un módulo válido.");
    if (!["Baja", "Media", "Alta", "Crítica"].includes(urgency)) throw new Error("Selecciona una urgencia válida.");
    if (problem.length < 8) throw new Error("Describe el problema con un poco más de detalle.");

    const priority = ({ "Crítica": "p0", "Alta": "p1", "Media": "p2", "Baja": "p3" } as Record<string, string>)[urgency] ?? "p2";
    // El cliente ahora puede elegir la categoría explícitamente (Fase 2); si no
    // manda una válida, se conserva el mapeo por módulo de antes.
    const explicitCategory = cleanText(body.category);
    const category = TICKET_CATEGORIES.has(explicitCategory) ? explicitCategory : ({
        "Seguimiento": "followup",
        "Conversaciones": "conversations",
        "Reportes": "reports",
        "Facturación": "billing",
        "Integraciones": "configuration",
    } as Record<string, string>)[module] ?? "platform_usage";
    if (category === "technical_error" && asNumber(body.initialAttachmentCount) < 1) {
        throw new Error("Adjunta una captura del error para enviar un ticket técnico.");
    }
    const now = new Date();
    const dueDates = ticketDueDates(now, priority);

    const [{ data: organization, error: organizationError }, { data: requester, error: requesterError }, channels] = await Promise.all([
        supabase.from("organizations").select("name").eq("id", profile.organizationId).single(),
        supabase.from("user_profiles").select("email, display_name").eq("id", profile.userId).maybeSingle(),
        resolveSupportChannels(supabase, profile.organizationId),
    ]);
    if (organizationError) throw new Error(organizationError.message);
    if (requesterError) throw new Error(requesterError.message);

    const organizationName = cleanText((organization as UnknownRecord).name) || "Negocio sin nombre";
    const requesterName = cleanText((requester as UnknownRecord | null)?.display_name)
        || cleanText((requester as UnknownRecord | null)?.email)
        || "Usuario de SimpliaLeads";
    const requesterEmail = nullableText((requester as UnknownRecord | null)?.email, 240);

    const { data: ticket, error: ticketError } = await supabase.from("support_tickets").insert({
        organization_id: profile.organizationId,
        requester_user_id: profile.userId,
        contact_name: requesterName,
        contact_email: requesterEmail,
        source_channel: "dashboard",
        module,
        category,
        priority,
        status: "new",
        title: `Soporte: ${module}`,
        description: problem,
        first_response_due_at: dueDates.firstResponseDueAt,
        resolution_due_at: dueDates.resolutionDueAt,
        created_by: profile.userId,
        updated_by: profile.userId,
    }).select("id, ticket_number, organization_id").single();
    if (ticketError) throw new Error(ticketError.message);

    await supabase.from("support_ticket_updates").insert({
        ticket_id: ticket.id,
        actor_user_id: profile.userId,
        update_type: "created",
        body: "Solicitud enviada desde el Centro de Ayuda.",
        is_internal: false,
    });
    await supabase.from("help_center_events").insert({
        organization_id: profile.organizationId,
        user_id: profile.userId,
        event_name: "support_contact_clicked",
        metadata: {
            module,
            urgency: urgency.toLowerCase(),
            channelType: "email",
        },
    });

    const supportEmail = cleanText(channels.email?.destination, 240) || SUPPORT_EMAIL_FALLBACK;
    let emailSent = false;
    try {
        if (!hasEmailCredentials()) throw new Error("Faltan credenciales SMTP.");
        await sendSimpliaEmail({
            role: "support",
            to: [supportEmail],
            subject: `[SimpliaLeads][Soporte][Nuevo] ${ticket.ticket_number} · ${organizationName}`,
            html: renderSimpliaEmail({
                templateId: "SUP-INTERNAL-NEW",
                audience: "internal",
                preheader: `${organizationName} creó la solicitud ${ticket.ticket_number}.`,
                eyebrow: "SOPORTE · NUEVA SOLICITUD",
                senderRole: "support",
                brandMode: "internal",
                title: `Nueva solicitud ${escapeHtml(ticket.ticket_number)}`,
                paragraphsHtml: [
                    `<strong>Empresa:</strong> ${escapeHtml(organizationName)}`,
                    `<strong>Solicitante:</strong> ${escapeHtml(requesterName)}${requesterEmail ? ` · ${escapeHtml(requesterEmail)}` : ""}`,
                    `<strong>Módulo:</strong> ${escapeHtml(module)}<br><strong>Urgencia:</strong> ${escapeHtml(urgency)}`,
                    `<strong>Descripción:</strong><br>${escapeHtml(problem).replaceAll("\n", "<br>")}`,
                ],
                footnote: "La solicitud también quedó registrada en el módulo interno de Soporte.",
                supportEmail,
            }),
        });
        emailSent = true;
    } catch (error) {
        await supabase.from("support_ticket_updates").insert({
            ticket_id: ticket.id,
            actor_user_id: profile.userId,
            update_type: "note",
            body: `No se pudo enviar la notificación por correo: ${error instanceof Error ? error.message : "error desconocido"}`,
            is_internal: true,
        });
    }

    return {
        ticket_id: cleanText(ticket.id),
        ticket_number: cleanText(ticket.ticket_number),
        email_sent: emailSent,
    };
};

// Correo best-effort a quien abrió el ticket (contact_email o, si no hay,
// el correo de su perfil). Nunca lanza: un fallo de envío no debe tumbar la
// operación de negocio (respuesta, recordatorio o cierre) que lo dispara.
const notifyTicketContact = async (
    supabase: SupabaseClient,
    ticket: UnknownRecord,
    content: { templateId: string; subject: string; title: string; message: string },
): Promise<boolean> => {
    let recipient = nullableText(ticket.contact_email, 240);
    if (!recipient && ticket.requester_user_id) {
        const { data: requester } = await supabase
            .from("user_profiles")
            .select("email")
            .eq("id", cleanText(ticket.requester_user_id))
            .maybeSingle();
        recipient = nullableText((requester as UnknownRecord | null)?.email, 240);
    }
    if (!recipient) return false;
    try {
        if (!hasEmailCredentials()) throw new Error("Faltan credenciales SMTP.");
        await sendSimpliaEmail({
            role: "support",
            to: [recipient],
            subject: content.subject,
            html: renderSimpliaEmail({
                templateId: content.templateId,
                audience: "customer",
                preheader: content.message.replace(/<[^>]+>/g, ""),
                eyebrow: "SOPORTE",
                senderRole: "support",
                brandMode: "support",
                title: content.title,
                paragraphsHtml: [content.message],
                footnote: "Puedes revisar el detalle en el Centro de Ayuda de SimpliaLeads, en Mis solicitudes.",
                supportEmail: SUPPORT_PUBLIC_EMAIL,
            }),
        });
        return true;
    } catch {
        return false;
    }
};

// Campos seguros para el cliente: sin assigned_to, resolution_notes ni los
// should_be_* de triage interno.
const CUSTOMER_TICKET_FIELDS = [
    "id", "ticket_number", "organization_id", "requester_user_id", "contact_name", "contact_email",
    "source_channel", "module", "category", "priority", "status", "title", "description",
    "first_response_due_at", "resolution_due_at", "first_responded_at", "reopened_count",
    "created_at", "updated_at", "resolved_at", "closed_at", "closure_reason",
];
const toCustomerTicket = (row: UnknownRecord): UnknownRecord =>
    Object.fromEntries(CUSTOMER_TICKET_FIELDS.map((key) => [key, row[key] ?? null]));

// company_owner/company_admin ven todos los tickets de su organización; el
// resto de roles (operator, marketing, viewer, project_admin) solo los que
// ellos mismos abrieron — submit_support_request es accesible a cualquier rol
// y las descripciones pueden llevar detalle sensible.
const customerSeesAllOrgTickets = (role: string | null) => role === "company_owner" || role === "company_admin";

const listMyTickets = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    if (!profile.organizationId) throw new Error("No se encontró una organización activa para el usuario.");
    let query = supabase
        .from("support_tickets")
        .select("*")
        .eq("organization_id", profile.organizationId)
        .order("created_at", { ascending: false })
        .limit(200);
    if (!customerSeesAllOrgTickets(profile.role)) query = query.eq("requester_user_id", profile.userId);
    const statusFilter = cleanText(body.status);
    if (statusFilter && TICKET_STATUSES.has(statusFilter)) query = query.eq("status", statusFilter);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return { tickets: ((data ?? []) as UnknownRecord[]).map(toCustomerTicket) };
};

// Único punto de resolución de "¿este ticket es del que llama?" para las
// acciones de cliente — filtro compuesto (id + organization_id [+ requester
// si el rol no ve todo el negocio]) para que un id de otra organización nunca
// distinga entre "no existe" y "no es tuyo".
const loadCustomerTicket = async (
    supabase: SupabaseClient,
    profile: AuthProfile,
    ticketId: string,
): Promise<UnknownRecord> => {
    if (!profile.organizationId) throw new Error("No se encontró una organización activa para el usuario.");
    if (!ticketId) throw new Error("Ticket no encontrado.");
    let query = supabase.from("support_tickets").select("*").eq("id", ticketId).eq("organization_id", profile.organizationId);
    if (!customerSeesAllOrgTickets(profile.role)) query = query.eq("requester_user_id", profile.userId);
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Ticket no encontrado.");
    return data as UnknownRecord;
};

const getMyTicket = async (supabase: SupabaseClient, profile: AuthProfile, ticketId: string) => {
    const ticket = await loadCustomerTicket(supabase, profile, ticketId);
    const [{ data: updates, error: updatesError }, { data: attachments, error: attachmentsError }] = await Promise.all([
        supabase.from("support_ticket_updates").select("*").eq("ticket_id", ticket.id).eq("is_internal", false).order("created_at"),
        supabase.from("support_ticket_attachments").select("*").eq("ticket_id", ticket.id).eq("visible_to_customer", true).order("created_at"),
    ]);
    if (updatesError) throw new Error(updatesError.message);
    if (attachmentsError) throw new Error(attachmentsError.message);
    return {
        ticket: toCustomerTicket(ticket),
        updates: updates ?? [],
        attachments: attachments ?? [],
    };
};

const replyToTicket = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const ticketId = cleanText(body.ticketId);
    const message = cleanText(body.message, 4000);
    if (message.length < 2) throw new Error("Escribe un mensaje antes de enviarlo.");
    const ticket = await loadCustomerTicket(supabase, profile, ticketId);
    const now = new Date();
    const currentStatus = cleanText(ticket.status);
    const wasClosed = currentStatus === "resolved" || currentStatus === "closed";

    const updates: UnknownRecord = { updated_by: profile.userId, last_customer_reply_at: now.toISOString() };
    const nextStatus = (wasClosed || currentStatus === "waiting_customer") ? "in_review" : currentStatus;
    if (wasClosed) {
        updates.reopened_count = asNumber(ticket.reopened_count) + 1;
        updates.resolved_at = null;
        updates.closed_at = null;
        updates.auto_closed_at = null;
        updates.closure_reason = null;
    }
    if (nextStatus !== currentStatus) {
        const transition = applyStatusTransition({
            currentStatus,
            nextStatus,
            currentPausedAt: nullableText(ticket.paused_at),
            currentPausedBusinessMinutes: asNumber(ticket.paused_business_minutes),
            createdAt: cleanText(ticket.created_at),
            priority: cleanText(ticket.priority),
            firstRespondedAt: nullableText(ticket.first_responded_at),
            now,
        });
        updates.status = nextStatus;
        updates.paused_at = transition.pausedAt;
        updates.paused_business_minutes = transition.pausedBusinessMinutes;
        if (transition.resetReminder) updates.customer_reminder_sent_at = null;
        if (transition.firstResponseDueAt !== undefined) updates.first_response_due_at = transition.firstResponseDueAt;
        updates.resolution_due_at = transition.resolutionDueAt;
    }

    const { error: updateError } = await supabase.from("support_tickets").update(asInsert<PublicUpdate<"support_tickets">>(updates)).eq("id", ticket.id);
    if (updateError) throw new Error(updateError.message);

    const { data: inserted, error: insertError } = await supabase.from("support_ticket_updates").insert({
        ticket_id: ticket.id,
        actor_user_id: profile.userId,
        update_type: "customer_reply",
        body: message,
        is_internal: false,
    }).select("*").single();
    if (insertError) throw new Error(insertError.message);

    // El equipo de Simplia debe enterarse cada vez que el cliente responde
    // (o reabre un caso cerrado) — sin esto, una respuesta del cliente podía
    // quedar esperando indefinidamente sin que nadie la viera hasta la
    // siguiente revisión manual de /admin.
    let emailSent = false;
    try {
        const [{ data: organization }, channels] = await Promise.all([
            supabase.from("organizations").select("name").eq("id", ticket.organization_id).maybeSingle(),
            resolveSupportChannels(supabase, cleanText(ticket.organization_id)),
        ]);
        const organizationName = cleanText((organization as UnknownRecord | null)?.name) || "Negocio sin nombre";
        const supportEmail = cleanText(channels.email?.destination, 240) || SUPPORT_EMAIL_FALLBACK;
        if (!hasEmailCredentials()) throw new Error("Faltan credenciales SMTP.");
        await sendSimpliaEmail({
            role: "support",
            to: [supportEmail],
            subject: `[SimpliaLeads][Soporte][${wasClosed ? "Reabierto" : "Respuesta"}] ${cleanText(ticket.ticket_number)} · ${organizationName}`,
            html: renderSimpliaEmail({
                templateId: wasClosed ? "SUP-INTERNAL-REOPENED" : "SUP-INTERNAL-CUSTOMER-REPLY",
                audience: "internal",
                preheader: `${organizationName} ${wasClosed ? "reabrió" : "respondió"} la solicitud ${cleanText(ticket.ticket_number)}.`,
                eyebrow: `SOPORTE · ${wasClosed ? "CASO REABIERTO" : "RESPUESTA DEL CLIENTE"}`,
                senderRole: "support",
                brandMode: "internal",
                title: `${wasClosed ? "Reapertura" : "Seguimiento"} de ${escapeHtml(cleanText(ticket.ticket_number))}`,
                paragraphsHtml: [
                    `<strong>Negocio:</strong> ${escapeHtml(organizationName)}<br><strong>Módulo:</strong> ${escapeHtml(cleanText(ticket.module))}${wasClosed ? "<br>El cliente reabrió un caso que estaba resuelto/cerrado." : ""}<br><br><strong>Mensaje del cliente:</strong><br>${escapeHtml(message).replaceAll("\n", "<br>")}`,
                ],
                footnote: "Revisa y responde desde /admin > Soporte.",
                supportEmail: SUPPORT_PUBLIC_EMAIL,
            }),
        });
        emailSent = true;
    } catch {
        emailSent = false;
    }
    if (!emailSent) {
        await supabase.from("support_ticket_updates").insert({
            ticket_id: ticket.id,
            actor_user_id: profile.userId,
            update_type: "note",
            body: "No se pudo enviar la notificación interna de esta respuesta del cliente.",
            is_internal: true,
        });
    }

    return { update: inserted, status: nextStatus, emailSent };
};

const createMyTicketAttachmentUpload = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const ticketId = cleanText(body.ticketId);
    const fileName = cleanText(body.fileName, 240).replace(/[^a-zA-Z0-9._-]/g, "-");
    const contentType = cleanText(body.contentType, 120);
    const sizeBytes = asNumber(body.sizeBytes);
    if (!fileName || !ALLOWED_ATTACHMENT_TYPES.has(contentType) || sizeBytes < 1 || sizeBytes > MAX_ATTACHMENT_BYTES) {
        throw new Error("Archivo inválido. Usa PNG, JPG, WEBP o PDF de hasta 10 MB.");
    }
    const ticket = await loadCustomerTicket(supabase, profile, ticketId);
    const storagePath = `${ticket.organization_id}/${ticket.id}/${crypto.randomUUID()}-${fileName}`;
    const { data, error } = await supabase.storage.from("support-attachments").createSignedUploadUrl(storagePath);
    if (error) throw new Error(error.message);
    return { storagePath, token: data.token };
};

/**
 * Valida que el mensaje al que se quiere colgar un adjunto exista y pertenezca
 * al mismo ticket. Devuelve null cuando no se mandó `updateId` (adjunto suelto,
 * de la solicitud original). Rechaza un id de otro ticket en vez de ignorarlo,
 * para que un archivo nunca termine colgado de una conversación ajena.
 */
const resolveAttachmentUpdateId = async (
    supabase: SupabaseClient,
    ticketId: string,
    rawUpdateId: unknown,
): Promise<string | null> => {
    const updateId = cleanText(rawUpdateId);
    if (!updateId) return null;
    const { data, error } = await supabase
        .from("support_ticket_updates")
        .select("id")
        .eq("id", updateId)
        .eq("ticket_id", ticketId)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("El mensaje al que intentas adjuntar no pertenece a este ticket.");
    return updateId;
};

const registerMyTicketAttachment = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const ticketId = cleanText(body.ticketId);
    const storagePath = cleanText(body.storagePath, 1000);
    const fileName = cleanText(body.fileName, 240);
    const contentType = cleanText(body.contentType, 120);
    const sizeBytes = asNumber(body.sizeBytes);
    if (!storagePath || !fileName || !ALLOWED_ATTACHMENT_TYPES.has(contentType) || sizeBytes < 1 || sizeBytes > MAX_ATTACHMENT_BYTES) {
        throw new Error("Metadatos de adjunto inválidos.");
    }
    const ticket = await loadCustomerTicket(supabase, profile, ticketId);
    // El storagePath debe pertenecer a ESTE ticket — evita registrar una URL
    // firmada emitida para otro ticket/organización.
    if (!storagePath.startsWith(`${ticket.organization_id}/${ticket.id}/`)) {
        throw new Error("El adjunto no corresponde a este ticket.");
    }
    // Un adjunto puede acompañar a un mensaje concreto de la conversación; se
    // valida que ese mensaje sea de ESTE ticket antes de vincularlo.
    const updateId = await resolveAttachmentUpdateId(supabase, cleanText(ticket.id), body.updateId);
    const { data, error } = await supabase.from("support_ticket_attachments").insert({
        ticket_id: ticket.id,
        update_id: updateId,
        storage_path: storagePath,
        file_name: fileName,
        content_type: contentType,
        size_bytes: sizeBytes,
        uploaded_by: profile.userId,
        visible_to_customer: true,
    }).select("*").single();
    if (error) throw new Error(error.message);
    // Si va dentro de un mensaje, el archivo ya se ve en esa burbuja: una
    // entrada extra "Adjunto agregado" solo duplicaría ruido en el hilo.
    if (!updateId) {
        await supabase.from("support_ticket_updates").insert({
            ticket_id: ticket.id,
            actor_user_id: profile.userId,
            update_type: "attachment",
            body: `Adjunto agregado: ${fileName}`,
            is_internal: false,
        });
    }
    return data;
};

const getMyAttachmentUrl = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const attachmentId = cleanText(body.attachmentId);
    const { data: attachment, error: attachmentError } = await supabase
        .from("support_ticket_attachments")
        .select("id, ticket_id, storage_path, visible_to_customer")
        .eq("id", attachmentId)
        .maybeSingle();
    if (attachmentError) throw new Error(attachmentError.message);
    if (!attachment || !(attachment as UnknownRecord).visible_to_customer) throw new Error("Adjunto no encontrado.");
    // Valida que el ticket dueño del adjunto sea del negocio (y, si aplica,
    // del usuario) que llama — lanza "Ticket no encontrado" si no.
    await loadCustomerTicket(supabase, profile, cleanText((attachment as UnknownRecord).ticket_id));
    const { data, error } = await supabase.storage.from("support-attachments")
        .createSignedUrl(cleanText((attachment as UnknownRecord).storage_path), ATTACHMENT_URL_TTL_SECONDS);
    if (error) throw new Error(error.message);
    return { url: data.signedUrl };
};

// Respuesta pública del agente: a diferencia de admin_add_ticket_note (que
// siempre es interna), esta queda visible para el cliente y le manda correo.
const adminReplyTicket = async (supabase: SupabaseClient, admin: AuthProfile, body: UnknownRecord) => {
    const ticketId = cleanText(body.ticketId);
    const message = cleanText(body.message, 4000);
    if (!ticketId || message.length < 2) throw new Error("Ticket y mensaje son requeridos.");
    const waitForCustomer = body.waitForCustomer === undefined ? true : asBoolean(body.waitForCustomer);

    const { data: current, error: currentError } = await supabase.from("support_tickets").select("*").eq("id", ticketId).single();
    if (currentError) throw new Error(currentError.message);

    const now = new Date();
    const currentStatus = cleanText(current.status);
    const updates: UnknownRecord = { updated_by: admin.userId };
    if (!current.first_responded_at) updates.first_responded_at = now.toISOString();

    const nextStatus = waitForCustomer ? "waiting_customer" : currentStatus;
    if (nextStatus !== currentStatus) {
        const transition = applyStatusTransition({
            currentStatus,
            nextStatus,
            currentPausedAt: nullableText(current.paused_at),
            currentPausedBusinessMinutes: asNumber(current.paused_business_minutes),
            createdAt: cleanText(current.created_at),
            priority: cleanText(current.priority),
            firstRespondedAt: nullableText(updates.first_responded_at ?? current.first_responded_at),
            now,
        });
        updates.status = nextStatus;
        updates.paused_at = transition.pausedAt;
        updates.paused_business_minutes = transition.pausedBusinessMinutes;
        if (transition.resetReminder) updates.customer_reminder_sent_at = null;
        if (transition.firstResponseDueAt !== undefined) updates.first_response_due_at = transition.firstResponseDueAt;
        updates.resolution_due_at = transition.resolutionDueAt;
    }

    const { data: updated, error: updateError } = await supabase.from("support_tickets").update(asInsert<PublicUpdate<"support_tickets">>(updates)).eq("id", ticketId).select("*").single();
    if (updateError) throw new Error(updateError.message);

    const { data: inserted, error: insertError } = await supabase.from("support_ticket_updates").insert({
        ticket_id: ticketId,
        actor_user_id: admin.userId,
        update_type: "agent_reply",
        body: message,
        is_internal: false,
    }).select("*").single();
    if (insertError) throw new Error(insertError.message);

    const emailSent = await notifyTicketContact(supabase, updated as UnknownRecord, {
        templateId: "SUP-CUSTOMER-TEAM-REPLY",
        subject: `[${cleanText((updated as UnknownRecord).ticket_number)}] Respuesta a tu solicitud de soporte`,
        title: `Respuesta a ${escapeHtml((updated as UnknownRecord).ticket_number)}`,
        message: `<strong>Módulo:</strong> ${escapeHtml((updated as UnknownRecord).module)}<br><br><strong>Mensaje del equipo de Simplia:</strong><br>${escapeHtml(message).replaceAll("\n", "<br>")}`,
    });
    if (!emailSent) {
        await supabase.from("support_ticket_updates").insert({
            ticket_id: ticketId,
            actor_user_id: admin.userId,
            update_type: "note",
            body: "No se pudo enviar la notificación por correo de esta respuesta.",
            is_internal: true,
        });
    }

    return { ticket: updated, update: inserted, emailSent };
};

// Barrido periódico (pg_cron, cada 30 min): recordatorio a los 2 días hábiles
// sin respuesta del cliente, cierre administrativo reabrible a los 5.
// Gated por billing_settings.support_sla_automation.enabled — en dry-run
// (flag apagado, o body.dryRun) cuenta candidatos pero no escribe ni envía
// nada, para poder validar el barrido antes de dejarlo escribir en vivo.
const runSupportSlaSweep = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const { data: settingRow, error: settingError } = await withPostgrestRetry(() => supabase
        .from("billing_settings").select("value").eq("key", "support_sla_automation").maybeSingle());
    if (settingError) throw new Error(settingError.message);
    const settingValue = (settingRow as UnknownRecord | null)?.value as UnknownRecord | undefined;
    const enabled = settingValue?.enabled === true;
    const dryRun = asBoolean(body.dryRun) || !enabled;

    const { data: candidates, error: candidatesError } = await withPostgrestRetry(() => supabase
        .from("support_tickets")
        .select("id, ticket_number, contact_email, requester_user_id, module, paused_at, paused_business_minutes, customer_reminder_sent_at")
        .eq("status", "waiting_customer")
        .not("paused_at", "is", null)
        .is("closed_at", null));
    if (candidatesError) throw new Error(candidatesError.message);

    const now = new Date();
    let remindersSent = 0;
    let autoClosed = 0;

    for (const row of (candidates ?? []) as UnknownRecord[]) {
        const pausedAt = nullableText(row.paused_at);
        if (!pausedAt) continue;
        const waited = businessMinutesBetween(new Date(pausedAt), now);

        if (waited >= SUPPORT_AUTO_CLOSE_MINUTES) {
            autoClosed += 1;
            if (dryRun) continue;
            const { error: closeError } = await supabase.from("support_tickets").update({
                status: "closed",
                closed_at: now.toISOString(),
                auto_closed_at: now.toISOString(),
                closure_reason: "auto_closed_no_reply",
                paused_at: null,
                paused_business_minutes: asNumber(row.paused_business_minutes) + waited,
            }).eq("id", row.id);
            if (closeError) throw new Error(closeError.message);
            await supabase.from("support_ticket_updates").insert({
                ticket_id: row.id,
                update_type: "auto_close",
                body: "Se cerró automáticamente por falta de respuesta durante 5 días hábiles. Responde para reabrirlo.",
                is_internal: false,
            });
            await notifyTicketContact(supabase, row, {
                templateId: "SUP-CUSTOMER-AUTO-CLOSED",
                subject: `[${cleanText(row.ticket_number)}] Cerramos tu solicitud por falta de respuesta`,
                title: `Cerramos ${escapeHtml(row.ticket_number)}`,
                message: "No recibimos respuesta durante 5 días hábiles, así que cerramos esta solicitud. Si el problema continúa, responde desde el Centro de Ayuda, en Mis solicitudes, para reabrirla.",
            });
        } else if (waited >= SUPPORT_REMINDER_MINUTES && !row.customer_reminder_sent_at) {
            remindersSent += 1;
            if (dryRun) continue;
            const { error: reminderError } = await supabase.from("support_tickets")
                .update({ customer_reminder_sent_at: now.toISOString() }).eq("id", row.id);
            if (reminderError) throw new Error(reminderError.message);
            await supabase.from("support_ticket_updates").insert({
                ticket_id: row.id,
                update_type: "reminder",
                body: "Recordatorio: seguimos esperando tu respuesta para continuar con esta solicitud.",
                is_internal: false,
            });
            await notifyTicketContact(supabase, row, {
                templateId: "SUP-CUSTOMER-REMINDER",
                subject: `[${cleanText(row.ticket_number)}] Seguimos esperando tu respuesta`,
                title: `Recordatorio de ${escapeHtml(row.ticket_number)}`,
                message: "Quedamos a la espera de tu respuesta para continuar con esta solicitud de soporte.",
            });
        }
    }

    return {
        dryRun,
        enabled,
        candidateCount: (candidates ?? []).length,
        remindersSent,
        autoClosed,
        evaluatedAt: now.toISOString(),
    };
};

const buildMetrics = (tickets: UnknownRecord[], events: UnknownRecord[]) => {
    const now = Date.now();
    const open = tickets.filter((ticket) => !["resolved", "closed"].includes(cleanText(ticket.status)));
    const averages = (values: number[]) => values.length
        ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1))
        : null;
    const firstResponseHours = tickets
        .filter((ticket) => ticket.first_responded_at && ticket.created_at)
        .map((ticket) => (new Date(ticket.first_responded_at).getTime() - new Date(ticket.created_at).getTime()) / 3600000)
        .filter((value) => value >= 0);
    const resolutionHours = tickets
        .filter((ticket) => ticket.resolved_at && ticket.created_at)
        .map((ticket) => (new Date(ticket.resolved_at).getTime() - new Date(ticket.created_at).getTime()) / 3600000)
        .filter((value) => value >= 0);
    const helpEventsLast30Days = Object.fromEntries([...HELP_EVENTS].map((eventName) => [
        eventName,
        events.filter((event) => cleanText(event.event_name) === eventName).length,
    ]));
    return {
        open_tickets: open.length,
        // waiting_customer tiene el reloj pausado — no debe verse vencido
        // mientras Simplia espera al cliente.
        overdue_tickets: open.filter((ticket) => {
            if (cleanText(ticket.status) === "waiting_customer") return false;
            const nextDueAt = ticket.first_responded_at ? ticket.resolution_due_at : ticket.first_response_due_at;
            return nextDueAt && new Date(nextDueAt).getTime() < now;
        }).length,
        critical_tickets: open.filter((ticket) => ["p0", "p1"].includes(cleanText(ticket.priority))).length,
        resolved_tickets: tickets.filter((ticket) => ["resolved", "closed"].includes(cleanText(ticket.status))).length,
        average_first_response_hours: averages(firstResponseHours),
        average_resolution_hours: averages(resolutionHours),
        help_events_last_30_days: helpEventsLast30Days,
    };
};

const adminWorkspace = async (supabase: SupabaseClient, body: UnknownRecord = {}) => {
    const dateFrom = maybeIsoDate(body.dateFrom);
    const dateTo = maybeIsoDate(body.dateTo, true);
    const since = dateFrom ?? new Date(Date.now() - (30 * 86400000)).toISOString();
    let ticketQuery = supabase.from("support_tickets").select("*, organizations(name)").order("created_at", { ascending: false });
    if (dateFrom) ticketQuery = ticketQuery.gte("created_at", dateFrom);
    if (dateTo) ticketQuery = ticketQuery.lte("created_at", dateTo);
    let eventsQuery = supabase.from("help_center_events").select("event_name, created_at").gte("created_at", since);
    if (dateTo) eventsQuery = eventsQuery.lte("created_at", dateTo);
    const [settingsResult, videosResult, faqsResult, ticketsResult, channelsResult, eventsResult, updatesResult, attachmentsResult, organizationsResult, staffResult] = await Promise.all([
        supabase.from("help_center_settings").select("*").eq("id", "default").maybeSingle(),
        supabase.from("help_videos").select("*").order("display_order"),
        supabase.from("help_faq_items").select("*").order("category").order("display_order"),
        ticketQuery,
        supabase.from("support_channels").select("*, organizations(name)").order("created_at", { ascending: false }),
        eventsQuery,
        supabase.from("support_ticket_updates").select("*").order("created_at"),
        supabase.from("support_ticket_attachments").select("*").order("created_at"),
        supabase.from("organizations").select("id, name").order("name"),
        supabase.from("user_profiles").select("id, email, display_name").eq("role", "platform_admin").order("email"),
    ]);
    const firstError = [settingsResult, videosResult, faqsResult, ticketsResult, channelsResult, eventsResult, updatesResult, attachmentsResult, organizationsResult, staffResult]
        .find((result) => result.error)?.error;
    if (firstError) throw new Error(firstError.message);

    const tickets = (ticketsResult.data ?? []) as UnknownRecord[];
    return {
        settings: settingsResult.data,
        videos: videosResult.data ?? [],
        faqs: faqsResult.data ?? [],
        tickets,
        channels: channelsResult.data ?? [],
        updates: updatesResult.data ?? [],
        attachments: attachmentsResult.data ?? [],
        organizations: organizationsResult.data ?? [],
        staff: staffResult.data ?? [],
        metrics: buildMetrics(tickets, (eventsResult.data ?? []) as UnknownRecord[]),
    };
};

const saveVideo = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const status = cleanText(body.status || "draft");
    const category = cleanText(body.category);
    const priority = cleanText(body.priority || "medium");
    if (!CONTENT_STATUSES.has(status) || !HELP_CATEGORIES.has(category) || !HELP_PRIORITIES.has(priority)) {
        throw new Error("Estado, categoría o prioridad de video inválidos.");
    }
    const title = cleanText(body.title, 180);
    const slug = cleanText(body.slug, 180).toLowerCase();
    if (title.length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("Título o slug de video inválidos.");
    const durationSeconds = body.durationSeconds === null || body.durationSeconds === undefined
        ? null
        : asNumber(body.durationSeconds);
    if (durationSeconds !== null && (durationSeconds < 1 || durationSeconds > 300)) throw new Error("La duración debe estar entre 1 y 300 segundos.");
    const videoUrl = nullableText(body.videoUrl, 1000);
    if (status === "published" && !isAllowedHelpVideoUrl(videoUrl)) {
        throw new Error(HELP_VIDEO_URL_ERROR_MESSAGE);
    }
    const payload = {
        slug,
        title,
        description: cleanText(body.description, 2000),
        category,
        priority,
        duration_seconds: durationSeconds,
        video_url: videoUrl,
        thumbnail_url: nullableText(body.thumbnailUrl, 1000),
        transcript: nullableText(body.transcript, 30000),
        audience_roles: asArray(body.audienceRoles).map((item) => cleanText(item, 40)).filter(Boolean),
        display_order: asNumber(body.displayOrder),
        is_start_here: asBoolean(body.isStartHere),
        status,
        content_version: Math.max(1, asNumber(body.contentVersion, 1)),
        last_reviewed_at: status === "published" ? new Date().toISOString() : nullableText(body.lastReviewedAt, 60),
        published_at: status === "published" ? (nullableText(body.publishedAt, 60) || new Date().toISOString()) : null,
    };
    const id = cleanText(body.id);
    const query = id
        ? supabase.from("help_videos").update(payload).eq("id", id).select("*").single()
        : supabase.from("help_videos").insert(payload).select("*").single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
};

const saveFaq = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const status = cleanText(body.status || "draft");
    const category = cleanText(body.category);
    if (!CONTENT_STATUSES.has(status) || !HELP_CATEGORIES.has(category)) throw new Error("Estado o categoría de FAQ inválidos.");
    const question = cleanText(body.question, 240);
    const answer = cleanText(body.answer, 4000);
    const slug = cleanText(body.slug, 180).toLowerCase();
    if (question.length < 4 || answer.length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("Pregunta, respuesta o slug inválidos.");
    const payload = {
        slug,
        category,
        question,
        answer,
        related_video_id: nullableText(body.relatedVideoId),
        audience_roles: asArray(body.audienceRoles).map((item) => cleanText(item, 40)).filter(Boolean),
        display_order: asNumber(body.displayOrder),
        status,
        content_version: Math.max(1, asNumber(body.contentVersion, 1)),
        last_reviewed_at: status === "published" ? new Date().toISOString() : nullableText(body.lastReviewedAt, 60),
        published_at: status === "published" ? (nullableText(body.publishedAt, 60) || new Date().toISOString()) : null,
    };
    const id = cleanText(body.id);
    const query = id
        ? supabase.from("help_faq_items").update(payload).eq("id", id).select("*").single()
        : supabase.from("help_faq_items").insert(payload).select("*").single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
};

const saveChannel = async (supabase: SupabaseClient, body: UnknownRecord) => {
    const channelType = cleanText(body.channelType);
    const status = cleanText(body.status || "active");
    if (!CHANNEL_TYPES.has(channelType) || !CHANNEL_STATUSES.has(status)) throw new Error("Tipo o estado de canal inválidos.");
    const destination = cleanText(body.destination, 1000);
    if (destination.length < 4) throw new Error("Ingresa un destino válido para el canal.");
    if (channelType === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) throw new Error("El correo de soporte no es válido.");
    if (channelType.startsWith("whatsapp") && !/^https:\/\//i.test(destination)) throw new Error("El canal de WhatsApp debe usar un enlace HTTPS.");
    const payload = {
        organization_id: nullableText(body.organizationId),
        channel_type: channelType,
        label: cleanText(body.label, 120),
        destination,
        status,
        assigned_owner_id: nullableText(body.assignedOwnerId),
        notes: nullableText(body.notes, 2000),
        migrated_at: status === "migrated" ? new Date().toISOString() : null,
    };
    const id = cleanText(body.id);
    const query = id
        ? supabase.from("support_channels").update(payload).eq("id", id).select("*").single()
        : supabase.from("support_channels").insert(payload).select("*").single();
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
};

const createTicket = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const organizationId = cleanText(body.organizationId);
    const priority = cleanText(body.priority || "p2");
    const category = cleanText(body.category);
    if (!organizationId || !TICKET_PRIORITIES.has(priority) || !TICKET_CATEGORIES.has(category)) throw new Error("Empresa, prioridad o categoría inválidas.");
    const title = cleanText(body.title, 180);
    const description = cleanText(body.description, 8000);
    const moduleName = cleanText(body.module, 80);
    if (title.length < 4 || description.length < 4 || moduleName.length < 2) throw new Error("Completa título, descripción y módulo.");
    if (category === "technical_error" && asNumber(body.initialAttachmentCount) < 1) {
        throw new Error("Adjunta una captura del error para crear un ticket técnico.");
    }
    const now = new Date();
    const due = ticketDueDates(now, priority);
    const payload = {
        organization_id: organizationId,
        requester_user_id: nullableText(body.requesterUserId),
        contact_name: nullableText(body.contactName, 180),
        contact_phone: nullableText(body.contactPhone, 80),
        contact_email: nullableText(body.contactEmail, 240),
        source_channel: cleanText(body.sourceChannel || "internal"),
        module: moduleName,
        category,
        priority,
        status: "new",
        title,
        description,
        assigned_to: nullableText(body.assignedTo),
        first_response_due_at: due.firstResponseDueAt,
        resolution_due_at: due.resolutionDueAt,
        created_by: profile.userId,
        updated_by: profile.userId,
    };
    const { data, error } = await supabase.from("support_tickets").insert(payload).select("*").single();
    if (error) throw new Error(error.message);

    // Un ticket que abre Simplia por el negocio (típicamente un caso que llegó
    // por su grupo de WhatsApp) existe justamente PARA que quede registro del
    // lado del cliente: la entrada de apertura va visible (`is_internal=false`),
    // no como nota interna, para que aparezca en "Mis solicitudes" con el
    // contexto de por dónde entró el caso.
    const sourceChannel = cleanText(payload.source_channel);
    const originLabel = sourceChannel === "whatsapp_group"
        ? "El equipo de Simplia registró este caso reportado por WhatsApp."
        : "El equipo de Simplia registró este caso.";
    await supabase.from("support_ticket_updates").insert({
        ticket_id: data.id,
        actor_user_id: profile.userId,
        update_type: "created",
        body: originLabel,
        is_internal: false,
    });

    // Avisar al negocio de que su caso quedó registrado y dónde seguirlo.
    const emailSent = await notifyTicketContact(supabase, data as UnknownRecord, {
        templateId: "SUP-CUSTOMER-CREATED",
        subject: `[${cleanText(data.ticket_number)}] Registramos tu solicitud de soporte`,
        title: `Solicitud ${escapeHtml(data.ticket_number)} registrada`,
        message: `${escapeHtml(originLabel)}<br><br><strong>Módulo:</strong> ${escapeHtml(moduleName)}<br><strong>Asunto:</strong> ${escapeHtml(title)}<br><br>${escapeHtml(description).replaceAll("\n", "<br>")}`,
    });
    if (!emailSent) {
        await supabase.from("support_ticket_updates").insert({
            ticket_id: data.id,
            actor_user_id: profile.userId,
            update_type: "note",
            body: "No se pudo enviar la notificación por correo de la creación de este ticket (revisar que el negocio tenga correo de contacto).",
            is_internal: true,
        });
    }
    return data;
};

const updateTicket = async (supabase: SupabaseClient, profile: AuthProfile, body: UnknownRecord) => {
    const ticketId = cleanText(body.ticketId);
    if (!ticketId) throw new Error("Ticket requerido.");
    const { data: current, error: currentError } = await supabase.from("support_tickets").select("*").eq("id", ticketId).single();
    if (currentError) throw new Error(currentError.message);

    const updates: UnknownRecord = { updated_by: profile.userId };
    const changeMetadata: UnknownRecord = {};
    const status = body.status === undefined ? cleanText(current.status) : cleanText(body.status);
    const priority = body.priority === undefined ? cleanText(current.priority) : cleanText(body.priority);
    if (!TICKET_STATUSES.has(status) || !TICKET_PRIORITIES.has(priority)) throw new Error("Estado o prioridad inválidos.");

    const assign = (inputKey: string, dbKey: string, max = 8000) => {
        if (body[inputKey] !== undefined) updates[dbKey] = nullableText(body[inputKey], max);
    };
    assign("assignedTo", "assigned_to");
    assign("resolutionNotes", "resolution_notes");
    assign("module", "module", 80);
    assign("contactName", "contact_name", 180);
    assign("contactPhone", "contact_phone", 80);
    assign("contactEmail", "contact_email", 240);
    if (body.title !== undefined) updates.title = cleanText(body.title, 180);
    if (body.description !== undefined) updates.description = cleanText(body.description, 8000);
    if (body.category !== undefined) {
        const category = cleanText(body.category);
        if (!TICKET_CATEGORIES.has(category)) throw new Error("Categoría inválida.");
        updates.category = category;
    }

    const priorityChanged = body.priority !== undefined && priority !== cleanText(current.priority);
    const statusChanged = body.status !== undefined && status !== cleanText(current.status);

    if (priorityChanged) {
        updates.priority = priority;
        changeMetadata.priority = { from: current.priority, to: priority };
    }
    if (asBoolean(body.markFirstResponded) && !current.first_responded_at) updates.first_responded_at = new Date().toISOString();
    if (statusChanged) {
        updates.status = status;
        changeMetadata.status = { from: current.status, to: status };
        if (status === "resolved" && !current.resolved_at) updates.resolved_at = new Date().toISOString();
        if (status === "closed" && !current.closed_at) updates.closed_at = new Date().toISOString();
    }

    // Recalcula los plazos si cambió la prioridad o el estado — esto es lo
    // que hace que entrar/salir de "waiting_customer" pause y retome el SLA
    // correctamente, en vez de perder la pausa como hacía antes un cambio de
    // prioridad (updateTicket:606-613 en la versión previa).
    if (priorityChanged || statusChanged) {
        const transition = applyStatusTransition({
            currentStatus: cleanText(current.status),
            nextStatus: status,
            currentPausedAt: nullableText(current.paused_at),
            currentPausedBusinessMinutes: asNumber(current.paused_business_minutes),
            createdAt: cleanText(current.created_at),
            priority,
            firstRespondedAt: nullableText(updates.first_responded_at ?? current.first_responded_at),
            now: new Date(),
        });
        updates.paused_at = transition.pausedAt;
        updates.paused_business_minutes = transition.pausedBusinessMinutes;
        if (transition.resetReminder) updates.customer_reminder_sent_at = null;
        if (transition.firstResponseDueAt !== undefined) updates.first_response_due_at = transition.firstResponseDueAt;
        updates.resolution_due_at = transition.resolutionDueAt;
    }
    for (const [inputKey, dbKey] of [
        ["shouldBeFaq", "should_be_faq"],
        ["shouldBeVideo", "should_be_video"],
        ["shouldBeBug", "should_be_bug"],
        ["shouldBeImprovement", "should_be_improvement"],
    ]) {
        if (body[inputKey] !== undefined) updates[dbKey] = asBoolean(body[inputKey]);
    }

    const { data, error } = await supabase.from("support_tickets").update(asInsert<PublicUpdate<"support_tickets">>(updates)).eq("id", ticketId).select("*").single();
    if (error) throw new Error(error.message);
    const updateType = changeMetadata.status
        ? (["resolved", "closed"].includes(status) ? "resolution" : "status_change")
        : changeMetadata.priority
            ? "priority_change"
            : "assignment";
    // Resolver o cerrar un ticket sin pasar por "Responder al cliente" no debe
    // dejar al cliente sin ninguna noticia: la nota de resolución (obligatoria
    // en la UI al resolver/cerrar, ver SupportTicketsPanel) se vuelve el
    // mensaje que ve el cliente en "Mis solicitudes" y dispara el mismo tipo
    // de correo que una respuesta explícita vía admin_reply_ticket.
    const isResolution = updateType === "resolution";
    const resolutionMessage = isResolution ? nullableText(body.resolutionNotes, 4000) : null;
    const { data: insertedUpdate } = await supabase.from("support_ticket_updates").insert({
        ticket_id: ticketId,
        actor_user_id: profile.userId,
        update_type: updateType,
        body: isResolution
            ? (resolutionMessage || "El equipo de Simplia marcó tu solicitud como resuelta.")
            : nullableText(body.updateNote, 4000),
        metadata: changeMetadata,
        is_internal: !isResolution,
    }).select("id").single();
    if (isResolution) {
        const emailSent = await notifyTicketContact(supabase, data as UnknownRecord, {
            templateId: "SUP-CUSTOMER-RESOLVED",
            subject: `[${cleanText((data as UnknownRecord).ticket_number)}] Tu solicitud fue marcada como resuelta`,
            title: `Solicitud ${escapeHtml((data as UnknownRecord).ticket_number)} resuelta`,
            message: `<strong>Módulo:</strong> ${escapeHtml((data as UnknownRecord).module)}<br><br>${escapeHtml(resolutionMessage || "El equipo de Simplia marcó tu solicitud como resuelta.").replaceAll("\n", "<br>")}`,
        });
        if (!emailSent) {
            await supabase.from("support_ticket_updates").insert({
                ticket_id: ticketId,
                actor_user_id: profile.userId,
                update_type: "note",
                body: "No se pudo enviar la notificación por correo de esta resolución.",
                is_internal: true,
            });
        }
    }
    // `updateId` permite que la UI adjunte archivos a la nota de resolución
    // recién creada (van dentro de ese mensaje, no sueltos en el ticket).
    return { ...(data as UnknownRecord), update_id: (insertedUpdate as UnknownRecord | null)?.id ?? null };
};

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Faltan variables de entorno de Supabase.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const action = cleanText(body.action);

        // pg_cron invoca esta acción con la llave de servicio (public.cron_service_headers()) — nunca
        // hay un usuario que resolver, así que se atiende ANTES de getAuthProfile (que devolvería
        // "Sesión no válida" para esa llave).
        if (action === "support_sla_sweep") {
            if (!(await verifyServiceCaller(req)).trusted) {
                return jsonResponse({ ok: false, error: "No autorizado." }, { status: 401 });
            }
            // Dead man's switch (20260829130000_cron_heartbeat_monitor.sql).
            try {
                const result = await runSupportSlaSweep(supabase, body);
                await recordCronHeartbeat(supabase, "support-sla-sweep", 30, true, null, result as Record<string, unknown>);
                return jsonResponse({ ok: true, ...result });
            } catch (sweepError) {
                const sweepErrorMessage = sweepError instanceof Error ? sweepError.message : "error desconocido";
                await recordCronHeartbeat(supabase, "support-sla-sweep", 30, false, sweepErrorMessage);
                throw sweepError;
            }
        }

        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!profile) return jsonResponse({ ok: false, error: "Sesión no válida." }, { status: 401 });

        if (action === "get_help_center") {
            return jsonResponse({ ok: true, ...(await listHelpCenter(supabase, profile)) });
        }

        if (action === "record_help_event") {
            if (!profile.organizationId) throw new Error("No se encontró la organización del usuario.");
            const eventName = cleanText(body.eventName);
            if (!HELP_EVENTS.has(eventName)) throw new Error("Evento de ayuda inválido.");
            const { error } = await supabase.from("help_center_events").insert({
                organization_id: profile.organizationId,
                user_id: profile.userId,
                event_name: eventName,
                metadata: sanitizeEventMetadata(body.metadata),
            });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "submit_support_request") {
            return jsonResponse({ ok: true, ...(await submitSupportRequest(supabase, profile, body)) });
        }

        // Acciones de cliente (Fase 2 de soporte): cada una filtra por
        // organization_id (y, salvo company_owner/company_admin, por
        // requester_user_id) — deben quedar SIEMPRE arriba del guard de
        // platform_admin de abajo, o quedan inalcanzables para el negocio.
        if (action === "list_my_tickets") {
            return jsonResponse({ ok: true, ...(await listMyTickets(supabase, profile, body)) });
        }
        if (action === "get_my_ticket") {
            return jsonResponse({ ok: true, ...(await getMyTicket(supabase, profile, cleanText(body.ticketId))) });
        }
        if (action === "reply_to_ticket") {
            return jsonResponse({ ok: true, ...(await replyToTicket(supabase, profile, body)) });
        }
        if (action === "create_my_ticket_attachment_upload") {
            return jsonResponse({ ok: true, ...(await createMyTicketAttachmentUpload(supabase, profile, body)) });
        }
        if (action === "register_my_ticket_attachment") {
            return jsonResponse({ ok: true, item: await registerMyTicketAttachment(supabase, profile, body) });
        }
        if (action === "get_my_attachment_url") {
            return jsonResponse({ ok: true, ...(await getMyAttachmentUrl(supabase, profile, body)) });
        }

        const admin = requirePlatformAdmin(profile);
        requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, admin.userId), action, SUPPORT_ACTION_CAPABILITIES);

        if (action === "admin_list_sql_objections") {
            const { data, error } = await supabase.rpc("pending_qualified_sql_objections");
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }
        if (action === "admin_resolve_sql_objection") {
            // Ida y vuelta: una respuesta y se cierra. Aceptar quita el SQL del cobro y deja su decision en
            // `objected`, para que la medicion no lo vuelva a crear (SL-LEGAL-002 seccion 9).
            const objectionId = cleanText(body.objectionId);
            const note = cleanText(body.note);
            if (!objectionId) throw new Error("Falta la objecion.");
            if (note.length < 10) throw new Error("Escribe el motivo de la respuesta (al menos 10 caracteres).");
            const { data, error } = await supabase.rpc("resolve_qualified_sql_objection", {
                p_objection_id: objectionId,
                p_accept: body.accept === true,
                p_note: note,
                p_actor_user_id: admin.userId,
            });
            if (error) throw new Error(error.message);
            const row = (Array.isArray(data) ? data[0] : data) as UnknownRecord | null;
            return jsonResponse({ ok: true, status: cleanText(row?.status) });
        }
        if (action === "admin_get_support_workspace") {
            return jsonResponse({ ok: true, ...(await adminWorkspace(supabase, body)) });
        }

        if (action === "admin_update_help_settings") {
            const videosEnabled = asBoolean(body.videosEnabled);
            const faqsEnabled = asBoolean(body.faqsEnabled);
            const minimumPublishedVideos = Math.max(12, asNumber(body.minimumPublishedVideos, 12));
            const supportEmail = nullableText(body.supportEmail, 240);
            if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
                throw new Error("El correo de soporte no es válido.");
            }
            if (videosEnabled) {
                const { data: publishedVideos, error: videosError } = await supabase
                    .from("help_videos").select("video_url").eq("status", "published");
                if (videosError) throw new Error(videosError.message);
                const validPublishedVideoCount = ((publishedVideos ?? []) as UnknownRecord[])
                    .filter((video) => isAllowedHelpVideoUrl(cleanText(video.video_url))).length;
                if (validPublishedVideoCount < minimumPublishedVideos) {
                    throw new Error(`Publica al menos ${minimumPublishedVideos} videos con URL válida (Loom o nuestro alojamiento) antes de activar Videos guía.`);
                }
            }
            if (faqsEnabled) {
                const { data: publishedFaqs, error: faqsError } = await supabase
                    .from("help_faq_items").select("category").eq("status", "published");
                if (faqsError) throw new Error(faqsError.message);
                const countsByCategory = new Map<string, number>();
                for (const faq of (publishedFaqs ?? []) as UnknownRecord[]) {
                    const category = cleanText(faq.category);
                    countsByCategory.set(category, (countsByCategory.get(category) ?? 0) + 1);
                }
                const missing = HELP_FAQ_MINIMUM_CATEGORIES.filter((category) => (countsByCategory.get(category) ?? 0) < 2);
                if (missing.length) {
                    throw new Error(`Publica al menos 2 preguntas frecuentes en cada categoría mínima. Faltan: ${missing.join(", ")}.`);
                }
            }
            const { data, error } = await supabase.from("help_center_settings").update({
                faqs_enabled: faqsEnabled,
                videos_enabled: videosEnabled,
                minimum_published_videos: minimumPublishedVideos,
                support_email: supportEmail,
            }).eq("id", "default").select("*").single();
            if (error) throw new Error(error.message);
            const { data: existingEmail } = await supabase.from("support_channels")
                .select("id")
                .is("organization_id", null)
                .eq("channel_type", "email")
                .eq("status", "active")
                .maybeSingle();
            if (supportEmail) {
                const emailPayload = { label: "Soporte por correo", destination: supportEmail, status: "active" };
                const { error: channelError } = existingEmail
                    ? await supabase.from("support_channels").update(emailPayload).eq("id", existingEmail.id)
                    : await supabase.from("support_channels").insert({ organization_id: null, channel_type: "email", ...emailPayload });
                if (channelError) throw new Error(channelError.message);
            } else if (existingEmail) {
                const { error: channelError } = await supabase.from("support_channels").update({ status: "archived" }).eq("id", existingEmail.id);
                if (channelError) throw new Error(channelError.message);
            }
            return jsonResponse({ ok: true, settings: data });
        }

        if (action === "admin_save_help_video") return jsonResponse({ ok: true, item: await saveVideo(supabase, body) });
        if (action === "admin_save_help_faq") return jsonResponse({ ok: true, item: await saveFaq(supabase, body) });
        if (action === "admin_save_support_channel") return jsonResponse({ ok: true, item: await saveChannel(supabase, body) });
        if (action === "admin_create_support_ticket") return jsonResponse({ ok: true, item: await createTicket(supabase, admin, body) });
        if (action === "admin_update_support_ticket") return jsonResponse({ ok: true, item: await updateTicket(supabase, admin, body) });
        if (action === "admin_reply_ticket") return jsonResponse({ ok: true, ...(await adminReplyTicket(supabase, admin, body)) });

        if (action === "admin_add_ticket_note") {
            const ticketId = cleanText(body.ticketId);
            const note = cleanText(body.note, 4000);
            if (!ticketId || !note) throw new Error("Ticket y nota son requeridos.");
            const { data, error } = await supabase.from("support_ticket_updates").insert({
                ticket_id: ticketId,
                actor_user_id: admin.userId,
                update_type: "note",
                body: note,
                is_internal: true,
            }).select("*").single();
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, item: data });
        }

        if (action === "admin_create_attachment_upload") {
            const ticketId = cleanText(body.ticketId);
            const fileName = cleanText(body.fileName, 240).replace(/[^a-zA-Z0-9._-]/g, "-");
            const contentType = cleanText(body.contentType, 120);
            const sizeBytes = asNumber(body.sizeBytes);
            if (!ticketId || !fileName || !ALLOWED_ATTACHMENT_TYPES.has(contentType) || sizeBytes < 1 || sizeBytes > MAX_ATTACHMENT_BYTES) {
                throw new Error("Archivo inválido. Usa PNG, JPG, WEBP, PDF o MP4 de hasta 10 MB.");
            }
            const { data: ticket, error: ticketError } = await supabase.from("support_tickets").select("organization_id").eq("id", ticketId).single();
            if (ticketError) throw new Error(ticketError.message);
            const storagePath = `${ticket.organization_id}/${ticketId}/${crypto.randomUUID()}-${fileName}`;
            const { data, error } = await supabase.storage.from("support-attachments").createSignedUploadUrl(storagePath);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, storagePath, token: data.token });
        }

        if (action === "admin_register_ticket_attachment") {
            const ticketId = cleanText(body.ticketId);
            const storagePath = cleanText(body.storagePath, 1000);
            const fileName = cleanText(body.fileName, 240);
            const contentType = cleanText(body.contentType, 120);
            const sizeBytes = asNumber(body.sizeBytes);
            if (!ticketId || !storagePath || !fileName || !ALLOWED_ATTACHMENT_TYPES.has(contentType) || sizeBytes < 1 || sizeBytes > MAX_ATTACHMENT_BYTES) {
                throw new Error("Metadatos de adjunto inválidos.");
            }
            const attachmentUpdateId = await resolveAttachmentUpdateId(supabase, ticketId, body.updateId);
            const { data, error } = await supabase.from("support_ticket_attachments").insert({
                ticket_id: ticketId,
                update_id: attachmentUpdateId,
                storage_path: storagePath,
                file_name: fileName,
                content_type: contentType,
                size_bytes: sizeBytes,
                uploaded_by: admin.userId,
                // El admin adjunta este archivo como parte de la atención del
                // caso (evidencia, captura, documento pedido al cliente, etc.);
                // a diferencia de una nota interna, el cliente debe poder verlo
                // y descargarlo desde "Mis solicitudes".
                visible_to_customer: true,
            }).select("*").single();
            if (error) throw new Error(error.message);
            // Dentro de un mensaje el archivo ya se ve en su burbuja; la entrada
            // suelta solo aplica al adjuntar desde la sección "Adjuntos".
            if (!attachmentUpdateId) {
                await supabase.from("support_ticket_updates").insert({
                    ticket_id: ticketId,
                    actor_user_id: admin.userId,
                    update_type: "attachment",
                    body: `Adjunto agregado: ${fileName}`,
                });
            }
            return jsonResponse({ ok: true, item: data });
        }

        if (action === "admin_get_attachment_url") {
            const attachmentId = cleanText(body.attachmentId);
            const { data: attachment, error: attachmentError } = await supabase.from("support_ticket_attachments").select("storage_path").eq("id", attachmentId).single();
            if (attachmentError) throw new Error(attachmentError.message);
            const { data, error } = await supabase.storage.from("support-attachments")
                .createSignedUrl(attachment.storage_path, ATTACHMENT_URL_TTL_SECONDS);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, url: data.signedUrl });
        }

        return jsonResponse({ ok: false, error: "Acción no soportada." }, { status: 400 });
    } catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo completar la solicitud.";
        const explicitStatus = (error as { status?: number })?.status;
        const status = explicitStatus ?? (message.startsWith("Solo el equipo interno") ? 403 : 400);
        return jsonResponse({ ok: false, error: message }, { status });
    }
});
