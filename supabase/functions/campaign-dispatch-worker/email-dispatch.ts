// Envío de las Campañas por correo: el segundo bucle de campaign-dispatch-worker,
// en paralelo al de WhatsApp y con el mismo tope de tiempo.
// Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §6.
//
// Postgres decide (`claim_email_campaign_recipients`: plan pagado, buzón
// conectado y sin bloqueo, cupo de hoy con calentamiento, cuántos caben en esta
// corrida). Aquí, por negocio y en serie (un buzón no aguanta ráfagas):
// token del negocio → plantilla congelada + variables → MIME con baja en un clic
// → Gmail o Graph → `release_campaign_recipient`. Hasta 4 negocios a la vez.
//
// Errores del proveedor (email-mime.ts → classifyMailboxError):
// - destinatario inválido: ese envío falla y el correo pasa a «No contactar»;
// - 5xx/red: reintento normal (release `retry`);
// - 429 / límite diario: `pause_email_sending` bloquea el buzón 1 h / 24 h sin pausar campañas;
// - token vencido o envío bloqueado: pausa las campañas de correo del negocio,
//   devuelve los reclamados a la cola sin gastar intento y avisa al negocio.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { asMailboxError, type MailboxAccess, type MailboxError, resolveBusinessMailboxAccess, sendBusinessEmail } from "../_shared/business-mailbox.ts";
import { buildCampaignUnsubscribeLinks, signCampaignUnsubscribeToken } from "../_shared/campaign-unsubscribe.ts";
import { type CampaignVariableMapping, findMissingRecipientValues, resolveRecipientVariables } from "../_shared/campaign-model.ts";
import { extractEmailTemplateVariableKeys, normalizeEmailTemplateDraft, renderEmailTemplate } from "../_shared/email-template.ts";
import { hasEmailCredentials, renderSimpliaEmailV2, sendSimpliaEmail } from "../_shared/ses-email.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type ClaimedEmailRecipient = Database["public"]["Functions"]["claim_email_campaign_recipients"]["Returns"][number];

const JOB_NAME = "campaign-dispatch-worker";
const EMAIL_CLAIM_TOTAL = 200;
const ORGANIZATION_CONCURRENCY = 4;
const RATE_LIMIT_PAUSE_MS = 60 * 60_000;
const DAILY_LIMIT_PAUSE_MS = 24 * 60 * 60_000;

export interface EmailTotals {
    claimed: number;
    sent: number;
    failed: number;
    skipped: number;
    retry: number;
    pausedOrganizations: number;
    /** Por qué no se envió nada en esta corrida (configuración faltante). */
    notRunReason: string | null;
}

type Outcome =
    | { status: "sent"; providerMessageId: string | null; renderedText: string }
    | { status: "failed" | "retry"; error: string }
    | { status: "skipped"; skipReason: string }
    | { status: "stop"; error: MailboxError };

const cleanText = (value: unknown) => String(value ?? "").trim();
const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const release = async (supabase: SupabaseClient, recipientId: string, outcome: Exclude<Outcome, { status: "stop" }>) => {
    const { error } = await supabase.rpc("release_campaign_recipient", {
        p_recipient_id: recipientId,
        p_status: outcome.status,
        p_skip_reason: outcome.status === "skipped" ? outcome.skipReason : undefined,
        p_provider_message_id: outcome.status === "sent" ? outcome.providerMessageId ?? undefined : undefined,
        p_rendered_text: outcome.status === "sent" ? outcome.renderedText : undefined,
        p_error: outcome.status === "failed" || outcome.status === "retry" ? outcome.error : undefined,
    });
    if (error) console.error(JOB_NAME, "release_campaign_recipient", recipientId, error.message);
};

/** Avisa al negocio, una vez por pausa, a su correo de errores (o al de eventos, o al dueño). */
const notifyPause = async (supabase: SupabaseClient, organizationId: string, businessName: string, failure: MailboxError) => {
    if (!hasEmailCredentials()) return;
    const { data: settings } = await supabase.from("organization_notification_settings")
        .select("error_email, bot_events_email").eq("organization_id", organizationId).maybeSingle();
    let to = cleanText(settings?.error_email) || cleanText(settings?.bot_events_email);
    if (!to) {
        const { data: owner } = await supabase.from("organization_members").select("user_id")
            .eq("organization_id", organizationId).eq("role", "company_owner").eq("status", "active").limit(1).maybeSingle();
        to = owner?.user_id ? cleanText((await supabase.auth.admin.getUserById(owner.user_id)).data?.user?.email) : "";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return;
    const appUrl = (cleanText(Deno.env.get("APP_BASE_URL")) || "https://simplialeads.com").replace(/\/+$/, "");
    const reason = failure.kind === "auth"
        ? "La conexión con tu correo (Gmail o Microsoft 365) venció o se revocó, así que no podemos seguir enviando desde tu cuenta."
        : "Tu proveedor de correo no dejó enviar desde tu cuenta. Puede que la API de Gmail esté deshabilitada en tu proyecto de Google Cloud, o que Microsoft haya bloqueado el envío: revisa si te llegó un aviso suyo.";
    const email = renderSimpliaEmailV2({
        templateId: "CMP-EMAIL-PAUSED",
        audience: "customer",
        brandMode: "cobrand",
        businessName,
        title: "Tus campañas por correo se pausaron",
        preheader: "Vuelve a conectar tu correo para seguir enviando.",
        paragraphsHtml: [
            reason,
            "Pausamos tus campañas por correo para no perder destinatarios: nadie quedó sin enviar y nada se envió dos veces. "
            + "Vuelve a conectar tu correo en Integraciones → Correo y después presiona «Reanudar» en cada campaña.",
            "Tu asistente usa la misma conexión para enviar las confirmaciones de citas: conviene reconectarla cuanto antes.",
        ],
        cta: { label: "Reconectar mi correo", url: `${appUrl}/integraciones?tab=correo` },
    });
    try {
        await sendSimpliaEmail({ role: "operations", to: [to], subject: "Tus campañas por correo se pausaron", html: email.html, text: email.text });
    } catch (error) {
        console.warn(JOB_NAME, "aviso de pausa", organizationId, error instanceof Error ? error.message : String(error));
    }
};

/** Bloquea el buzón según el tipo de error; con auth/blocked además pausa campañas y avisa. */
const stopOrganization = async (supabase: SupabaseClient, organizationId: string, businessName: string, failure: MailboxError) => {
    const plan = failure.kind === "auth"
        ? { reason: "email_auth_failed", until: "infinity" }
        : failure.kind === "blocked"
            ? { reason: "email_blocked", until: "infinity" }
            : failure.kind === "daily"
                ? { reason: "daily_limit", until: new Date(Date.now() + DAILY_LIMIT_PAUSE_MS).toISOString() }
                : { reason: "rate_limited", until: new Date(Date.now() + RATE_LIMIT_PAUSE_MS).toISOString() };
    const { data: paused, error } = await supabase.rpc("pause_email_sending", {
        p_organization_id: organizationId,
        p_reason: plan.reason,
        p_blocked_until: plan.until,
        p_error: failure.message,
    });
    if (error) {
        console.error(JOB_NAME, "pause_email_sending", organizationId, error.message);
        return false;
    }
    if ((paused ?? 0) > 0) await notifyPause(supabase, organizationId, businessName, failure);
    return (paused ?? 0) > 0;
};

const sendOne = async (
    supabase: SupabaseClient,
    access: MailboxAccess,
    recipient: ClaimedEmailRecipient,
    context: { businessName: string; secret: string; appUrl: string; supabaseUrl: string },
): Promise<Outcome> => {
    const snapshot = normalizeEmailTemplateDraft(recipient.email_snapshot);
    if (snapshot.blocks.length === 0 || !cleanText(snapshot.subject)) {
        return { status: "failed", error: "La campaña no tiene su plantilla congelada; vuelve a lanzarla." };
    }
    // source_data: columnas del Excel, o `__lead` (datos de Chatwoot congelados al lanzar).
    const sourceData = asRecord(recipient.source_data);
    const values = resolveRecipientVariables(asRecord(recipient.variable_mapping) as CampaignVariableMapping, {
        name: recipient.display_name,
        columns: Object.fromEntries(Object.entries(sourceData).filter(([key]) => key !== "__lead").map(([key, value]) => [key, cleanText(value)])),
        leadFields: Object.fromEntries(Object.entries(asRecord(sourceData.__lead)).map(([key, value]) => [key, cleanText(value)])),
    });
    if (findMissingRecipientValues(extractEmailTemplateVariableKeys(snapshot), values).length > 0) {
        return { status: "skipped", skipReason: "missing_variable" };
    }

    const token = await signCampaignUnsubscribeToken(recipient.recipient_id, context.secret);
    const links = buildCampaignUnsubscribeLinks(token, context.appUrl, context.supabaseUrl);
    const rendered = renderEmailTemplate(snapshot, values, {
        businessName: context.businessName,
        unsubscribeUrl: links.pageUrl,
        audienceSource: recipient.audience_source === "import" ? "import" : "conversations",
    });
    try {
        const result = await sendBusinessEmail(access, {
            fromName: cleanText(recipient.sender_name) || context.businessName,
            to: recipient.email,
            replyTo: cleanText(recipient.reply_to) || null,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            listUnsubscribeUrl: links.oneClickUrl,
        });
        return { status: "sent", providerMessageId: result.providerMessageId, renderedText: `${rendered.subject}\n\n${rendered.text}`.slice(0, 4000) };
    } catch (error) {
        const failure = asMailboxError(error);
        if (failure.kind === "invalid_recipient") {
            // Para no volver a intentarlo en la próxima campaña.
            await supabase.from("campaign_suppressions").upsert({
                organization_id: recipient.organization_id,
                email: recipient.email,
                reason: "invalid_address",
                source_campaign_id: recipient.campaign_id,
            }, { onConflict: "organization_id,email", ignoreDuplicates: true });
            return { status: "failed", error: failure.message };
        }
        if (failure.kind === "transient") return { status: "retry", error: failure.message };
        if (failure.kind === "other") return { status: "failed", error: failure.message };
        return { status: "stop", error: failure };
    }
};

const processOrganization = async (
    supabase: SupabaseClient,
    organizationId: string,
    recipients: ClaimedEmailRecipient[],
    totals: EmailTotals,
    deadlineMs: number,
    secret: string,
) => {
    const { data: organization } = await supabase.from("organizations").select("name").eq("id", organizationId).maybeSingle();
    const businessName = cleanText(organization?.name) || "Nuestro equipo";
    let access: MailboxAccess;
    try {
        access = await resolveBusinessMailboxAccess(supabase, organizationId);
    } catch (error) {
        const failure = asMailboxError(error);
        if (failure.kind === "transient") {
            for (const recipient of recipients) {
                await release(supabase, recipient.recipient_id, { status: "retry", error: failure.message });
                totals.retry += 1;
            }
            return;
        }
        if (await stopOrganization(supabase, organizationId, businessName, failure)) totals.pausedOrganizations += 1;
        return;
    }

    const context = {
        businessName,
        secret,
        appUrl: (cleanText(Deno.env.get("APP_BASE_URL")) || "https://simplialeads.com").replace(/\/+$/, ""),
        supabaseUrl: cleanText(Deno.env.get("SUPABASE_URL")),
    };
    // El ritmo del proveedor: Exchange Online acepta 30 por minuto; el cupo de cada tipo está en billing_settings.
    const intervalMs = Math.ceil(60_000 / Math.max(1, recipients[0]?.per_minute ?? 15));
    for (let index = 0; index < recipients.length; index += 1) {
        const recipient = recipients[index];
        if (Date.now() + intervalMs > deadlineMs) {
            // Sin tiempo para el siguiente: a la cola en 5 min (release `retry`).
            for (const pending of recipients.slice(index)) {
                await release(supabase, pending.recipient_id, { status: "retry", error: "Sin tiempo en esta corrida; sale en la siguiente." });
                totals.retry += 1;
            }
            return;
        }
        const started = Date.now();
        let outcome: Outcome;
        try {
            outcome = await sendOne(supabase, access, recipient, context);
        } catch (error) {
            outcome = { status: "retry", error: error instanceof Error ? error.message : String(error) };
        }
        if (outcome.status === "stop") {
            // pause_email_sending devuelve a la cola este y los demás reclamados del negocio.
            if (await stopOrganization(supabase, organizationId, businessName, outcome.error)) totals.pausedOrganizations += 1;
            return;
        }
        await release(supabase, recipient.recipient_id, outcome);
        totals[outcome.status] += 1;
        if (index < recipients.length - 1) await sleep(Math.max(0, intervalMs - (Date.now() - started)));
    }
};

const runPool = async <T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) => {
    let index = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (index < items.length) {
            const item = items[index];
            index += 1;
            await worker(item);
        }
    });
    await Promise.all(runners);
};

export const runEmailCampaigns = async (supabase: SupabaseClient, deadlineMs: number): Promise<EmailTotals> => {
    const totals: EmailTotals = { claimed: 0, sent: 0, failed: 0, skipped: 0, retry: 0, pausedOrganizations: 0, notRunReason: null };
    const secret = cleanText(Deno.env.get("CAMPAIGN_UNSUBSCRIBE_SECRET"));
    if (!secret) {
        // Sin enlace de baja firmado no sale ningún correo de campaña. Si hay alguna
        // enviándose, la corrida falla para que cron-heartbeat-monitor avise.
        totals.notRunReason = "Falta el secreto CAMPAIGN_UNSUBSCRIBE_SECRET: las campañas por correo no se envían.";
        const { count } = await supabase.from("campaigns").select("id", { count: "exact", head: true })
            .eq("kind", "email").in("status", ["scheduled", "sending"]).is("deleted_at", null);
        if ((count ?? 0) > 0) throw new Error(totals.notRunReason);
        return totals;
    }
    const { data, error } = await supabase.rpc("claim_email_campaign_recipients", { p_total: EMAIL_CLAIM_TOTAL });
    if (error) throw new Error(`claim_email_campaign_recipients: ${error.message}`);
    const recipients = data ?? [];
    totals.claimed = recipients.length;
    const byOrganization = new Map<string, ClaimedEmailRecipient[]>();
    for (const recipient of recipients) {
        const list = byOrganization.get(recipient.organization_id) ?? [];
        list.push(recipient);
        byOrganization.set(recipient.organization_id, list);
    }
    await runPool([...byOrganization.entries()], ORGANIZATION_CONCURRENCY, ([organizationId, list]) =>
        processOrganization(supabase, organizationId, list, totals, deadlineMs, secret));
    return totals;
};
