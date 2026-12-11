// Cobros en el Chat — Servicios (SL-PMO-016), Fase 3: función de borde.
//
// El lead le paga al NEGOCIO dentro del chat — dirección OPUESTA a
// payments-onboarding-api (negocio -> Simplia). Nunca reutilizar sus tablas
// ni su lógica de facturación; solo se comparte el validador de
// identificación fiscal país-agnóstico y el patrón de renderizado de PDF.
//
// Llamada principalmente por n8n (server-to-server, secreto compartido
// `x-lead-payments-secret` == LEAD_PAYMENTS_WORKER_SECRET — mismo patrón que
// `x-bre-worker-secret` en onboarding-bre-api) y por el webhook de PayPhone
// (público, sin JWT, sin firma verificable — ver el aviso en
// `handlePayphoneWebhook`).
//
// Referencia de diseño: docs/business/SL-PMO-016_Cobros_en_el_Chat_Servicios_v1.0.md
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
    canTransitionLeadPayment,
    classifyProofCheck,
    computeExpectedAmountCents,
    computePaymentExpiresAt,
    generateShortReference,
    isLeadPaymentEligibleForSettings,
    type LeadPaymentStatus,
    type ProofChecks,
} from "../_shared/lead-payments-model.ts";
import {
    buildLeadSaleDocumentNumber,
    buildLeadSaleDocumentViewModel,
    resolveLeadSaleCustomerIdentity,
    type LeadSaleSellerInfo,
} from "../_shared/lead-sale-document-model.ts";
import { renderLeadSaleDocumentPdf } from "../_shared/pdf/leadSaleDocumentPdf.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { guardOutgoingEmail } from "../_shared/staging-email-guard.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-lead-payments-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Sin <Database>: esta función solo toca tablas nuevas (lead_payment_*,
// lead_sales_documents) que database.types.ts todavía no incluye (ver
// docs/cobros/README.md — regenerarlo queda para cuando eso deje de ser
// cierto) y ese archivo pesa 359 KB, demasiado para desplegar inline sin el
// CLI. Consistente con el patrón de "deuda heredada" que ya toleran
// payments-onboarding-api/billing-email-webhook en el ratchet de tipos.
//
// El alias se deriva de esta MISMA función factory (no de `createClient`
// desnudo) porque los parámetros genéricos por defecto de createClient
// resuelven distinto según el sitio de la llamada — derivarlo aparte
// producía un choque de tipos ("public" no asignable a "never") entre el
// alias y el valor real devuelto por createClient(url, key).
const createServiceClient = (url: string, key: string) => createClient(url, key);
type SupabaseClient = ReturnType<typeof createServiceClient>;
type UnknownRecord = Record<string, unknown>;

const jsonResponse = (payload: UnknownRecord, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });

const errorMessage = (error: unknown): string => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const httpError = (status: number, message: string) => Object.assign(new Error(message), { status });

const cleanText = (value: unknown): string => String(value ?? "").trim();

// ---------------------------------------------------------------------------
// Autenticación de máquina a máquina para n8n — mismo patrón que
// onboarding-bre-api usa con x-bre-worker-secret.
// ---------------------------------------------------------------------------

const requireWorkerSecret = (req: Request): void => {
    const expected = Deno.env.get("LEAD_PAYMENTS_WORKER_SECRET") ?? "";
    const provided = req.headers.get("x-lead-payments-secret") ?? "";
    if (!expected || provided !== expected) {
        throw httpError(401, "No autorizado: falta o no coincide x-lead-payments-secret.");
    }
};

// ---------------------------------------------------------------------------
// Utilidades de datos compartidas por varias acciones
// ---------------------------------------------------------------------------

interface BankAccountConfig {
    bankName: string;
    accountType: string;
    accountNumber: string;
    holderName: string;
    holderTaxId: string;
    currency: string;
}

interface LeadPaymentSettingsRow {
    organization_id: string;
    enabled: boolean;
    enabled_at: string | null;
    enabled_methods: string[];
    default_currency: string;
    amount_mode: "fixed" | "percentage" | "catalog_price";
    fixed_amount_cents: number | null;
    percentage_bps: number | null;
    bank_accounts: BankAccountConfig[];
    payment_window_hours: number;
    reminder_offsets_min: number[];
    review_sla_hours: number;
    auto_approve_enabled: boolean;
}

async function loadEnabledSettings(supabase: SupabaseClient, organizationId: string): Promise<LeadPaymentSettingsRow> {
    const { data, error } = await supabase
        .from("organization_payment_settings" as never)
        .select("*")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (error) throw httpError(500, `No se pudo leer la configuración de Cobros: ${error.message}`);
    const settings = data as unknown as LeadPaymentSettingsRow | null;
    if (!settings || !settings.enabled) {
        throw httpError(409, "Cobros no está activo para este negocio.");
    }
    return settings;
}

async function assertOrganizationIsPaid(supabase: SupabaseClient, organizationId: string): Promise<void> {
    // La firma real es organization_plan_tier(p_organization_id uuid) — un
    // nombre de parámetro equivocado aquí no da error, PostgREST solo
    // devuelve data=null, y null !== 'paid' rechazaba SIEMPRE en silencio.
    const { data: tier } = await supabase.rpc("organization_plan_tier", { p_organization_id: organizationId } as never);
    if (tier !== "paid") {
        throw httpError(402, "Cobros solo está disponible en plan pagado — la prueba gratuita no puede cobrar dinero real a un consumidor.");
    }
}

async function loadIntent(supabase: SupabaseClient, leadPaymentIntentId: string): Promise<UnknownRecord> {
    const { data, error } = await supabase
        .from("lead_payment_intents" as never)
        .select("*")
        .eq("id", leadPaymentIntentId)
        .maybeSingle();
    if (error) throw httpError(500, `No se pudo leer el cobro: ${error.message}`);
    if (!data) throw httpError(404, "Cobro no encontrado.");
    return data as unknown as UnknownRecord;
}

async function transitionIntent(
    supabase: SupabaseClient,
    intent: UnknownRecord,
    newStatus: LeadPaymentStatus,
    causedBy: string,
    reason: string | null,
    extraUpdate: UnknownRecord = {},
): Promise<UnknownRecord> {
    const currentStatus = String(intent.status) as LeadPaymentStatus;
    if (!canTransitionLeadPayment(currentStatus, newStatus)) {
        throw httpError(409, `Transición inválida: ${currentStatus} -> ${newStatus}.`);
    }
    const { data, error } = await supabase
        .from("lead_payment_intents" as never)
        .update({ status: newStatus, ...extraUpdate } as never)
        .eq("id", intent.id as string)
        .select("*")
        .single();
    if (error) throw httpError(500, `No se pudo actualizar el cobro: ${error.message}`);

    const { error: eventError } = await supabase.from("lead_payment_events" as never).insert({
        organization_id: intent.organization_id,
        lead_payment_intent_id: intent.id,
        previous_status: currentStatus,
        new_status: newStatus,
        caused_by: causedBy,
        reason,
    } as never);
    if (eventError) {
        // La auditoría no debe tumbar la transición real, pero sí queda visible en logs.
        console.error("lead-payments-api: fallo insertando lead_payment_events", eventError);
    }

    return data as unknown as UnknownRecord;
}

// ---------------------------------------------------------------------------
// Cumplimiento posterior al pago (SL-PMO-016 §13.17, citas solamente por
// ahora — reuniones exige un cliente de Calendar en Edge Functions que no se
// construyó todavía). La compuerta de n8n reserva el cupo en
// scheduled_appointments (status pending_payment, ver createIntent abajo) al
// mismo tiempo que crea la intención; cuando el pago llega a 'paid', esta
// función la pasa a 'scheduled' y envía los correos — igual patrón que
// N8N_WORKFLOW.md §24 (Gmail del propio negocio vía HTTP con refresh_token),
// para no duplicar una tercera copia del envío de correos que ya diverge
// entre citas y reuniones.
// ---------------------------------------------------------------------------

// Nombres de campo calcados 1:1 de las columnas REALES de
// public.scheduled_appointments y de cómo el nodo "create new appointment"
// de citas.json ya las llena (verificado contra el JSON exportado, no contra
// la migración original de 2026-06-30 — esa migración quedó desactualizada:
// `agency`/`product`/`identification`/`age`/`city` llegaron después por una
// migración que nunca se commiteó como archivo local, drift documentado en
// CLAUDE.md para otras tablas y encontrado aquí de la misma forma).
interface AppointmentSnapshot {
    fullName: string | null;
    phone: string | null;
    email: string | null;
    agency: string | null;
    city: string | null;
    age: string | null;
    identification: string | null;
    product: string | null;
    appointmentDate: string;
    appointmentTime: string;
    appointmentTimezone: string | null;
    businessTimezone: string | null;
    requesterTimezone: string | null;
    sourceChannel: string | null;
}

function parseAppointmentSnapshot(value: unknown): AppointmentSnapshot | null {
    if (!value || typeof value !== "object") return null;
    const record = value as UnknownRecord;
    const appointmentDate = cleanText(record.appointmentDate);
    const appointmentTime = cleanText(record.appointmentTime);
    if (!appointmentDate || !appointmentTime) return null;
    return {
        fullName: cleanText(record.fullName) || null,
        phone: cleanText(record.phone) || null,
        email: cleanText(record.email) || null,
        agency: cleanText(record.agency) || null,
        city: cleanText(record.city) || null,
        age: cleanText(record.age) || null,
        identification: cleanText(record.identification) || null,
        product: cleanText(record.product) || null,
        appointmentDate,
        appointmentTime,
        appointmentTimezone: cleanText(record.appointmentTimezone) || null,
        businessTimezone: cleanText(record.businessTimezone) || null,
        requesterTimezone: cleanText(record.requesterTimezone) || null,
        sourceChannel: cleanText(record.sourceChannel) || null,
    };
}

/**
 * Intercambia el refresh_token del negocio por un access_token de Google.
 * Degrada a `null` (nunca lanza) si el negocio no conectó Google — un correo
 * que no sale no debe tumbar la confirmación del pago, igual que en n8n.
 */
async function resolveGoogleAccessToken(supabase: SupabaseClient, organizationId: string): Promise<string | null> {
    const [{ data: clientId }, { data: clientSecret }, { data: refreshToken }] = await Promise.all([
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_calendar_client_id" }),
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_calendar_client_secret" }),
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "google_oauth_refresh_token" }),
    ]);
    const id = cleanText(clientId);
    const secret = cleanText(clientSecret);
    const refresh = cleanText(refreshToken);
    if (!id || !secret || !refresh) return null;

    try {
        const response = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }),
        });
        if (!response.ok) return null;
        const data = await response.json().catch(() => null) as UnknownRecord | null;
        return cleanText(data?.access_token) || null;
    } catch {
        return null;
    }
}

/** MIME RFC822 mínimo (To/Subject/HTML) codificado en base64url, igual al que arman los nodos Code de n8n. */
function buildGmailRawMessage(to: string, subject: string, html: string): string {
    const encodedSubject = `=?UTF-8?B?${btoa(unescape(encodeURIComponent(subject)))}?=`;
    const message = [
        `To: ${to}`,
        `Subject: ${encodedSubject}`,
        "Content-Type: text/html; charset=UTF-8",
        "",
        html,
    ].join("\r\n");
    const bytes = new TextEncoder().encode(message);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sendGmailMessage(accessToken: string, to: string, subject: string, html: string): Promise<void> {
    // En pruebas solo sale a EMAIL_ALLOWED_RECIPIENTS y con «[PRUEBAS]» (staging-email-guard.ts).
    const guarded = guardOutgoingEmail([to], subject, "confirmación de pago");
    if (guarded.blocked.length) return;
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: buildGmailRawMessage(to, guarded.subject, html) }),
    });
    if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Gmail rechazó el envío (HTTP ${response.status}): ${text.slice(0, 300)}`);
    }
}

const buildEmailRows = (pairs: Array<[string, string | null | undefined]>): string =>
    pairs.filter(([, value]) => Boolean(value)).map(([label, value]) => `<p><strong>${label}:</strong> ${value}</p>`).join("");

/**
 * Envía las dos confirmaciones (cliente + negocio) tras aprobar el pago,
 * calcado del contenido de N8N_WORKFLOW.md §24. Cada rama se omite entera si
 * falta el destinatario — nunca revienta la aprobación del pago por esto.
 */
async function sendAppointmentConfirmationEmails(
    supabase: SupabaseClient,
    intent: UnknownRecord,
    appointment: UnknownRecord,
): Promise<UnknownRecord> {
    const organizationId = intent.organization_id as string;
    const accessToken = await resolveGoogleAccessToken(supabase, organizationId);
    if (!accessToken) return { customer: { sent: false, reason: "sin Google conectado" }, business: { sent: false, reason: "sin Google conectado" } };

    const amountCents = (intent.amount_confirmed_cents as number | null) ?? (intent.amount_expected_cents as number);
    const amountText = `${intent.currency} ${(amountCents / 100).toFixed(2)}`;
    const results: UnknownRecord = {};

    const customerEmail = cleanText(appointment.email as string | null);
    if (customerEmail) {
        const html = [
            `<p>Tu cita quedó confirmada — tu pago de ${amountText} ya fue procesado (referencia ${intent.short_reference}).</p>`,
            buildEmailRows([
                ["Sede", appointment.agency as string | null],
                ["Fecha", appointment.appointment_date as string | null],
                ["Hora", appointment.appointment_time as string | null],
                ["Motivo", intent.concept as string | null],
            ]),
            "<p>Te recomendamos llegar con unos minutos de antelación.</p>",
        ].join("");
        try {
            await sendGmailMessage(accessToken, customerEmail, "Cita confirmada", html);
            results.customer = { sent: true, to: customerEmail };
        } catch (error) {
            results.customer = { sent: false, error: errorMessage(error) };
        }
    } else {
        results.customer = { sent: false, reason: "sin destinatario configurado" };
    }

    const { data: notif } = await supabase
        .from("organization_notification_settings")
        .select("bot_events_email, notify_appointments")
        .eq("organization_id", organizationId)
        .maybeSingle();
    const businessEmail = notif && (notif as UnknownRecord).notify_appointments === false ? "" : cleanText((notif as UnknownRecord | null)?.bot_events_email);
    if (businessEmail) {
        const html = [
            `<p>Nueva cita pagada — ${amountText} (referencia ${intent.short_reference}).</p>`,
            buildEmailRows([
                ["Cliente", appointment.full_name as string | null],
                ["Teléfono", appointment.phone as string | null],
                ["Correo", appointment.email as string | null],
                ["Producto", appointment.product as string | null],
                ["Sede", appointment.agency as string | null],
                ["Fecha", appointment.appointment_date as string | null],
                ["Hora", appointment.appointment_time as string | null],
            ]),
        ].join("");
        try {
            await sendGmailMessage(accessToken, businessEmail, "Nueva cita pagada", html);
            results.business = { sent: true, to: businessEmail };
        } catch (error) {
            results.business = { sent: false, error: errorMessage(error) };
        }
    } else {
        results.business = { sent: false, reason: "sin destinatario configurado" };
    }

    return results;
}

/**
 * Pasa la cita reservada de 'pending_payment' a 'scheduled' y dispara los
 * correos. Idempotente: si ya está 'scheduled' (reintento de webhook o de
 * n8n), no reenvía nada. Best-effort a propósito — un fallo de correo no
 * puede deshacer un pago ya confirmado.
 */
async function fulfillLeadPayment(supabase: SupabaseClient, leadPaymentIntentId: string): Promise<UnknownRecord> {
    const intent = await loadIntent(supabase, leadPaymentIntentId);
    if (intent.status !== "paid") {
        return { ok: false, reason: `El cobro no está pagado todavía (status=${intent.status}).` };
    }

    const { data: appointment, error: appointmentError } = await supabase
        .from("scheduled_appointments")
        .select("*")
        .eq("lead_payment_intent_id", leadPaymentIntentId)
        .maybeSingle();
    if (appointmentError) throw httpError(500, `No se pudo leer la cita asociada: ${appointmentError.message}`);
    if (!appointment) {
        return { ok: false, reason: "Este cobro no tiene una cita reservada (no se envió appointmentSnapshot en create_intent, o es de reuniones — no implementado todavía)." };
    }
    const appt = appointment as unknown as UnknownRecord;
    if (appt.status === "scheduled") {
        return { ok: true, alreadyFulfilled: true, appointmentId: appt.id };
    }
    if (appt.status !== "pending_payment") {
        return { ok: false, reason: `La cita está en un estado inesperado para cumplir el pago: ${appt.status}.` };
    }

    const { error: updateError } = await supabase
        .from("scheduled_appointments")
        .update({ status: "scheduled" })
        .eq("id", appt.id as string);
    if (updateError) throw httpError(500, `No se pudo confirmar la cita: ${updateError.message}`);

    const emails = await sendAppointmentConfirmationEmails(supabase, intent, appt).catch((error) => ({ ok: false, error: errorMessage(error) }));
    return { ok: true, appointmentId: appt.id, emails };
}

async function sendChatwootMessage(
    supabase: SupabaseClient,
    organizationId: string,
    conversationId: string,
    content: string,
): Promise<void> {
    const { data: account } = await supabase
        .from("organization_chatwoot_accounts")
        .select("chatwoot_account_id, chatwoot_base_url")
        .eq("organization_id", organizationId)
        .maybeSingle();
    if (!account) {
        console.error("lead-payments-api: no hay cuenta de Chatwoot para la organización", organizationId);
        return;
    }
    const { data: apiTokenValue } = await supabase.rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
    });
    const apiToken = cleanText(apiTokenValue);
    if (!apiToken) {
        console.error("lead-payments-api: falta chatwoot_api_token para la organización", organizationId);
        return;
    }
    const baseUrl = resolveOrganizationChatwootBaseUrl(account.chatwoot_base_url);
    const url = `${baseUrl}/api/v1/accounts/${account.chatwoot_account_id}/conversations/${conversationId}/messages`;
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", api_access_token: apiToken },
        body: JSON.stringify({ content, message_type: "outgoing", private: false }),
    });
    if (!response.ok) {
        console.error("lead-payments-api: Chatwoot rechazó el mensaje", response.status, await response.text());
    }
}

// ---------------------------------------------------------------------------
// create_intent — n8n. Calcula el monto, reserva una referencia corta y crea
// la fila en 'draft' (todavía sin método — §6.1).
// ---------------------------------------------------------------------------

async function createIntent(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const organizationId = cleanText(body.organizationId);
    const conversationId = cleanText(body.conversationId);
    const concept = cleanText(body.concept);
    if (!organizationId || !conversationId || !concept) {
        throw httpError(422, "organizationId, conversationId y concept son obligatorios.");
    }

    const settings = await loadEnabledSettings(supabase, organizationId);
    await assertOrganizationIsPaid(supabase, organizationId);

    // Reutiliza una intención ya abierta para la misma conversación en vez de
    // fallar contra el índice único — create_intent es idempotente por diseño.
    const { data: existing } = await supabase
        .from("lead_payment_intents" as never)
        .select("*")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .in("status", ["draft", "awaiting_method", "awaiting_payment", "proof_submitted", "under_review", "partially_paid"])
        .maybeSingle();
    if (existing) {
        const existingIntent = existing as unknown as UnknownRecord;
        const { data: existingAppt } = await supabase
            .from("scheduled_appointments")
            .select("id")
            .eq("lead_payment_intent_id", existingIntent.id as string)
            .maybeSingle();
        return { ...existingIntent, scheduledAppointmentId: (existingAppt as UnknownRecord | null)?.id ?? null };
    }

    const appointmentSnapshot = parseAppointmentSnapshot(body.appointmentSnapshot);

    let fullPriceCents: number | null = typeof body.fullPriceCents === "number" ? body.fullPriceCents : null;
    const catalogItemId = cleanText(body.catalogItemId) || null;
    if (settings.amount_mode === "catalog_price" && fullPriceCents === null && catalogItemId) {
        const { data: catalogItem } = await supabase
            .schema("bre")
            .from("catalog_items")
            .select("price_amount")
            .eq("id", catalogItemId)
            .maybeSingle();
        if (catalogItem?.price_amount != null) {
            fullPriceCents = Math.round(Number(catalogItem.price_amount) * 100);
        }
    }

    const amountExpectedCents = computeExpectedAmountCents(
        {
            amountMode: settings.amount_mode,
            fixedAmountCents: settings.fixed_amount_cents,
            percentageBps: settings.percentage_bps,
            catalogPriceUnits: fullPriceCents !== null ? fullPriceCents / 100 : null,
        },
        fullPriceCents,
    );
    if (amountExpectedCents === null) {
        throw httpError(422, "No se pudo calcular el monto a cobrar — revisa la configuración de Cobros de este negocio.");
    }

    if (!isLeadPaymentEligibleForSettings(new Date(), settings.enabled_at ? new Date(settings.enabled_at) : null)) {
        throw httpError(409, "Cobros se activó después de que empezó esta conversación — no aplica retroactivamente.");
    }

    const { data: seqValue, error: seqError } = await supabase.rpc("next_lead_payment_short_reference" as never);
    if (seqError) throw httpError(500, `No se pudo generar la referencia del cobro: ${seqError.message}`);
    const shortReference = generateShortReference(seqValue as number);

    const breProjectId = cleanText(body.breProjectId) || null;
    const contactId = cleanText(body.contactId) || null;

    const { data: created, error } = await supabase
        .from("lead_payment_intents" as never)
        .insert({
            organization_id: organizationId,
            bre_project_id: breProjectId,
            conversation_id: conversationId,
            contact_id: contactId,
            status: "draft",
            currency: settings.default_currency,
            amount_expected_cents: amountExpectedCents,
            concept,
            catalog_item_id: catalogItemId,
            short_reference: shortReference,
        } as never)
        .select("*")
        .single();
    if (error) throw httpError(500, `No se pudo crear el cobro: ${error.message}`);
    const createdIntent = created as unknown as UnknownRecord;

    // Reserva el cupo AHORA, en 'pending_payment' — no cuando el pago se
    // aprueba. Si el índice único parcial (bre_project_id, fecha, hora, lead)
    // rechaza el insert, alguien más se quedó con ese horario mientras este
    // cliente pagaba; se aborta el cobro entero (nada creado hasta aquí
    // sobrevive a un lead) en vez de dejar una intención huérfana sin cita.
    let scheduledAppointmentId: string | null = null;
    if (appointmentSnapshot) {
        const { data: apptRow, error: apptError } = await supabase
            .from("scheduled_appointments")
            .insert({
                organization_id: organizationId,
                bre_project_id: breProjectId,
                conversation_id: conversationId,
                contact_id: contactId,
                full_name: appointmentSnapshot.fullName,
                phone: appointmentSnapshot.phone,
                email: appointmentSnapshot.email,
                agency: appointmentSnapshot.agency,
                city: appointmentSnapshot.city,
                age: appointmentSnapshot.age,
                identification: appointmentSnapshot.identification,
                product: appointmentSnapshot.product,
                appointment_date: appointmentSnapshot.appointmentDate,
                appointment_time: appointmentSnapshot.appointmentTime,
                appointment_timezone: appointmentSnapshot.appointmentTimezone,
                business_timezone: appointmentSnapshot.businessTimezone,
                requester_timezone: appointmentSnapshot.requesterTimezone,
                status: "pending_payment",
                source_channel: appointmentSnapshot.sourceChannel,
                lead_payment_intent_id: createdIntent.id,
            })
            .select("id")
            .single();
        if (apptError) {
            await supabase.from("lead_payment_intents" as never).delete().eq("id", createdIntent.id as string);
            if (apptError.code === "23505") {
                throw httpError(409, "Ese horario ya no está disponible — se ocupó mientras se procesaba el pago. Ofrece otra fecha u hora.");
            }
            throw httpError(500, `No se pudo reservar el cupo de la cita: ${apptError.message}`);
        }
        scheduledAppointmentId = (apptRow as UnknownRecord).id as string;
    }

    await transitionIntent(supabase, createdIntent, "awaiting_method", "bot", null);
    return { ...createdIntent, status: "awaiting_method", scheduledAppointmentId };
}

// ---------------------------------------------------------------------------
// select_bank_transfer — n8n. El lead eligió transferencia: se le entrega la
// cuenta configurada y arranca el reloj de la ventana de pago (§7).
// ---------------------------------------------------------------------------

async function selectBankTransfer(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
    if (!leadPaymentIntentId) throw httpError(422, "leadPaymentIntentId es obligatorio.");

    const intent = await loadIntent(supabase, leadPaymentIntentId);
    const settings = await loadEnabledSettings(supabase, intent.organization_id as string);
    const account = settings.bank_accounts?.[0];
    if (!account) throw httpError(409, "El negocio no tiene una cuenta bancaria configurada para Cobros.");

    const now = new Date();
    const expiresAt = computePaymentExpiresAt(now, settings.payment_window_hours);

    return await transitionIntent(supabase, intent, "awaiting_payment", "bot", null, {
        provider: "bank_transfer",
        bank_account_snapshot: account,
        expires_at: expiresAt.toISOString(),
    });
}

// ---------------------------------------------------------------------------
// create_payphone_link — n8n. Genera un link real de pago vía la API de
// Links de PayPhone (verificada en vivo el 9-sep-2026: sin geo-bloqueo, a
// diferencia del Botón de Pago). Credenciales POR NEGOCIO en el vault, nunca
// las globales de Simplia (PAYPHONE_TOKEN/PAYPHONE_STORE_ID son de la
// dirección opuesta, negocio -> Simplia).
// ---------------------------------------------------------------------------

const PAYPHONE_LINKS_URL = "https://pay.payphonetodoesposible.com/api/Links";

async function createPayphoneLink(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
    if (!leadPaymentIntentId) throw httpError(422, "leadPaymentIntentId es obligatorio.");

    const intent = await loadIntent(supabase, leadPaymentIntentId);
    const organizationId = intent.organization_id as string;
    const settings = await loadEnabledSettings(supabase, organizationId);

    const [{ data: token }, { data: storeId }] = await Promise.all([
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "payphone_link_token" }),
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "payphone_link_store_id" }),
    ]);
    const bearerToken = cleanText(token);
    const bearerStoreId = cleanText(storeId);
    if (!bearerToken || !bearerStoreId) {
        throw httpError(409, "El negocio no tiene configurado PayPhone para Cobros (falta token o storeId).");
    }

    const amountCents = intent.amount_expected_cents as number;

    // [NO VERIFICADO — la forma exacta de la respuesta de /api/Links no quedó
    // registrada en la prueba en vivo del 9-sep-2026]. Se busca el link en
    // varios nombres de campo plausibles y se falla explícito si ninguno
    // aparece, en vez de asumir uno y fallar en silencio. La respuesta cruda
    // se guarda en metadata para poder ajustar esto con un caso real.
    const response = await fetch(PAYPHONE_LINKS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${bearerToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            amount: amountCents,
            amountWithoutTax: amountCents,
            amountWithTax: 0,
            tax: 0,
            service: 0,
            tip: 0,
            currency: intent.currency,
            reference: intent.concept,
            clientTransactionId: intent.short_reference,
            storeId: bearerStoreId,
            expireIn: settings.payment_window_hours,
        }),
    });
    const raw = await response.text();
    // [VERIFICADO EN VIVO el 9-sep-2026 contra Test 3]: POST /api/Links NO
    // devuelve un objeto con un campo — el cuerpo ENTERO es un string JSON
    // plano con la URL corta ("https://ppls.me/..."). Se comprueba ese caso
    // primero; los otros nombres quedan como red de seguridad por si un modo
    // de la API (producción vs prueba, u otra versión) sí envuelve en objeto.
    let parsed: unknown = null;
    try {
        parsed = JSON.parse(raw || "null");
    } catch {
        parsed = null;
    }
    if (!response.ok) {
        throw httpError(502, `PayPhone rechazó la creación del link (HTTP ${response.status}): ${raw.slice(0, 300)}`);
    }
    const payload: UnknownRecord = typeof parsed === "object" && parsed !== null ? (parsed as UnknownRecord) : {};
    const payUrl =
        (typeof parsed === "string" ? cleanText(parsed) : "") ||
        cleanText(payload.paylink) ||
        cleanText(payload.payWithPayPhone) ||
        cleanText(payload.paymentUrl) ||
        cleanText(payload.url) ||
        cleanText((payload.data as UnknownRecord | undefined)?.paylink);
    if (!payUrl) {
        throw httpError(502, `PayPhone respondió sin un campo de link reconocible: ${raw.slice(0, 300)}`);
    }

    const now = new Date();
    const expiresAt = computePaymentExpiresAt(now, settings.payment_window_hours);

    return await transitionIntent(supabase, intent, "awaiting_payment", "bot", null, {
        provider: "payphone_link",
        pay_url: payUrl,
        expires_at: expiresAt.toISOString(),
        metadata: { ...(intent.metadata as UnknownRecord), payphone_link_response: parsed },
    });
}

// ---------------------------------------------------------------------------
// payphone_webhook — PayPhone. Público, sin JWT. [VERIFICADO en el diseño,
// §11.2]: PayPhone no documenta firma ni reintentos para este webhook —
// riesgo aceptado explícitamente solo para la fase de pruebas (sin clientes
// reales todavía), nunca para producción real sin resolverlo antes.
// Se registra el evento crudo SIEMPRE, se corrobora contra nuestro propio
// monto esperado antes de mover a 'paid', y solo entonces se dispara el
// documento y el mensaje al lead.
// ---------------------------------------------------------------------------

async function handlePayphoneWebhook(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const clientTransactionId = cleanText(body.clientTransactionId) || cleanText(body.reference);
    const { data: intentRow } = await supabase
        .from("lead_payment_intents" as never)
        .select("*")
        .eq("short_reference", clientTransactionId)
        .maybeSingle();

    await supabase.from("lead_payment_webhook_events" as never).insert({
        organization_id: intentRow ? (intentRow as unknown as UnknownRecord).organization_id : null,
        lead_payment_intent_id: intentRow ? (intentRow as unknown as UnknownRecord).id : null,
        provider: "payphone_link",
        event_type: cleanText(body.transactionStatus) || "unknown",
        payload: body,
        status: intentRow ? "processed" : "ignored",
    } as never);

    if (!intentRow) {
        return { ok: true, matched: false };
    }
    const intent = intentRow as unknown as UnknownRecord;

    const reportedStatus = cleanText(body.transactionStatus).toLowerCase();
    const isApproved = reportedStatus === "approved" || reportedStatus === "3";
    if (!isApproved) {
        return { ok: true, matched: true, applied: false, reason: "El webhook no reporta una transacción aprobada." };
    }

    const reportedAmountCents = typeof body.amount === "number" ? body.amount : null;
    const expectedAmountCents = intent.amount_expected_cents as number;
    if (reportedAmountCents !== null && reportedAmountCents !== expectedAmountCents) {
        // Discrepancia real: no se mueve a 'paid' solo con la palabra del
        // webhook. Se manda a revisión humana, igual que un comprobante
        // ambiguo (RN-02: nunca auto-aprobar sobre una señal dudosa).
        await transitionIntent(supabase, intent, "under_review", "webhook", `Monto reportado (${reportedAmountCents}) no coincide con el esperado (${expectedAmountCents}).`);
        return { ok: true, matched: true, applied: false, reason: "Discrepancia de monto — enviado a revisión humana." };
    }

    if (String(intent.status) === "paid") {
        return { ok: true, matched: true, applied: false, reason: "Ya estaba pagado (idempotente)." };
    }

    await transitionIntent(supabase, intent, "paid", "webhook", null, {
        amount_confirmed_cents: reportedAmountCents ?? expectedAmountCents,
        provider_reference: cleanText(body.transactionId) || cleanText(body.paymentId) || null,
    });

    await sendChatwootMessage(
        supabase,
        intent.organization_id as string,
        intent.conversation_id as string,
        `¡Pago confirmado! Recibimos tu pago de ${intent.currency} ${((reportedAmountCents ?? expectedAmountCents) / 100).toFixed(2)} — referencia ${intent.short_reference}. En un momento seguimos con tu cita.`,
    );

    // Best-effort: un fallo aquí no debe hacer que PayPhone reintente el
    // webhook entero (ya se movió a 'paid', que es lo irreversible).
    const fulfillment = await fulfillLeadPayment(supabase, intent.id as string).catch((error) => ({ ok: false, error: errorMessage(error) }));

    return { ok: true, matched: true, applied: true, fulfillment };
}

// ---------------------------------------------------------------------------
// submit_proof — n8n, tras su cadena de visión sobre la foto del
// comprobante. Aplica classifyProofCheck (§5.7/§8.3): lo inequívoco se
// auto-rechaza, TODO lo ambiguo va a revisión humana. Nunca hay auto-
// aprobación (RN-02) — solo un humano puede mover un cobro a 'paid' por esta
// vía (ver admin_decide_review).
// ---------------------------------------------------------------------------

async function submitProof(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
    if (!leadPaymentIntentId) throw httpError(422, "leadPaymentIntentId es obligatorio.");
    const intent = await loadIntent(supabase, leadPaymentIntentId);

    const storagePath = cleanText(body.storagePath);
    const contentType = cleanText(body.contentType) || "image/jpeg";
    const fileSizeBytes = typeof body.fileSizeBytes === "number" ? body.fileSizeBytes : 0;
    if (!storagePath || fileSizeBytes <= 0) {
        throw httpError(422, "storagePath y fileSizeBytes son obligatorios (el archivo ya debe estar subido a lead-payment-proofs).");
    }

    const checks: ProofChecks = {
        amountMatches: typeof body.amountMatches === "boolean" ? body.amountMatches : null,
        accountIsOurs: typeof body.accountIsOurs === "boolean" ? body.accountIsOurs : null,
        documentNumberUnused: typeof body.documentNumberUnused === "boolean" ? body.documentNumberUnused : null,
        currencyMatches: typeof body.currencyMatches === "boolean" ? body.currencyMatches : null,
    };
    const verdict = classifyProofCheck(checks);

    const proofStatus = verdict === "needs_human_review" ? "submitted" : "rejected";
    const { error: proofError } = await supabase.from("lead_payment_proofs" as never).insert({
        lead_payment_intent_id: leadPaymentIntentId,
        organization_id: intent.organization_id,
        storage_path: storagePath,
        content_type: contentType,
        file_size_bytes: fileSizeBytes,
        extracted_amount_cents: typeof body.extractedAmountCents === "number" ? body.extractedAmountCents : null,
        extracted_currency: cleanText(body.extractedCurrency) || null,
        extracted_document_number: cleanText(body.extractedDocumentNumber) || null,
        check_amount_matches: checks.amountMatches,
        check_account_is_ours: checks.accountIsOurs,
        check_document_number_unused: checks.documentNumberUnused,
        check_currency_matches: checks.currencyMatches,
        status: proofStatus,
    } as never);
    if (proofError) throw httpError(500, `No se pudo registrar el comprobante: ${proofError.message}`);

    await transitionIntent(supabase, intent, "proof_submitted", "bot", null);
    const updated = await transitionIntent(
        supabase,
        await loadIntent(supabase, leadPaymentIntentId),
        verdict === "needs_human_review" ? "under_review" : "rejected",
        "bot",
        verdict,
    );

    return { ...updated, verdict };
}

// ---------------------------------------------------------------------------
// admin_decide_review — el negocio (autenticado) aprueba, marca parcial o
// rechaza un cobro en 'under_review'. Único camino humano hacia 'paid' desde
// un comprobante ambiguo.
// ---------------------------------------------------------------------------

async function adminDecideReview(supabase: SupabaseClient, req: Request, body: UnknownRecord): Promise<UnknownRecord> {
    const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
    const decision = cleanText(body.decision); // "paid" | "partially_paid" | "rejected"
    if (!leadPaymentIntentId || !["paid", "partially_paid", "rejected"].includes(decision)) {
        throw httpError(422, "leadPaymentIntentId y decision (paid|partially_paid|rejected) son obligatorios.");
    }
    const intent = await loadIntent(supabase, leadPaymentIntentId);
    const userId = await requireOrgAccess(supabase, req, intent.organization_id as string);

    const extra: UnknownRecord = { reviewed_by: userId, reviewed_at: new Date().toISOString(), review_note: cleanText(body.note) || null };
    if (decision === "paid" || decision === "partially_paid") {
        extra.amount_confirmed_cents = typeof body.amountConfirmedCents === "number" ? body.amountConfirmedCents : intent.amount_expected_cents;
    }

    const updated = await transitionIntent(supabase, intent, decision as LeadPaymentStatus, `user:${userId}`, cleanText(body.note) || null, extra);

    if (decision === "paid") {
        await sendChatwootMessage(
            supabase,
            intent.organization_id as string,
            intent.conversation_id as string,
            `¡Tu pago fue confirmado! Referencia ${intent.short_reference}. En un momento seguimos con tu cita.`,
        );
        await fulfillLeadPayment(supabase, intent.id as string).catch((error) => {
            console.error("lead-payments-api: fulfillLeadPayment falló tras admin_decide_review", errorMessage(error));
        });
    } else if (decision === "rejected") {
        await sendChatwootMessage(
            supabase,
            intent.organization_id as string,
            intent.conversation_id as string,
            `No pudimos validar tu comprobante${body.note ? `: ${cleanText(body.note)}` : "."} ¿Puedes enviarlo de nuevo o intentar otro método de pago?`,
        );
    }

    return updated;
}

// ---------------------------------------------------------------------------
// save_payphone_credentials / get_payphone_credentials_status — el negocio
// (autenticado) guarda su propio token+storeId de PayPhone Links desde
// /integraciones → Cobros. Van por aquí y no por escritura directa porque
// set_organization_secret solo lo puede ejecutar service_role (verificado
// contra la base viva) — mismo motivo que Meta CAPI hace lo mismo con su
// access token.
// ---------------------------------------------------------------------------

async function requireOrgAccess(supabase: SupabaseClient, req: Request, organizationId: string): Promise<string> {
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userData, error: userError } = await supabase.auth.getUser(jwt);
    if (userError || !userData?.user) throw httpError(401, "Sesión no válida.");
    const userId = userData.user.id;

    // BUG REAL encontrado 2026-09-16 construyendo la pantalla de revisión: las
    // dos RPC de abajo leen auth.uid() en Postgres, que PostgREST resuelve del
    // JWT de la petición ACTUAL — y esta función corre con el cliente
    // service_role (sin sub), no con el JWT del negocio que get_user ya
    // verificó. Con eso, is_organization_member()/check_is_platform_admin()
    // devolvían false SIEMPRE, así que ningún company_owner/company_admin
    // pudo usar jamás save_payphone_credentials/get_payphone_credentials_status/
    // admin_decide_review por HTTP real — solo se habían probado escribiendo
    // directo a la base. Corregido consultando las tablas directo con el
    // userId ya verificado (el cliente service_role puede, sin RLS de por
    // medio) en vez de depender de auth.uid() dentro del RPC.
    const [memberResult, profileResult] = await Promise.all([
        supabase
            .from("organization_members")
            .select("organization_id")
            .eq("organization_id", organizationId)
            .eq("user_id", userId)
            .eq("status", "active")
            .maybeSingle(),
        supabase.from("user_profiles").select("role").eq("id", userId).maybeSingle(),
    ]);
    if (memberResult.error) throw httpError(500, `No se pudo verificar el acceso al negocio: ${memberResult.error.message}`);
    if (profileResult.error) throw httpError(500, `No se pudo verificar el rol del usuario: ${profileResult.error.message}`);
    const isMember = Boolean(memberResult.data);
    const isPlatformAdmin = (profileResult.data as UnknownRecord | null)?.role === "platform_admin";
    if (!isMember && !isPlatformAdmin) throw httpError(403, "No tienes acceso a este negocio.");
    return userId;
}

async function savePayphoneCredentials(supabase: SupabaseClient, req: Request, body: UnknownRecord): Promise<UnknownRecord> {
    const organizationId = cleanText(body.organizationId);
    const token = cleanText(body.token);
    const storeId = cleanText(body.storeId);
    if (!organizationId) throw httpError(422, "organizationId es obligatorio.");
    if (!token && !storeId) throw httpError(422, "Ingresa el token o el storeId — al menos uno.");
    await requireOrgAccess(supabase, req, organizationId);

    if (token) {
        const { error } = await supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "payphone_link_token",
            p_secret_value: token,
        });
        if (error) throw httpError(500, `No se pudo guardar el token: ${error.message}`);
    }
    if (storeId) {
        const { error } = await supabase.rpc("set_organization_secret", {
            p_organization_id: organizationId,
            p_secret_key: "payphone_link_store_id",
            p_secret_value: storeId,
        });
        if (error) throw httpError(500, `No se pudo guardar el storeId: ${error.message}`);
    }
    return { ok: true };
}

async function getPayphoneCredentialsStatus(supabase: SupabaseClient, req: Request, body: UnknownRecord): Promise<UnknownRecord> {
    const organizationId = cleanText(body.organizationId);
    if (!organizationId) throw httpError(422, "organizationId es obligatorio.");
    await requireOrgAccess(supabase, req, organizationId);

    const [{ data: token }, { data: storeId }] = await Promise.all([
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "payphone_link_token" }),
        supabase.rpc("get_organization_secret", { p_organization_id: organizationId, p_secret_key: "payphone_link_store_id" }),
    ]);
    return { hasToken: Boolean(cleanText(token)), hasStoreId: Boolean(cleanText(storeId)) };
}

// ---------------------------------------------------------------------------
// get_proof_signed_url — el negocio (autenticado), pantalla "Por revisar" del
// dashboard. `lead-payment-proofs` es un bucket privado sin policies propias
// (verificado contra la base viva) — un negocio no puede mintar su propia URL
// firmada, así que esto pasa por aquí con service_role, igual que
// issue_sale_document ya hace con el bucket de comprobantes de venta.
// ---------------------------------------------------------------------------

async function getProofSignedUrl(supabase: SupabaseClient, req: Request, body: UnknownRecord): Promise<UnknownRecord> {
    const proofId = cleanText(body.proofId);
    if (!proofId) throw httpError(422, "proofId es obligatorio.");

    const { data: proof, error: proofError } = await supabase
        .from("lead_payment_proofs" as never)
        .select("organization_id, storage_bucket, storage_path")
        .eq("id", proofId)
        .maybeSingle();
    if (proofError) throw httpError(500, `No se pudo leer el comprobante: ${proofError.message}`);
    if (!proof) throw httpError(404, "Comprobante no encontrado.");
    const proofRow = proof as unknown as UnknownRecord;

    await requireOrgAccess(supabase, req, proofRow.organization_id as string);

    const bucket = cleanText(proofRow.storage_bucket) || "lead-payment-proofs";
    const { data: signed, error: signError } = await supabase.storage
        .from(bucket)
        .createSignedUrl(proofRow.storage_path as string, 60 * 10);
    if (signError || !signed) throw httpError(500, `No se pudo generar el enlace del comprobante: ${signError?.message}`);

    return { signedUrl: signed.signedUrl };
}

// ---------------------------------------------------------------------------
// issue_sale_document — n8n, DESPUÉS de que el pago quedó 'paid' y el lead ya
// dio (o declinó dar) sus datos de facturación (§15.5: nunca antes de
// confirmar el pago). Genera el PDF, lo sube, y devuelve una URL firmada para
// que el bot se la entregue en el chat.
// ---------------------------------------------------------------------------

async function issueSaleDocument(supabase: SupabaseClient, body: UnknownRecord): Promise<UnknownRecord> {
    const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
    if (!leadPaymentIntentId) throw httpError(422, "leadPaymentIntentId es obligatorio.");
    const intent = await loadIntent(supabase, leadPaymentIntentId);
    if (intent.status !== "paid") throw httpError(409, "Solo se puede emitir el documento de un cobro ya pagado.");

    const { data: profile } = await supabase
        .from("organization_billing_profiles")
        .select("razon_social, tax_id, tax_id_country, direccion, billing_email")
        .eq("organization_id", intent.organization_id as string)
        .maybeSingle();
    const { data: org } = await supabase.from("organizations").select("name").eq("id", intent.organization_id as string).maybeSingle();

    const seller: LeadSaleSellerInfo = {
        legalName: cleanText(profile?.razon_social) || cleanText(org?.name) || "Negocio",
        taxId: cleanText(profile?.tax_id) || null,
        taxIdCountry: cleanText(profile?.tax_id_country) || "EC",
        address: cleanText(profile?.direccion) || null,
        email: cleanText(profile?.billing_email) || null,
    };

    // v1: nunca se bloquea la emisión del documento por falta de identificación
    // fiscal del cliente (§15.8) — se registra como consumidor final.
    const customer = resolveLeadSaleCustomerIdentity({
        legalName: cleanText(body.customerLegalName) || "Consumidor final",
        providedTaxId: cleanText(body.customerTaxId) || null,
        taxIdCountry: cleanText(body.customerTaxIdCountry) || seller.taxIdCountry,
        countryAllowsConsumerFinalWithoutTaxId: true,
    });
    if (!customer) throw httpError(500, "No se pudo resolver la identidad del cliente para el documento.");

    const documentNumber = buildLeadSaleDocumentNumber(intent.short_reference as string);
    const viewModel = buildLeadSaleDocumentViewModel({
        document: {
            documentNumber,
            issuedAt: new Date().toISOString().slice(0, 10),
            concept: intent.concept as string,
            currency: intent.currency as string,
            totalCents: (intent.amount_confirmed_cents as number | null) ?? (intent.amount_expected_cents as number),
            sriDocumentNumber: null,
            sriAuthorizationNumber: null,
        },
        seller,
        customer,
    });

    const pdfBytes = renderLeadSaleDocumentPdf(viewModel);
    const storagePath = `${intent.organization_id}/${documentNumber}.pdf`;
    const { error: uploadError } = await supabase.storage
        .from("lead-sales-documents")
        .upload(storagePath, pdfBytes, { contentType: "application/pdf", upsert: true });
    if (uploadError) throw httpError(500, `No se pudo guardar el documento: ${uploadError.message}`);

    const { data: signed, error: signError } = await supabase.storage
        .from("lead-sales-documents")
        .createSignedUrl(storagePath, 60 * 60 * 24 * 30);
    if (signError || !signed) throw httpError(500, `No se pudo generar el enlace del documento: ${signError?.message}`);

    const { error: docError } = await supabase.from("lead_sales_documents" as never).insert({
        organization_id: intent.organization_id,
        lead_payment_intent_id: intent.id,
        document_number: documentNumber,
        customer_name: customer.legalName,
        customer_tax_id: customer.taxId,
        customer_tax_id_country: customer.taxIdCountry,
        customer_email: cleanText(body.customerEmail) || null,
        concept: intent.concept,
        currency: intent.currency,
        subtotal_cents: viewModel.subtotalCents,
        tax_cents: viewModel.taxCents,
        total_cents: viewModel.totalCents,
        line_items: viewModel.lineItems,
        pdf_storage_path: storagePath,
        issued_at: new Date().toISOString(),
    } as never);
    if (docError) throw httpError(500, `No se pudo registrar el documento: ${docError.message}`);

    return { documentNumber, title: viewModel.title, documentUrl: signed.signedUrl, totalCents: viewModel.totalCents };
}

// ---------------------------------------------------------------------------
// Despacho
// ---------------------------------------------------------------------------

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const body = (await req.json().catch(() => ({}))) as UnknownRecord;
        const action = cleanText(body.action);

        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw httpError(500, "Faltan variables de entorno de Supabase.");
        const supabase = createServiceClient(supabaseUrl, serviceRoleKey);

        if (action === "payphone_webhook") {
            // Sin secreto: viene de PayPhone, no de n8n. Ver el aviso arriba.
            return jsonResponse(await handlePayphoneWebhook(supabase, body));
        }

        if (action === "admin_decide_review") {
            return jsonResponse(await adminDecideReview(supabase, req, body));
        }
        if (action === "save_payphone_credentials") {
            return jsonResponse(await savePayphoneCredentials(supabase, req, body));
        }
        if (action === "get_payphone_credentials_status") {
            return jsonResponse(await getPayphoneCredentialsStatus(supabase, req, body));
        }
        if (action === "get_proof_signed_url") {
            return jsonResponse(await getProofSignedUrl(supabase, req, body));
        }

        // Toda otra acción es máquina-a-máquina (n8n).
        requireWorkerSecret(req);
        // Cobros en el chat está en «Próximamente». Se conservan webhooks,
        // revisión y conciliación de intenciones creadas antes de la pausa.
        if (action === "create_intent") {
            throw httpError(503, "Cobros en el chat estará disponible próximamente.");
        }
        if (action === "select_bank_transfer") return jsonResponse(await selectBankTransfer(supabase, body));
        if (action === "create_payphone_link") return jsonResponse(await createPayphoneLink(supabase, body));
        if (action === "submit_proof") return jsonResponse(await submitProof(supabase, body));
        if (action === "issue_sale_document") return jsonResponse(await issueSaleDocument(supabase, body));
        if (action === "fulfill_lead_payment") {
            const leadPaymentIntentId = cleanText(body.leadPaymentIntentId);
            if (!leadPaymentIntentId) throw httpError(422, "leadPaymentIntentId es obligatorio.");
            return jsonResponse(await fulfillLeadPayment(supabase, leadPaymentIntentId));
        }

        return jsonResponse({ ok: false, error: `Acción no manejada: ${action}` }, { status: 400 });
    } catch (error) {
        const status = Number((error as { status?: number })?.status || 500);
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status });
    }
});
