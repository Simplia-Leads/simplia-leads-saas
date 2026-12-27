// Reminder to the advisor about leads still unanswered in «Leads por atender» (2026-12-24).
//
// Cron `lead-attend-reminder-sweep` every 15 min (migration 20261225100000). For each business with the reminder on,
// `public.attend_reminder_candidates` returns the open assignments with no human reply since they started, from an
// origin the business checked and with no reminder yet. Here the advisor's SHIFT hours are counted
// (`_shared/attend-reminder.ts`, mirror of weeklyShift.ts; without a shift, the business's agenda; without an agenda,
// wall-clock hours) and, for those past the deadline, ONE email goes to the assigned advisor: never to admins or other
// advisors. Each lead leaves its row in `lead_attend_reminders`, which is what prevents a second reminder for the same
// assignment: it is claimed as `sending` BEFORE the email goes out (only one sweep can hold that claim) and closed as
// `sent` or `failed`. An assignment that is not due yet goes to `lead_attend_reminder_checks` with the earliest moment
// it could become due, so it does not take a place in the next batches (Codex review on PR #146).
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
    nextAttendReminderCheckAt,
    resolveReminderSchedule,
    type AttendReminderOrigin,
    type ReminderScheduleSource,
} from "../_shared/attend-reminder.ts";
import { buildAttendReminderEmail } from "../_shared/attend-reminder-email.ts";
import { loadLeadNoticeContext, replyWindowLine } from "../_shared/lead-assigned-notice.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type Candidate = Database["public"]["Functions"]["attend_reminder_candidates"]["Returns"][number];
type ReminderInsert = Database["public"]["Tables"]["lead_attend_reminders"]["Insert"];
type CheckInsert = Database["public"]["Tables"]["lead_attend_reminder_checks"]["Insert"];

const JOB_NAME = "lead-attend-reminder-sweep";
const EXPECTED_INTERVAL_MINUTES = 15;
/** Candidates per sweep. Whatever does not fit is still there for the next one, 15 min later. */
const BATCH_LIMIT = 300;
/** Rows per upsert of `lead_attend_reminder_checks`. */
const CHECK_CHUNK = 200;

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

const reminderRow = (lead: DueLead, status: "sending" | "skipped", error: string | null): ReminderInsert => ({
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
    sent_at: null,
});

/**
 * Inserts one row per lead: `sending` is the claim taken before the email goes out, `skipped` a lead nobody is told
 * about. The partial unique index (`sending`, `sent`, `skipped`) lets only one sweep insert it, so the email only
 * lists the leads THIS sweep claimed. Never throws: returns the claimed rows and how many another sweep already had.
 */
const insertReminders = async (
    db: SupabaseClient,
    leads: DueLead[],
    status: "sending" | "skipped",
    error: string | null,
): Promise<{ inserted: Array<{ lead: DueLead; id: string }>; failed: number; duplicates: number }> => {
    const inserted: Array<{ lead: DueLead; id: string }> = [];
    let failed = 0;
    let duplicates = 0;
    for (const lead of leads) {
        try {
            const { data, error: insertError } = await db.from("lead_attend_reminders")
                .insert(reminderRow(lead, status, error))
                .select("id")
                .single();
            if (!insertError && data) {
                inserted.push({ lead, id: data.id });
                continue;
            }
            // Partial unique index: another sweep already claimed, sent or skipped this assignment.
            if (insertError?.code === "23505") duplicates += 1;
            else {
                failed += 1;
                console.error("lead-attend-reminder-sweep: no se pudo registrar", lead.candidate.conversation_id, insertError?.message);
            }
        } catch (insertError) {
            failed += 1;
            console.error("lead-attend-reminder-sweep: no se pudo registrar", lead.candidate.conversation_id, errorMessage(insertError));
        }
    }
    return { inserted, failed, duplicates };
};

/**
 * Closes this sweep's claims: `sent`, or `failed` so the next sweep retries them (up to 3 attempts). Only rows still
 * `sending` change. Never throws: `false` if the rows could not be closed (they stay `sending`, never resent).
 */
const settleReminders = async (
    db: SupabaseClient,
    ids: string[],
    status: "sent" | "failed",
    error: string | null,
): Promise<boolean> => {
    try {
        const { error: updateError } = await db.from("lead_attend_reminders")
            .update({ status, error, sent_at: status === "sent" ? new Date().toISOString() : null })
            .in("id", ids)
            .eq("status", "sending");
        if (!updateError) return true;
        console.error("lead-attend-reminder-sweep: no se pudo cerrar el reclamo", status, updateError.message);
    } catch (updateError) {
        console.error("lead-attend-reminder-sweep: no se pudo cerrar el reclamo", status, errorMessage(updateError));
    }
    return false;
};

/** Saves when to look again at the not-yet-due assignments. Never throws: returns how many could not be saved. */
const saveChecks = async (db: SupabaseClient, checks: CheckInsert[]): Promise<number> => {
    let failed = 0;
    for (let index = 0; index < checks.length; index += CHECK_CHUNK) {
        const chunk = checks.slice(index, index + CHECK_CHUNK);
        try {
            const { error } = await db.from("lead_attend_reminder_checks").upsert(chunk, { onConflict: "assignment_id" });
            if (!error) continue;
            failed += chunk.length;
            console.error("lead-attend-reminder-sweep: no se pudo guardar la próxima revisión", error.message);
        } catch (error) {
            failed += chunk.length;
            console.error("lead-attend-reminder-sweep: no se pudo guardar la próxima revisión", errorMessage(error));
        }
    }
    return failed;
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
    const checks: CheckInsert[] = [];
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
                // Out of the next batches until the earliest moment it could become due.
                checks.push({
                    assignment_id: candidate.assignment_id,
                    organization_id: candidate.organization_id,
                    assigned_at: candidate.assigned_at,
                    threshold_hours: evaluation.thresholdHours,
                    check_after: nextAttendReminderCheckAt(evaluation, now).toISOString(),
                    updated_at: now.toISOString(),
                });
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
    result.failed += await saveChecks(db, checks);

    // 2. One email per advisor and business, only to the assigned advisor.
    const dashboardUrl = resolveAppBaseUrl();
    for (const leads of groups.values()) {
        try {
            // Silent test (2026-12-10): nobody is notified about these contacts.
            const silent = leads.filter((lead) => isSilentTestContact(lead.candidate.contact_attributes));
            const real = leads.filter((lead) => !isSilentTestContact(lead.candidate.contact_attributes));
            if (silent.length) {
                const outcome = await insertReminders(db, silent, "skipped", "Conversación de prueba silenciosa: no se avisó a nadie.");
                result.skipped += outcome.inserted.length;
                result.failed += outcome.failed;
                result.duplicates += outcome.duplicates;
            }
            if (!real.length) continue;

            const first = real[0].candidate;
            const advisorEmail = text(first.advisor_email, 320);
            if (!advisorEmail.includes("@")) {
                const outcome = await insertReminders(db, real, "skipped", "El asesor no tiene correo.");
                result.skipped += outcome.inserted.length;
                result.failed += outcome.failed;
                result.duplicates += outcome.duplicates;
                continue;
            }

            // Claim before sending: the email only lists what this sweep claimed (two sweeps at once never both send).
            const claim = await insertReminders(db, real, "sending", null);
            result.failed += claim.failed;
            result.duplicates += claim.duplicates;
            if (!claim.inserted.length) continue;
            const claimed = claim.inserted.map((entry) => entry.lead);
            const claimIds = claim.inserted.map((entry) => entry.id);

            // The 24 h window of each lead (2026-12-26). Without it the reminder still goes out.
            const windowLines = new Map<string, string>();
            try {
                const context = await loadLeadNoticeContext(
                    db,
                    first.organization_id,
                    first.advisor_user_id,
                    claimed.map((lead) => lead.candidate.conversation_id),
                );
                const now = Date.now();
                for (const lead of context.leads) {
                    const line = replyWindowLine(lead, now);
                    if (line) windowLines.set(lead.conversationId, line);
                }
            } catch (windowError) {
                console.error("lead-attend-reminder-sweep: ventana de respuesta (no bloquea):", errorMessage(windowError));
            }

            const email = buildAttendReminderEmail({
                businessName: text(first.organization_name, 120),
                advisorName: text(first.advisor_name, 120) || null,
                dashboardUrl,
                thresholdHours: claimed[0].thresholdHours,
                leads: claimed.map((lead) => ({
                    conversationId: lead.candidate.conversation_id,
                    leadName: text(lead.candidate.lead_name, 120) || null,
                    originLabel: ATTEND_REMINDER_ORIGIN_LABELS[lead.origin],
                    waited: formatWaitedTime(lead.inShiftMinutes),
                    schedulePhrase: REMINDER_SCHEDULE_SOURCE_PHRASES[lead.source],
                    product: text(lead.candidate.product, 120) || null,
                    windowLine: windowLines.get(lead.candidate.conversation_id) ?? null,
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
                await settleReminders(db, claimIds, "failed", sendError);
                result.failed += claimed.length;
                console.error("lead-attend-reminder-sweep: no se pudo enviar", first.organization_id, sendError);
                continue;
            }
            result.emailsSent += 1;
            result.leadsReminded += claimed.length;
            // The email went out: if closing the claim fails, the rows stay `sending` and are never resent.
            if (!(await settleReminders(db, claimIds, "sent", null))) result.failed += claimed.length;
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
