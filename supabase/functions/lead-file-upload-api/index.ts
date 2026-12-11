import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyLeadFileLink } from "../_shared/lead-file-token.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const BATCH_LIMIT = 3;
const FILE_LIMIT = 10 * 1024 * 1024;
const headers = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
};
const page = (body: string, status = 200) => new Response(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Subir documento</title><body style="font:16px system-ui;max-width:36rem;margin:3rem auto;padding:1rem"><h1>Documento del lead</h1>${body}</body></html>`,
    { status, headers },
);
const detectType = (bytes: Uint8Array): string | null => {
    if (bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") return "application/pdf";
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return "image/png";
    if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF"
        && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP") return "image/webp";
    return null;
};

serve(async (req) => {
    if (req.method !== "GET" && req.method !== "POST") return page("<p>Método no permitido.</p>", 405);
    if (Deno.env.get("LEAD_FILE_UPLOADS_ENABLED") !== "true") {
        return page("<p>La recepción de archivos está deshabilitada.</p>", 503);
    }
    const secret = Deno.env.get("LEAD_FILE_LINK_SECRET") || "";
    if (!secret) return page("<p>La carga no está disponible.</p>", 503);
    const token = new URL(req.url).searchParams.get("token") || "";
    const payload = await verifyLeadFileLink(token, secret);
    if (!payload) return page("<p>El enlace venció o no es válido. Solicita uno nuevo.</p>", 403);
    const url = Deno.env.get("SUPABASE_URL") || "";
    const key = supabaseServiceKey();
    if (!url || !key) return page("<p>La carga no está disponible.</p>", 503);
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data: request, error: requestError } = await db.from("qualification_requests")
        .select("id,organization_id,lead_fields_snapshot,closed_at")
        .eq("id", payload.requestId).eq("organization_id", payload.organizationId).maybeSingle();
    if (requestError || !request || request.closed_at) return page("<p>La solicitud ya no admite archivos.</p>", 403);
    const field = (request.lead_fields_snapshot as Array<Record<string, unknown>>).find((item) =>
        (item.fieldKey === "custom" ? item.customKey : item.fieldKey) === payload.fieldKey
        && item.enabled === true && item.valueType === "file");
    if (!field) return page("<p>Este campo no acepta archivos.</p>", 403);
    if (req.method === "GET") return page(
        `<p>Selecciona hasta ${BATCH_LIMIT} archivos PDF o imágenes, máximo 10 MB cada uno. Se revisarán antes de usarse como dato recibido.</p>
         <form method="post" enctype="multipart/form-data"><input type="file" name="files" accept=".pdf,image/jpeg,image/png,image/webp" multiple required>
         <button type="submit" style="display:block;margin-top:1rem;padding:.6rem 1rem">Enviar archivos</button></form>`,
    );
    try {
        if (Number(req.headers.get("content-length") || 0) > 32 * 1024 * 1024) {
            return page("<p>La carga supera el límite permitido.</p>", 413);
        }
        const data = await req.formData();
        const files = data.getAll("files").filter((item): item is File => item instanceof File);
        const { count, error: countError } = await db.from("lead_request_files")
            .select("id", { head: true, count: "exact" })
            .eq("request_id", payload.requestId).eq("field_key", payload.fieldKey)
            .neq("status", "rejected").is("deleted_at", null);
        if (countError) throw countError;
        if (!files.length || files.length > BATCH_LIMIT || (count || 0) + files.length > BATCH_LIMIT) {
            return page("<p>Se permiten hasta tres archivos por dato.</p>", 400);
        }
        const validated: Array<{ file: File; bytes: Uint8Array; contentType: string }> = [];
        for (const file of files) {
            if (file.size <= 0 || file.size > FILE_LIMIT) return page("<p>Un archivo supera 10 MB o está vacío.</p>", 400);
            const bytes = new Uint8Array(await file.arrayBuffer());
            const contentType = detectType(bytes);
            if (!contentType || (file.type && file.type !== "application/octet-stream" && file.type !== contentType)) {
                return page("<p>El tipo real del archivo no coincide con PDF o imagen permitida.</p>", 400);
            }
            validated.push({ file, bytes, contentType });
        }
        for (const { file, bytes, contentType } of validated) {
            const fileId = crypto.randomUUID();
            const storagePath = `${payload.organizationId}/${payload.requestId}/${payload.fieldKey}/${fileId}`;
            const { error: uploadError } = await db.storage.from("lead-request-private")
                .upload(storagePath, bytes, { contentType, upsert: false });
            if (uploadError) throw uploadError;
            const { error: insertError } = await db.from("lead_request_files").insert({
                id: fileId, request_id: payload.requestId, field_key: payload.fieldKey,
                storage_path: storagePath, original_name: file.name.slice(0, 160),
                content_type: contentType, size_bytes: file.size,
                source: "secure_link", status: "quarantine",
            });
            if (insertError) {
                await db.storage.from("lead-request-private").remove([storagePath]);
                throw insertError;
            }
        }
        return page("<p>Archivo recibido. Quedará disponible cuando termine la revisión automática.</p>");
    } catch {
        return page("<p>No se pudo cargar el archivo. Solicita un enlace nuevo e inténtalo de nuevo.</p>", 500);
    }
});
