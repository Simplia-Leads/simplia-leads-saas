// Verificación automática de remitentes de Marketing contra la API real de
// dominios de Resend (`https://api.resend.com/domains`), no la de envío
// (`_shared/resend.ts` solo sabe mandar correos — ver su cabecera).
//
// Por qué existe: hasta el 2026-09-02 `mkt_sender_domains.is_verified` era
// una casilla que cualquiera con manage_marketing podía marcar en true sin
// que nada la comprobara. Esto reemplaza esa casilla por una consulta real:
// si el dominio de la dirección ya está `verified` con `sending: enabled`
// en Resend, queda listo al instante; si no existe, se registra por API y
// devuelve los 3 registros DNS que Resend exige (DKIM + 2 de SPF).
//
// Deliberadamente NO reintenta ni cachea: cada llamada es una consulta en
// vivo. El volumen es bajísimo (crear un remitente es una operación rara,
// no algo que corra en un bucle) y el coste de un estado "verificado" que
// en realidad ya no lo es (alguien borró el dominio en Resend) es mucho
// peor que una llamada de más.

const RESEND_DOMAINS_URL = "https://api.resend.com/domains";

export interface ResendDomainRecord {
    record: string;
    type: string;
    name: string;
    value: string;
    priority?: number;
    status: string;
}

export interface ResendDomain {
    id: string;
    name: string;
    status: string;
    region: string;
    createdAt: string;
    sendingEnabled: boolean;
    records: ResendDomainRecord[];
}

const asRecords = (raw: unknown): ResendDomainRecord[] =>
    Array.isArray(raw)
        ? raw.map((r) => {
            const rec = (r ?? {}) as Record<string, unknown>;
            return {
                record: String(rec.record ?? ""),
                type: String(rec.type ?? ""),
                name: String(rec.name ?? ""),
                value: String(rec.value ?? ""),
                priority: typeof rec.priority === "number" ? rec.priority : undefined,
                status: String(rec.status ?? "not_started"),
            };
        })
        : [];

const mapDomain = (raw: Record<string, unknown>): ResendDomain => ({
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    status: String(raw.status ?? "not_started"),
    region: String(raw.region ?? ""),
    createdAt: String(raw.created_at ?? ""),
    sendingEnabled: (raw.capabilities as Record<string, unknown> | undefined)?.sending === "enabled",
    records: asRecords(raw.records),
});

async function resendFetch(apiKey: string, path: string, init?: RequestInit): Promise<Record<string, unknown>> {
    const res = await fetch(`${RESEND_DOMAINS_URL}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Resend ${res.status}: ${JSON.stringify(body)}`);
    return body;
}

/** Lista todos los dominios de la cuenta de Resend — usado para saber si `domain` ya existe sin tener que registrarlo dos veces. */
export async function listResendDomains(apiKey: string): Promise<ResendDomain[]> {
    const body = await resendFetch(apiKey, "");
    const data = Array.isArray(body.data) ? body.data as Record<string, unknown>[] : [];
    return data.map(mapDomain);
}

/** Busca un dominio por nombre exacto entre los ya existentes en la cuenta. */
export async function findResendDomain(apiKey: string, domain: string): Promise<ResendDomain | null> {
    const domains = await listResendDomains(apiKey);
    return domains.find((d) => d.name.toLowerCase() === domain.toLowerCase()) ?? null;
}

/** Trae el detalle (incluye `records`) de un dominio por su id de Resend. */
export async function getResendDomain(apiKey: string, resendDomainId: string): Promise<ResendDomain> {
    const body = await resendFetch(apiKey, `/${resendDomainId}`);
    return mapDomain(body);
}

/** Registra un dominio nuevo en Resend. Devuelve los 3 registros DNS a crear. */
export async function createResendDomain(apiKey: string, domain: string): Promise<ResendDomain> {
    const body = await resendFetch(apiKey, "", { method: "POST", body: JSON.stringify({ name: domain }) });
    return mapDomain(body);
}

/** Dispara la re-verificación en Resend (tras crear los registros DNS). No es instantánea: Resend la resuelve de forma asíncrona (minutos, a veces horas por TTL de DNS). */
export async function verifyResendDomain(apiKey: string, resendDomainId: string): Promise<ResendDomain> {
    await resendFetch(apiKey, `/${resendDomainId}/verify`, { method: "POST" });
    // Resend no devuelve el dominio actualizado en la respuesta de /verify;
    // se relee para tener el `status` real inmediatamente después de pedirla.
    return getResendDomain(apiKey, resendDomainId);
}
