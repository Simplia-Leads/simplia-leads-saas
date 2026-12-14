import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyServiceCaller } from "../_shared/service-caller.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json; charset=utf-8" },
});
const hexSha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(
    await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
)).map((byte) => byte.toString(16).padStart(2, "0")).join("");

serve(async (req) => {
    if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
    const url = Deno.env.get("SUPABASE_URL") || "";
    const key = supabaseServiceKey();
    if (!url || !key || !(await verifyServiceCaller(req)).trusted) {
        return json({ error: "No autorizado." }, 401);
    }
    const db = createClient(url, key, { auth: { persistSession: false } });
    const stats = { queued: 0, deleted: 0, reviewed: 0, rejected: 0, scannerUnavailable: false };
    const beat = (ok: boolean, error?: string) => recordCronHeartbeat(db, "lead-file-maintenance", 30, ok, error, stats);
    try {
        const { data: queued, error: queueError } = await db.rpc("queue_expired_lead_files");
        if (queueError) throw queueError;
        stats.queued = Number(queued) || 0;

        const { data: deletionRows, error: deletionError } = await db.from("lead_file_deletion_queue")
            .select("storage_path").is("deleted_at", null).order("queued_at").limit(30);
        if (deletionError) throw deletionError;
        for (const row of deletionRows || []) {
            const { error } = await db.storage.from("lead-request-private").remove([row.storage_path]);
            if (error) continue;
            const now = new Date().toISOString();
            const { error: markError } = await db.from("lead_file_deletion_queue")
                .update({ deleted_at: now }).eq("storage_path", row.storage_path);
            if (markError) continue;
            await db.from("lead_request_files").update({ deleted_at: now })
                .eq("storage_path", row.storage_path);
            stats.deleted += 1;
        }

        const scannerUrl = Deno.env.get("LEAD_FILE_SCANNER_URL") || "";
        const scannerToken = Deno.env.get("LEAD_FILE_SCANNER_TOKEN") || "";
        if (!scannerUrl || !scannerToken) {
            stats.scannerUnavailable = true;
            await beat(true);
            return json({ ok: true, stats });
        }
        const { data: files, error: filesError } = await db.from("lead_request_files")
            .select("id,storage_path,content_type,size_bytes")
            .eq("status", "quarantine").is("deleted_at", null)
            .order("created_at").limit(10);
        if (filesError) throw filesError;
        for (const file of files || []) {
            try {
                const { data: blob, error: downloadError } = await db.storage
                    .from("lead-request-private").download(file.storage_path);
                if (downloadError || !blob || blob.size !== file.size_bytes) continue;
                const bytes = new Uint8Array(await blob.arrayBuffer());
                const checksum = await hexSha256(bytes);
                const response = await fetch(scannerUrl, {
                    method: "POST",
                    headers: { authorization: `Bearer ${scannerToken}`, "content-type": file.content_type,
                        "x-content-sha256": checksum },
                    body: bytes,
                    signal: AbortSignal.timeout(30000),
                });
                if (!response.ok) continue;
                const result = await response.json();
                if (result?.sha256 !== checksum || !["clean", "infected"].includes(result?.verdict)) continue;
                const status = result.verdict === "clean" ? "approved" : "rejected";
                const { data: review, error: reviewError } = await db.rpc("review_lead_request_file", {
                    p_file_id: file.id, p_status: status, p_checksum_sha256: checksum,
                });
                if (reviewError || review?.reviewed !== true) continue;
                stats.reviewed += 1;
                if (status === "rejected") {
                    stats.rejected += 1;
                    await db.from("lead_file_deletion_queue").upsert({ storage_path: file.storage_path },
                        { onConflict: "storage_path", ignoreDuplicates: true });
                }
            } catch { /* Retried on the next run; quarantine is never treated as received. */ }
        }
        await beat(true);
        return json({ ok: true, stats });
    } catch (error) {
        console.error("[lead-file-maintenance]", error instanceof Error ? error.name : "unknown");
        await beat(false, error instanceof Error ? error.message : "Error desconocido");
        return json({ ok: false, error: "No se completó el mantenimiento.", stats }, 500);
    }
});
