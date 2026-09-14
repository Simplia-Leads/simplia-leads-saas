import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { toJson } from "../_shared/db-typing.ts";
import type { Database } from "../_shared/database.types.ts";
import {
    getResendEnv,
    renderSimpliaEmail,
    sendResendEmail,
} from "../_shared/resend.ts";
import {
    classifyIncidentNotification,
    hasExpectedServiceRoleClaims,
    nextMonitorFailureState,
    parseBetterStackStatus,
    providerUpdateFingerprintInput,
    shouldNotifyIncidentUpdate,
    type ParsedProviderIncident,
    type ProviderAggregateStatus,
} from "./providerStatusModel.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { withPostgrestRetry } from "../_shared/postgrest-retry.ts";

// Fase D del RBAC interno: técnico administra, cualquiera con visión general
// (view_analytics) solo consulta el panel. Ver docs/admin/RBAC_INTERNO_SIMPLIALEADS.md.
const PROVIDER_STATUS_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    admin_get_dashboard: ["manage_operations", "view_analytics"],
    admin_update_settings: ["manage_operations"],
    admin_manual_sync: ["manage_operations"],
    admin_acknowledge_incident: ["manage_operations"],
    admin_assign_incident: ["manage_operations"],
    admin_publish_customer_notice: ["manage_operations"],
    admin_close_customer_notice: ["manage_operations"],
    admin_send_test_email: ["manage_operations"],
};

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-view-organization",
};

type UnknownRecord = Record<string, unknown>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

interface AuthProfile {
    userId: string;
    organizationId: string | null;
    isPlatformAdmin: boolean;
}

interface ProviderSourceRow extends UnknownRecord {
    id: string;
    provider_key: string;
    display_name: string;
    status_page_url: string;
    json_url: string;
    is_enabled: boolean;
    email_notifications_enabled: boolean;
    aggregate_status: ProviderAggregateStatus;
    initialized_at: string | null;
    last_success_at: string | null;
    failure_alert_open: boolean;
    consecutive_failures: number;
}

const cleanText = (value: unknown, max = 10000): string => String(value ?? "").trim().slice(0, max);
const nullableText = (value: unknown, max = 10000): string | null => cleanText(value, max) || null;
const asBoolean = (value: unknown): boolean => value === true;
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const asRecord = (value: unknown): UnknownRecord =>
    value !== null && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const escapeHtml = (value: unknown): string => cleanText(value)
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

const sha256 = async (value: string): Promise<string> => {
    const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

const providerTemplateId = (eventType: string) => ({
    bootstrap_active: "OPS-INCIDENT-ACTIVE",
    incident_new: "OPS-INCIDENT-NEW",
    incident_update: "OPS-INCIDENT-UPDATE",
    incident_resolved: "OPS-INCIDENT-RESOLVED",
    monitor_failure: "OPS-MONITOR-FAILURE",
    monitor_recovered: "OPS-MONITOR-RECOVERED",
    test: "OPS-MONITOR-TEST",
} as Record<string, string>)[eventType] || "OPS-PROVIDER-STATUS";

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
    const row = asRecord(profile);
    const isPlatformAdmin = cleanText(row.role) === "platform_admin";
    return {
        userId: userData.user.id,
        organizationId: isPlatformAdmin && adminViewOrganizationId
            ? adminViewOrganizationId
            : nullableText(row.current_organization_id, 80),
        isPlatformAdmin,
    };
};

const requirePlatformAdmin = (profile: AuthProfile | null): AuthProfile => {
    if (!profile?.isPlatformAdmin) throw new Error("Solo el equipo interno de Simplia puede realizar esta acción.");
    return profile;
};

const statusLabel = (status: string): string => ({
    operational: "Operativo",
    degraded: "Degradado",
    downtime: "Caído",
    maintenance: "Mantenimiento",
    resolved: "Resuelto",
    unknown: "Sin verificar",
}[status] || "Sin verificar");

const getChatwootSource = async (supabase: SupabaseClient): Promise<ProviderSourceRow> => {
    const { data, error } = await withPostgrestRetry(() => supabase
        .from("provider_status_sources")
        .select("*")
        .eq("provider_key", "chatwoot")
        .single());
    if (error) throw new Error(error.message);
    return data as ProviderSourceRow;
};

const getActiveRecipients = async (supabase: SupabaseClient, sourceId: string): Promise<string[]> => {
    const { data, error } = await supabase
        .from("provider_status_notification_recipients")
        .select("email")
        .eq("source_id", sourceId)
        .eq("is_active", true)
        .order("email");
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => cleanText((row as UnknownRecord).email).toLowerCase()).filter(Boolean);
};

const queueNotification = async (
    supabase: SupabaseClient,
    source: ProviderSourceRow,
    params: {
        eventKey: string;
        eventType: string;
        subject: string;
        title: string;
        bodyHtml: string;
        eyebrow?: string;
        incidentId?: string | null;
        updateId?: string | null;
        force?: boolean;
    },
): Promise<boolean> => {
    const recipients = await getActiveRecipients(supabase, source.id);
    const suppressed = !params.force && (!source.email_notifications_enabled || recipients.length === 0);
    const { error } = await supabase.from("provider_status_notification_deliveries").insert({
        source_id: source.id,
        incident_id: params.incidentId || null,
        update_id: params.updateId || null,
        event_key: params.eventKey,
        event_type: params.eventType,
        status: suppressed ? "suppressed" : "pending",
        recipients,
        payload: {
            subject: params.subject,
            title: params.title,
            bodyHtml: params.bodyHtml,
            eyebrow: params.eyebrow || "Estado de proveedores",
        },
    });
    if (error?.code === "23505") return false;
    if (error) throw new Error(error.message);
    return !suppressed;
};

const legacyEmailBodyToParagraphs = (bodyHtml: string): string[] => {
    const normalized = bodyHtml
        .trim()
        .replace(/<div\b/gi, "<span")
        .replace(/<\/div>/gi, "</span>")
        .replace(/^<p\b[^>]*>/i, "")
        .replace(/<\/p>$/i, "");
    return normalized
        .split(/<\/p>\s*<p\b[^>]*>/i)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean);
};

const processNotificationOutbox = async (supabase: SupabaseClient, sourceId: string): Promise<void> => {
    const { data, error } = await supabase
        .from("provider_status_notification_deliveries")
        .select("*")
        .eq("source_id", sourceId)
        .in("status", ["pending", "failed"])
        .lt("attempts", 3)
        .order("created_at")
        .limit(20);
    if (error) throw new Error(error.message);
    const resend = getResendEnv();

    for (const raw of data ?? []) {
        const delivery = raw as UnknownRecord;
        const id = cleanText(delivery.id);
        const attempts = Number(delivery.attempts || 0) + 1;
        await supabase.from("provider_status_notification_deliveries")
            .update({ status: "sending", attempts, last_error: null })
            .eq("id", id);
        try {
            if (!resend) throw new Error("RESEND_API_KEY no está configurada.");
            const payload = asRecord(delivery.payload);
            const templateId = providerTemplateId(cleanText(delivery.event_type));
            const recipients = asArray(delivery.recipients).map((item) => cleanText(item)).filter(Boolean);
            if (recipients.length === 0) throw new Error("No hay destinatarios técnicos activos.");
            const bodyParagraphs = legacyEmailBodyToParagraphs(cleanText(payload.bodyHtml, 30000));
            const result = await sendResendEmail({
                ...resend,
                to: recipients,
                subject: cleanText(payload.subject, 240),
                html: renderSimpliaEmail({
                    templateId,
                    audience: "internal",
                    preheader: `${cleanText(payload.eyebrow, 100) || "Estado de proveedores"}: ${cleanText(payload.title, 240)}`,
                    eyebrow: cleanText(payload.eyebrow, 100) || "ESTADO DE PROVEEDORES",
                    senderRole: "operations",
                    brandMode: "internal",
                    title: cleanText(payload.title, 240),
                    paragraphsHtml: bodyParagraphs,
                    footnote: "Aviso interno del monitor de proveedores de SimpliaLeads.",
                }),
                templateId,
                audience: "internal",
                senderRole: "operations",
                brandMode: "internal",
                idempotencyKey: `provider-${(await sha256(cleanText(delivery.event_key))).slice(0, 40)}`,
                tags: [{ name: "category", value: "provider-status" }, { name: "event", value: cleanText(delivery.event_type) }],
            });
            await supabase.from("provider_status_notification_deliveries").update({
                status: "sent",
                resend_email_id: result.id,
                sent_at: new Date().toISOString(),
                last_error: null,
            }).eq("id", id);
        } catch (sendError) {
            await supabase.from("provider_status_notification_deliveries").update({
                status: "failed",
                last_error: sendError instanceof Error ? sendError.message : String(sendError),
            }).eq("id", id);
        }
    }
};

const incidentEmailBody = (incident: ParsedProviderIncident, latestMessage?: string): string => `
    <p><strong>Estado:</strong> ${escapeHtml(statusLabel(incident.status))}</p>
    <p><strong>Servicios afectados:</strong> ${escapeHtml(incident.affectedComponents.join(", ") || "No especificados")}</p>
    ${latestMessage ? `<div style="margin:16px 0;padding:14px;border-left:4px solid #773AFB;background:#FBFAFF;white-space:pre-wrap">${escapeHtml(latestMessage)}</div>` : ""}
    <p><a href="${escapeHtml(incident.sourceUrl)}">Abrir publicación oficial de Chatwoot</a></p>
`;

const queueIncidentNotification = async (
    supabase: SupabaseClient,
    source: ProviderSourceRow,
    incidentDbId: string,
    incident: ParsedProviderIncident,
    eventType: "bootstrap_active" | "incident_new" | "incident_update" | "incident_resolved",
    updateDbId?: string | null,
    updateExternalId?: string,
    updateHash?: string,
): Promise<void> => {
    const latestMessage = incident.updates.at(-1)?.message || "";
    const state = statusLabel(incident.status);
    const eventSuffix = eventType === "incident_update"
        ? `${updateExternalId || "update"}:${updateHash || "unknown"}`
        : eventType;
    await queueNotification(supabase, source, {
        eventKey: `${source.provider_key}:${incident.externalId}:${eventSuffix}`,
        eventType,
        incidentId: incidentDbId,
        updateId: updateDbId || null,
        subject: `[SimpliaLeads][${source.display_name}][${state}] ${incident.title}`,
        title: incident.title,
        eyebrow: `${source.display_name} · ${state}`,
        bodyHtml: incidentEmailBody(incident, latestMessage),
    });
};

const recordMonitorFailure = async (
    supabase: SupabaseClient,
    source: ProviderSourceRow,
    runId: string,
    triggerType: "cron" | "manual",
    error: unknown,
): Promise<void> => {
    const message = error instanceof Error ? error.message : String(error);
    const failureState = nextMonitorFailureState(Number(source.consecutive_failures || 0), source.failure_alert_open);
    const { consecutiveFailures } = failureState;
    const alertNow = failureState.shouldAlert;
    await Promise.all([
        supabase.from("provider_status_sync_runs").update({
            status: "error",
            finished_at: new Date().toISOString(),
            error_message: message.slice(0, 4000),
            counters: { triggerType },
        }).eq("id", runId),
        supabase.from("provider_status_sources").update({
            last_checked_at: new Date().toISOString(),
            last_failure_at: new Date().toISOString(),
            consecutive_failures: consecutiveFailures,
            failure_alert_open: alertNow || source.failure_alert_open,
            last_error: message.slice(0, 4000),
        }).eq("id", source.id),
    ]);
    if (alertNow) {
        await queueNotification(supabase, source, {
            eventKey: `${source.provider_key}:monitor-failure:${consecutiveFailures}:${new Date().toISOString().slice(0, 16)}`,
            eventType: "monitor_failure",
            subject: `[SimpliaLeads][${source.display_name}][Sin verificar] El monitor falló 3 veces`,
            title: `No se puede verificar ${source.display_name}`,
            bodyHtml: `<p>El monitor acumula <strong>${consecutiveFailures} fallos consecutivos</strong> (al menos 15 minutos sin confirmación).</p><p><strong>Error:</strong> ${escapeHtml(message)}</p>`,
        });
        await processNotificationOutbox(supabase, source.id);
    }
};

const synchronizeChatwoot = async (
    supabase: SupabaseClient,
    triggerType: "cron" | "manual",
): Promise<{ runId: string; counters: Record<string, number> }> => {
    const source = await getChatwootSource(supabase);
    const { data: run, error: runError } = await supabase.from("provider_status_sync_runs").insert({
        source_id: source.id,
        trigger_type: triggerType,
        status: "running",
    }).select("id").single();
    if (runError) throw new Error(runError.message);
    const runId = cleanText((run as UnknownRecord).id);

    try {
        if (!source.is_enabled && triggerType === "cron") {
            await supabase.from("provider_status_sync_runs").update({
                status: "success",
                finished_at: new Date().toISOString(),
                counters: { skipped: 1 },
            }).eq("id", runId);
            return { runId, counters: { skipped: 1 } };
        }

        const response = await fetch(source.json_url, {
            headers: { Accept: "application/json", "User-Agent": "SimpliaLeads-Provider-Monitor/1.0" },
            signal: AbortSignal.timeout(20_000),
        });
        if (!response.ok) throw new Error(`Better Stack respondió HTTP ${response.status}.`);
        const payload = await response.json();
        const parsed = parseBetterStackStatus(payload, source.status_page_url);
        const isBootstrap = !source.initialized_at;

        const [{ data: previousIncidents, error: incidentsReadError }, { data: previousUpdates, error: updatesReadError }] = await Promise.all([
            supabase.from("provider_status_incidents").select("id, external_id, status").eq("source_id", source.id),
            supabase.from("provider_status_updates")
                .select("id, incident_id, external_id, content_hash, provider_status_incidents!inner(source_id)")
                .eq("provider_status_incidents.source_id", source.id),
        ]);
        if (incidentsReadError) throw new Error(incidentsReadError.message);
        if (updatesReadError) throw new Error(updatesReadError.message);
        const previousIncidentMap = new Map(
            (previousIncidents ?? []).map((row) => {
                const item = row as UnknownRecord;
                return [cleanText(item.external_id), { id: cleanText(item.id), status: cleanText(item.status) }];
            }),
        );
        const previousUpdateKeys = new Set(
            (previousUpdates ?? []).map((row) => {
                const item = row as UnknownRecord;
                return `${cleanText(item.incident_id)}:${cleanText(item.external_id)}:${cleanText(item.content_hash)}`;
            }),
        );

        if (parsed.components.length > 0) {
            const { error } = await supabase.from("provider_status_components").upsert(
                parsed.components.map((component) => ({
                    source_id: source.id,
                    external_id: component.externalId,
                    section_external_id: component.sectionExternalId,
                    section_name: component.sectionName,
                    section_position: component.sectionPosition,
                    public_name: component.publicName,
                    position: component.position,
                    availability: component.availability,
                    current_status: component.status,
                    source_payload: toJson(component.sourcePayload),
                    last_seen_at: new Date().toISOString(),
                })),
                { onConflict: "source_id,external_id" },
            );
            if (error) throw new Error(error.message);
        }

        let newIncidents = 0;
        let newUpdates = 0;
        let resolvedIncidents = 0;
        for (const incident of parsed.incidents) {
            const previous = previousIncidentMap.get(incident.externalId);
            const { data: incidentRow, error: incidentError } = await supabase
                .from("provider_status_incidents")
                .upsert({
                    source_id: source.id,
                    external_id: incident.externalId,
                    title: incident.title,
                    report_type: incident.reportType,
                    status: incident.status,
                    starts_at: incident.startsAt,
                    ends_at: incident.endsAt,
                    source_url: incident.sourceUrl,
                    affected_components: incident.affectedComponents,
                    last_seen_at: new Date().toISOString(),
                    resolved_at: incident.status === "resolved" ? incident.endsAt || new Date().toISOString() : null,
                    source_payload: toJson(incident.sourcePayload),
                }, { onConflict: "source_id,external_id" })
                .select("id")
                .single();
            if (incidentError) throw new Error(incidentError.message);
            const incidentDbId = cleanText((incidentRow as UnknownRecord).id);
            const isNewIncident = !previous;
            const justResolved = Boolean(previous && previous.status !== "resolved" && incident.status === "resolved");
            if (isNewIncident) newIncidents += 1;
            if (justResolved) resolvedIncidents += 1;

            const newVersions: Array<{ id: string; externalId: string; hash: string }> = [];
            for (const update of incident.updates) {
                const hash = await sha256(providerUpdateFingerprintInput(incident.externalId, update));
                const key = `${incidentDbId}:${update.externalId}:${hash}`;
                const existed = previousUpdateKeys.has(key);
                const { data: updateRow, error: updateError } = await supabase
                    .from("provider_status_updates")
                    .upsert({
                        incident_id: incidentDbId,
                        external_id: update.externalId,
                        content_hash: hash,
                        message: update.message,
                        published_at: update.publishedAt,
                        affected_components: toJson(update.affectedComponents),
                        source_payload: toJson(update.sourcePayload),
                    }, { onConflict: "incident_id,external_id,content_hash", ignoreDuplicates: true })
                    .select("id")
                    .maybeSingle();
                if (updateError) throw new Error(updateError.message);
                if (!existed && updateRow) {
                    newUpdates += 1;
                    newVersions.push({
                        id: cleanText((updateRow as UnknownRecord).id),
                        externalId: update.externalId,
                        hash,
                    });
                }
            }

            const incidentEvent = classifyIncidentNotification({
                isBootstrap,
                previousStatus: (previous?.status || null) as ParsedProviderIncident["status"] | null,
                currentStatus: incident.status,
            });
            if (incidentEvent) {
                await queueIncidentNotification(supabase, source, incidentDbId, incident, incidentEvent);
            } else {
                for (const version of newVersions) {
                    if (shouldNotifyIncidentUpdate({
                        isBootstrap,
                        incidentIsNew: isNewIncident,
                        incidentJustResolved: justResolved,
                        updateVersionExists: false,
                    })) {
                        await queueIncidentNotification(
                            supabase,
                            source,
                            incidentDbId,
                            incident,
                            "incident_update",
                            version.id,
                            version.externalId,
                            version.hash,
                        );
                    }
                }
            }
        }

        const recoveredMonitor = source.failure_alert_open;
        const now = new Date().toISOString();
        const { error: sourceUpdateError } = await supabase.from("provider_status_sources").update({
            aggregate_status: parsed.aggregateStatus,
            source_updated_at: parsed.sourceUpdatedAt,
            last_checked_at: now,
            last_success_at: now,
            consecutive_failures: 0,
            failure_alert_open: false,
            last_error: null,
            initialized_at: source.initialized_at || now,
        }).eq("id", source.id);
        if (sourceUpdateError) throw new Error(sourceUpdateError.message);

        if (recoveredMonitor) {
            await queueNotification(supabase, { ...source, failure_alert_open: false }, {
                eventKey: `${source.provider_key}:monitor-recovered:${now}`,
                eventType: "monitor_recovered",
                subject: `[SimpliaLeads][${source.display_name}][${statusLabel(parsed.aggregateStatus)}] Monitor recuperado`,
                title: `El monitor de ${source.display_name} volvió a responder`,
                bodyHtml: `<p>La verificación volvió a completarse correctamente.</p><p><strong>Estado vigente:</strong> ${escapeHtml(statusLabel(parsed.aggregateStatus))}</p>`,
            });
        }

        const counters = {
            components: parsed.components.length,
            incidents: parsed.incidents.length,
            newIncidents,
            newUpdates,
            resolvedIncidents,
        };
        await Promise.all([
            supabase.from("provider_status_sync_runs").update({
                status: "success",
                finished_at: now,
                http_status: response.status,
                counters,
            }).eq("id", runId),
            supabase.rpc("cleanup_provider_status_sync_runs"),
        ]);
        await processNotificationOutbox(supabase, source.id);
        return { runId, counters };
    } catch (error) {
        await recordMonitorFailure(supabase, source, runId, triggerType, error);
        throw error;
    }
};

const mapSource = (row: UnknownRecord) => ({
    id: cleanText(row.id),
    providerKey: cleanText(row.provider_key),
    displayName: cleanText(row.display_name),
    statusPageUrl: cleanText(row.status_page_url),
    aggregateStatus: cleanText(row.aggregate_status) || "unknown",
    isEnabled: row.is_enabled === true,
    emailNotificationsEnabled: row.email_notifications_enabled === true,
    sourceUpdatedAt: nullableText(row.source_updated_at),
    lastCheckedAt: nullableText(row.last_checked_at),
    lastSuccessAt: nullableText(row.last_success_at),
    lastFailureAt: nullableText(row.last_failure_at),
    consecutiveFailures: Number(row.consecutive_failures || 0),
    lastError: nullableText(row.last_error),
});

const adminDashboard = async (supabase: SupabaseClient) => {
    const source = await getChatwootSource(supabase);
    const [
        componentsResult,
        incidentsResult,
        runsResult,
        recipientsResult,
        adminsResult,
        organizationsResult,
        noticesResult,
        deliveriesResult,
    ] = await Promise.all([
        supabase.from("provider_status_components").select("*").eq("source_id", source.id)
            .order("section_position").order("position"),
        supabase.from("provider_status_incidents").select("*").eq("source_id", source.id)
            .order("starts_at", { ascending: false }).limit(50),
        supabase.from("provider_status_sync_runs").select("*").eq("source_id", source.id)
            .order("started_at", { ascending: false }).limit(20),
        supabase.from("provider_status_notification_recipients").select("*").eq("source_id", source.id).order("email"),
        supabase.from("user_profiles").select("id, email, display_name").eq("role", "platform_admin").order("email"),
        supabase.from("organizations").select("id, name").eq("status", "active").order("name"),
        supabase.from("customer_service_notices").select("*").order("published_at", { ascending: false }).limit(30),
        supabase.from("provider_status_notification_deliveries").select("*").eq("source_id", source.id)
            .order("created_at", { ascending: false }).limit(20),
    ]);
    for (const result of [componentsResult, incidentsResult, runsResult, recipientsResult, adminsResult, organizationsResult, noticesResult, deliveriesResult]) {
        if (result.error) throw new Error(result.error.message);
    }
    const incidents = (incidentsResult.data ?? []) as UnknownRecord[];
    const incidentIds = incidents.map((row) => cleanText(row.id));
    const noticeIds = ((noticesResult.data ?? []) as UnknownRecord[]).map((row) => cleanText(row.id));
    const [updatesResult, targetsResult] = await Promise.all([
        incidentIds.length
            ? supabase.from("provider_status_updates").select("*").in("incident_id", incidentIds).order("published_at")
            : Promise.resolve({ data: [], error: null }),
        noticeIds.length
            ? supabase.from("customer_service_notice_targets").select("*").in("notice_id", noticeIds)
            : Promise.resolve({ data: [], error: null }),
    ]);
    if (updatesResult.error) throw new Error(updatesResult.error.message);
    if (targetsResult.error) throw new Error(targetsResult.error.message);
    const updatesByIncident = new Map<string, UnknownRecord[]>();
    for (const row of (updatesResult.data ?? []) as UnknownRecord[]) {
        const incidentId = cleanText(row.incident_id);
        updatesByIncident.set(incidentId, [...(updatesByIncident.get(incidentId) || []), row]);
    }
    const targetsByNotice = new Map<string, string[]>();
    for (const row of (targetsResult.data ?? []) as UnknownRecord[]) {
        const noticeId = cleanText(row.notice_id);
        targetsByNotice.set(noticeId, [...(targetsByNotice.get(noticeId) || []), cleanText(row.organization_id)]);
    }

    return {
        source: mapSource(source),
        components: ((componentsResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            externalId: cleanText(row.external_id),
            sectionName: cleanText(row.section_name) || "Otros",
            publicName: cleanText(row.public_name),
            availability: row.availability === null ? null : Number(row.availability),
            status: cleanText(row.current_status) || "unknown",
        })),
        incidents: incidents.map((row) => ({
            id: cleanText(row.id),
            externalId: cleanText(row.external_id),
            title: cleanText(row.title),
            status: cleanText(row.status),
            startsAt: nullableText(row.starts_at),
            endsAt: nullableText(row.ends_at),
            sourceUrl: cleanText(row.source_url),
            affectedComponents: asArray(row.affected_components).map((value) => cleanText(value)).filter(Boolean),
            acknowledgedAt: nullableText(row.acknowledged_at),
            acknowledgedBy: nullableText(row.acknowledged_by),
            assignedTo: nullableText(row.assigned_to),
            internalNote: nullableText(row.internal_note),
            updates: (updatesByIncident.get(cleanText(row.id)) || []).map((update) => ({
                id: cleanText(update.id),
                externalId: cleanText(update.external_id),
                message: cleanText(update.message),
                publishedAt: cleanText(update.published_at),
                affectedComponents: asArray(update.affected_components).map((value) => cleanText(value)).filter(Boolean),
            })),
        })),
        syncRuns: ((runsResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            triggerType: cleanText(row.trigger_type),
            status: cleanText(row.status),
            startedAt: cleanText(row.started_at),
            finishedAt: nullableText(row.finished_at),
            httpStatus: row.http_status === null ? null : Number(row.http_status),
            errorMessage: nullableText(row.error_message),
            counters: asRecord(row.counters),
        })),
        recipients: ((recipientsResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            email: cleanText(row.email),
            isActive: row.is_active === true,
        })),
        admins: ((adminsResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            email: cleanText(row.email),
            displayName: nullableText(row.display_name),
        })),
        organizations: ((organizationsResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            name: cleanText(row.name),
        })),
        notices: ((noticesResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            incidentId: nullableText(row.incident_id),
            title: cleanText(row.title),
            message: cleanText(row.message),
            noticeType: cleanText(row.notice_type) || "incident",
            scope: cleanText(row.scope),
            status: cleanText(row.status),
            targetOrganizationIds: targetsByNotice.get(cleanText(row.id)) || [],
            publishedAt: cleanText(row.published_at),
            publishedBy: cleanText(row.published_by),
            closedAt: nullableText(row.closed_at),
            closedBy: nullableText(row.closed_by),
        })),
        deliveries: ((deliveriesResult.data ?? []) as UnknownRecord[]).map((row) => ({
            id: cleanText(row.id),
            eventType: cleanText(row.event_type),
            status: cleanText(row.status),
            recipients: asArray(row.recipients).map((value) => cleanText(value)).filter(Boolean),
            attempts: Number(row.attempts || 0),
            lastError: nullableText(row.last_error),
            createdAt: cleanText(row.created_at),
            sentAt: nullableText(row.sent_at),
        })),
    };
};

const updateSettings = async (supabase: SupabaseClient, admin: AuthProfile, body: UnknownRecord) => {
    const source = await getChatwootSource(supabase);
    const recipients = asArray(body.recipients).map((item) => {
        const row = asRecord(item);
        return { email: cleanText(row.email, 240).toLowerCase(), isActive: row.isActive !== false };
    });
    if (recipients.length === 0) throw new Error("Configura al menos un destinatario técnico.");
    if (recipients.length > 20) throw new Error("Se permiten hasta 20 destinatarios técnicos.");
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const recipient of recipients) {
        if (!emailPattern.test(recipient.email)) throw new Error(`Correo inválido: ${recipient.email}`);
    }
    const uniqueRecipients = [...new Map(recipients.map((row) => [row.email, row])).values()];
    const { error: sourceError } = await supabase.from("provider_status_sources").update({
        is_enabled: body.isEnabled !== false,
        email_notifications_enabled: body.emailNotificationsEnabled !== false,
    }).eq("id", source.id);
    if (sourceError) throw new Error(sourceError.message);
    const { error: upsertError } = await supabase.from("provider_status_notification_recipients").upsert(
        uniqueRecipients.map((recipient) => ({
            source_id: source.id,
            email: recipient.email,
            is_active: recipient.isActive,
            created_by: admin.userId,
        })),
        { onConflict: "source_id,email" },
    );
    if (upsertError) throw new Error(upsertError.message);
    const { data: existingRows, error: existingError } = await supabase
        .from("provider_status_notification_recipients")
        .select("id, email")
        .eq("source_id", source.id);
    if (existingError) throw new Error(existingError.message);
    const keepEmails = new Set(uniqueRecipients.map((recipient) => recipient.email));
    const obsoleteIds = ((existingRows ?? []) as UnknownRecord[])
        .filter((row) => !keepEmails.has(cleanText(row.email).toLowerCase()))
        .map((row) => cleanText(row.id))
        .filter(Boolean);
    if (obsoleteIds.length > 0) {
        const { error: deleteError } = await supabase.from("provider_status_notification_recipients")
            .delete().in("id", obsoleteIds);
        if (deleteError) throw new Error(deleteError.message);
    }
};

const publishNotice = async (supabase: SupabaseClient, admin: AuthProfile, body: UnknownRecord) => {
    const title = cleanText(body.title, 160);
    const message = cleanText(body.message, 4000);
    const scope = cleanText(body.scope);
    const incidentId = nullableText(body.incidentId, 80);
    const targetOrganizationIds = [...new Set(asArray(body.targetOrganizationIds).map((value) => cleanText(value, 80)).filter(Boolean))];
    if (title.length < 3) throw new Error("El título del aviso es obligatorio.");
    if (message.length < 10) throw new Error("El mensaje para clientes debe tener al menos 10 caracteres.");
    if (!["all", "selected"].includes(scope)) throw new Error("El alcance del aviso no es válido.");
    if (scope === "selected" && targetOrganizationIds.length === 0) {
        throw new Error("Selecciona al menos una organización.");
    }
    if (scope === "selected") {
        const { count, error } = await supabase.from("organizations").select("id", { count: "exact", head: true }).in("id", targetOrganizationIds);
        if (error) throw new Error(error.message);
        if ((count || 0) !== targetOrganizationIds.length) throw new Error("Una de las organizaciones seleccionadas no existe.");
    }
    const { data: notice, error: noticeError } = await supabase.from("customer_service_notices").insert({
        incident_id: incidentId,
        title,
        message,
        notice_type: "incident",
        scope,
        published_by: admin.userId,
    }).select("id").single();
    if (noticeError) throw new Error(noticeError.message);
    const noticeId = cleanText((notice as UnknownRecord).id);
    if (scope === "selected") {
        const { error: targetError } = await supabase.from("customer_service_notice_targets").insert(
            targetOrganizationIds.map((organizationId) => ({ notice_id: noticeId, organization_id: organizationId })),
        );
        if (targetError) {
            await supabase.from("customer_service_notices").delete().eq("id", noticeId);
            throw new Error(targetError.message);
        }
    }
    return noticeId;
};

const activeCustomerNotice = async (supabase: SupabaseClient, profile: AuthProfile) => {
    if (!profile.organizationId) return null;
    const { data: notices, error } = await supabase.from("customer_service_notices")
        .select("id, title, message, scope, published_at")
        .eq("status", "active")
        .order("published_at", { ascending: false })
        .limit(50);
    if (error) throw new Error(error.message);
    const rows = (notices ?? []) as UnknownRecord[];
    const selectedIds = rows.filter((row) => cleanText(row.scope) === "selected").map((row) => cleanText(row.id));
    let allowedSelected = new Set<string>();
    if (selectedIds.length > 0) {
        const { data: targets, error: targetError } = await supabase.from("customer_service_notice_targets")
            .select("notice_id")
            .eq("organization_id", profile.organizationId)
            .in("notice_id", selectedIds);
        if (targetError) throw new Error(targetError.message);
        allowedSelected = new Set((targets ?? []).map((row) => cleanText((row as UnknownRecord).notice_id)));
    }
    const notice = rows.find((row) => cleanText(row.scope) === "all" || allowedSelected.has(cleanText(row.id)));
    return notice ? {
        id: cleanText(notice.id),
        title: cleanText(notice.title),
        message: cleanText(notice.message),
        publishedAt: cleanText(notice.published_at),
    } : null;
};

Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Faltan variables de entorno de Supabase.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const body = asRecord(await req.json().catch(() => ({})));
        const action = cleanText(body.action);
        const bearer = cleanText(req.headers.get("Authorization")).replace(/^Bearer\s+/i, "");

        if (action === "sync") {
            const projectRef = (() => {
                try {
                    return new URL(supabaseUrl).hostname.split(".")[0] || "";
                } catch {
                    return "";
                }
            })();
            const hasServiceRole = bearer === serviceRoleKey
                || hasExpectedServiceRoleClaims(
                    bearer,
                    `${supabaseUrl.replace(/\/+$/, "")}/auth/v1`,
                    projectRef,
                );
            if (!bearer || !hasServiceRole) {
                return jsonResponse({ ok: false, error: "El cron requiere el bearer de servicio dedicado." }, { status: 401 });
            }
            try {
                const result = await synchronizeChatwoot(supabase, "cron");
                await recordCronHeartbeat(supabase, "provider-status-chatwoot", 5, true, null, null);
                return jsonResponse({ ok: true, ...result });
            } catch (syncError) {
                const message = syncError instanceof Error ? syncError.message : String(syncError);
                await recordCronHeartbeat(supabase, "provider-status-chatwoot", 5, false, message).catch(() => { /* nunca tapar el error real */ });
                throw syncError;
            }
        }

        const adminViewOrganizationId = nullableText(req.headers.get("x-admin-view-organization"), 80);
        const profile = await getAuthProfile(supabase, req.headers.get("Authorization"), adminViewOrganizationId);
        if (!profile) return jsonResponse({ ok: false, error: "Sesión no válida." }, { status: 401 });

        if (action === "get_active_customer_notice") {
            return jsonResponse({ ok: true, notice: await activeCustomerNotice(supabase, profile) });
        }

        const admin = requirePlatformAdmin(profile);
        requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, admin.userId), action, PROVIDER_STATUS_ACTION_CAPABILITIES);
        if (action === "admin_get_dashboard") {
            return jsonResponse({ ok: true, dashboard: await adminDashboard(supabase) });
        }
        if (action === "admin_update_settings") {
            await updateSettings(supabase, admin, body);
            return jsonResponse({ ok: true });
        }
        if (action === "admin_manual_sync") {
            return jsonResponse({ ok: true, ...(await synchronizeChatwoot(supabase, "manual")) });
        }
        if (action === "admin_acknowledge_incident") {
            const incidentId = cleanText(body.incidentId, 80);
            if (!incidentId) throw new Error("Falta el incidente.");
            const { error } = await supabase.from("provider_status_incidents").update({
                acknowledged_at: new Date().toISOString(),
                acknowledged_by: admin.userId,
                internal_note: nullableText(body.internalNote, 4000),
            }).eq("id", incidentId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }
        if (action === "admin_assign_incident") {
            const incidentId = cleanText(body.incidentId, 80);
            const assignedTo = nullableText(body.assignedTo, 80);
            if (!incidentId) throw new Error("Falta el incidente.");
            if (assignedTo) {
                const { count, error } = await supabase.from("user_profiles").select("id", { count: "exact", head: true })
                    .eq("id", assignedTo).eq("role", "platform_admin");
                if (error) throw new Error(error.message);
                if (count !== 1) throw new Error("El responsable debe ser platform_admin.");
            }
            const { error } = await supabase.from("provider_status_incidents").update({ assigned_to: assignedTo }).eq("id", incidentId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }
        if (action === "admin_publish_customer_notice") {
            return jsonResponse({ ok: true, noticeId: await publishNotice(supabase, admin, body) });
        }
        if (action === "admin_close_customer_notice") {
            const noticeId = cleanText(body.noticeId, 80);
            if (!noticeId) throw new Error("Falta el aviso.");
            const publishResolution = asBoolean(body.publishResolution);
            const finalTitle = cleanText(body.finalTitle, 160);
            const finalMessage = cleanText(body.finalMessage, 4000);
            if (publishResolution && (finalTitle.length < 3 || finalMessage.length < 10)) {
                throw new Error("Confirma el título y el mensaje final para clientes.");
            }
            const { data: currentNotice, error: readError } = await supabase.from("customer_service_notices")
                .select("*").eq("id", noticeId).eq("status", "active").single();
            if (readError) throw new Error(readError.message);
            const current = currentNotice as UnknownRecord;
            const { data: currentTargets, error: targetsError } = await supabase
                .from("customer_service_notice_targets")
                .select("organization_id")
                .eq("notice_id", noticeId);
            if (targetsError) throw new Error(targetsError.message);
            const { error } = await supabase.from("customer_service_notices").update({
                status: "closed",
                closed_at: new Date().toISOString(),
                closed_by: admin.userId,
            }).eq("id", noticeId).eq("status", "active");
            if (error) throw new Error(error.message);
            if (publishResolution) {
                try {
                    const { data: resolutionNotice, error: resolutionError } = await supabase
                        .from("customer_service_notices")
                        .insert({
                            incident_id: nullableText(current.incident_id, 80),
                            title: finalTitle,
                            message: finalMessage,
                            notice_type: "resolution",
                            scope: cleanText(current.scope),
                            published_by: admin.userId,
                        })
                        .select("id")
                        .single();
                    if (resolutionError) throw new Error(resolutionError.message);
                    const resolutionId = cleanText((resolutionNotice as UnknownRecord).id);
                    const targetIds = ((currentTargets ?? []) as UnknownRecord[])
                        .map((row) => cleanText(row.organization_id))
                        .filter(Boolean);
                    if (targetIds.length > 0) {
                        const { error: copyError } = await supabase.from("customer_service_notice_targets")
                            .insert(targetIds.map((organizationId) => ({
                                notice_id: resolutionId,
                                organization_id: organizationId,
                            })));
                        if (copyError) throw new Error(copyError.message);
                    }
                } catch (resolutionError) {
                    await supabase.from("customer_service_notices").update({
                        status: "active",
                        closed_at: null,
                        closed_by: null,
                    }).eq("id", noticeId);
                    throw resolutionError;
                }
            }
            return jsonResponse({ ok: true });
        }
        if (action === "admin_send_test_email") {
            const source = await getChatwootSource(supabase);
            const eventKey = `${source.provider_key}:test:${crypto.randomUUID()}`;
            const queued = await queueNotification(supabase, source, {
                eventKey,
                eventType: "test",
                subject: `[SimpliaLeads][${source.display_name}][Prueba] Monitor de proveedores`,
                title: "Correo técnico de prueba",
                bodyHtml: "<p>La lista técnica del monitor de proveedores está configurada correctamente.</p>",
                force: true,
            });
            if (queued) await processNotificationOutbox(supabase, source.id);
            const { data: delivery, error: deliveryError } = await supabase
                .from("provider_status_notification_deliveries")
                .select("status, last_error")
                .eq("event_key", eventKey)
                .single();
            if (deliveryError) throw new Error(deliveryError.message);
            const result = delivery as UnknownRecord;
            if (cleanText(result.status) !== "sent") {
                throw new Error(cleanText(result.last_error) || "Resend no confirmó el envío de prueba.");
            }
            return jsonResponse({ ok: true });
        }
        return jsonResponse({ ok: false, error: "Acción no soportada." }, { status: 400 });
    } catch (error) {
        console.error("[provider-status-api]", error);
        const explicitStatus = (error as { status?: number })?.status;
        return jsonResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
        }, { status: explicitStatus ?? 400 });
    }
});
