// Recibe los textos legales que se publican en el OTRO entorno (decisión del dueño, 2026-12-23: pruebas y producción
// tienen siempre el mismo texto). Doc: docs/legal/README.md, «Pruebas y producción, siempre iguales».
//
// Se despliega con --no-verify-jwt: la llama la función del otro proyecto, cuyas llaves no valen aquí. Lo que la
// protege es la firma HMAC del cuerpo y la hora con `LEGAL_SYNC_SECRET` (_shared/legal-terms-sync.ts): sin el
// secreto, o con una firma de hace más de 5 minutos, responde 401 sin leer nada.
//
// Acciones (todas POST, firmadas):
// - status: lo vigente de cada documento (versión, título y huella), para comparar.
// - get: el texto vigente de un documento («Traer de …» en el otro entorno).
// - publish: publica aquí un texto que ya rige allá, con la misma función SQL del editor (archiva, nunca
//   sobrescribe) y la misma regla. Nunca avisa a los clientes.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { logAuditEvent } from "../_shared/audit-log.ts";
import type { Database } from "../_shared/database.types.ts";
import { appEnvironment } from "../_shared/environment.ts";
import {
    applySyncedTermsDocument,
    LEGAL_SYNC_MAX_BODY_LENGTH,
    LEGAL_SYNC_SIGNATURE_HEADER,
    LEGAL_SYNC_TIMESTAMP_HEADER,
    otherEnvironment,
    readLegalSyncSecret,
    termsContentHash,
    termsSyncDatabase,
    verifyLegalSyncSignature,
} from "../_shared/legal-terms-sync.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { EDITABLE_TERMS_DOCUMENTS, editableTermsDocument } from "../_shared/terms-editor.ts";

const cleanText = (value: unknown) => String(value ?? "").trim();
const json = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });

serve(async (req) => {
    if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);
    const secret = readLegalSyncSecret();
    if (!secret) return json({ ok: false, error: "La copia de textos legales no está configurada aquí." }, 503);

    const raw = await req.text();
    if (raw.length > LEGAL_SYNC_MAX_BODY_LENGTH) return json({ ok: false, error: "El pedido es demasiado grande." }, 413);
    const signed = await verifyLegalSyncSignature(
        secret,
        req.headers.get(LEGAL_SYNC_TIMESTAMP_HEADER),
        req.headers.get(LEGAL_SYNC_SIGNATURE_HEADER),
        raw,
    );
    if (!signed) return json({ ok: false, error: "Firma inválida." }, 401);

    let body: Record<string, unknown>;
    try {
        body = JSON.parse(raw) as Record<string, unknown>;
    } catch {
        return json({ ok: false, error: "Cuerpo inválido." }, 400);
    }
    const here = appEnvironment();
    const source = otherEnvironment(here);
    if (body.targetEnvironment !== here || body.sourceEnvironment !== source) {
        return json({ ok: false, error: "Este pedido no es para este entorno." }, 400);
    }

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const supabase = createClient<Database>(supabaseUrl, supabaseServiceKey(), { auth: { persistSession: false } });
        const action = cleanText(body.action);

        if (action === "status") {
            const { data, error } = await supabase
                .from("terms_documents")
                .select("code, version, title, content_md, effective_at")
                .in("code", EDITABLE_TERMS_DOCUMENTS.map((document) => document.code))
                .eq("status", "active");
            if (error) throw new Error(error.message);
            const documents = await Promise.all((data ?? []).map(async (row) => ({
                code: row.code,
                version: row.version,
                title: row.title,
                contentHash: await termsContentHash(row.title, row.content_md),
                effectiveAt: row.effective_at,
            })));
            return json({ ok: true, environment: here, documents });
        }

        if (action === "get") {
            const code = cleanText(body.code);
            if (!editableTermsDocument(code)) return json({ ok: false, error: "Ese documento no se sincroniza." }, 400);
            const { data, error } = await supabase
                .from("terms_documents")
                .select("id, code, version, title, content_md, effective_at, metadata")
                .eq("code", code)
                .eq("status", "active")
                .order("effective_at", { ascending: false })
                .limit(1)
                .maybeSingle();
            if (error) throw new Error(error.message);
            if (!data) return json({ ok: false, error: "Ese documento no tiene una versión vigente aquí." }, 404);
            const metadata = (data.metadata ?? {}) as Record<string, unknown>;
            return json({
                ok: true,
                document: {
                    id: data.id,
                    code: data.code,
                    version: data.version,
                    title: data.title,
                    contentMd: data.content_md,
                    contentHash: await termsContentHash(data.title, data.content_md),
                    effectiveAt: data.effective_at,
                    reason: cleanText(metadata.reason) || null,
                },
            });
        }

        if (action === "publish") {
            const code = cleanText(body.code);
            const sourceDocumentId = cleanText(body.sourceDocumentId) || null;
            const sourcePublishedBy = cleanText(body.sourcePublishedBy).slice(0, 200) || null;
            const reason = cleanText(body.reason).slice(0, 400);
            const result = await applySyncedTermsDocument(termsSyncDatabase(supabase), {
                code,
                version: String(body.version ?? ""),
                title: String(body.title ?? ""),
                contentMd: String(body.contentMd ?? ""),
                reason,
                sourceEnvironment: source,
                sourceDocumentId,
                sourcePublishedBy,
                actorUserId: null,
            });
            if (!result.ok) return json({ ok: false, error: result.error }, result.status);
            if (result.status === "published") {
                await logAuditEvent(supabase, {
                    actorUserId: null,
                    action: "terms_document.synced",
                    resourceType: "terms_document",
                    resourceId: code,
                    previousValue: { version: result.previousVersion },
                    newValue: { version: result.version, documentId: result.documentId, from: source, sourceDocumentId, sourcePublishedBy },
                    reason: reason || null,
                    riskLevel: "N2",
                });
            }
            return json({ ok: true, status: result.status, version: result.version });
        }

        return json({ ok: false, error: "Acción desconocida." }, 400);
    } catch (error) {
        console.error("legal-terms-sync:", error instanceof Error ? error.message : String(error));
        return json({ ok: false, error: "No se pudo completar la copia." }, 500);
    }
});
