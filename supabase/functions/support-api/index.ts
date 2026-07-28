/* eslint-disable @typescript-eslint/no-explicit-any */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getResendEnv, renderSimpliaEmail, sendResendEmail } from "../_shared/resend.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient>;

const HELP_EVENTS = new Set([
    "help_center_viewed",
    "tutorial_video_clicked",
    "faq_category_opened",
    "faq_item_opened",
    "support_contact_clicked",
]);
const CONTENT_STATUSES = new Set(["draft", "published", "future", "archived"]);
const HELP_CATEGORIES = new Set(["start", "onboarding", "integrations", "dashboard", "billing", "team", "settings", "support"]);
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
const SUPPORT_MODULES = new Set(["Acceso", "Dashboard", "Seguimiento", "Conversaciones", "Reportes", "Facturación", "Equipo", "Integraciones", "Otro"]);
const SUPPORT_EMAIL_FALLBACK = "justin.gomezcoello@simpliaconsulting.com";
const ALLOWED_ATTACHMENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "application/pdf", "video/mp4"]);
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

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
    const organizationId = (isPlatformAdminProfile && adminViewOrganizationId)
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
    }

    return {
        userId: userData.user.id,
        organizationId,
        role: membershipRole || profileRole,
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

const nextBusinessDay = (parts: { year: number; month: number; day: number; hour: number; minute: number }) => {
    let cursor = new Date(Date.UTC(parts.year, parts.month, parts.day + 1, 0, 0, 0));
    while ([0, 6].includes(cursor.getUTCDay())) cursor = new Date(cursor.getTime() + 86400000);
    return {
        year: cursor.getUTCFullYear(),
        month: cursor.getUTCMonth(),
        day: cursor.getUTCDate(),
        hour: 9,
        minute: 0,
    };
};

const normalizeBusinessStart = (date: Date) => {
    const local = new Date(date.getTime() - (5 * 60 * 60 * 1000));
    let parts = {
        year: local.getUTCFullYear(),
        month: local.getUTCMonth(),
        day: local.getUTCDate(),
        hour: local.getUTCHours(),
        minute: local.getUTCMinutes(),
    };
    const dayOfWeek = local.getUTCDay();
    if ([0, 6].includes(dayOfWeek)) {
        while ([0, 6].includes(new Date(Date.UTC(parts.year, parts.month, parts.day)).getUTCDay())) {
            parts = nextBusinessDay({ ...parts, day: parts.day - 1 });
        }
    } else if (parts.hour < 9) {
        parts.hour = 9;
        parts.minute = 0;
    } else if (parts.hour >= 18) {
        parts = nextBusinessDay(parts);
    }
    return parts;
};

const fromEcuadorParts = (parts: { year: number; month: number; day: number; hour: number; minute: number }) =>
    new Date(Date.UTC(parts.year, parts.month, parts.day, parts.hour + 5, parts.minute, 0));

const addBusinessHours = (date: Date, hours: number): Date => {
    let parts = normalizeBusinessStart(date);
    if (hours <= 0) return fromEcuadorParts({ ...parts, hour: 18, minute: 0 });

    let remainingMinutes = hours * 60;
    while (remainingMinutes > 0) {
        const availableMinutes = ((18 - parts.hour) * 60) - parts.minute;
        if (remainingMinutes <= availableMinutes) {
            const totalMinutes = (parts.hour * 60) + parts.minute + remainingMinutes;
            parts.hour = Math.floor(totalMinutes / 60);
            parts.minute = totalMinutes % 60;
            remainingMinutes = 0;
        } else {
            remainingMinutes -= Math.max(availableMinutes, 0);
            parts = nextBusinessDay(parts);
        }
    }
    return fromEcuadorParts(parts);
};

const ticketDueDates = (createdAt: Date, priority: string) => {
    const firstResponseHours: Record<string, number> = { p0: 1, p1: 4, p2: 9, p3: 18 };
    const resolutionHours: Record<string, number> = { p0: 0, p1: 9, p2: 18, p3: 27 };
    return {
        firstResponseDueAt: addBusinessHours(createdAt, firstResponseHours[priority] ?? 9).toISOString(),
        resolutionDueAt: addBusinessHours(createdAt, resolutionHours[priority] ?? 18).toISOString(),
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

    const enabled = Boolean((settings as UnknownRecord | null)?.is_enabled);
    if (!enabled) {
        return {
            enabled: false,
            minimum_published_videos: asNumber((settings as UnknownRecord | null)?.minimum_published_videos, 12),
            organization_name: cleanText((organization as UnknownRecord | null)?.name),
            videos: [],
            faqs: [],
            channel: channels,
        };
    }

    const [{ data: videos, error: videosError }, { data: faqs, error: faqsError }] = await Promise.all([
        supabase.from("help_videos").select("*").eq("status", "published").order("display_order"),
        supabase.from("help_faq_items").select("*").eq("status", "published").order("display_order"),
    ]);
    if (videosError) throw new Error(videosError.message);
    if (faqsError) throw new Error(faqsError.message);

    const roleFilter = (row: UnknownRecord) => asArray(row.audience_roles).map(cleanText).includes(profile.role || "");
    return {
        enabled: true,
        minimum_published_videos: asNumber((settings as UnknownRecord | null)?.minimum_published_videos, 12),
        organization_name: cleanText((organization as UnknownRecord | null)?.name),
        videos: ((videos ?? []) as UnknownRecord[]).filter(roleFilter),
        faqs: ((faqs ?? []) as UnknownRecord[]).filter(roleFilter),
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
    const category = ({
        "Seguimiento": "followup",
        "Conversaciones": "conversations",
        "Reportes": "reports",
        "Facturación": "billing",
        "Integraciones": "configuration",
    } as Record<string, string>)[module] ?? "platform_usage";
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
    }).select("id, ticket_number").single();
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
        const resendEnv = getResendEnv();
        if (!resendEnv) throw new Error("RESEND_API_KEY no está configurada.");
        await sendResendEmail({
            apiKey: resendEnv.apiKey,
            from: resendEnv.from,
            to: [supportEmail],
            subject: `[${ticket.ticket_number}] Soporte SimpliaLeads · ${organizationName} · ${module}`,
            html: renderSimpliaEmail({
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
        ticket_number: cleanText(ticket.ticket_number),
        email_sent: emailSent,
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
        overdue_tickets: open.filter((ticket) => {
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

const adminWorkspace = async (supabase: SupabaseClient) => {
    const since = new Date(Date.now() - (30 * 86400000)).toISOString();
    const [settingsResult, videosResult, faqsResult, ticketsResult, channelsResult, eventsResult, updatesResult, attachmentsResult, organizationsResult, staffResult] = await Promise.all([
        supabase.from("help_center_settings").select("*").eq("id", "default").maybeSingle(),
        supabase.from("help_videos").select("*").order("display_order"),
        supabase.from("help_faq_items").select("*").order("category").order("display_order"),
        supabase.from("support_tickets").select("*, organizations(name)").order("created_at", { ascending: false }),
        supabase.from("support_channels").select("*, organizations(name)").order("created_at", { ascending: false }),
        supabase.from("help_center_events").select("event_name, created_at").gte("created_at", since),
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
    if (status === "published" && (!videoUrl || !/^https:\/\/(www\.)?loom\.com\/(share|embed)\//i.test(videoUrl))) {
        throw new Error("Un video publicado necesita una URL válida de Loom.");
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
    await supabase.from("support_ticket_updates").insert({
        ticket_id: data.id,
        actor_user_id: profile.userId,
        update_type: "created",
        body: "Ticket creado.",
    });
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
    if (body.priority !== undefined && priority !== cleanText(current.priority)) {
        updates.priority = priority;
        Object.assign(updates, {
            first_response_due_at: ticketDueDates(new Date(current.created_at), priority).firstResponseDueAt,
            resolution_due_at: ticketDueDates(new Date(current.created_at), priority).resolutionDueAt,
        });
        changeMetadata.priority = { from: current.priority, to: priority };
    }
    if (body.status !== undefined && status !== cleanText(current.status)) {
        updates.status = status;
        changeMetadata.status = { from: current.status, to: status };
        if (status === "resolved" && !current.resolved_at) updates.resolved_at = new Date().toISOString();
        if (status === "closed" && !current.closed_at) updates.closed_at = new Date().toISOString();
    }
    if (asBoolean(body.markFirstResponded) && !current.first_responded_at) updates.first_responded_at = new Date().toISOString();
    for (const [inputKey, dbKey] of [
        ["shouldBeFaq", "should_be_faq"],
        ["shouldBeVideo", "should_be_video"],
        ["shouldBeBug", "should_be_bug"],
        ["shouldBeImprovement", "should_be_improvement"],
    ]) {
        if (body[inputKey] !== undefined) updates[dbKey] = asBoolean(body[inputKey]);
    }

    const { data, error } = await supabase.from("support_tickets").update(updates).eq("id", ticketId).select("*").single();
    if (error) throw new Error(error.message);
    const updateType = changeMetadata.status
        ? (["resolved", "closed"].includes(status) ? "resolution" : "status_change")
        : changeMetadata.priority
            ? "priority_change"
            : "assignment";
    await supabase.from("support_ticket_updates").insert({
        ticket_id: ticketId,
        actor_user_id: profile.userId,
        update_type: updateType,
        body: nullableText(body.updateNote, 4000),
        metadata: changeMetadata,
    });
    return data;
};

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Faltan variables de entorno de Supabase.");
        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = await req.json().catch(() => ({} as UnknownRecord));
        const adminViewOrganizationId = cleanText(req.headers.get("x-admin-view-organization")) || null;
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!profile) return jsonResponse({ ok: false, error: "Sesión no válida." }, { status: 401 });
        const action = cleanText(body.action);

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

        const admin = requirePlatformAdmin(profile);

        if (action === "admin_get_support_workspace") {
            return jsonResponse({ ok: true, ...(await adminWorkspace(supabase)) });
        }

        if (action === "admin_update_help_settings") {
            const isEnabled = asBoolean(body.isEnabled);
            const minimumPublishedVideos = Math.max(12, asNumber(body.minimumPublishedVideos, 12));
            const supportEmail = nullableText(body.supportEmail, 240);
            if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
                throw new Error("El correo de soporte no es válido.");
            }
            if (isEnabled) {
                const [{ data: publishedVideos, error: videosError }, { count: publishedFaqCount, error: faqsError }] = await Promise.all([
                    supabase.from("help_videos").select("video_url").eq("status", "published"),
                    supabase.from("help_faq_items").select("id", { count: "exact", head: true }).eq("status", "published"),
                ]);
                if (videosError) throw new Error(videosError.message);
                if (faqsError) throw new Error(faqsError.message);
                const validPublishedVideoCount = ((publishedVideos ?? []) as UnknownRecord[])
                    .filter((video) => /^https:\/\/(www\.)?loom\.com\/(share|embed)\//i.test(cleanText(video.video_url))).length;
                if (validPublishedVideoCount < minimumPublishedVideos) {
                    throw new Error(`Publica al menos ${minimumPublishedVideos} videos con URL de Loom antes de activar el Centro de Ayuda.`);
                }
                if ((publishedFaqCount ?? 0) < 1) {
                    throw new Error("Publica al menos una pregunta frecuente antes de activar el Centro de Ayuda.");
                }
            }
            const { data, error } = await supabase.from("help_center_settings").update({
                is_enabled: isEnabled,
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
            const { data, error } = await supabase.from("support_ticket_attachments").insert({
                ticket_id: ticketId,
                storage_path: storagePath,
                file_name: fileName,
                content_type: contentType,
                size_bytes: sizeBytes,
                uploaded_by: admin.userId,
            }).select("*").single();
            if (error) throw new Error(error.message);
            await supabase.from("support_ticket_updates").insert({
                ticket_id: ticketId,
                actor_user_id: admin.userId,
                update_type: "attachment",
                body: `Adjunto agregado: ${fileName}`,
            });
            return jsonResponse({ ok: true, item: data });
        }

        if (action === "admin_get_attachment_url") {
            const attachmentId = cleanText(body.attachmentId);
            const { data: attachment, error: attachmentError } = await supabase.from("support_ticket_attachments").select("storage_path").eq("id", attachmentId).single();
            if (attachmentError) throw new Error(attachmentError.message);
            const { data, error } = await supabase.storage.from("support-attachments").createSignedUrl(attachment.storage_path, 300);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, url: data.signedUrl });
        }

        return jsonResponse({ ok: false, error: "Acción no soportada." }, { status: 400 });
    } catch (error) {
        const message = error instanceof Error ? error.message : "No se pudo completar la solicitud.";
        const status = message.startsWith("Solo el equipo interno") ? 403 : 400;
        return jsonResponse({ ok: false, error: message }, { status });
    }
});
