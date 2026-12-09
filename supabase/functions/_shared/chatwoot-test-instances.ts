// Los 5 Chatwoot de prueba (chatwoot-test1 a chatwoot-test5) se apagan cuando no se usan.
//
// chatwoot-sync los sondea, los deja al final de la fila y no cuenta sus fallas en el latido; las
// funciones de reparto (claim_due_followups, claim_campaign_recipients, el barrido de
// claim_bot_event_deliveries) saltan a su negocio mientras están caídos. La lista vive en
// public.chatwoot_test_instances (migración 20261209150000): ningún otro Chatwoot queda exento, y si
// leerla falla, todos cuentan como reales, igual que antes.
// Doc: docs/operacion/ENTORNO_DE_PRUEBAS.md §10.

/** Sonda GET /api: un Chatwoot sano responde en menos de 2 s (medido el 2026-12-09). */
export const TEST_INSTANCE_PROBE_TIMEOUT_MS = 5_000;

/** Cada pedido a un Chatwoot de prueba que sí respondió la sonda. Su 500 típico llegaba a los ~27 s. */
export const TEST_INSTANCE_REQUEST_TIMEOUT_MS = 20_000;

/** Desde aquí se cortan los pedidos a Chatwoot de prueba, para que el latido se escriba antes de los 150 s. */
export const TEST_INSTANCE_RUN_DEADLINE_MS = 125_000;

export type TestInstanceProbe = { reachable: boolean; error: string | null };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Las funciones SQL de esta migración aún no están en database.types.ts (se regenera cuando la migración
 * está aplicada). Frontera explícita: una llamada RPC sin tipos, con la respuesta validada a mano.
 */
export type UntypedRpcClient = {
    rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
export const asUntypedRpcClient = (client: unknown) => client as UntypedRpcClient;

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Vivo solo si GET /api responde 2xx con la versión de Chatwoot y su base de datos «ok». */
export async function probeChatwootInstance(
    baseUrl: string,
    fetchImpl: FetchLike = fetch,
    timeoutMs: number = TEST_INSTANCE_PROBE_TIMEOUT_MS,
): Promise<TestInstanceProbe> {
    try {
        const response = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/api`, {
            signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
            await response.body?.cancel().catch(() => undefined);
            return { reachable: false, error: `GET /api respondió HTTP ${response.status}` };
        }
        const payload: unknown = await response.json().catch(() => null);
        const record = payload && typeof payload === "object" ? payload as Record<string, unknown> : null;
        if (!record || typeof record.version !== "string") {
            return { reachable: false, error: "GET /api no respondió como Chatwoot" };
        }
        if (typeof record.data_services === "string" && record.data_services !== "ok") {
            return { reachable: false, error: `GET /api: la base de datos de Chatwoot está «${record.data_services}»` };
        }
        return { reachable: true, error: null };
    } catch (error) {
        return { reachable: false, error: `GET /api sin respuesta: ${describeError(error)}` };
    }
}

/** organization_id → host de los negocios en un Chatwoot de prueba. Si falla, vacío: todos cuentan como reales. */
export async function loadTestInstanceAccounts(client: UntypedRpcClient): Promise<Map<string, string>> {
    try {
        const { data, error } = await client.rpc("chatwoot_test_instance_accounts");
        if (error) throw new Error(error.message);
        const hostByOrganization = new Map<string, string>();
        for (const row of Array.isArray(data) ? data : []) {
            const record = row && typeof row === "object" ? row as Record<string, unknown> : {};
            if (typeof record.organization_id === "string" && typeof record.host === "string") {
                hostByOrganization.set(record.organization_id, record.host);
            }
        }
        return hostByOrganization;
    } catch (error) {
        console.warn("chatwoot-test-instances: no se pudo leer la lista; todos cuentan como reales", describeError(error));
        return new Map();
    }
}

/** Anota la sonda: pone o quita unreachable_since. Nunca lanza, porque la marca ayuda pero no es requisito. */
export async function recordTestInstanceProbe(
    client: UntypedRpcClient,
    host: string,
    probe: TestInstanceProbe,
): Promise<void> {
    try {
        const { error } = await client.rpc("record_chatwoot_test_instance_probe", {
            p_host: host,
            p_reachable: probe.reachable,
            p_error: probe.error,
        });
        if (error) throw new Error(error.message);
    } catch (error) {
        console.warn("chatwoot-test-instances: no se pudo anotar la sonda", host, describeError(error));
    }
}

/** Una sonda por host de prueba, todas a la vez y sin esperarlas: las cuentas reales empiezan ya. */
export function startTestInstanceProbes(
    targets: ReadonlyArray<{ organizationId: string; chatwootBaseUrl: string }>,
    hostByOrganization: ReadonlyMap<string, string>,
    probe: (baseUrl: string) => Promise<TestInstanceProbe> = (baseUrl) => probeChatwootInstance(baseUrl),
): Map<string, Promise<TestInstanceProbe>> {
    const probes = new Map<string, Promise<TestInstanceProbe>>();
    for (const target of targets) {
        const host = hostByOrganization.get(target.organizationId);
        if (host && !probes.has(host)) probes.set(host, probe(target.chatwootBaseUrl));
    }
    return probes;
}

export type SyncAccountOutcome = { success: boolean; testInstance: boolean };

/** La regla de siempre, solo con las cuentas reales: el latido falla si fallaron TODAS. Las de prueba no cuentan. */
export function syncHeartbeatOutcome(
    results: ReadonlyArray<SyncAccountOutcome>,
): { success: boolean; error: string | null } {
    const real = results.filter((result) => !result.testInstance);
    const success = real.length === 0 || real.some((result) => result.success);
    return { success, error: success ? null : "todas las cuentas reales fallaron" };
}

/** Cada pedido a un Chatwoot de prueba: su propio límite o el corte de la corrida, lo que llegue primero. */
export const testInstanceRequestSignal = (runDeadline: AbortSignal): AbortSignal =>
    AbortSignal.any([AbortSignal.timeout(TEST_INSTANCE_REQUEST_TIMEOUT_MS), runDeadline]);
