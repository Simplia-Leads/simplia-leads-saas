// Salud de un canal de /integraciones, a partir de tres señales REALES. No
// hay ninguna cuarta señal inventada: cuando no se puede afirmar nada, el
// estado es "sin_verificar", igual que hace el monitoreo de proveedores.
//
//  1. Proveedor  — el peor estado que Chatwoot publica para los componentes
//     que afectan a este canal (WhatsApp, Messenger, Instagram...). Sale de
//     provider_status_components, que ya se sincroniza cada 5 minutos.
//  2. Inbox      — si existe en la cuenta de Chatwoot del negocio y si
//     Chatwoot pide reautorización (token caducado / permisos revocados).
//  3. Actividad  — cuándo entró el último mensaje del cliente por ese inbox,
//     leído de cw.messages.
//
// Sin React, sin Supabase, sin APIs del navegador.
import type { ChannelSlug } from "./channelCatalog";

/** Vocabulario de provider_status_components (mismo que provider-status). */
export type ChannelProviderStatus = "operational" | "degraded" | "downtime" | "maintenance" | "unknown";

export type ChannelHealthStatus =
    /** No hay ningún inbox de este canal en la cuenta del negocio. */
    | "no_conectado"
    /** Chatwoot pide reconectar: token caducado o permisos revocados. */
    | "requiere_reconexion"
    /** El proveedor reporta una caída o degradación que afecta a este canal. */
    | "incidencia_proveedor"
    /** Conectado, pero hace demasiado que no entra un mensaje. */
    | "sin_actividad"
    | "operativo"
    /** No hay evidencia suficiente para afirmar nada. */
    | "sin_verificar";

export interface ChannelHealthSignals {
    inboxCount: number;
    reauthorizationRequired: boolean;
    /** Peor estado del proveedor entre los componentes que aplican; null = sin dato. */
    providerStatus: ChannelProviderStatus | null;
    /** Última sincronización correcta del proveedor (ISO). */
    providerLastSuccessAt: string | null;
    /** Último mensaje ENTRANTE por este canal (ISO); null = nunca o sin dato. */
    lastInboundAt: string | null;
}

export interface ChannelHealth {
    status: ChannelHealthStatus;
    /** Frase corta en español, lista para mostrar bajo la insignia. */
    reason: string;
}

// Espejo exacto de STALE_AFTER_MS en src/features/provider-status/model/types.ts.
// No se importa de allí porque domain/ no puede depender de features/ (regla
// de dependencias del proyecto); tests/domain/channelHealth.test.mjs comprueba
// que ambos valores siguen coincidiendo.
export const CHANNEL_PROVIDER_STALE_AFTER_MS = 15 * 60 * 1000;

/**
 * Cuánto silencio hace falta para llamarlo "sin actividad". Siete días es
 * deliberadamente laxo: un canal recién conectado, o el de un negocio con
 * poco volumen, no debe pintarse como roto.
 */
export const CHANNEL_INACTIVITY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const parseTime = (value: string | null): number | null => {
    if (!value) return null;
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
};

const isProviderDataFresh = (providerLastSuccessAt: string | null, nowMs: number): boolean => {
    const lastSuccess = parseTime(providerLastSuccessAt);
    if (lastSuccess === null) return false;
    return nowMs - lastSuccess <= CHANNEL_PROVIDER_STALE_AFTER_MS;
};

const PROVIDER_INCIDENT_REASON: Record<string, string> = {
    downtime: "El proveedor reporta una caída en este canal.",
    degraded: "El proveedor reporta degradación en este canal.",
    maintenance: "El proveedor está en mantenimiento en este canal.",
};

/**
 * Orden de precedencia, de la señal más accionable a la menos:
 * no conectado > requiere reconexión > incidencia del proveedor >
 * sin actividad > operativo > sin verificar.
 *
 * La regla de frescura solo descarta la señal DEL PROVEEDOR. Si ese dato está
 * viejo pero entró un mensaje hace un rato, el canal funciona y se dice que
 * funciona: la evidencia propia manda sobre una página de estado desactualizada.
 */
export const resolveChannelHealth = (
    signals: ChannelHealthSignals,
    nowMs: number = Date.now(),
): ChannelHealth => {
    if (signals.inboxCount <= 0) {
        return { status: "no_conectado", reason: "Todavía no está conectado." };
    }

    if (signals.reauthorizationRequired) {
        return {
            status: "requiere_reconexion",
            reason: "Chatwoot pide reconectar este canal: las credenciales caducaron o se revocaron.",
        };
    }

    const providerFresh = isProviderDataFresh(signals.providerLastSuccessAt, nowMs);
    if (providerFresh && signals.providerStatus && PROVIDER_INCIDENT_REASON[signals.providerStatus]) {
        return { status: "incidencia_proveedor", reason: PROVIDER_INCIDENT_REASON[signals.providerStatus] };
    }

    const lastInbound = parseTime(signals.lastInboundAt);
    const hasRecentActivity = lastInbound !== null && nowMs - lastInbound <= CHANNEL_INACTIVITY_AFTER_MS;

    if (hasRecentActivity) {
        return { status: "operativo", reason: "Conectado y recibiendo mensajes." };
    }

    // Sin actividad reciente: si además no hay dato fresco del proveedor, no
    // hay forma honesta de decir si funciona.
    if (!providerFresh) {
        return {
            status: "sin_verificar",
            reason: "Conectado, pero sin datos recientes para confirmar su estado.",
        };
    }

    return {
        status: "sin_actividad",
        reason: lastInbound === null
            ? "Conectado, pero todavía no ha recibido ningún mensaje."
            : "Conectado, sin mensajes recibidos en los últimos 7 días.",
    };
};

export const CHANNEL_HEALTH_LABELS: Record<ChannelHealthStatus, string> = {
    no_conectado: "Sin conectar",
    requiere_reconexion: "Requiere reconexión",
    incidencia_proveedor: "Incidencia del proveedor",
    sin_actividad: "Sin actividad",
    operativo: "Operativo",
    sin_verificar: "Sin verificar",
};

/**
 * Peor estado entre varios componentes del proveedor. El orden refleja
 * gravedad, igual que en el monitoreo de proveedores.
 */
const PROVIDER_SEVERITY: ChannelProviderStatus[] = ["downtime", "degraded", "maintenance", "unknown", "operational"];

export const worstProviderStatus = (
    statuses: readonly ChannelProviderStatus[],
): ChannelProviderStatus | null => {
    if (!statuses.length) return null;
    for (const candidate of PROVIDER_SEVERITY) {
        if (statuses.includes(candidate)) return candidate;
    }
    return null;
};

/** Solo para tipar el mapa canal -> salud que devuelve la Edge Function. */
export type ChannelHealthBySlug = Partial<Record<ChannelSlug, ChannelHealth>>;
