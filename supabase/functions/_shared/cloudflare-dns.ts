// Creación automática de registros DNS en Cloudflare para verificar un
// dominio de envío nuevo en Resend — usado únicamente por Marketing
// (`create_sender_domain` en marketing-api) cuando el dominio del remitente
// no está aún verificado en Resend.
//
// DELIBERADAMENTE OPCIONAL: si el secreto `CLOUDFLARE_DNS_API_TOKEN` no
// está configurado, `isCloudflareDnsConfigured()` devuelve false y el
// llamador degrada a mostrar los 3 registros con botón de copiar en vez de
// fallar. Registrar un dominio de envío nuevo es una operación que se hace
// muy pocas veces (una por dominio, casi nunca), así que exigir este
// secreto siempre habría convertido una comodidad rara en un punto de
// fallo permanente para el 99% de los casos (una dirección nueva en un
// dominio YA verificado, que no toca DNS en absoluto).
//
// Alcance mínimo a propósito: solo sabe encontrar una zona por nombre de
// dominio y crear/leer registros TXT y MX dentro de ella — nada de borrar
// zonas, nada de otros tipos de registro, nada de otras cuentas.

const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4";

export interface CloudflareDnsRecordInput {
    type: "TXT" | "MX" | "CNAME";
    name: string;
    content: string;
    priority?: number;
}

export interface CloudflareDnsRecordResult {
    id: string;
    type: string;
    name: string;
    content: string;
    created: boolean;
    error?: string;
}

export const isCloudflareDnsConfigured = (): boolean => Boolean((Deno.env.get("CLOUDFLARE_DNS_API_TOKEN") ?? "").trim());

async function cloudflareFetch(token: string, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
    const res = await fetch(`${CLOUDFLARE_API_BASE}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok || body.success === false) throw new Error(`Cloudflare ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
    return body;
}

/**
 * Busca la zona de Cloudflare que contenga `domain`, subiendo por los
 * sufijos del dominio (para que un remitente en un subdominio, p. ej.
 * `noticias.simpliaconsulting.com`, encuentre la zona raíz
 * `simpliaconsulting.com`). Devuelve null si no hay ninguna zona que la
 * cuenta administre para ese dominio — es la señal de "degradar a manual".
 */
export async function findCloudflareZoneId(token: string, domain: string): Promise<string | null> {
    const parts = domain.toLowerCase().split(".");
    for (let i = 0; i < parts.length - 1; i++) {
        const candidate = parts.slice(i).join(".");
        const body = await cloudflareFetch(token, `/zones?name=${encodeURIComponent(candidate)}`);
        const zones = Array.isArray(body.result) ? body.result as Record<string, unknown>[] : [];
        const active = zones.find((z) => z.status === "active");
        if (active) return String(active.id);
    }
    return null;
}

/**
 * Crea un registro (o no hace nada si ya existe uno idéntico — Cloudflare
 * rechaza duplicados exactos con un código de error que aquí se trata como
 * éxito, para que reintentar un aprovisionamiento a medias sea seguro).
 */
export async function upsertCloudflareDnsRecord(token: string, zoneId: string, record: CloudflareDnsRecordInput): Promise<CloudflareDnsRecordResult> {
    try {
        const body = await cloudflareFetch(token, `/zones/${zoneId}/dns_records`, {
            method: "POST",
            body: JSON.stringify({ type: record.type, name: record.name, content: record.content, priority: record.priority, ttl: 3600 }),
        });
        const result = body.result as Record<string, unknown>;
        return { id: String(result.id), type: record.type, name: record.name, content: record.content, created: true };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Código 81058 = "An identical record already exists." — no es un
        // fallo, es el resultado idempotente que queremos.
        if (message.includes("81058")) {
            return { id: "", type: record.type, name: record.name, content: record.content, created: false };
        }
        return { id: "", type: record.type, name: record.name, content: record.content, created: false, error: message };
    }
}
