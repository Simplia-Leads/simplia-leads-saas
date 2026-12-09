// Presupuesto de tiempo de chatwoot-sync.
//
// La función recorre las cuentas de Chatwoot una tras otra, y el plan de
// Supabase la corta a los 150 s. Si la cortan, no registra su latido y el
// monitor avisa «dejó de latir» aunque casi todo haya sincronizado (pasó desde
// el 2026-11-04, cuando los Chatwoot de prueba en Vultr empezaron a tardar
// 35-50 s por cuenta). Ver docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md §12.

/** Pasado este tiempo no se empieza otra cuenta: la que esté en curso puede tardar ~50 s más. */
export const SYNC_ACCOUNT_START_BUDGET_MS = 80_000;

/** La primera cuenta siempre corre; las demás solo si queda presupuesto. */
export const shouldStartNextAccount = (runStartedAtMs: number, nowMs: number, accountsStarted: number): boolean =>
    accountsStarted === 0 || nowMs - runStartedAtMs < SYNC_ACCOUNT_START_BUDGET_MS;

/**
 * Rota el orden de las cuentas para que ninguna quede siempre al final y
 * nunca se sincronice. Avanza una posición por día (el cron diario) y una por
 * franja de 5 minutos (la reconciliación).
 */
export const rotateSyncTargets = <T>(targets: T[], nowMs: number): T[] => {
    if (targets.length < 2) return [...targets];
    const offset = (Math.floor(nowMs / 86_400_000) + Math.floor(nowMs / 300_000)) % targets.length;
    return [...targets.slice(offset), ...targets.slice(0, offset)];
};

/**
 * Orden de la corrida: los negocios reales primero y los Chatwoot de prueba al final, cada grupo rotado.
 * Un Chatwoot de prueba lento o apagado nunca retrasa a un negocio real
 * (_shared/chatwoot-test-instances.ts; docs/operacion/ENTORNO_DE_PRUEBAS.md §10).
 */
export const orderSyncTargets = <T>(targets: T[], isTestInstance: (target: T) => boolean, nowMs: number): T[] => [
    ...rotateSyncTargets(targets.filter((target) => !isTestInstance(target)), nowMs),
    ...rotateSyncTargets(targets.filter((target) => isTestInstance(target)), nowMs),
];
