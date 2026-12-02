/**
 * El dashboard lee de la base, no de Chatwoot (incidente 2026-12-01,
 * docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
 *
 * Qué pasó: CADA pestaña abierta le preguntaba a Chatwoot por `chatwoot-proxy` (~5 consultas a la base por llamada):
 *   - el detalle de hasta 250 conversaciones VIEJAS cada 2 minutos, una llamada por conversación, cuando por diseño
 *     lo viejo se lee de la base;
 *   - la ventana en vivo cada 30 s, aunque la pestaña estuviera oculta;
 *   - en Operación, los mensajes de hoy de cada conversación, uno por uno, en cada refresco;
 *   - y se refrescaba 0,3 s después de CUALQUIER cambio de CUALQUIER negocio (tiempo real sin filtro).
 * Una sola computadora llegó a 90 llamadas por minuto y la base del plan gratuito dejó de responder para todos.
 *
 * Desde entonces todo sale de `cw.conversations_current_v2` / `cw.messages_v2` (los mantienen el webhook y el cron de
 * reconciliación) y en segundo plano solo se lee lo que cambió. Este test falla si alguien vuelve a pedirle a Chatwoot
 * desde el refresco del dashboard, o si sube el ritmo sin medir.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const context = read("src", "context", "DashboardDataContext.tsx");
const service = read("src", "services", "HybridDashboardService.ts");

/** El valor en milisegundos de una constante `const NAME = <expresión numérica>;`. */
const constant = (name) => {
    const match = context.match(new RegExp(`const ${name} = ([0-9_*\\s]+);`));
    assert.ok(match, `falta la constante ${name}`);
    return Function(`"use strict"; return (${match[1].replace(/_/g, "")});`)();
};

/** El cuerpo de un método del servicio, hasta el siguiente método. */
const serviceMethod = (name) => {
    const start = service.indexOf(`async ${name}(`);
    assert.ok(start >= 0, `falta ${name}`);
    const next = service.indexOf("\n    async ", start + 1);
    return service.slice(start, next > start ? next : undefined);
};

test("el refresco del dashboard no le pregunta a Chatwoot: lee la base", () => {
    assert.doesNotMatch(context, /fetchLiveConversations\(/, "volvió a pedir la ventana en vivo a Chatwoot");
    assert.doesNotMatch(context, /refreshConversationDetailsById\(/, "volvió a pedir el detalle de conversaciones viejas a Chatwoot");
    assert.match(context, /fetchAllConversationsFromSupabase\(\)/);
    assert.match(context, /fetchConversationsChangedSince\(sinceIso\)/, "en segundo plano solo se lee lo que cambió");
});

test("el tráfico de mensajes de Operación sale de cw.messages_v2, sin una llamada por conversación", () => {
    const traffic = serviceMethod("fetchHybridIncomingMessageEvents");
    assert.doesNotMatch(traffic, /fetchChatwootWindow|getMessages|chatwootService/);
    assert.match(traffic, /fetchSupabaseIncomingMessageEvents\(/);
});

test("el refresco de fondo tiene un mínimo entre llamadas y una carga completa espaciada", () => {
    assert.ok(constant("POLL_INTERVAL_MS") >= 30_000);
    assert.ok(constant("REALTIME_REFRESH_DELAY_MS") >= 5_000, "un cambio en tiempo real no refresca al instante");
    assert.ok(constant("MIN_BACKGROUND_REFRESH_GAP_MS") >= 15_000);
    assert.ok(constant("FULL_REFRESH_INTERVAL_MS") >= 10 * 60 * 1000, "la carga completa no más seguido que cada 10 min");
    assert.doesNotMatch(context, /\}, 300\);/, "volvió el temporizador de 0,3 s");
});

test("la copia de Chatwoot no se reescribe cuando nada cambió (sin eventos de tiempo real vacíos)", () => {
    const sql = read("supabase", "migrations", "20261201170000_skip_noop_cw_snapshot_updates.sql").replace(/--[^\n]*/g, "");
    // Solo `updated_at` queda fuera de la comparación: cualquier otra columna que cambie se escribe.
    assert.match(sql, /if \(to_jsonb\(new\) - 'updated_at'\) = \(to_jsonb\(old\) - 'updated_at'\) then\s+return null;/);
    for (const table of ["conversations_current_v2", "contacts_current_v2"]) {
        assert.match(sql, new RegExp(`create trigger zz_skip_noop_update\\s+before update on cw\\.${table}\\s+for each row`), table);
    }
    // `zz_` para correr después de `*_block_purged` (los BEFORE corren en orden alfabético).
    assert.ok("zz_skip_noop_update" > "conversations_current_v2_block_purged");
    assert.match(sql, /on cw\.conversations_current_v2 \(organization_id, updated_at desc\)/, "índice del refresco incremental");
});

test("una pestaña oculta no refresca, y el tiempo real solo escucha a su negocio", () => {
    assert.match(context, /const runBackgroundRefresh = [\s\S]*?if \(!isTabVisible\(\)\) \{\s*pendingWhileHidden = true;/);
    assert.match(context, /document\.addEventListener\('visibilitychange', onVisibilityChange\)/);
    assert.match(context, /filter: `organization_id=eq\.\$\{realtimeOrganizationId\}`/);
    // Los eventos seguidos se suman a un refresco ya programado: no lo posponen sin fin.
    assert.match(context, /if \(realtimeRefreshId !== null\) return;/);
});
