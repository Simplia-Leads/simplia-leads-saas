/**
 * Salud por canal. Lo que se protege: el orden de precedencia de las señales
 * y, sobre todo, que un dato viejo del proveedor NO se convierta en una
 * afirmación actual (misma regla de 15 minutos del monitoreo de proveedores).
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    resolveChannelHealth,
    worstProviderStatus,
    CHANNEL_HEALTH_LABELS,
    CHANNEL_PROVIDER_STALE_AFTER_MS,
    CHANNEL_INACTIVITY_AFTER_MS,
} = jiti("../../src/domain/channels/channelHealth.ts");
const { isProviderStatusStale } = jiti("../../src/features/provider-status/model/types.ts");

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const NOW = Date.parse("2026-08-12T12:00:00.000Z");
const agoMs = (ms) => new Date(NOW - ms).toISOString();
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const signals = (overrides = {}) => ({
    inboxCount: 1,
    reauthorizationRequired: false,
    providerStatus: "operational",
    providerLastSuccessAt: agoMs(2 * MINUTE),
    lastInboundAt: agoMs(1 * DAY),
    ...overrides,
});

test("la ventana de frescura coincide con la del monitoreo de proveedores", () => {
    // Si alguien cambia STALE_AFTER_MS en provider-status, este test avisa:
    // el badge del canal y el del panel de proveedores no pueden discrepar.
    assert.equal(isProviderStatusStale(agoMs(CHANNEL_PROVIDER_STALE_AFTER_MS - MINUTE), NOW), false);
    assert.equal(isProviderStatusStale(agoMs(CHANNEL_PROVIDER_STALE_AFTER_MS + MINUTE), NOW), true);
});

test("sin inbox el canal está sin conectar", () => {
    const health = resolveChannelHealth(signals({ inboxCount: 0 }), NOW);
    assert.equal(health.status, "no_conectado");
});

test("la reconexión gana a cualquier otra señal", () => {
    const health = resolveChannelHealth(
        signals({ reauthorizationRequired: true, providerStatus: "downtime", lastInboundAt: agoMs(MINUTE) }),
        NOW,
    );
    assert.equal(health.status, "requiere_reconexion");
});

for (const providerStatus of ["downtime", "degraded", "maintenance"]) {
    test(`el proveedor en '${providerStatus}' (con dato fresco) marca incidencia`, () => {
        const health = resolveChannelHealth(signals({ providerStatus }), NOW);
        assert.equal(health.status, "incidencia_proveedor");
        assert.ok(health.reason.length > 0);
    });
}

test("una caída del proveedor con dato VIEJO no se reporta como incidencia", () => {
    // El caso que motivó la regla: no convertir un dato de hace horas en una
    // afirmación sobre ahora mismo.
    const health = resolveChannelHealth(
        signals({
            providerStatus: "downtime",
            providerLastSuccessAt: agoMs(CHANNEL_PROVIDER_STALE_AFTER_MS + MINUTE),
            lastInboundAt: agoMs(1 * DAY),
        }),
        NOW,
    );
    assert.notEqual(health.status, "incidencia_proveedor");
    assert.equal(health.status, "operativo");
});

test("la evidencia propia manda sobre un proveedor sin dato fresco", () => {
    const health = resolveChannelHealth(
        signals({ providerStatus: null, providerLastSuccessAt: null, lastInboundAt: agoMs(2 * MINUTE) }),
        NOW,
    );
    assert.equal(health.status, "operativo");
});

test("sin actividad reciente y sin dato del proveedor: sin verificar", () => {
    const health = resolveChannelHealth(
        signals({
            providerStatus: null,
            providerLastSuccessAt: null,
            lastInboundAt: agoMs(CHANNEL_INACTIVITY_AFTER_MS + DAY),
        }),
        NOW,
    );
    assert.equal(health.status, "sin_verificar");
});

test("conectado, proveedor OK y sin mensajes en 7 días: sin actividad", () => {
    const health = resolveChannelHealth(
        signals({ lastInboundAt: agoMs(CHANNEL_INACTIVITY_AFTER_MS + DAY) }),
        NOW,
    );
    assert.equal(health.status, "sin_actividad");
});

test("un canal recién conectado que nunca recibió nada se explica como tal", () => {
    const health = resolveChannelHealth(signals({ lastInboundAt: null }), NOW);
    assert.equal(health.status, "sin_actividad");
    assert.match(health.reason, /todavía no ha recibido/i);
});

test("una fecha corrupta se trata como ausencia de dato, no como error", () => {
    const health = resolveChannelHealth(
        signals({ lastInboundAt: "no-es-una-fecha", providerLastSuccessAt: "tampoco" }),
        NOW,
    );
    assert.equal(health.status, "sin_verificar");
});

test("worstProviderStatus devuelve el peor y null cuando no hay componentes", () => {
    assert.equal(worstProviderStatus(["operational", "degraded"]), "degraded");
    assert.equal(worstProviderStatus(["degraded", "downtime"]), "downtime");
    assert.equal(worstProviderStatus(["operational", "maintenance"]), "maintenance");
    assert.equal(worstProviderStatus(["operational"]), "operational");
    // Sin componentes no es "está bien": es "no tengo dato".
    assert.equal(worstProviderStatus([]), null);
});

test("todos los estados tienen etiqueta en español", () => {
    const statuses = [
        "no_conectado",
        "requiere_reconexion",
        "incidencia_proveedor",
        "sin_actividad",
        "operativo",
        "sin_verificar",
    ];
    for (const status of statuses) {
        assert.equal(typeof CHANNEL_HEALTH_LABELS[status], "string");
        assert.ok(CHANNEL_HEALTH_LABELS[status].length > 0);
    }
});
