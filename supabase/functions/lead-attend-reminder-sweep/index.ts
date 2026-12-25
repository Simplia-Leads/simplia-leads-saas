// Reminder to the advisor about leads still unanswered in «Leads por atender» (2026-12-24).
//
// Cron `lead-attend-reminder-sweep` every 15 min (migration 20261225100000). For each business with the reminder on,
// `public.attend_reminder_candidates` returns the open assignments with no human reply since they started, from an
// origin the business checked and with no reminder yet. Here the advisor's SHIFT hours are counted
// (`_shared/attend-reminder.ts`, mirror of weeklyShift.ts; without a shift, the business's agenda; without an agenda,
// wall-clock hours) and, for those past the deadline, ONE email goes to the assigned advisor: never to admins or other
// advisors. Each lead leaves its row in `lead_attend_reminders` (sent, failed or skipped), which is what prevents a
// second reminder for the same assignment.
//
// verify_jwt = false: only the cron gets in, with the verified service key (`verifyServiceCaller`). `dryRun: true`
// (the post-deploy probe) computes without sending, writing or heartbeat.
//
// Doc: docs/operacion/TIEMPOS_DE_RESPUESTA_Y_LEADS_SIN_RESPUESTA.md §«Recordatorio al asesor».
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { isSilentTestContact } from "../_shared/silent-test-conversation.ts";
import {
    ATTEND_REMINDER_ORIGIN_LABELS,
    REMINDER_SCHEDULE_SOURCE_PHRASES,
    effectiveAssignmentOrigin,
    evaluateAttendReminder,
    formatWaitedTime,
    resolveReminderSchedule,
    type AttendReminderOrigin,
    type ReminderScheduleSource,
} from "../_shared/attend-reminder.ts";
import { buildAttendReminderEmail } from "../_shared/attend-reminder-email.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type Candidate = Database["public"]["Functions"]["attend_reminder_candidates"]["Returns"][number];
type ReminderInsert = Database["public"]["Tables"]["lead_attend_reminders"]["Insert"];

const JOB_NAME = "lead-attend-reminder-sweep";
const EXPECTED_INTERVAL_MINUTES = 15;
/** Candidates per sweep. Whatever does not fit is still there for the next one, 15 min later. */
const BATCH_LIMIT = 300;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
});
const text = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 500);

interface DueLead {
    candidate: Candidate;
    origin: AttendReminderOrigin;
    inShiftMinutes: number;
    thresholdHours: number;
    source: ReminderScheduleSource;
}

interface SweepResult {
    dryRun: boolean;
    candidates: number;
    notYetDue: number;
    due: number;
    emailsSent: number;
    leadsReminded: number;
    skipped: number;
    failed: number;
    duplicates: number;
}

const reminderRow = (lead: DueLead, status: "sent" | "failed" | "skipped", error: string | null): ReminderInsert => ({
    organization_id: lead.candidate.organization_id,
    assignment_id: lead.candidate.assignment_id,
    assigned_at: lead.candidate.assigned_at,
    conversation_id: lead.candidate.conversation_id,
    advisor_user_id: lead.candidate.advisor_user_id,
    origin: lead.origin,
    in_shift_hours: Math.round((lead.inShiftMinutes / 60) * 100) / 100,
    threshold_hours: lead.thresholdHours,
    schedule_source: lead.source,
    status,
    error,
    sent_at: status === "sent" ? new Date().toISOString() : null,
});

/** Saves one row per lead. Never throws: returns how many failed and how many already existed (another sweep). */
const recordReminders = async (
    db: SupabaseClient,
    leads: DueLead[],
    status: "sent" | "failed" | "skipped",
    error: string | null,
): Promise<{ failed: number; duplicates: number }> => {
    let failed = 0;
    let duplicates = 0;
    for (const lead of leads) {
        try {
            const { error: insertError } = await db.from("lead_attend_reminders").insert(reminderRow(lead, status, error));
            if (!insertError) continue;
            // Partial unique index: this assignment already has a sent or skipped row (two sweeps at once).
            if (insertError.code === "23505") duplicates += 1;
            else {
                failed += 1;
                console.error("lead-attend-reminder-sweep: no se pudo registrar", lead.candidate.conversation_id, insertError.message);
            }
        } catch (insertError) {
            failed += 1;
            console.error("lead-attend-reminder-sweep: no se pudo registrar", lead.candidate.conversation_id, errorMessage(insertError));
        }
    }
    return { failed, duplicates };
};

const sweep = async (db: SupabaseClient, dryRun: boolean): Promise<SweepResult> => {
    const { data, error } = await db.rpc("attend_reminder_candidates", { p_limit: BATCH_LIMIT });
    if (error) throw new Error(`attend_reminder_candidates: ${error.message}`);
    const candidates = (data ?? []) as Candidate[];
    const now = new Date();
    const result: SweepResult = {
        dryRun,
        candidates: candidates.length,
        notYetDue: 0,
        due: 0,
        emailsSent: 0,
        leadsReminded: 0,
        skipped: 0,
        failed: 0,
        duplicates: 0,
    };

    // 1. Which ones reached the deadline, counting only shift hours?
    const groups = new Map<string, DueLead[]>();
    for (const candidate of candidates) {
        try {
            const { schedule, source } = resolveReminderSchedule(candidate.advisor_settings, candidate.agenda_weekly_hours);
            const evaluation = evaluateAttendReminder({
                assignedAt: candidate.assigned_at,
                enabledAt: candidate.clock_started_at,
                now,
                thresholdHours: candidate.threshold_hours,
                schedule,
                timezone: candidate.timezone,
            });
            if (!evaluation.due) {
                result.notYetDue += 1;
                continue;
            }
            result.due += 1;
            const key = `${candidate.organization_id}:${candidate.advisor_user_id}`;
            const list = groups.get(key) ?? [];
            list.push({
                candidate,
                origin: effectiveAssignmentOrigin(candidate.origin, null),
                inShiftMinutes: evaluation.inShiftMinutes,
                thresholdHours: evaluation.thresholdHours,
                source,
            });
            groups.set(key, list);
        } catch (evaluationError) {
            result.failed += 1;
            console.error("lead-attend-reminder-sweep: no se pudo evaluar", candidate.conversation_id, errorMessage(evaluationError));
        }
    }
    if (dryRun) return result;

    // 2. One email per advisor and business, only to the assigned advisor.
    const dashboardUrl = resolveAppBaseUrl();
    for (const leads of groups.values()) {
        try {
            // Silent test (2026-12-10): nobody is notified about these contacts.
            const silent = leads.filter((lead) => isSilentTestContact(lead.candidate.contact_attributes));
            const real = leads.filter((lead) => !isSilentTestContact(lead.candidate.contact_attributes));
            if (silent.length) {
                const outcome = await recordReminders(db, silent, "skipped", "Conversación de prueba silenciosa: no se avisó a nadie.");
                result.skipped += silent.length - outcome.failed - outcome.duplicates;
                result.failed += outcome.failed;
                result.duplicates += outcome.duplicates;
            }
            if (!real.length) continue;

            const first = real[0].candidate;
            const advisorEmail = text(first.advisor_email, 320);
            if (!advisorEmail.includes("@")) {
                const outcome = await recordReminders(db, real, "skipped", "El asesor no tiene correo.");
                result.skipped += real.length - outcome.failed - outcome.duplicates;
                result.failed += outcome.failed;
                result.duplicates += outcome.duplicates;
                continue;
            }

            const email = buildAttendReminderEmail({
                businessName: text(first.organization_name, 120),
                advisorName: text(first.advisor_name, 120) || null,
                dashboardUrl,
                thresholdHours: real[0].thresholdHours,
                leads: real.map((lead) => ({
                    conversationId: lead.candidate.conversation_id,
                    leadName: text(lead.candidate.lead_name, 120) || null,
                    originLabel: ATTEND_REMINDER_ORIGIN_LABELS[lead.origin],
                    waited: formatWaitedTime(lead.inShiftMinutes),
                    schedulePhrase: REMINDER_SCHEDULE_SOURCE_PHRASES[lead.source],
                    product: text(lead.candidate.product, 120) || null,
                })),
            });

            let sendError: string | null = null;
            try {
                await sendSimpliaEmail({ role: "operations", to: [advisorEmail], subject: email.subject, html: email.html, text: email.text });
            } catch (error) {
                sendError = errorMessage(error);
            }

            if (sendError) {
                // Retried on the next sweep, up to 3 attempts per assignment.
                const outcome = await recordReminders(db, real, "failed", sendError);
                result.failed += real.length;
                result.duplicates += outcome.duplicates;
                console.error("lead-attend-reminder-sweep: no se pudo enviar", first.organization_id, sendError);
                continue;
            }
            result.emailsSent += 1;
            const outcome = await recordReminders(db, real, "sent", null);
            result.leadsReminded += real.length - outcome.failed - outcome.duplicates;
            result.failed += outcome.failed;
            result.duplicates += outcome.duplicates;
        } catch (groupError) {
            result.failed += leads.length;
            console.error("lead-attend-reminder-sweep: grupo con error", errorMessage(groupError));
        }
    }
    return result;
};

serve(async (req) => {
    if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
    // Only the cron (or the probe) with the verified service key; never a JWT that merely claims service_role.
    if (!(await verifyServiceCaller(req)).trusted) return json({ error: "No autorizado." }, 401);

    const url = Deno.env.get("SUPABASE_URL") || "";
    const key = supabaseServiceKey();
    if (!url || !key) return json({ error: "No configurado." }, 503);
    const db = createClient<Database>(url, key, { auth: { persistSession: false } });

    let body: Record<string, unknown> = {};
    try {
        body = await req.json();
    } catch {
        // The cron sends an empty object.
    }
    const dryRun = body.dryRun === true;

    try {
        const result = await sweep(db, dryRun);
        const healthy = result.failed === 0;
        if (!dryRun) {
            await recordCronHeartbeat(
                db,
                JOB_NAME,
                EXPECTED_INTERVAL_MINUTES,
                healthy,
                healthy ? null : `${result.failed} recordatorios fallaron`,
                result,
            );
        }
        return json(result);
    } catch (error) {
        const message = errorMessage(error);
        console.error("lead-attend-reminder-sweep:", message);
        if (!dryRun) await recordCronHeartbeat(db, JOB_NAME, EXPECTED_INTERVAL_MINUTES, false, message);
        return json({ error: "No se pudo completar el barrido." }, 500);
    }
});
