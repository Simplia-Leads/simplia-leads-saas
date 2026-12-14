// Qué latido de cron deja una corrida de chatwoot-sync, y qué pasa con quien no puede sincronizar.
//
// Regla (CLAUDE.md, «Crons → Latidos»): un job que también se llama de forma puntual solo deja latido en el
// barrido del cron. Aquí, el barrido es quien entra con la llave de servicio (verifyServiceCaller) SIN
// organization_id:
//   - una sincronización de un negocio (organization-integrations-api, al conectar Chatwoot) o la de un usuario
//     desde la app no es el barrido. Hasta el 2026-12-11 anotaban un éxito de sync-chatwoot-diario aunque el
//     barrido diario no hubiera corrido;
//   - un pedido sin autorización nunca anota nada. Hasta el 2026-12-11 cualquiera con la llave pública del sitio
//     anotaba fallas del cron (cuerpo `{}` → sync-chatwoot-diario; `purpose: "inventory_reconciliation"` → el de
//     5 minutos) hasta disparar la alerta de cron-heartbeat-monitor. Si es el cron el que ya no entra (llave mal
//     cargada en Vault), su latido deja de llegar y el monitor avisa igual, por atraso.
// Guarda: tests/features/syncCronHeartbeat.test.mjs.

export type SyncCronHeartbeat = { jobName: string; intervalMinutes: number };

export const syncCronHeartbeatTarget = ({ serviceCaller, organizationId, purpose }: {
    serviceCaller: boolean;
    organizationId?: string;
    purpose: unknown;
}): SyncCronHeartbeat | null => {
    if (!serviceCaller || organizationId) return null;
    if (purpose === "inventory_reconciliation") return { jobName: "reconcile-chatwoot-inventory", intervalMinutes: 5 };
    if (purpose === undefined || purpose === null || purpose === "") {
        return { jobName: "sync-chatwoot-diario", intervalMinutes: 1440 };
    }
    // manual_bootstrap / manual_delta y cualquier otro propósito: invocación puntual, sin latido.
    return null;
};

/** Quien llama no puede sincronizar: 401 sin credencial válida, 403 si la tiene pero no le toca. Nunca deja latido. */
export class SyncAuthorizationError extends Error {
    readonly status: 401 | 403;

    constructor(message: string, status: 401 | 403) {
        super(message);
        this.name = "SyncAuthorizationError";
        this.status = status;
    }
}
