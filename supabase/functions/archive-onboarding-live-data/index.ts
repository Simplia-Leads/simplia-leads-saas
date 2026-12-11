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
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SOURCE_TABLES = ["n8n_error_logs", "n8n_chat_histories", "n8n_followups_sent", "scheduled_appointments"] as const;
type SourceTable = typeof SOURCE_TABLES[number];

const WATERMARK_COLUMN: Record<SourceTable, string> = {
    n8n_error_logs: "archive_changed_at",
    n8n_chat_histories: "archive_changed_at",
    n8n_followups_sent: "archive_changed_at",
    scheduled_appointments: "archive_changed_at",
};

const EPOCH = "1970-01-01T00:00:00.000Z";
const OVERDUE_HOURS = 26;
const ARCHIVE_PAGE_SIZE = 1000;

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

const sha256 = async (value: unknown) => {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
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
    // Solo el cron, con la llave de servicio. Hasta 2026-12-11 no se comprobaba nada aquí: el portón
    // verify_jwt dejaba pasar cualquier JWT, también la llave pública del navegador.
    if (!(await verifyServiceCaller(req)).trusted) return jsonResponse({ ok: false, error: "No autorizado." }, { status: 401 });

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");

        const admin = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const bre = admin.schema("bre");
        const cw = admin.schema("cw");
        const cwUnsafe = cw as any;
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

        // A successful empty run is still scheduling evidence, but it must not
        // move a data watermark. Track both concepts independently so an empty
        // business does not archive every hour while a partial table still
        // keeps the organization due.
        const { data: successfulRuns, error: successfulRunsError } = await cwUnsafe
            .from("archive_runs")
            .select("organization_id, source_table, finished_at")
            .eq("status", "success")
            .not("finished_at", "is", null)
            .order("finished_at", { ascending: false })
            .limit(10000);
        if (successfulRunsError) throw successfulRunsError;
        const lastSuccessfulRunMap = new Map<string, Map<string, string>>();
        for (const row of successfulRuns || []) {
            const orgId = String(row.organization_id || "");
            const sourceTable = String(row.source_table || "");
            if (!orgId || !sourceTable) continue;
            if (!lastSuccessfulRunMap.has(orgId)) lastSuccessfulRunMap.set(orgId, new Map());
            const perTable = lastSuccessfulRunMap.get(orgId)!;
            if (!perTable.has(sourceTable)) perTable.set(sourceTable, String(row.finished_at));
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
                const orgRunEvidence = lastSuccessfulRunMap.get(organizationId) || new Map<string, string>();
                const tableRunReferences = SOURCE_TABLES.map((table) =>
                    orgRunEvidence.get(table) || orgWatermarks.get(table) || EPOCH
                );
                const referenceWatermark = tableRunReferences.reduce(
                    (min, ts) => (ts < min ? ts : min),
                    tableRunReferences[0],
                );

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
                    const upperBound = now.toISOString();
                    const { data: runRow, error: runInsertError } = await cwUnsafe
                        .from("archive_runs")
                        .insert({
                            organization_id: organizationId,
                            source_table: table,
                            status: "running",
                            watermark_before: cutoff,
                            metadata: { upper_bound: upperBound, page_size: ARCHIVE_PAGE_SIZE },
                        })
                        .select("id")
                        .single();
                    if (runInsertError) throw runInsertError;

                    let rowsRead = 0;
                    let rowsWritten = 0;
                    let pagesProcessed = 0;
                    let newWatermark = cutoff;
                    const archivedIds: string[] = [];

                    try {
                        let offset = 0;
                        while (true) {
                            const { data: rows, error: readError } = await admin
                                .from(table)
                                .select("*")
                                .eq("organization_id", organizationId)
                                .gt(WATERMARK_COLUMN[table], cutoff)
                                .lte(WATERMARK_COLUMN[table], upperBound)
                                .order(WATERMARK_COLUMN[table], { ascending: true })
                                .order("id", { ascending: true })
                                .range(offset, offset + ARCHIVE_PAGE_SIZE - 1);
                            if (readError) throw readError;

                            const pageRows = rows || [];
                            if (pageRows.length === 0) break;
                            rowsRead += pageRows.length;
                            pagesProcessed += 1;

                            const { error: writeError } = await cw
                                .from(table)
                                .upsert(pageRows, { onConflict: "organization_id,id", ignoreDuplicates: false });
                            if (writeError) throw writeError;

                            rowsWritten += pageRows.length;
                            newWatermark = String((pageRows[pageRows.length - 1] as any)[WATERMARK_COLUMN[table]]);
                            archivedIds.push(...pageRows.map((row: any) => String(row.id)));

                            if (pageRows.length < ARCHIVE_PAGE_SIZE) break;
                            offset += pageRows.length;
                        }

                        copiedCounts[table] = rowsWritten;
                        if (rowsRead > 0) {
                            const { error: watermarkUpsertError } = await cw.from("archive_watermarks").upsert({
                                organization_id: organizationId,
                                source_table: table,
                                last_archived_at: newWatermark,
                            }, { onConflict: "organization_id,source_table" });
                            if (watermarkUpsertError) throw watermarkUpsertError;
                            orgWatermarks.set(table, newWatermark);
                        }

                        const checksum = await sha256({
                            organizationId,
                            table,
                            cutoff,
                            newWatermark,
                            archivedIds,
                        });
                        const { error: runUpdateError } = await cwUnsafe
                            .from("archive_runs")
                            .update({
                                status: "success",
                                finished_at: new Date().toISOString(),
                                watermark_after: newWatermark,
                                rows_read: rowsRead,
                                rows_written: rowsWritten,
                                pages_processed: pagesProcessed,
                                checksum,
                            })
                            .eq("id", runRow.id);
                        if (runUpdateError) throw runUpdateError;
                    } catch (tableError) {
                        await cwUnsafe
                            .from("archive_runs")
                            .update({
                                status: rowsWritten > 0 ? "partial" : "error",
                                finished_at: new Date().toISOString(),
                                watermark_after: newWatermark,
                                rows_read: rowsRead,
                                rows_written: rowsWritten,
                                pages_processed: pagesProcessed,
                                error_message: errorMessage(tableError),
                            })
                            .eq("id", runRow.id);
                        throw tableError;
                    }
                }

                results.push({ organizationId, status: "archived", tables: copiedCounts });
            } catch (orgError) {
                results.push({ organizationId, status: "error", error: errorMessage(orgError) });
            }
        }

        // Un negocio que falla ya es un fallo del job. Hasta 2026-12-11 bastaba con que UNO archivara para dar
        // «éxito», y así el archivo de citas falló 2922 veces en 30 días sin que nadie se enterara (PGRST204:
        // al espejo cw.scheduled_appointments le faltaba lead_payment_intent_id). Tres fallos seguidos avisan.
        const failures = results.filter((result) => result.status === "error");
        const heartbeatSuccess = failures.length === 0;
        const failureSummary = failures
            .slice(0, 3)
            .map((result) => `${result.organizationId}: ${(result.error ?? "error").slice(0, 200)}`)
            .join(" | ");
        await recordCronHeartbeat(admin, "archive-onboarding-live-data", 60, heartbeatSuccess, heartbeatSuccess ? null : `${failures.length} negocio(s) fallaron. ${failureSummary}`, {
            processed: results.length,
            archived: results.filter((result) => result.status === "archived").length,
            failed: results.filter((result) => result.status === "error").length,
        });
        return jsonResponse({ ok: true, processed: results.length, results });
    } catch (error) {
        try {
            const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
            const serviceRoleKey = supabaseServiceKey();
            if (supabaseUrl && serviceRoleKey) {
                await recordCronHeartbeat(
                    createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } }),
                    "archive-onboarding-live-data",
                    60,
                    false,
                    errorMessage(error),
                );
            }
        } catch { /* el heartbeat de fallo nunca debe tapar el error real */ }
        return jsonResponse({ ok: false, error: errorMessage(error) }, { status: 500 });
    }
});
