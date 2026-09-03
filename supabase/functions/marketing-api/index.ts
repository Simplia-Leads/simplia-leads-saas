// Fase E del RBAC interno (docs/admin/RBAC_INTERNO_SIMPLIALEADS.md,
// PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md §13): plataforma de marketing por
// correo de SIMPLIA hacia sus propios prospectos/clientes. NO confundir con
// `organization_campaign_settings`/"Campañas de Seguimiento"
// (docs/campaigns/), que es una feature del NEGOCIO CLIENTE hacia sus
// propios leads — esta función nunca toca esas tablas.
//
// Todas las tablas viven en `public` con prefijo `mkt_` (nunca en un schema
// `mkt` separado — ver el comentario de cabecera de
// 20260828150000_marketing_schema_foundation.sql sobre por qué). RLS
// deny-all para authenticated/anon: TODO pasa por aquí, con service_role.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { asInsert, toJson, type PublicInsert, type PublicUpdate } from "../_shared/db-typing.ts";
import { logAuditEvent, resolveRequestIp } from "../_shared/audit-log.ts";
import { requireCapabilityForAction, resolveEffectiveCapabilities } from "../_shared/internal-auth.ts";
import type { InternalCapability } from "../_shared/internal-permissions.ts";
import { requireVerifiedStepUp } from "../_shared/step-up.ts";
import { createApprovalRequest, decideApprovalRequest, registerApprovalExecutor } from "../_shared/approvals.ts";
import { buildUnsubscribeUrl, ResendMarketingAdapter, verifyResendWebhookSignature, verifyUnsubscribeToken, type MarketingEmailProvider } from "../_shared/marketing/email-provider.ts";
import { detectUsedVariables, interpolateMarketingTemplate, type MarketingContactFields } from "../_shared/marketing/template-variables.ts";
import { hasExpectedServiceRoleClaims } from "../_shared/service-role-jwt.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { getResendEnv } from "../_shared/resend.ts";
import { createResendDomain, findResendDomain, getResendDomain, verifyResendDomain, type ResendDomain } from "../_shared/marketing/resend-domains.ts";
import { findCloudflareZoneId, isCloudflareDnsConfigured, upsertCloudflareDnsRecord } from "../_shared/cloudflare-dns.ts";

/** Único action de pg_cron — autenticado por JWT de service_role real, nunca por sesión de usuario (ver más abajo). */
const CRON_ACTIONS = new Set(["sweep_scheduled_campaigns"]);

// deno-lint-ignore no-explicit-any
type UnknownRecord = Record<string, any>;
type SupabaseClient = ReturnType<typeof createClient<Database>>;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const cleanText = (value: unknown, max = 4000): string => String(value ?? "").trim().slice(0, max);
const nullableText = (value: unknown, max = 4000): string | null => cleanText(value, max) || null;
const asArray = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const asStringArray = (value: unknown): string[] => asArray(value).map((item) => cleanText(item)).filter(Boolean);
const asRecord = (value: unknown): UnknownRecord => value !== null && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};
const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Tope duro por importacion masiva de contactos: mas que eso se divide en lotes desde el cliente. */
const MAX_BULK_IMPORT_ROWS = 5000;
/** Filas por upsert real a mkt_contacts -- evita un payload gigante en una sola query. */
const BULK_IMPORT_BATCH_SIZE = 200;

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const htmlResponse = (html: string, init?: ResponseInit) =>
    new Response(html, { ...init, headers: { ...corsHeaders, "Content-Type": "text/html; charset=utf-8", ...(init?.headers || {}) } });

// ------------------------------------------------------------------
// Auth
// ------------------------------------------------------------------
interface AuthProfile {
    userId: string;
    email: string;
    isPlatformAdmin: boolean;
}

const getAuthProfile = async (supabase: SupabaseClient, authHeader: string | null): Promise<AuthProfile | null> => {
    const jwt = cleanText(authHeader).replace(/^Bearer\s+/i, "");
    if (!jwt) return null;
    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData.user) return null;
    const { data: profile, error: profileError } = await supabase.from("user_profiles").select("role").eq("id", userData.user.id).maybeSingle();
    if (profileError) return null;
    return {
        userId: userData.user.id,
        email: userData.user.email ?? "",
        isPlatformAdmin: cleanText(asRecord(profile).role) === "platform_admin",
    };
};

const requirePlatformAdmin = (profile: AuthProfile | null): AuthProfile => {
    if (!profile?.isPlatformAdmin) throw Object.assign(new Error("Solo el equipo interno de Simplia puede realizar esta acción."), { status: 403 });
    return profile;
};

// Fase D del RBAC interno aplicada a Marketing (Fase E): operate_marketing
// cubre el trabajo cotidiano (contactos, segmentos, plantillas, campañas en
// borrador, prueba de envío); manage_marketing añade configuración
// (remitentes) y decisiones de mayor alcance; approve_marketing_campaign es
// SOLO para decidir una campaña masiva (motor de aprobación, ver más abajo).
const MARKETING_READ: InternalCapability[] = ["manage_marketing", "operate_marketing", "approve_marketing_campaign", "view_analytics"];
const MARKETING_WRITE: InternalCapability[] = ["manage_marketing", "operate_marketing"];
const MARKETING_MANAGE: InternalCapability[] = ["manage_marketing"];
const MARKETING_ACTION_CAPABILITIES: Record<string, InternalCapability[]> = {
    list_contact_sources: MARKETING_READ,
    list_contacts: MARKETING_READ,
    create_contact: MARKETING_WRITE,
    update_contact: MARKETING_WRITE,
    bulk_import_contacts: MARKETING_WRITE,
    list_suppression_entries: MARKETING_READ,
    add_suppression_entry: MARKETING_WRITE,
    remove_suppression_entry: MARKETING_WRITE,
    list_segments: MARKETING_READ,
    create_segment: MARKETING_WRITE,
    update_segment: MARKETING_WRITE,
    delete_segment: MARKETING_WRITE,
    preview_segment: MARKETING_READ,
    list_templates: MARKETING_READ,
    create_template: MARKETING_WRITE,
    update_template: MARKETING_WRITE,
    delete_template: MARKETING_WRITE,
    list_sender_domains: MARKETING_READ,
    create_sender_domain: MARKETING_MANAGE,
    refresh_sender_domain_status: MARKETING_MANAGE,
    provision_sender_dns: MARKETING_MANAGE,
    // update_sender_domain YA NO es el camino normal (create_sender_domain
    // y refresh_sender_domain_status escriben is_verified/provider_status
    // ellos mismos, contra Resend real) — queda solo como anulación manual
    // de emergencia, así que exige la capacidad de aprobador de última
    // instancia (hoy solo platform_owner la tiene) además del step-up que
    // exige el propio handler.
    update_sender_domain: ["approve_critical_action"],
    list_campaigns: MARKETING_READ,
    get_campaign_detail: MARKETING_READ,
    create_campaign: MARKETING_WRITE,
    update_campaign: MARKETING_WRITE,
    delete_campaign: MARKETING_WRITE,
    send_test: MARKETING_WRITE,
    request_campaign_send: MARKETING_WRITE,
    cancel_campaign: MARKETING_WRITE,
    admin_decide_approval_request: ["approve_marketing_campaign"],
    record_conversion: MARKETING_WRITE,
};

// ------------------------------------------------------------------
// Segmentos: reglas simples en jsonb, combinadas con AND. Deliberadamente
// NO es un query builder genérico (PLAN_CONSTRUCCION_ADMIN_SIMPLIALEADS.md
// no lo exige y un motor de reglas completo es una superficie de bugs que
// esta fase no necesita).
// ------------------------------------------------------------------
interface SegmentRules {
    sourceIds?: string[];
    statuses?: string[];
    tags?: string[];
    hasOrganization?: boolean;
    search?: string;
}

function parseSegmentRules(raw: unknown): SegmentRules {
    const record = asRecord(raw);
    const rules: SegmentRules = {};
    if (Array.isArray(record.sourceIds) && record.sourceIds.length) rules.sourceIds = asStringArray(record.sourceIds);
    if (Array.isArray(record.statuses) && record.statuses.length) rules.statuses = asStringArray(record.statuses);
    if (Array.isArray(record.tags) && record.tags.length) rules.tags = asStringArray(record.tags);
    if (typeof record.hasOrganization === "boolean") rules.hasOrganization = record.hasOrganization;
    const search = nullableText(record.search, 200);
    if (search) rules.search = search;
    return rules;
}

/**
 * Resuelve los contactos que cumplen las reglas de un segmento — SIEMPRE
 * excluye status !== 'active' y cualquier email en mkt_suppression_entries,
 * sin importar lo que diga la regla: nadie inactivo o suprimido puede
 * "colarse" por una regla mal armada. Se llama tanto para previsualizar
 * (preview_segment) como, de nuevo, justo antes de cada envío real
 * (nunca se reutiliza un resultado viejo) — la regla dura del documento.
 */
async function resolveSegmentContactIds(supabase: SupabaseClient, rules: SegmentRules): Promise<string[]> {
    let query = supabase.from("mkt_contacts").select("id, email").eq("status", "active");
    if (rules.sourceIds?.length) query = query.in("source_id", rules.sourceIds);
    if (rules.tags?.length) query = query.overlaps("tags", rules.tags);
    if (rules.hasOrganization === true) query = query.not("organization_id", "is", null);
    if (rules.hasOrganization === false) query = query.is("organization_id", null);
    if (rules.search) query = query.or(`email.ilike.%${rules.search}%,first_name.ilike.%${rules.search}%,last_name.ilike.%${rules.search}%,company_name.ilike.%${rules.search}%`);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const candidates = (data ?? []) as UnknownRecord[];
    if (!candidates.length) return [];

    const emails = candidates.map((row) => cleanText(row.email).toLowerCase());
    const { data: suppressed, error: suppressedError } = await supabase.from("mkt_suppression_entries").select("email").in("email", emails);
    if (suppressedError) throw new Error(suppressedError.message);
    const suppressedSet = new Set(((suppressed ?? []) as UnknownRecord[]).map((row) => cleanText(row.email).toLowerCase()));
    return candidates.filter((row) => !suppressedSet.has(cleanText(row.email).toLowerCase())).map((row) => cleanText(row.id));
}

async function getMassCampaignThreshold(supabase: SupabaseClient): Promise<{ minRecipients: number; minPercentOfBase: number }> {
    const { data } = await supabase.from("mkt_marketing_settings").select("value").eq("key", "mass_campaign_threshold").maybeSingle();
    const value = asRecord((data as UnknownRecord | null)?.value);
    return {
        minRecipients: Number(value.minRecipients) || 5000,
        minPercentOfBase: Number(value.minPercentOfBase) || 50,
    };
}

async function isMassCampaign(supabase: SupabaseClient, recipientCount: number): Promise<boolean> {
    const threshold = await getMassCampaignThreshold(supabase);
    if (recipientCount >= threshold.minRecipients) return true;
    const { count: totalActive } = await supabase.from("mkt_contacts").select("id", { count: "exact", head: true }).eq("status", "active");
    if (!totalActive) return false;
    return (recipientCount / totalActive) * 100 >= threshold.minPercentOfBase;
}

interface SenderDomainCheck {
    resendDomainId: string | null;
    providerStatus: "unchecked" | "pending_dns" | "verified" | "failed";
    isVerified: boolean;
    dnsRecords: ResendDomain["records"];
}

/**
 * Resuelve el estado REAL de un dominio de remitente contra Resend — el
 * núcleo de por qué `is_verified` dejó de ser una casilla manual el
 * 2026-09-02. Sin `RESEND_API_KEY` configurada degrada a "unchecked" en vez
 * de fallar: crear el remitente no debe romperse solo porque el entorno no
 * tenga la clave (nunca debería pasar en producción, pero un entorno de
 * pruebas sin secretos no tiene por qué tumbar la función entera).
 *
 * Si el dominio ya existe en la cuenta de Resend con `sending: enabled` y
 * `status: verified`, queda verificado al instante — es el caso normal
 * (99% de las veces: una dirección nueva en un dominio que ya se usa para
 * el resto de correo de Simplia). Si no existe, se registra por API y
 * Resend devuelve los 3 registros DNS a crear.
 */
async function checkSenderDomainAgainstResend(domain: string): Promise<SenderDomainCheck> {
    const resendEnv = getResendEnv();
    if (!resendEnv) return { resendDomainId: null, providerStatus: "unchecked", isVerified: false, dnsRecords: [] };
    let resendDomain = await findResendDomain(resendEnv.apiKey, domain);
    if (!resendDomain) resendDomain = await createResendDomain(resendEnv.apiKey, domain);
    const verified = resendDomain.status === "verified" && resendDomain.sendingEnabled;
    return {
        resendDomainId: resendDomain.id,
        providerStatus: verified ? "verified" : "pending_dns",
        isVerified: verified,
        dnsRecords: resendDomain.records,
    };
}

// La sustitución vive en _shared/marketing/template-variables.ts (fuente
// única, con espejo en src/domain/marketing/templateVariables.ts y test de
// paridad): el editor de plantillas tiene que poder avisar de un
// `{{nombre}}` inexistente ANTES de enviar, y para eso necesita exactamente
// las mismas reglas que aplica este envío.
const interpolateTemplate = (text: string, contact: UnknownRecord): string =>
    interpolateMarketingTemplate(text, contact as MarketingContactFields);

const provider: MarketingEmailProvider = new ResendMarketingAdapter();

/**
 * Ejecuta un envío real de una campaña: re-resuelve la audiencia AHORA
 * (nunca reutiliza campaign_audiences vieja), la congela como snapshot, y
 * envía uno por uno. Corre desde 3 caminos: envío inmediato no-masivo,
 * el ejecutor de aprobación (campaña masiva ya aprobada), y el barrido de
 * campañas programadas (marketing-campaign-sender, pg_cron).
 */
async function executeCampaignSend(supabase: SupabaseClient, campaignId: string): Promise<UnknownRecord> {
    const { data: campaignRow, error: campaignError } = await supabase
        .from("mkt_campaigns")
        .select("*, mkt_email_templates(subject, html_body), mkt_segments(rules), mkt_sender_domains(from_address, display_name, is_verified)")
        .eq("id", campaignId)
        .maybeSingle();
    if (campaignError) throw new Error(campaignError.message);
    if (!campaignRow) throw new Error("La campaña no existe.");
    const campaign = campaignRow as UnknownRecord;
    const template = asRecord(campaign.mkt_email_templates);
    const segment = asRecord(campaign.mkt_segments);
    const sender = asRecord(campaign.mkt_sender_domains);
    if (!sender.is_verified) throw new Error("El remitente de esta campaña todavía no está verificado.");

    const rules = parseSegmentRules(segment.rules);
    const contactIds = await resolveSegmentContactIds(supabase, rules);

    await supabase.from("mkt_campaign_audiences").delete().eq("campaign_id", campaignId);
    if (contactIds.length) {
        await supabase.from("mkt_campaign_audiences").insert(
            contactIds.map((contactId) => asInsert<PublicInsert<"mkt_campaign_audiences">>({ campaign_id: campaignId, contact_id: contactId })),
        );
    }

    await supabase.from("mkt_campaigns").update({ status: "sending" }).eq("id", campaignId);

    const functionsBaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\.supabase\.co$/, ".functions.supabase.co");
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const contactId of contactIds) {
        const { data: contactRow } = await supabase.from("mkt_contacts").select("id, email, first_name, last_name, company_name, status").eq("id", contactId).maybeSingle();
        const contact = asRecord(contactRow);
        // Doble chequeo justo antes de enviar ESTE mensaje puntual — entre
        // resolver la audiencia y llegar a este contacto podría haber
        // pasado una baja/rebote (campañas grandes tardan minutos).
        const { data: stillSuppressed } = await supabase.from("mkt_suppression_entries").select("id").eq("email", cleanText(contact.email).toLowerCase()).maybeSingle();
        const { data: messageRow } = await supabase.from("mkt_campaign_messages").upsert(
            asInsert<PublicInsert<"mkt_campaign_messages">>({ campaign_id: campaignId, contact_id: contactId, status: stillSuppressed ? "suppressed" : "queued" }),
            { onConflict: "campaign_id,contact_id" },
        ).select("id").single();
        if (stillSuppressed) continue;

        try {
            const unsubscribeUrl = await buildUnsubscribeUrl(functionsBaseUrl, contactId, campaignId);
            const result = await provider.send({
                to: cleanText(contact.email),
                fromAddress: cleanText(sender.from_address),
                fromDisplayName: cleanText(sender.display_name),
                subject: interpolateTemplate(cleanText(template.subject), contact),
                html: interpolateTemplate(cleanText(template.html_body), contact),
                campaignId,
                contactId,
                unsubscribeUrl,
            });
            await supabase.from("mkt_campaign_messages").update({ status: "sent", provider_message_id: result.providerMessageId }).eq("id", cleanText(asRecord(messageRow).id));
            sent += 1;
        } catch (sendError) {
            const message = sendError instanceof Error ? sendError.message : String(sendError);
            await supabase.from("mkt_campaign_messages").update({ status: "failed", error_message: message }).eq("id", cleanText(asRecord(messageRow).id));
            failed += 1;
            errors.push(message);
        }
    }

    await supabase.from("mkt_campaigns").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", campaignId);
    return { campaignId, recipients: contactIds.length, sent, failed, errors: errors.slice(0, 5) };
}

registerApprovalExecutor("send_marketing_campaign", async (supabase, { payload }) => {
    const campaignId = cleanText((payload as UnknownRecord).campaignId);
    if (!campaignId) throw new Error("Solicitud de campaña inválida.");
    return await executeCampaignSend(supabase, campaignId);
});

/** Barrido de pg_cron (cada 5 min): envía toda campaña 'scheduled' cuya hora ya llegó. */
async function sweepScheduledCampaigns(supabase: SupabaseClient): Promise<UnknownRecord> {
    const { data, error } = await supabase.from("mkt_campaigns").select("id").eq("status", "scheduled").lte("scheduled_at", new Date().toISOString());
    if (error) throw new Error(error.message);
    const due = (data ?? []) as UnknownRecord[];
    const results: UnknownRecord[] = [];
    for (const row of due) {
        try {
            results.push(await executeCampaignSend(supabase, cleanText(row.id)));
        } catch (sendError) {
            await supabase.from("mkt_campaigns").update({ status: "failed" }).eq("id", cleanText(row.id));
            results.push({ campaignId: cleanText(row.id), error: sendError instanceof Error ? sendError.message : String(sendError) });
        }
    }
    return { processed: due.length, results };
}

// ------------------------------------------------------------------
// HTTP
// ------------------------------------------------------------------
Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    const url = new URL(req.url);

    // Baja de un suscriptor — enlace público en el correo, GET, sin auth.
    // Verificado por firma HMAC (ver _shared/marketing/email-provider.ts),
    // nunca por sesión: quien hace clic no está autenticado en /admin.
    if (req.method === "GET" && url.searchParams.get("action") === "public_unsubscribe") {
        try {
            const contactId = cleanText(url.searchParams.get("contactId"));
            const campaignId = cleanText(url.searchParams.get("campaignId"));
            const token = cleanText(url.searchParams.get("token"));
            if (!contactId || !campaignId || !token || !(await verifyUnsubscribeToken(contactId, campaignId, token))) {
                return htmlResponse("<p>Enlace de baja inválido o vencido.</p>", { status: 400 });
            }
            const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
            const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
            const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
            const { data: contact } = await supabase.from("mkt_contacts").select("email").eq("id", contactId).maybeSingle();
            if (contact) {
                const email = cleanText((contact as UnknownRecord).email).toLowerCase();
                await supabase.from("mkt_contacts").update({ status: "unsubscribed" }).eq("id", contactId);
                await supabase.from("mkt_contact_consents").insert(asInsert<PublicInsert<"mkt_contact_consents">>({ contact_id: contactId, consent_given: false, method: "admin_override", source_detail: "Baja desde enlace de campaña." }));
                await supabase.from("mkt_suppression_entries").upsert(asInsert<PublicInsert<"mkt_suppression_entries">>({ email, reason: "unsubscribed", detail: `campaign:${campaignId}` }), { onConflict: "email" });
                const { data: message } = await supabase.from("mkt_campaign_messages").select("id").eq("campaign_id", campaignId).eq("contact_id", contactId).maybeSingle();
                if (message) await supabase.from("mkt_email_events").insert(asInsert<PublicInsert<"mkt_email_events">>({ campaign_message_id: cleanText((message as UnknownRecord).id), event_type: "unsubscribed", payload: toJson({ source: "unsubscribe_link" }) }));
            }
            return htmlResponse("<p>Listo — ya no recibirás más correos de esta lista.</p>");
        } catch (error) {
            console.error("[marketing-api] public_unsubscribe", error);
            return htmlResponse("<p>No se pudo procesar la baja. Escríbenos si el problema persiste.</p>", { status: 500 });
        }
    }

    // Webhook de entregabilidad de Resend — público (Resend no manda ningún
    // JWT nuestro), verificado por firma Svix, nunca por sesión. Necesita el
    // body CRUDO para la firma, así que se procesa antes de cualquier
    // `req.json()` genérico de más abajo.
    if (req.method === "POST" && url.searchParams.get("action") === "resend_webhook") {
        try {
            const rawBody = await req.text();
            // Resend firma CADA endpoint de webhook con un signing secret
            // distinto, y este proyecto tiene dos endpoints: el de
            // facturación (`billing-email-webhook`) y este. Ambos leían
            // `RESEND_WEBHOOK_SECRET`, así que era imposible tener los dos
            // funcionando a la vez — guardar el secreto de uno rechazaba
            // en silencio (401, fail-closed) todos los eventos del otro.
            // Marketing usa su propia variable; el fallback al nombre viejo
            // queda solo por compatibilidad con despliegues previos.
            const secret = Deno.env.get("RESEND_MARKETING_WEBHOOK_SECRET")
                || Deno.env.get("RESEND_WEBHOOK_SECRET")
                || "";
            const verified = await verifyResendWebhookSignature({
                secret,
                svixId: req.headers.get("svix-id") ?? "",
                svixTimestamp: req.headers.get("svix-timestamp") ?? "",
                svixSignature: req.headers.get("svix-signature") ?? "",
                rawBody,
            });
            if (!verified) return jsonResponse({ ok: false, error: "Firma inválida." }, { status: 401 });

            const payload = JSON.parse(rawBody) as UnknownRecord;
            const eventType = cleanText(payload.type).replace(/^email\./, "");
            const EVENT_TYPE_MAP: Record<string, string> = { sent: "sent", delivered: "delivered", opened: "opened", clicked: "clicked", bounced: "bounced", complained: "complained" };
            const mappedType = EVENT_TYPE_MAP[eventType];
            const providerMessageId = cleanText(asRecord(payload.data).email_id);
            if (!mappedType || !providerMessageId) return jsonResponse({ ok: true, ignored: true });

            const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
            const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
            const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

            const { data: message } = await supabase.from("mkt_campaign_messages").select("id, contact_id").eq("provider_message_id", providerMessageId).maybeSingle();
            if (!message) return jsonResponse({ ok: true, ignored: true });
            const messageRow = message as UnknownRecord;

            await supabase.from("mkt_email_events").insert(asInsert<PublicInsert<"mkt_email_events">>({
                campaign_message_id: cleanText(messageRow.id), event_type: mappedType, payload: toJson(payload.data ?? {}),
            }));

            if (mappedType === "bounced" || mappedType === "complained") {
                await supabase.from("mkt_campaign_messages").update({ status: mappedType === "bounced" ? "bounced" : "failed" }).eq("id", cleanText(messageRow.id));
                const { data: contact } = await supabase.from("mkt_contacts").select("email").eq("id", cleanText(messageRow.contact_id)).maybeSingle();
                if (contact) {
                    const email = cleanText((contact as UnknownRecord).email).toLowerCase();
                    await supabase.from("mkt_contacts").update({ status: mappedType === "bounced" ? "bounced" : "complained" }).eq("id", cleanText(messageRow.contact_id));
                    await supabase.from("mkt_suppression_entries").upsert(asInsert<PublicInsert<"mkt_suppression_entries">>({ email, reason: mappedType === "bounced" ? "hard_bounce" : "complaint" }), { onConflict: "email" });
                }
            } else if (mappedType === "delivered") {
                await supabase.from("mkt_campaign_messages").update({ status: "delivered" }).eq("id", cleanText(messageRow.id));
            }

            return jsonResponse({ ok: true });
        } catch (error) {
            console.error("[marketing-api] resend_webhook", error);
            return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
        }
    }

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Faltan variables de entorno de Supabase.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const body = (await req.json().catch(() => ({}))) as UnknownRecord;
        const action = cleanText(body.action);
        const ip = resolveRequestIp(req);

        // pg_cron: autenticado por un JWT de service_role real (mismo
        // patrón que payments-onboarding-api::generate_pending_invoices),
        // nunca por sesión de usuario — no hay ningún platform_admin
        // "dueño" de un barrido programado.
        if (CRON_ACTIONS.has(action)) {
            const bearer = cleanText(req.headers.get("Authorization")).replace(/^Bearer\s+/i, "");
            const projectRef = (() => {
                try { return new URL(supabaseUrl).hostname.split(".")[0] || ""; } catch { return ""; }
            })();
            const isServiceRole = Boolean(bearer) && hasExpectedServiceRoleClaims(bearer, `${supabaseUrl.replace(/\/+$/, "")}/auth/v1`, projectRef);
            if (!isServiceRole) return jsonResponse({ ok: false, error: "El cron requiere el bearer de servicio dedicado." }, { status: 401 });
            if (action === "sweep_scheduled_campaigns") {
                try {
                    const result = await sweepScheduledCampaigns(supabase);
                    await recordCronHeartbeat(supabase, "marketing-campaign-sender", 5, true, null, { processed: result.processed });
                    return jsonResponse({ ok: true, ...result });
                } catch (sweepError) {
                    const message = sweepError instanceof Error ? sweepError.message : String(sweepError);
                    await recordCronHeartbeat(supabase, "marketing-campaign-sender", 5, false, message).catch(() => { /* nunca tapar el error real */ });
                    throw sweepError;
                }
            }
        }

        const profile = requirePlatformAdmin(await getAuthProfile(supabase, req.headers.get("Authorization")));
        requireCapabilityForAction(await resolveEffectiveCapabilities(supabase, profile.userId), action, MARKETING_ACTION_CAPABILITIES);

        // ---- Contactos ----
        if (action === "list_contact_sources") {
            const { data, error } = await supabase.from("mkt_contact_sources").select("*").order("label");
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "list_contacts") {
            const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
            const offset = Math.max(0, Number(body.offset) || 0);
            let query = supabase.from("mkt_contacts").select("*, mkt_contact_sources(label)", { count: "exact" }).order("created_at", { ascending: false }).range(offset, offset + limit - 1);
            const statusFilter = nullableText(body.status);
            if (statusFilter) query = query.eq("status", statusFilter);
            const sourceFilter = nullableText(body.sourceId);
            if (sourceFilter) query = query.eq("source_id", sourceFilter);
            const search = nullableText(body.search, 200);
            if (search) query = query.or(`email.ilike.%${search}%,first_name.ilike.%${search}%,last_name.ilike.%${search}%,company_name.ilike.%${search}%`);
            const { data, error, count } = await query;
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [], total: count ?? 0, limit, offset });
        }

        if (action === "create_contact") {
            const email = cleanText(body.email, 320).toLowerCase();
            const sourceId = cleanText(body.sourceId);
            if (!isValidEmail(email)) throw new Error("Correo inválido.");
            if (!sourceId) throw new Error("sourceId es obligatorio.");
            const { data, error } = await supabase.from("mkt_contacts").insert(asInsert<PublicInsert<"mkt_contacts">>({
                email, source_id: sourceId,
                first_name: nullableText(body.firstName, 200), last_name: nullableText(body.lastName, 200),
                company_name: nullableText(body.companyName, 200),
                organization_id: nullableText(body.organizationId) || null,
                tags: asStringArray(body.tags),
                created_by: profile.userId,
            })).select("id").single();
            if (error) {
                if (String(error.message).toLowerCase().includes("duplicate")) throw new Error(`Ya existe un contacto con ese correo.`);
                throw new Error(error.message);
            }
            const contactId = cleanText((data as UnknownRecord).id);
            await supabase.from("mkt_contact_consents").insert(asInsert<PublicInsert<"mkt_contact_consents">>({
                contact_id: contactId, consent_given: true,
                method: cleanText(body.consentMethod) === "existing_customer_relationship" ? "existing_customer_relationship" : "manual_import",
                recorded_by: profile.userId,
            }));
            return jsonResponse({ ok: true, contactId });
        }

        if (action === "update_contact") {
            const contactId = cleanText(body.contactId);
            if (!contactId) throw new Error("contactId es obligatorio.");
            const updates: UnknownRecord = {};
            let newStatus: string | null = null;
            if (body.status !== undefined) {
                const status = cleanText(body.status);
                if (!["active", "unsubscribed", "bounced", "complained"].includes(status)) throw new Error("status inválido.");
                updates.status = status;
                newStatus = status;
            }
            if (body.tags !== undefined) updates.tags = asStringArray(body.tags);
            if (body.notes !== undefined) updates.notes = nullableText(body.notes, 4000);
            if (body.firstName !== undefined) updates.first_name = nullableText(body.firstName, 200);
            if (body.lastName !== undefined) updates.last_name = nullableText(body.lastName, 200);
            if (body.companyName !== undefined) updates.company_name = nullableText(body.companyName, 200);
            if (!Object.keys(updates).length) throw new Error("Nada que actualizar.");
            const { data: contactRow, error } = await supabase.from("mkt_contacts").update(asInsert<PublicUpdate<"mkt_contacts">>(updates)).eq("id", contactId).select("email").maybeSingle();
            if (error) throw new Error(error.message);
            // Simetría con la baja real (public_unsubscribe, más abajo):
            // marcar 'unsubscribed' desde la tabla NO cerraba la puerta de
            // supresión ni dejaba consentimiento negativo -- solo cambiaba
            // `status`. Result: una reimportación o un segmento que
            // filtrara por `mkt_suppression_entries` (la fuente de verdad
            // real, ver resolveSegmentContactIds más abajo) podía volver
            // a incluir a alguien que un admin acababa de dar de baja a mano.
            if (newStatus === "unsubscribed" && contactRow) {
                const email = cleanText((contactRow as UnknownRecord).email).toLowerCase();
                await supabase.from("mkt_contact_consents").insert(asInsert<PublicInsert<"mkt_contact_consents">>({ contact_id: contactId, consent_given: false, method: "admin_override", source_detail: "Baja manual desde /admin.", recorded_by: profile.userId }));
                await supabase.from("mkt_suppression_entries").upsert(asInsert<PublicInsert<"mkt_suppression_entries">>({ email, reason: "manual", detail: "Marcado como dado de baja desde /admin.", created_by: profile.userId }), { onConflict: "email" });
            }
            return jsonResponse({ ok: true });
        }

        if (action === "bulk_import_contacts") {
            const sourceId = cleanText(body.sourceId);
            if (!sourceId) throw new Error("sourceId es obligatorio.");
            const { data: sourceRow } = await supabase.from("mkt_contact_sources").select("id").eq("id", sourceId).maybeSingle();
            if (!sourceRow) throw new Error("La fuente indicada no existe.");
            const rawRows = asArray(body.contacts).map(asRecord);
            if (!rawRows.length) throw new Error("No hay contactos para importar.");
            if (rawRows.length > MAX_BULK_IMPORT_ROWS) throw new Error(`Máximo ${MAX_BULK_IMPORT_ROWS} contactos por importación — divide el archivo en lotes más pequeños.`);

            // Reemplaza el viejo "un INSERT por fila, sin onConflict" — esa
            // versión dejaba el email como único camino de deduplicación
            // (chocaba contra el UNIQUE y se trataba igual que un email
            // inválido o un error real de base de datos: el llamador no
            // podía distinguirlos, y una reimportación del mismo archivo NO
            // actualizaba nada). Ahora es upsert real por lotes, con motivo
            // distinguible por fila y comprobación de supresión ANTES de
            // escribir (bulk_import_contacts nunca la comprobaba: un correo
            // dado de baja podía volver a `active` con solo reimportar).
            type ImportOutcome = "created" | "updated" | "invalid_email" | "suppressed" | "duplicate_in_file" | "error";
            interface ImportRowResult { rowNumber: number; email: string; outcome: ImportOutcome; reason?: string }
            const results: ImportRowResult[] = [];
            const seenEmails = new Set<string>();
            interface ValidRow { rowNumber: number; email: string; firstName: string | null; lastName: string | null; companyName: string | null; tags: string[]; notes: string | null }
            const validRows: ValidRow[] = [];

            rawRows.forEach((row, index) => {
                const rowNumber = index + 1;
                const email = cleanText(row.email, 320).toLowerCase();
                if (!isValidEmail(email)) { results.push({ rowNumber, email: cleanText(row.email) || "(vacío)", outcome: "invalid_email" }); return; }
                if (seenEmails.has(email)) { results.push({ rowNumber, email, outcome: "duplicate_in_file" }); return; }
                seenEmails.add(email);
                validRows.push({
                    rowNumber, email,
                    firstName: nullableText(row.firstName, 200), lastName: nullableText(row.lastName, 200),
                    companyName: nullableText(row.companyName, 200),
                    tags: asStringArray(row.tags), notes: nullableText(row.notes, 4000),
                });
            });

            const suppressedEmails = new Set<string>();
            if (validRows.length) {
                const { data: suppressedRows } = await supabase.from("mkt_suppression_entries").select("email").in("email", validRows.map((r) => r.email));
                for (const row of asArray(suppressedRows).map(asRecord)) suppressedEmails.add(cleanText(row.email));
            }
            for (const row of validRows) {
                if (suppressedEmails.has(row.email)) results.push({ rowNumber: row.rowNumber, email: row.email, outcome: "suppressed" });
            }
            const toUpsert = validRows.filter((row) => !suppressedEmails.has(row.email));

            // Distinguir "created" de "updated": `.upsert()` no lo expone,
            // así que se lee qué emails ya existían ANTES del upsert.
            const existingBefore = new Set<string>();
            if (toUpsert.length) {
                const { data: existingRows } = await supabase.from("mkt_contacts").select("email").in("email", toUpsert.map((r) => r.email));
                for (const row of asArray(existingRows).map(asRecord)) existingBefore.add(cleanText(row.email));
            }

            for (let i = 0; i < toUpsert.length; i += BULK_IMPORT_BATCH_SIZE) {
                const batch = toUpsert.slice(i, i + BULK_IMPORT_BATCH_SIZE);
                const { error } = await supabase.from("mkt_contacts").upsert(
                    batch.map((row) => asInsert<PublicInsert<"mkt_contacts">>({
                        email: row.email, source_id: sourceId,
                        first_name: row.firstName, last_name: row.lastName, company_name: row.companyName,
                        tags: row.tags, notes: row.notes, created_by: profile.userId,
                    })),
                    { onConflict: "email" },
                );
                if (error) {
                    for (const row of batch) results.push({ rowNumber: row.rowNumber, email: row.email, outcome: "error", reason: error.message });
                    continue;
                }
                for (const row of batch) results.push({ rowNumber: row.rowNumber, email: row.email, outcome: existingBefore.has(row.email) ? "updated" : "created" });
            }

            // Consentimiento solo para los NUEVOS: reescribirlo en cada
            // reimportación falsearía cuándo se obtuvo de verdad.
            const newlyCreatedEmails = results.filter((r) => r.outcome === "created").map((r) => r.email);
            if (newlyCreatedEmails.length) {
                const { data: createdContacts } = await supabase.from("mkt_contacts").select("id, email").in("email", newlyCreatedEmails);
                const consentRows = asArray(createdContacts).map(asRecord)
                    .map((c) => asInsert<PublicInsert<"mkt_contact_consents">>({ contact_id: cleanText(c.id), consent_given: true, method: "manual_import", recorded_by: profile.userId }));
                if (consentRows.length) await supabase.from("mkt_contact_consents").insert(consentRows);
            }

            const summary = {
                created: results.filter((r) => r.outcome === "created").length,
                updated: results.filter((r) => r.outcome === "updated").length,
                invalidEmail: results.filter((r) => r.outcome === "invalid_email").length,
                suppressed: results.filter((r) => r.outcome === "suppressed").length,
                duplicateInFile: results.filter((r) => r.outcome === "duplicate_in_file").length,
                error: results.filter((r) => r.outcome === "error").length,
            };
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.contacts_bulk_imported", resourceType: "mkt_contact_source", resourceId: sourceId, newValue: summary, riskLevel: "N1", ip });
            return jsonResponse({ ok: true, ...summary, total: rawRows.length, rows: results });
        }

        // ---- Supresión ----
        if (action === "list_suppression_entries") {
            const { data, error } = await supabase.from("mkt_suppression_entries").select("*").order("created_at", { ascending: false }).limit(500);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "add_suppression_entry") {
            const email = cleanText(body.email, 320).toLowerCase();
            if (!isValidEmail(email)) throw new Error("Correo inválido.");
            const { error } = await supabase.from("mkt_suppression_entries").upsert(asInsert<PublicInsert<"mkt_suppression_entries">>({ email, reason: "manual", detail: nullableText(body.detail, 2000), created_by: profile.userId }), { onConflict: "email" });
            if (error) throw new Error(error.message);
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.suppression_added", resourceType: "mkt_suppression_entry", resourceId: email, riskLevel: "N1", ip });
            return jsonResponse({ ok: true });
        }

        if (action === "remove_suppression_entry") {
            const email = cleanText(body.email, 320).toLowerCase();
            // Solo se puede quitar una entrada MANUAL — un rebote/queja/baja real
            // se queda para siempre, o "quitar de la supresión" se volvería una
            // forma de eludir un rebote/queja real.
            const { error, count } = await supabase.from("mkt_suppression_entries").delete({ count: "exact" }).eq("email", email).eq("reason", "manual");
            if (error) throw new Error(error.message);
            if (!count) throw new Error("Solo se pueden quitar entradas manuales — un rebote, queja o baja real no se puede revertir aquí.");
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.suppression_removed", resourceType: "mkt_suppression_entry", resourceId: email, riskLevel: "N1", ip });
            return jsonResponse({ ok: true });
        }

        // ---- Segmentos ----
        if (action === "list_segments") {
            const { data, error } = await supabase.from("mkt_segments").select("*").order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "create_segment" || action === "update_segment") {
            const name = nullableText(body.name, 200);
            const rules = parseSegmentRules(body.rules);
            if (action === "create_segment") {
                if (!name) throw new Error("name es obligatorio.");
                const { data, error } = await supabase.from("mkt_segments").insert(asInsert<PublicInsert<"mkt_segments">>({ name, description: nullableText(body.description, 2000), rules: toJson(rules), created_by: profile.userId })).select("id").single();
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, segmentId: cleanText((data as UnknownRecord).id) });
            }
            const segmentId = cleanText(body.segmentId);
            if (!segmentId) throw new Error("segmentId es obligatorio.");
            const updates: UnknownRecord = {};
            if (name) updates.name = name;
            if (body.description !== undefined) updates.description = nullableText(body.description, 2000);
            if (body.rules !== undefined) updates.rules = toJson(rules);
            if (!Object.keys(updates).length) throw new Error("Nada que actualizar.");
            const { error } = await supabase.from("mkt_segments").update(asInsert<PublicUpdate<"mkt_segments">>(updates)).eq("id", segmentId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "delete_segment") {
            const segmentId = cleanText(body.segmentId);
            const { error } = await supabase.from("mkt_segments").delete().eq("id", segmentId);
            if (error) {
                if (String(error.message).toLowerCase().includes("foreign key")) throw new Error("No se puede borrar: hay campañas que usan este segmento.");
                throw new Error(error.message);
            }
            return jsonResponse({ ok: true });
        }

        if (action === "preview_segment") {
            const rules = parseSegmentRules(body.rules);
            const contactIds = await resolveSegmentContactIds(supabase, rules);
            const isMass = await isMassCampaign(supabase, contactIds.length);
            return jsonResponse({ ok: true, count: contactIds.length, isMass });
        }

        // ---- Plantillas ----
        if (action === "list_templates") {
            const { data, error } = await supabase.from("mkt_email_templates").select("*").order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "create_template" || action === "update_template") {
            const name = nullableText(body.name, 200);
            const subject = nullableText(body.subject, 300);
            const htmlBody = nullableText(body.htmlBody, 200000);
            if (action === "create_template") {
                if (!name || !subject || !htmlBody) throw new Error("name, subject y htmlBody son obligatorios.");
                // `variables` se DERIVA del contenido, nunca se acepta del
                // cliente: escrita a mano era un campo decorativo que no
                // cambiaba nada del envío (ver _shared/marketing/template-variables.ts).
                const { data, error } = await supabase.from("mkt_email_templates").insert(asInsert<PublicInsert<"mkt_email_templates">>({ name, subject, html_body: htmlBody, variables: detectUsedVariables(subject, htmlBody), created_by: profile.userId })).select("id").single();
                if (error) throw new Error(error.message);
                return jsonResponse({ ok: true, templateId: cleanText((data as UnknownRecord).id) });
            }
            const templateId = cleanText(body.templateId);
            if (!templateId) throw new Error("templateId es obligatorio.");
            const updates: UnknownRecord = {};
            if (name) updates.name = name;
            if (subject) updates.subject = subject;
            if (htmlBody) updates.html_body = htmlBody;
            // Igual que al crear: la lista se recalcula desde el contenido
            // FINAL (el que se manda ahora fusionado con el ya guardado), así
            // que nunca puede quedar describiendo una versión anterior.
            if (subject || htmlBody) {
                const { data: current } = await supabase.from("mkt_email_templates").select("subject, html_body").eq("id", templateId).maybeSingle();
                const currentRow = asRecord(current);
                updates.variables = detectUsedVariables(
                    subject ?? cleanText(currentRow.subject),
                    htmlBody ?? cleanText(currentRow.html_body, 200000),
                );
            }
            if (body.isActive !== undefined) updates.is_active = Boolean(body.isActive);
            if (!Object.keys(updates).length) throw new Error("Nada que actualizar.");
            const { error } = await supabase.from("mkt_email_templates").update(asInsert<PublicUpdate<"mkt_email_templates">>(updates)).eq("id", templateId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "delete_template") {
            const templateId = cleanText(body.templateId);
            const { error } = await supabase.from("mkt_email_templates").delete().eq("id", templateId);
            if (error) {
                if (String(error.message).toLowerCase().includes("foreign key")) throw new Error("No se puede borrar: hay campañas que usan esta plantilla. Desactívala en su lugar.");
                throw new Error(error.message);
            }
            return jsonResponse({ ok: true });
        }

        // ---- Remitentes ----
        if (action === "list_sender_domains") {
            const { data, error } = await supabase.from("mkt_sender_domains").select("*").order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "create_sender_domain") {
            const fromAddress = cleanText(body.fromAddress, 320).toLowerCase();
            const displayName = nullableText(body.displayName, 200);
            if (!isValidEmail(fromAddress) || !displayName) throw new Error("fromAddress y displayName son obligatorios.");
            const domain = fromAddress.split("@")[1] ?? "";
            const check = await checkSenderDomainAgainstResend(domain);
            const { data, error } = await supabase.from("mkt_sender_domains").insert(asInsert<PublicInsert<"mkt_sender_domains">>({
                from_address: fromAddress, display_name: displayName, created_by: profile.userId,
                domain, resend_domain_id: check.resendDomainId, provider_status: check.providerStatus,
                is_verified: check.isVerified, dns_records: toJson(check.dnsRecords), last_checked_at: new Date().toISOString(),
            })).select("id").single();
            if (error) {
                if (String(error.message).toLowerCase().includes("duplicate")) throw new Error("Ya existe ese remitente.");
                throw new Error(error.message);
            }
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.sender_domain_created", resourceType: "mkt_sender_domain", resourceId: cleanText((data as UnknownRecord).id), newValue: { fromAddress, domain, providerStatus: check.providerStatus }, riskLevel: "N1", ip });
            return jsonResponse({ ok: true, senderDomainId: cleanText((data as UnknownRecord).id), providerStatus: check.providerStatus, isVerified: check.isVerified, dnsRecords: check.dnsRecords });
        }

        // Re-consulta el estado real contra Resend para un remitente que ya
        // existe — para el botón "Comprobar verificación" (verificación de
        // Resend es asíncrona: puede tardar minutos u horas por TTL de DNS,
        // así que el usuario vuelve a pedirla cuando ya puso los registros).
        if (action === "refresh_sender_domain_status") {
            const senderDomainId = cleanText(body.senderDomainId);
            if (!senderDomainId) throw new Error("senderDomainId es obligatorio.");
            const { data: senderRow, error: senderError } = await supabase.from("mkt_sender_domains").select("*").eq("id", senderDomainId).maybeSingle();
            if (senderError) throw new Error(senderError.message);
            if (!senderRow) throw new Error("El remitente no existe.");
            const sender = senderRow as UnknownRecord;
            const resendEnv = getResendEnv();
            if (!resendEnv) throw new Error("RESEND_API_KEY no está configurada — no se puede comprobar el estado real.");
            const existingId = cleanText(sender.resend_domain_id);
            const resendDomain = existingId ? await getResendDomain(resendEnv.apiKey, existingId) : await findResendDomain(resendEnv.apiKey, cleanText(sender.domain));
            if (!resendDomain) throw new Error("Ese dominio ya no existe en Resend.");
            const verified = resendDomain.status === "verified" && resendDomain.sendingEnabled;
            const providerStatus = verified ? "verified" : "pending_dns";
            const { error: updateError } = await supabase.from("mkt_sender_domains").update({
                resend_domain_id: resendDomain.id, provider_status: providerStatus, is_verified: verified,
                dns_records: toJson(resendDomain.records), last_checked_at: new Date().toISOString(),
            }).eq("id", senderDomainId);
            if (updateError) throw new Error(updateError.message);
            return jsonResponse({ ok: true, providerStatus, isVerified: verified, dnsRecords: resendDomain.records });
        }

        // Crea en Cloudflare los 3 registros DNS que Resend exige para un
        // dominio nuevo, y dispara la re-verificación. Requiere step-up
        // (la "confirmación" que se le pidió a esta automatización): toca
        // el DNS público real de un dominio de Simplia, así que merece la
        // misma reautenticación que cualquier otra escritura sensible.
        // Degrada con un mensaje claro si no hay credencial de Cloudflare
        // o si el dominio no está en la zona que esa credencial administra
        // — en ambos casos la UI debe caer a mostrar los registros con
        // botón de copiar, nunca fallar en silencio.
        if (action === "provision_sender_dns") {
            const senderDomainId = cleanText(body.senderDomainId);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!senderDomainId) throw new Error("senderDomainId es obligatorio.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, { actionType: "provision_sender_dns", resourceType: "mkt_sender_domain", resourceId: senderDomainId, payload: {} });
            if (!isCloudflareDnsConfigured()) throw Object.assign(new Error("No hay credencial de Cloudflare configurada — crea los registros a mano con los datos mostrados."), { status: 422 });

            const { data: senderRow, error: senderError } = await supabase.from("mkt_sender_domains").select("*").eq("id", senderDomainId).maybeSingle();
            if (senderError) throw new Error(senderError.message);
            if (!senderRow) throw new Error("El remitente no existe.");
            const sender = senderRow as UnknownRecord;
            const domain = cleanText(sender.domain);
            const resendDomainId = cleanText(sender.resend_domain_id);
            if (!domain || !resendDomainId) throw new Error("Este remitente no tiene un dominio nuevo pendiente de verificar.");

            const cfToken = (Deno.env.get("CLOUDFLARE_DNS_API_TOKEN") ?? "").trim();
            const zoneId = await findCloudflareZoneId(cfToken, domain);
            if (!zoneId) throw Object.assign(new Error(`El dominio ${domain} no está en la zona de Cloudflare de esta cuenta — crea los registros a mano con los datos mostrados.`), { status: 422 });

            const records = Array.isArray(sender.dns_records) ? sender.dns_records as UnknownRecord[] : [];
            const provisioned = [];
            for (const record of records) {
                const type = cleanText(record.type).toUpperCase();
                if (type !== "TXT" && type !== "MX" && type !== "CNAME") continue;
                const name = `${cleanText(record.name)}.${domain}`.replace(/\.$/, "");
                const result = await upsertCloudflareDnsRecord(cfToken, zoneId, {
                    type: type as "TXT" | "MX" | "CNAME", name, content: cleanText(record.value),
                    priority: typeof record.priority === "number" ? record.priority : undefined,
                });
                provisioned.push(result);
            }

            const resendEnv = getResendEnv();
            let providerStatus = cleanText(sender.provider_status) as "unchecked" | "pending_dns" | "verified" | "failed";
            let isVerified = Boolean(sender.is_verified);
            let dnsRecords: unknown = sender.dns_records;
            if (resendEnv) {
                const refreshed = await verifyResendDomain(resendEnv.apiKey, resendDomainId);
                isVerified = refreshed.status === "verified" && refreshed.sendingEnabled;
                providerStatus = isVerified ? "verified" : "pending_dns";
                dnsRecords = refreshed.records;
                await supabase.from("mkt_sender_domains").update({
                    provider_status: providerStatus, is_verified: isVerified, dns_records: toJson(refreshed.records), last_checked_at: new Date().toISOString(),
                }).eq("id", senderDomainId);
            }
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.sender_domain_dns_provisioned", resourceType: "mkt_sender_domain", resourceId: senderDomainId, newValue: { domain, recordsCreated: provisioned.filter((p) => p.created).length, providerStatus }, riskLevel: "N2", ip });
            return jsonResponse({ ok: true, provisioned, providerStatus, isVerified, dnsRecords });
        }

        // Anulación manual de emergencia — el camino normal es que
        // create_sender_domain/refresh_sender_domain_status escriban
        // is_verified ELLOS MISMOS, contra Resend real. Esto solo existe
        // por si Resend estuviera caído; por eso exige la capacidad de
        // aprobador de última instancia (ver MARKETING_ACTION_CAPABILITIES)
        // y step-up, igual que cualquier otro bypass de un control real en
        // este repo.
        if (action === "update_sender_domain") {
            const senderDomainId = cleanText(body.senderDomainId);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (body.isVerified === undefined) throw new Error("isVerified es obligatorio.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, { actionType: "override_sender_domain_verification", resourceType: "mkt_sender_domain", resourceId: senderDomainId, payload: { isVerified: Boolean(body.isVerified) } });
            const isVerifiedOverride = Boolean(body.isVerified);
            const { error } = await supabase.from("mkt_sender_domains").update({ is_verified: isVerifiedOverride, provider_status: isVerifiedOverride ? "verified" : "failed" }).eq("id", senderDomainId);
            if (error) throw new Error(error.message);
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.sender_domain_verification_overridden", resourceType: "mkt_sender_domain", resourceId: senderDomainId, newValue: { isVerified: Boolean(body.isVerified) }, riskLevel: "N2", ip });
            return jsonResponse({ ok: true });
        }

        // ---- Campañas ----
        if (action === "list_campaigns") {
            const { data, error } = await supabase.from("mkt_campaigns").select("*, mkt_email_templates(name), mkt_segments(name)").order("created_at", { ascending: false });
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, items: data ?? [] });
        }

        if (action === "get_campaign_detail") {
            const campaignId = cleanText(body.campaignId);
            const { data: campaign, error } = await supabase.from("mkt_campaigns").select("*, mkt_email_templates(*), mkt_segments(*), mkt_sender_domains(*)").eq("id", campaignId).maybeSingle();
            if (error) throw new Error(error.message);
            if (!campaign) throw new Error("La campaña no existe.");
            const { data: messages } = await supabase.from("mkt_campaign_messages").select("id, contact_id, status, provider_message_id, error_message, mkt_contacts(email)").eq("campaign_id", campaignId).limit(500);
            const { data: eventCounts } = await supabase.from("mkt_email_events").select("event_type, mkt_campaign_messages!inner(campaign_id)").eq("mkt_campaign_messages.campaign_id", campaignId);
            const eventSummary: Record<string, number> = {};
            for (const row of (eventCounts ?? []) as UnknownRecord[]) {
                const type = cleanText(row.event_type);
                eventSummary[type] = (eventSummary[type] ?? 0) + 1;
            }
            return jsonResponse({ ok: true, campaign, messages: messages ?? [], eventSummary });
        }

        if (action === "create_campaign") {
            const name = nullableText(body.name, 200);
            const templateId = cleanText(body.templateId);
            const segmentId = cleanText(body.segmentId);
            const senderDomainId = cleanText(body.senderDomainId);
            if (!name || !templateId || !segmentId || !senderDomainId) throw new Error("name, templateId, segmentId y senderDomainId son obligatorios.");
            const { data, error } = await supabase.from("mkt_campaigns").insert(asInsert<PublicInsert<"mkt_campaigns">>({ name, template_id: templateId, segment_id: segmentId, sender_domain_id: senderDomainId, created_by: profile.userId })).select("id").single();
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true, campaignId: cleanText((data as UnknownRecord).id) });
        }

        if (action === "update_campaign") {
            const campaignId = cleanText(body.campaignId);
            const { data: existing } = await supabase.from("mkt_campaigns").select("status").eq("id", campaignId).maybeSingle();
            if (!existing) throw new Error("La campaña no existe.");
            if (cleanText((existing as UnknownRecord).status) !== "draft") throw new Error("Solo se puede editar una campaña en borrador.");
            const updates: UnknownRecord = {};
            if (body.name !== undefined) updates.name = nullableText(body.name, 200);
            if (body.templateId !== undefined) updates.template_id = cleanText(body.templateId);
            if (body.segmentId !== undefined) updates.segment_id = cleanText(body.segmentId);
            if (body.senderDomainId !== undefined) updates.sender_domain_id = cleanText(body.senderDomainId);
            if (!Object.keys(updates).length) throw new Error("Nada que actualizar.");
            const { error } = await supabase.from("mkt_campaigns").update(asInsert<PublicUpdate<"mkt_campaigns">>(updates)).eq("id", campaignId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "delete_campaign") {
            const campaignId = cleanText(body.campaignId);
            const { data: existing } = await supabase.from("mkt_campaigns").select("status").eq("id", campaignId).maybeSingle();
            if (existing && !["draft", "canceled", "failed"].includes(cleanText((existing as UnknownRecord).status))) {
                throw new Error("Solo se puede borrar una campaña en borrador, cancelada o fallida.");
            }
            const { error } = await supabase.from("mkt_campaigns").delete().eq("id", campaignId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "send_test") {
            const campaignId = cleanText(body.campaignId);
            const testEmail = cleanText(body.testEmail, 320).toLowerCase();
            if (!isValidEmail(testEmail)) throw new Error("testEmail inválido.");
            const { data: campaign, error } = await supabase.from("mkt_campaigns").select("*, mkt_email_templates(subject, html_body), mkt_sender_domains(from_address, display_name, is_verified)").eq("id", campaignId).maybeSingle();
            if (error) throw new Error(error.message);
            if (!campaign) throw new Error("La campaña no existe.");
            const template = asRecord((campaign as UnknownRecord).mkt_email_templates);
            const sender = asRecord((campaign as UnknownRecord).mkt_sender_domains);
            if (!sender.is_verified) throw new Error("El remitente de esta campaña todavía no está verificado.");
            const fakeContact = { email: testEmail, first_name: "Prueba", last_name: "Interna", company_name: "SimpliaLeads" };
            const functionsBaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\.supabase\.co$/, ".functions.supabase.co");
            const unsubscribeUrl = await buildUnsubscribeUrl(functionsBaseUrl, "00000000-0000-0000-0000-000000000000", campaignId);
            const result = await provider.send({
                to: testEmail, fromAddress: cleanText(sender.from_address), fromDisplayName: cleanText(sender.display_name),
                subject: `[PRUEBA] ${interpolateTemplate(cleanText(template.subject), fakeContact)}`,
                html: interpolateTemplate(cleanText(template.html_body), fakeContact),
                // `contactId` sólo alimenta la clave de idempotencia del
                // proveedor (`marketing/<campaña>/<contacto>`). Para un envío
                // REAL esa clave tiene que ser estable: es la garantía de que
                // un contacto no recibe dos veces la misma campaña. Para una
                // PRUEBA es justo al revés — el botón existe para reenviarse
                // el correo mientras se ajusta la plantilla, y con un valor
                // fijo (`"test"`) Resend devolvía 409
                // `invalid_idempotent_request` durante 24 h en cuanto el
                // contenido cambiaba, o reenviaba en silencio la versión
                // vieja si no cambiaba. Un identificador por intento hace que
                // cada prueba sea un envío nuevo, sin tocar la garantía del
                // envío real.
                campaignId, contactId: `test-${crypto.randomUUID()}`, unsubscribeUrl,
            });
            return jsonResponse({ ok: true, providerMessageId: result.providerMessageId });
        }

        if (action === "request_campaign_send") {
            const campaignId = cleanText(body.campaignId);
            const scheduledAt = nullableText(body.scheduledAt);
            const reason = cleanText(body.reason, 2000);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!campaignId) throw new Error("campaignId es obligatorio.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");

            const { data: campaign, error } = await supabase.from("mkt_campaigns").select("status, segment_id, mkt_segments(rules)").eq("id", campaignId).maybeSingle();
            if (error) throw new Error(error.message);
            if (!campaign) throw new Error("La campaña no existe.");
            if (cleanText((campaign as UnknownRecord).status) !== "draft") throw new Error("Solo se puede enviar una campaña en borrador.");

            const rules = parseSegmentRules(asRecord((campaign as UnknownRecord).mkt_segments).rules);
            const contactIds = await resolveSegmentContactIds(supabase, rules);
            if (!contactIds.length) throw new Error("El segmento no tiene destinatarios activos (o todos están suprimidos).");
            const isMass = await isMassCampaign(supabase, contactIds.length);

            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, {
                actionType: "request_campaign_send", resourceType: "mkt_campaign", resourceId: campaignId, payload: { scheduledAt: scheduledAt ?? null },
            });

            const futureSchedule = scheduledAt && new Date(scheduledAt).getTime() > Date.now();

            if (!isMass) {
                await supabase.from("mkt_campaigns").update({ is_mass: false, scheduled_at: futureSchedule ? scheduledAt : null, status: futureSchedule ? "scheduled" : "draft" }).eq("id", campaignId);
                if (futureSchedule) return jsonResponse({ ok: true, scheduled: true, scheduledAt });
                const result = await executeCampaignSend(supabase, campaignId);
                // `sentNow`, no `sent`: `result.sent` ya es el CONTEO numérico
                // de mensajes enviados — nombrar igual la bandera de "se
                // envió ahora mismo" la habría pisado con el spread de abajo
                // (encontrado en la verificación en vivo: la respuesta traía
                // `sent: 1` en vez de `sent: true`, silenciosamente).
                return jsonResponse({ ok: true, sentNow: true, ...result });
            }

            // Masiva: pasa por maker/checker — reason obligatorio (mínimo 4, igual que el resto del sistema).
            if (reason.length < 4) throw new Error("Esta campaña es masiva: debes indicar el motivo de la solicitud (mínimo 4 caracteres).");
            await supabase.from("mkt_campaigns").update({ is_mass: true, scheduled_at: futureSchedule ? scheduledAt : null, status: "pending_approval" }).eq("id", campaignId);
            const request = await createApprovalRequest(supabase, profile.userId, {
                actionType: "send_marketing_campaign", resourceType: "mkt_campaign", resourceId: campaignId,
                payload: { campaignId }, riskLevel: "N2", reason, requestStepUpChallengeId: stepUpChallengeId,
            });
            await supabase.from("mkt_campaigns").update({ approval_request_id: request.approvalRequestId }).eq("id", campaignId);
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: "marketing.campaign_send_requested", resourceType: "mkt_campaign", resourceId: campaignId, newValue: { recipients: contactIds.length, scheduledAt }, reason, riskLevel: "N2", approvalRequestId: request.approvalRequestId, ip });
            return jsonResponse({ ok: true, pending: true, recipients: contactIds.length, ...request });
        }

        if (action === "cancel_campaign") {
            const campaignId = cleanText(body.campaignId);
            const { data: existing } = await supabase.from("mkt_campaigns").select("status").eq("id", campaignId).maybeSingle();
            if (!existing || !["scheduled", "pending_approval"].includes(cleanText((existing as UnknownRecord).status))) {
                throw new Error("Solo se puede cancelar una campaña programada o pendiente de aprobación.");
            }
            const { error } = await supabase.from("mkt_campaigns").update({ status: "canceled" }).eq("id", campaignId);
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        if (action === "admin_decide_approval_request") {
            const approvalRequestId = cleanText(body.approvalRequestId);
            const decision = cleanText(body.decision);
            const stepUpChallengeId = cleanText(body.stepUpChallengeId);
            if (!approvalRequestId) throw new Error("Falta la solicitud de aprobación.");
            if (decision !== "approved" && decision !== "rejected") throw new Error("Decisión inválida.");
            if (!stepUpChallengeId) throw new Error("Falta la reautenticación reforzada para esta acción.");
            await requireVerifiedStepUp(supabase, profile.userId, stepUpChallengeId, { actionType: "decide_approval_request", resourceType: "approval_request", resourceId: approvalRequestId, payload: { decision } });
            const result = await decideApprovalRequest(supabase, profile.userId, { approvalRequestId, decision });
            if (decision === "rejected") {
                const { data: request } = await supabase.from("approval_requests").select("resource_id").eq("id", approvalRequestId).maybeSingle();
                const campaignId = cleanText(asRecord(request).resource_id);
                if (campaignId) await supabase.from("mkt_campaigns").update({ status: "canceled" }).eq("id", campaignId);
            }
            const isBootstrap = Boolean((result as UnknownRecord).selfApprovedBootstrap);
            await logAuditEvent(supabase, { actorUserId: profile.userId, action: isBootstrap ? `approval_request.self_approved_bootstrap_${decision}` : `approval_request.${decision}`, resourceType: "approval_request", resourceId: approvalRequestId, newValue: result, riskLevel: isBootstrap ? "N3" : "N2", approvalRequestId, ip });
            return jsonResponse({ ok: true, ...result });
        }

        if (action === "record_conversion") {
            const campaignId = cleanText(body.campaignId);
            const contactId = cleanText(body.contactId);
            const conversionType = cleanText(body.conversionType);
            if (!campaignId || !contactId || !["trial_started", "subscription_started", "other"].includes(conversionType)) throw new Error("campaignId, contactId y conversionType válido son obligatorios.");
            const { error } = await supabase.from("mkt_campaign_conversions").insert(asInsert<PublicInsert<"mkt_campaign_conversions">>({ campaign_id: campaignId, contact_id: contactId, conversion_type: conversionType, notes: nullableText(body.notes, 2000), recorded_by: profile.userId }));
            if (error) throw new Error(error.message);
            return jsonResponse({ ok: true });
        }

        return jsonResponse({ ok: false, error: `Acción desconocida: ${action}` }, { status: 400 });
    } catch (error) {
        const status = Number((error as { status?: number })?.status || 400);
        return jsonResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status });
    }
});
