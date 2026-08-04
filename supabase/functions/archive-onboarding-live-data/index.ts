/* eslint-disable @typescript-eslint/no-explicit-any */
// Runs hourly (cron, minute 59). For every business, checks whether it's
// currently ~23:xx in THAT business's own timezone (or the archive is
// overdue by more than 26h as a safety net for a missed window), and if so
// copies whatever is new in public.n8n_error_logs / n8n_chat_histories /
// n8n_followups_sent / scheduled_appointments into the matching cw.* table.
// public.* is never modified or pruned — it stays the full "live" copy the
// n8n workflow reads/writes; cw.* is the durable historical archive.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { resolveAppointmentTimezone } from "../_shared/timezone.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOURCE_TABLES = ["n8n_error_logs", "n8n_chat_histories", "n8n_followups_sent", "scheduled_appointments"] as const;
type SourceTable = typeof SOURCE_TABLES[number];

// n8n_followups_sent has no created_at — sent_at is its only timestamp.
const WATERMARK_COLUMN: Record<SourceTable, string> = {
    n8n_error_logs: "created_at",
    n8n_chat_histories: "created_at",
    n8n_followups_sent: "sent_at",
    scheduled_appointments: "created_at",
};

const EPOCH = "1970-01-01T00:00:00.000Z";
const OVERDUE_HOURS = 26;

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (typeof error === "string") return error;
    try {
        return JSON.stringify(error);
    } catch {
        return String(error);
    }
};

const localDateAndHour = (date: Date, timezone: string) => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return { dateKey: `${map.year}-${map.month}-${map.day}`, hour: Number(map.hour) };
};

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const admin = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const bre = admin.schema("bre");
        const cw = admin.schema("cw");
        const now = new Date();

        const { data: projects, error: projectsError } = await bre
            .from("projects")
            .select("id, organization_id, operational_objectives(objective), agenda_configs(timezone), context_fields(field_key, value)")
            .not("organization_id", "is", null);
        if (projectsError) throw projectsError;

        const { data: watermarkRows, error: watermarkError } = await cw.from("archive_watermarks").select("*");
        if (watermarkError) throw watermarkError;
        const watermarkMap = new Map<string, Map<string, string>>();
        for (const row of watermarkRows || []) {
            const orgId = String((row as any).organization_id);
            if (!watermarkMap.has(orgId)) watermarkMap.set(orgId, new Map());
            watermarkMap.get(orgId)!.set(String((row as any).source_table), String((row as any).last_archived_at));
        }

        const results: Array<{ organizationId: string; status: string; tables?: Record<string, number>; error?: string }> = [];

        for (const project of projects || []) {
            const organizationId = String((project as any).organization_id || "");
            if (!organizationId) continue;

            try {
                const objective = (project as any).operational_objectives?.objective as string | undefined;
                const agendaTimezone = String((project as any).agenda_configs?.timezone || "").trim();
                const contextFields = ((project as any).context_fields || []) as Array<{ field_key: string; value: unknown }>;
                const countryFields = contextFields
                    .filter((field) => field.field_key === "country")
                    .map((field) => ({ key: field.field_key, value: field.value }));

                const timezone = objective === "meetings" && agendaTimezone
                    ? agendaTimezone
                    : resolveAppointmentTimezone(null, countryFields);

                // Use the OLDEST of the 4 watermarks, not the newest: if a
                // previous run partially failed (e.g. 2 of 4 tables copied),
                // the lagging tables must keep this org "due" until they
                // catch up too — using the newest would hide that gap and
                // silently skip it for a full day.
                const orgWatermarks = watermarkMap.get(organizationId) || new Map<string, string>();
                const tableWatermarks = SOURCE_TABLES.map((table) => orgWatermarks.get(table) || EPOCH);
                const referenceWatermark = tableWatermarks.reduce((min, ts) => (ts < min ? ts : min), tableWatermarks[0]);

                const { dateKey: localDateKey, hour: localHour } = localDateAndHour(now, timezone);
                const { dateKey: lastRunDateKey } = localDateAndHour(new Date(referenceWatermark), timezone);
                const hoursSinceLastRun = (now.getTime() - new Date(referenceWatermark).getTime()) / 3_600_000;
                const isLocalLateNight = localHour === 23;
                const isOverdue = hoursSinceLastRun > OVERDUE_HOURS;
                const due = (isLocalLateNight && localDateKey !== lastRunDateKey) || isOverdue;

                if (!due) {
                    results.push({ organizationId, status: "skipped" });
                    continue;
                }

                const copiedCounts: Record<string, number> = {};
                for (const table of SOURCE_TABLES as readonly SourceTable[]) {
                    const cutoff = orgWatermarks.get(table) || EPOCH;
                    const { data: rows, error: readError } = await admin
                        .from(table)
                        .select("*")
                        .eq("organization_id", organizationId)
                        .gt(WATERMARK_COLUMN[table], cutoff)
                        .order(WATERMARK_COLUMN[table], { ascending: true })
                        .limit(5000);
                    if (readError) throw readError;

                    copiedCounts[table] = rows?.length || 0;
                    if (rows && rows.length) {
                        const { error: writeError } = await cw.from(table).upsert(rows, { onConflict: "id", ignoreDuplicates: true });
                        if (writeError) throw writeError;
                    }

                    const newWatermark = rows && rows.length ? String((rows[rows.length - 1] as any)[WATERMARK_COLUMN[table]]) : now.toISOString();
                    const { error: watermarkUpsertError } = await cw.from("archive_watermarks").upsert({
                        organization_id: organizationId,
                        source_table: table,
                        last_archived_at: newWatermark,
                    }, { onConflict: "organization_id,source_table" });
                    if (watermarkUpsertError) throw watermarkUpsertError;
                }

                results.push({ organizationId, status: "archived", tables: copiedCounts });
            } catch (orgError) {
                results.push({ organizationId, status: "error", error: errorMessage(orgError) });
            }
        }

        return jsonResponse({ ok: true, processed: results.length, results });
    } catch (error) {
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
