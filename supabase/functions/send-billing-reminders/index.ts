// Recordatorios de cobro recurrente (Parte A4·2). Cron diario: por cada período de facturación
// IMPAGO cuya antigüedad (días desde el cierre) coincide con billing_settings.recurring_dunning
// .reminder_days y aún no se envió, manda un correo al negocio con el monto + datos de transferencia
// + aviso de suspensión. Idempotente: marca el offset en organization_billing_periods.reminders_sent.
//
// Espejo de src/domain/billing/recurringDunning.ts (mismos reminder_days). El cron de suspensión
// (suspend_overdue_subscriptions) es SQL aparte; aquí SÓLO se avisa, no se cambia estado.
//
// Auth: se invoca desde pg_cron con el bearer de vault (mismo patrón que send-scheduled-reports),
// verificado por la plataforma (verify-jwt por defecto).

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getResendEnv, renderSimpliaEmail, sendResendEmail } from "../_shared/resend.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SupabaseClient = ReturnType<typeof createClient>;
type UnknownRecord = Record<string, unknown>;

const DAY_MS = 86_400_000;
const cleanText = (v: unknown) => String(v ?? "").trim();
const asNumber = (v: unknown, f = 0) => { const n = Number(v); return Number.isFinite(n) ? n : f; };
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
const money = (v: number) => `$${(Math.round(asNumber(v) * 100) / 100).toFixed(2)}`;
const fmtDate = (v: unknown) => {
    try { return new Date(String(v)).toLocaleDateString("es-EC", { dateStyle: "medium" }); } catch { return cleanText(v); }
};

const overdueDaysOf = (periodEnd: unknown, now: Date) => {
    const elapsed = now.getTime() - new Date(String(periodEnd)).getTime();
    return elapsed <= 0 ? 0 : Math.floor(elapsed / DAY_MS);
};

// Destinatario: correo de facturación del negocio; si falta, el correo del dueño (company_owner).
const resolveRecipient = async (supabase: SupabaseClient, organizationId: string) => {
    const { data: profile } = await supabase
        .from("organization_billing_profiles")
        .select("billing_email, razon_social")
        .eq("organization_id", organizationId)
        .maybeSingle();
    let email = cleanText((profile as UnknownRecord | null)?.billing_email);
    const razonSocial = cleanText((profile as UnknownRecord | null)?.razon_social);
    if (!email) {
        const { data: owner } = await supabase
            .from("organization_members")
            .select("user_profiles(email)")
            .eq("organization_id", organizationId)
            .eq("role", "company_owner")
            .maybeSingle();
        email = cleanText(((owner as UnknownRecord | null)?.user_profiles as UnknownRecord | undefined)?.email);
    }
    return { email, razonSocial };
};

const bankBlockHtml = (bank: UnknownRecord | null) => {
    if (!bank) return "";
    const rows = [
        ["Banco", cleanText(bank.bank)],
        ["Tipo", cleanText(bank.account_type)],
        ["Cuenta", cleanText(bank.account_number)],
        ["Titular", cleanText(bank.account_holder ?? bank.holder)],
        ["RUC / ID", cleanText(bank.tax_id ?? bank.holder_id ?? bank.document_id)],
        ["Correo", cleanText(bank.email)],
        ["Celular", cleanText(bank.phone)],
    ].filter(([, v]) => v);
    if (!rows.length) return "";
    return `<table style="margin:8px 0;font-size:14px;color:#334155;">${rows
        .map(([k, v]) => `<tr><td style="padding:2px 12px 2px 0;color:#64748b;">${k}</td><td style="padding:2px 0;font-weight:600;">${v}</td></tr>`)
        .join("")}</table>`;
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL");
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const resendEnv = getResendEnv();
        if (!resendEnv) throw new Error("Missing RESEND_API_KEY.");
        const appBaseUrl = cleanText(Deno.env.get("APP_BASE_URL")).replace(/\/$/, "");

        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const now = new Date();

        const [{ data: cfgRow }, { data: bankRow }] = await Promise.all([
            supabase.from("billing_settings").select("value").eq("key", "recurring_dunning").maybeSingle(),
            supabase.from("billing_settings").select("value").eq("key", "payment_bank_account_public").maybeSingle(),
        ]);
        const reminderDays: number[] = Array.isArray((cfgRow as UnknownRecord | null)?.value && ((cfgRow as UnknownRecord).value as UnknownRecord).reminder_days)
            ? (((cfgRow as UnknownRecord).value as UnknownRecord).reminder_days as number[])
            : [0, 3, 7, 12];
        const bank = ((bankRow as UnknownRecord | null)?.value as UnknownRecord | undefined) ?? null;

        // Sólo períodos impagos de suscripciones vivas (no canceladas).
        const { data: periods, error } = await supabase
            .from("organization_billing_periods")
            .select("id, organization_id, period_start, period_end, total_amount_usd, payment_status, reminders_sent, plan_code")
            .eq("payment_status", "pending");
        if (error) throw error;

        const results: UnknownRecord[] = [];
        for (const raw of (periods ?? []) as UnknownRecord[]) {
            const overdue = overdueDaysOf(raw.period_end, now);
            const alreadySent = (raw.reminders_sent as number[]) ?? [];
            if (!reminderDays.includes(overdue) || alreadySent.includes(overdue)) continue;

            // Saltar si la suscripción está cancelada.
            const { data: sub } = await supabase
                .from("organization_subscriptions")
                .select("status")
                .eq("organization_id", raw.organization_id)
                .maybeSingle();
            if (cleanText((sub as UnknownRecord | null)?.status) === "canceled") continue;

            const { email, razonSocial } = await resolveRecipient(supabase, cleanText(raw.organization_id));
            if (!email) { results.push({ periodId: raw.id, skipped: "no_recipient" }); continue; }

            const overdueMsg = overdue <= 0
                ? "Tu período de facturación se cerró y el pago está pendiente."
                : `Tu pago lleva <strong>${overdue} día(s)</strong> pendiente.`;
            const subject = overdue <= 0
                ? "Tu mensualidad de SimpliaLeads está lista para pagar"
                : `Recordatorio de pago — SimpliaLeads (${overdue} día(s))`;

            try {
                await sendResendEmail({
                    apiKey: resendEnv.apiKey,
                    from: resendEnv.from,
                    to: [email],
                    subject,
                    html: renderSimpliaEmail({
                        title: "Pago de tu mensualidad",
                        paragraphsHtml: [
                            `Hola${razonSocial ? ` <strong>${razonSocial}</strong>` : ""}, ${overdueMsg}`,
                            `Período <strong>${fmtDate(raw.period_start)} – ${fmtDate(raw.period_end)}</strong> · Monto <strong>${money(asNumber(raw.total_amount_usd))}</strong>.`,
                            bank ? `Puedes pagar por <strong>transferencia bancaria</strong> a:${bankBlockHtml(bank)}Luego inicia sesión en tu panel → <strong>Facturación</strong> para registrar el comprobante.` : "Inicia sesión en tu panel → <strong>Facturación</strong> para registrar tu pago.",
                            "Si el pago no se registra, el acceso al dashboard se pausará temporalmente hasta regularizarlo.",
                        ],
                        ...(appBaseUrl ? { cta: { label: "Ir a Facturación", url: `${appBaseUrl}/facturacion` } } : {}),
                        footnote: "Si ya realizaste el pago, ignora este correo o repórtalo a soporte@simpliaconsulting.com.",
                    }),
                });
                await supabase
                    .from("organization_billing_periods")
                    .update({ reminders_sent: [...alreadySent, overdue] })
                    .eq("id", raw.id);
                results.push({ periodId: raw.id, overdue, sentTo: email });
            } catch (sendError) {
                results.push({ periodId: raw.id, error: errorMessage(sendError) });
            }
        }

        return new Response(JSON.stringify({ ok: true, processed: results.length, results }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    } catch (error) {
        return new Response(JSON.stringify({ ok: false, error: errorMessage(error) }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
});
