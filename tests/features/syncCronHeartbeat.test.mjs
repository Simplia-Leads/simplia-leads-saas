/**
 * Qué latido de cron deja chatwoot-sync (supabase/functions/_shared/sync-cron-heartbeat.ts).
 *
 * Qué protege (encontrado el 2026-12-11 con la sonda de los cron en pruebas):
 *   - Solo el barrido del cron deja latido: la llave de servicio sin organization_id. Antes, la sincronización de un
 *     negocio (organization-integrations-api) anotaba un éxito de sync-chatwoot-diario aunque el barrido no corriera.
 *   - Un pedido sin autorización responde 401/403 y no anota nada. Antes, cualquiera con la llave pública del sitio
 *     anotaba fallas del cron hasta disparar la alerta de cron-heartbeat-monitor, y la respuesta era un 400.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { syncCronHeartbeatTarget, SyncAuthorizationError } = jiti("../../supabase/functions/_shared/sync-cron-heartbeat.ts");
const source = readFileSync(new URL("../../supabase/functions/chatwoot-sync/index.ts", import.meta.url), "utf8");

const ORG = "c4db1264-cb2a-4abe-ad25-df2381ba3dd4";

test("solo el barrido del cron deja latido", () => {
    // Los dos crons (supabase/migrations/20261211120000_cron_service_key.sql): llave de servicio, sin organization_id.
    assert.deepEqual(syncCronHeartbeatTarget({ serviceCaller: true, purpose: undefined }), { jobName: "sync-chatwoot-diario", intervalMinutes: 1440 });
    assert.deepEqual(
        syncCronHeartbeatTarget({ serviceCaller: true, purpose: "inventory_reconciliation" }),
        { jobName: "reconcile-chatwoot-inventory", intervalMinutes: 5 },
    );
    // organization-integrations-api sincroniza un negocio con la llave de servicio: no es el barrido.
    assert.equal(syncCronHeartbeatTarget({ serviceCaller: true, organizationId: ORG, purpose: undefined }), null);
    assert.equal(syncCronHeartbeatTarget({ serviceCaller: true, organizationId: ORG, purpose: "inventory_reconciliation" }), null);
    // Un usuario desde la app (SyncService.ts) o quien sea sin la llave: nunca.
    for (const purpose of [undefined, null, "", "inventory_reconciliation", "manual_bootstrap", "manual_delta"]) {
        assert.equal(syncCronHeartbeatTarget({ serviceCaller: false, purpose }), null, String(purpose));
    }
    assert.equal(syncCronHeartbeatTarget({ serviceCaller: true, purpose: "manual_bootstrap" }), null);
});

test("quien no puede sincronizar: 401 o 403, sin latido", () => {
    const error = new SyncAuthorizationError("Invalid authenticated user.", 401);
    assert.ok(error instanceof Error);
    assert.equal(error.status, 401);

    const catchBlock = source.slice(source.lastIndexOf("} catch (error) {"));
    const early = catchBlock.indexOf("error instanceof SyncAuthorizationError");
    assert.ok(early > 0, "el catch reconoce el rechazo");
    assert.ok(early < catchBlock.indexOf("recordCronHeartbeat("), "y responde antes de tocar el latido");
    assert.match(catchBlock.slice(early, catchBlock.indexOf("recordCronHeartbeat(")), /status: error\.status/);

    // Cada rechazo de quien llama es un SyncAuthorizationError, nunca un Error suelto (que caería en el latido).
    const userAuth = source.slice(source.indexOf("const resolveUserOrganizationFilter"), source.indexOf("const toIso"));
    assert.ok(userAuth.length > 0);
    assert.doesNotMatch(userAuth, /throw new Error\(/);
    assert.equal((userAuth.match(/throw new SyncAuthorizationError\([^;]+, 401\)/g) ?? []).length, 2, "sin credencial y credencial inválida");
});

test("el latido se decide después de saber quién llama", () => {
    assert.doesNotMatch(source, /resolveCronHeartbeatTarget/);
    const handler = source.slice(source.indexOf("serve(async (req) => {"));
    const authorized = handler.indexOf("await resolveAuthorizedOrganizationFilter(");
    const decided = handler.indexOf("cronHeartbeatTarget = syncCronHeartbeatTarget(");
    assert.ok(authorized > 0 && decided > authorized, "primero quién llama, después qué latido");
    assert.equal((handler.match(/cronHeartbeatTarget = /g) ?? []).length, 1);
    assert.match(handler.slice(decided, handler.indexOf("\n", decided)), /serviceCaller, organizationId: requestedOrganizationId, purpose: body\.purpose/);
});
