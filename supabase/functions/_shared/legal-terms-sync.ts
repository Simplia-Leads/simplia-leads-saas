// Pruebas y producción tienen siempre el mismo texto legal (decisión del dueño, 2026-12-23; docs/legal/README.md,
// «Pruebas y producción, siempre iguales»). Publicar en /admin → Legal de un entorno lo copia al otro por la función
// `legal-terms-sync` del otro entorno. Nunca se avisa a los clientes: el texto nuevo rige al instante en los dos.
//
// Quién puede pedirlo: solo el otro entorno, con una firma HMAC-SHA256 del cuerpo y la hora
// (`LEGAL_SYNC_SECRET`, el mismo valor en los dos proyectos). La función corre sin verify_jwt porque una llave de un
// proyecto no vale en el otro: la firma es la autenticación. Una firma vieja (más de 5 min) no sirve.
//
// Comparar: los dos entornos tienen ids y fechas distintos para el mismo texto, así que «igual» es misma versión y
// misma huella (`termsContentHash`: título y texto normalizados).
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { asUntypedRpcClient } from "./chatwoot-test-instances.ts";
import type { Database } from "./database.types.ts";
import { encodeUtf8 } from "./encoding.ts";
import { appEnvironment, resolveLegalSyncPeer, type AppEnvironment } from "./environment.ts";
import { compareTermsVersions, editableTermsDocument, termsDraftError } from "./terms-editor.ts";
import { TERMS_ACCEPTANCE_CHECKBOX_TEXT } from "./terms-acceptance.ts";

export const LEGAL_SYNC_TIMESTAMP_HEADER = "x-simplia-legal-sync-timestamp";
export const LEGAL_SYNC_SIGNATURE_HEADER = "x-simplia-legal-sync-signature";
export const LEGAL_SYNC_MAX_SKEW_MS = 5 * 60 * 1000;
export const LEGAL_SYNC_MAX_BODY_LENGTH = 400_000;
const PEER_TIMEOUT_MS = 8_000;

export const environmentLabel = (environment: AppEnvironment): string =>
    environment === "production" ? "producción" : "pruebas";

const capitalize = (text: string): string => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** El otro entorno: siempre el contrario a este, esté configurada o no la copia. */
export const otherEnvironment = (environment: AppEnvironment): AppEnvironment =>
    environment === "production" ? "staging" : "production";

const toHex = (buffer: ArrayBuffer): string =>
    Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");

const timingSafeEqual = (left: string, right: string): boolean => {
    if (left.length !== right.length) return false;
    let difference = 0;
    for (let index = 0; index < left.length; index += 1) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
    return difference === 0;
};

/** Así guarda el texto la función SQL de publicar: sin \r y sin espacios al borde. */
export const normalizeTermsContent = (contentMd: string): string => String(contentMd ?? "").replace(/\r\n/g, "\n").trim();

/** Huella de un texto legal: misma huella = mismo título y mismo texto, en cualquier entorno. */
export const termsContentHash = async (title: string, contentMd: string): Promise<string> => {
    const digest = await crypto.subtle.digest(
        "SHA-256",
        encodeUtf8(`${String(title ?? "").trim()}\n\n${normalizeTermsContent(contentMd)}`),
    );
    return toHex(digest);
};

export const signLegalSyncBody = async (secret: string, timestamp: string, body: string): Promise<string> => {
    const key = await crypto.subtle.importKey("raw", encodeUtf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return toHex(await crypto.subtle.sign("HMAC", key, encodeUtf8(`${timestamp}.${body}`)));
};

/** ¿Lo firmó el otro entorno, hace menos de 5 minutos? Comparación en tiempo constante. */
export const verifyLegalSyncSignature = async (
    secret: string,
    timestamp: string | null,
    signature: string | null,
    body: string,
    nowMs = Date.now(),
): Promise<boolean> => {
    const cleanSecret = String(secret ?? "").trim();
    const cleanTimestamp = String(timestamp ?? "").trim();
    const cleanSignature = String(signature ?? "").trim().toLowerCase();
    if (!cleanSecret || !/^\d{13}$/.test(cleanTimestamp) || !/^[0-9a-f]{64}$/.test(cleanSignature)) return false;
    if (Math.abs(nowMs - Number(cleanTimestamp)) > LEGAL_SYNC_MAX_SKEW_MS) return false;
    return timingSafeEqual(await signLegalSyncBody(cleanSecret, cleanTimestamp, body), cleanSignature);
};

/** El secreto compartido por los dos entornos. Vacío = la copia está apagada. */
export const readLegalSyncSecret = (): string =>
    typeof Deno === "undefined" ? "" : String(Deno.env.get("LEGAL_SYNC_SECRET") ?? "").trim();

/** Lo que tiene vigente el otro entorno de un documento. */
export interface PeerTermsDocument {
    code: string;
    version: string;
    title: string;
    contentHash: string;
    effectiveAt: string | null;
}

export type PeerFailureReason = "not_configured" | "not_deployed" | "unreachable" | "rejected";

export type PeerCallResult =
    | { ok: true; data: Record<string, unknown> }
    | { ok: false; reason: PeerFailureReason; message: string; status?: number };

/**
 * Llama a `legal-terms-sync` del otro entorno. Nunca lanza: la copia es un paso aparte de publicar aquí, y una
 * falla se le muestra a quien publicó para que la repita con «Copiar a …».
 */
export const callLegalSyncPeer = async (
    action: "status" | "get" | "publish",
    payload: Record<string, unknown> = {},
    fetchImpl: typeof fetch = fetch,
): Promise<PeerCallResult> => {
    const here = appEnvironment();
    const label = environmentLabel(otherEnvironment(here));
    let peer;
    try {
        peer = resolveLegalSyncPeer();
    } catch (error) {
        return { ok: false, reason: "not_configured", message: error instanceof Error ? error.message : String(error) };
    }
    const secret = readLegalSyncSecret();
    if (!peer || !secret) {
        return { ok: false, reason: "not_configured", message: `La copia a ${label} no está configurada en este entorno.` };
    }
    const body = JSON.stringify({ ...payload, action, sourceEnvironment: here, targetEnvironment: peer.environment });
    const timestamp = String(Date.now());
    try {
        const response = await fetchImpl(peer.url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                [LEGAL_SYNC_TIMESTAMP_HEADER]: timestamp,
                [LEGAL_SYNC_SIGNATURE_HEADER]: await signLegalSyncBody(secret, timestamp, body),
            },
            body,
            signal: AbortSignal.timeout(PEER_TIMEOUT_MS),
        });
        const text = await response.text();
        let parsed: Record<string, unknown> = {};
        try {
            parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
            parsed = {};
        }
        // Supabase responde así cuando la función no existe en ese proyecto (todavía no se desplegó allá).
        if (response.status === 404 && (parsed.code === "NOT_FOUND" || /function was not found/i.test(text))) {
            return { ok: false, reason: "not_deployed", message: `${capitalize(label)} todavía no tiene la copia de textos legales.`, status: 404 };
        }
        if (!response.ok || parsed.ok !== true) {
            const error = typeof parsed.error === "string" && parsed.error ? parsed.error : `respondió ${response.status}`;
            return { ok: false, reason: "rejected", message: `${capitalize(label)}: ${error}`, status: response.status };
        }
        return { ok: true, data: parsed };
    } catch (error) {
        console.error("legal-terms-sync: no se pudo llamar al otro entorno", error instanceof Error ? error.message : String(error));
        return { ok: false, reason: "unreachable", message: `No se pudo conectar con ${label}.` };
    }
};

/** Lo vigente del otro entorno, por código. */
export const peerDocumentsByCode = (data: Record<string, unknown>): Map<string, PeerTermsDocument> => {
    const documents = Array.isArray(data.documents) ? data.documents as Record<string, unknown>[] : [];
    return new Map(documents
        .filter((document) => typeof document?.code === "string")
        .map((document) => [String(document.code), {
            code: String(document.code),
            version: String(document.version ?? ""),
            title: String(document.title ?? ""),
            contentHash: String(document.contentHash ?? ""),
            effectiveAt: typeof document.effectiveAt === "string" ? document.effectiveAt : null,
        }]));
};

export type PeerDocumentState = "same" | "different" | "missing";

export const comparePeerDocument = (
    local: { version: string; contentHash: string } | null,
    peer: PeerTermsDocument | null | undefined,
): PeerDocumentState => {
    if (!peer) return "missing";
    return local && peer.version === local.version && peer.contentHash === local.contentHash ? "same" : "different";
};

// --- Aplicar aquí un texto que viene del otro entorno ---------------------------------------------------------------

export interface ActiveTermsRow {
    id: string;
    version: string;
    title: string;
    content_md: string;
}

/** Las dos operaciones de base que hacen falta (así se prueba sin Supabase). */
export interface TermsSyncDatabase {
    /** La versión vigente de un documento en este entorno. */
    readActive(code: string): PromiseLike<{ data: ActiveTermsRow | null; error: { message: string } | null }>;
    /** `public.admin_publish_terms_document`: archiva la vigente e inserta la nueva, en una transacción. */
    publish(args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

type ServiceClient = ReturnType<typeof createClient<Database>>;

/** Las dos operaciones sobre el cliente real, con la llave de servicio. */
export const termsSyncDatabase = (supabase: ServiceClient): TermsSyncDatabase => ({
    readActive: (code) => supabase
        .from("terms_documents")
        .select("id, version, title, content_md")
        .eq("code", code)
        .eq("status", "active")
        .order("effective_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    // La firma de 8 argumentos es de 20261223150000 y database.types.ts se regenera desde la base: sin tipos.
    publish: (args) => asUntypedRpcClient(supabase).rpc("admin_publish_terms_document", args),
});

export interface IncomingTermsDocument {
    code: string;
    version: string;
    title: string;
    contentMd: string;
    reason: string;
    sourceEnvironment: AppEnvironment;
    sourceDocumentId: string | null;
    /** Quién lo publicó en el otro entorno (nombre o correo): solo para la auditoría. */
    sourcePublishedBy: string | null;
    /** Quién lo copia aquí («Traer de …»); null si llegó solo, al publicar allá. */
    actorUserId: string | null;
}

export type ApplyTermsResult =
    | { ok: true; status: "published" | "unchanged"; version: string; previousVersion: string | null; documentId: string | null }
    | { ok: false; status: number; error: string };

/**
 * Publica aquí el texto que ya rige en el otro entorno. Misma función SQL que el editor (archiva la vigente, nunca
 * sobrescribe) y la misma regla de qué se puede publicar. Idempotente: si aquí ya rige ese texto, no hace nada.
 */
export const applySyncedTermsDocument = async (database: TermsSyncDatabase, incoming: IncomingTermsDocument): Promise<ApplyTermsResult> => {
    if (!editableTermsDocument(incoming.code)) return { ok: false, status: 400, error: "Ese documento no se sincroniza." };
    const fromLabel = environmentLabel(incoming.sourceEnvironment);
    const hereLabel = environmentLabel(otherEnvironment(incoming.sourceEnvironment));
    const version = String(incoming.version ?? "").trim();
    const title = String(incoming.title ?? "").trim();
    const contentMd = normalizeTermsContent(incoming.contentMd);

    const { data: current, error } = await database.readActive(incoming.code);
    if (error) throw new Error(error.message);
    if (!current) return { ok: false, status: 404, error: `Ese documento no tiene una versión vigente en ${hereLabel}.` };
    const currentVersion = String(current.version ?? "");
    const sameText = String(current.title ?? "").trim() === title && normalizeTermsContent(String(current.content_md ?? "")) === contentMd;
    if (sameText && currentVersion === version) {
        return { ok: true, status: "unchanged", version, previousVersion: null, documentId: String(current.id ?? "") || null };
    }
    if (compareTermsVersions(version, currentVersion) <= 0) {
        return {
            ok: false,
            status: 409,
            error: `${capitalize(hereLabel)} ya tiene la versión ${currentVersion}, igual o más nueva que la ${version} de ${fromLabel}. Para igualarlos, lleva la de ${hereLabel} a ${fromLabel}.`,
        };
    }
    const reason = `Copiada desde ${fromLabel}${incoming.reason ? `: ${incoming.reason}` : ""}`.slice(0, 500);
    const draftError = termsDraftError(
        { code: incoming.code, version, title, contentMd, reason },
        { version: currentVersion, title: String(current.title ?? ""), contentMd: String(current.content_md ?? "") },
        TERMS_ACCEPTANCE_CHECKBOX_TEXT,
        // El otro entorno pudo publicar este mismo texto con un número mayor: copiarlo es lo que los iguala.
        { allowSameText: true },
    );
    if (draftError) return { ok: false, status: 400, error: draftError };

    const { data: published, error: publishError } = await database.publish({
        p_code: incoming.code,
        p_base_document_id: String(current.id),
        p_version: version,
        p_title: title,
        p_content_md: contentMd,
        p_reason: reason,
        p_actor: incoming.actorUserId,
        p_origin: {
            environment: incoming.sourceEnvironment,
            document_id: incoming.sourceDocumentId,
            version,
            published_by: incoming.sourcePublishedBy,
        },
    });
    if (publishError) {
        if (/Otra persona publicó|Ya existe la versión/.test(publishError.message)) return { ok: false, status: 409, error: publishError.message };
        throw new Error(publishError.message);
    }
    const result = (published ?? {}) as Record<string, unknown>;
    return {
        ok: true,
        status: "published",
        version,
        previousVersion: currentVersion,
        documentId: typeof result.id === "string" ? result.id : null,
    };
};
