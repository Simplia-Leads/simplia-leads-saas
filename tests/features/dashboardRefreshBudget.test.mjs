/**
 * Presupuesto de llamadas a Chatwoot del dashboard (incidente 2026-12-01,
 * docs/operacion/INCIDENTE_SATURACION_BD_2026-12-01.md).
 *
 * Qué pasó: CADA pestaña abierta refrescaba el detalle de hasta 250 conversaciones viejas cada 2 minutos (una
 * llamada a `chatwoot-proxy` por conversación), pedía la ventana en vivo cada 30 s aunque estuviera oculta, y se
 * refrescaba 0,3 s después de CUALQUIER cambio de CUALQUIER negocio (la suscripción en tiempo real no filtraba).
 * Cada llamada al proxy consulta la base unas 5 veces. Una sola computadora con varias pestañas llegó a 90 llamadas
 * por minuto y la base del plan gratuito dejó de responder: Auth, REST y base de datos caídos para todos los
 * negocios hasta reiniciar el proyecto.
 *
 * Este test falla si alguien vuelve a subir ese ritmo sin medir.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const source = fs.readFileSync(path.join(root, "src", "context", "DashboardDataContext.tsx"), "utf8");

/** El valor en milisegundos de una constante `const NAME = <expresión numérica>;`. */
const constant = (name) => {
    const match = source.match(new RegExp(`const ${name} = ([0-9_*\\s]+);`));
    assert.ok(match, `falta la constante ${name}`);
    return Function(`"use strict"; return (${match[1].replace(/_/g, "")});`)();
};

test("el detalle de conversaciones viejas se refresca poco y en tandas chicas", () => {
    assert.ok(constant("HISTORICAL_DETAIL_REFRESH_INTERVAL_MS") >= 10 * 60 * 1000, "no más seguido que cada 10 min");
    assert.ok(constant("HISTORICAL_DETAIL_REFRESH_LIMIT") <= 50, "no más de 50 conversaciones por tanda (una llamada cada una)");
});

test("el refresco de fondo tiene un mínimo entre llamadas", () => {
    assert.ok(constant("POLL_INTERVAL_MS") >= 30_000);
    assert.ok(constant("REALTIME_REFRESH_DELAY_MS") >= 5_000, "un cambio en tiempo real no refresca al instante");
    assert.ok(constant("MIN_BACKGROUND_REFRESH_GAP_MS") >= 15_000);
    assert.doesNotMatch(source, /\}, 300\);/, "volvió el temporizador de 0,3 s");
});

test("una pestaña oculta no refresca, y el tiempo real solo escucha a su negocio", () => {
    assert.match(source, /const runBackgroundRefresh = [\s\S]*?if \(!isTabVisible\(\)\) \{\s*pendingWhileHidden = true;/);
    assert.match(source, /document\.addEventListener\('visibilitychange', onVisibilityChange\)/);
    assert.match(source, /filter: `organization_id=eq\.\$\{realtimeOrganizationId\}`/);
    // Los eventos seguidos se suman a un refresco ya programado: no lo posponen sin fin.
    assert.match(source, /if \(realtimeRefreshId !== null\) return;/);
});
