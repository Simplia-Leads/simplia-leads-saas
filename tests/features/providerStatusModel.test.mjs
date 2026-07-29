import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    classifyIncidentNotification,
    hasExpectedServiceRoleClaims,
    nextMonitorFailureState,
    normalizeProviderStatus,
    parseBetterStackStatus,
    providerUpdateFingerprintInput,
    shouldNotifyIncidentUpdate,
} = jiti("../../supabase/functions/provider-status-api/providerStatusModel.ts");
const {
    effectiveProviderStatus,
    isProviderStatusStale,
    PROVIDER_STATUS_LABELS,
    sortProviderIncidents,
} = jiti("../../src/features/provider-status/model/types.ts");

const fixture = JSON.parse(readFileSync(
    new URL("../fixtures/chatwoot-status-degraded-2026-07-29.json", import.meta.url),
    "utf8",
));
const migration = readFileSync(
    new URL("../../supabase/migrations/20260729120000_provider_status_monitoring.sql", import.meta.url),
    "utf8",
);
const cronMigration = readFileSync(
    new URL("../../supabase/migrations/20260729121000_provider_status_cron.sql", import.meta.url),
    "utf8",
);
const edgeFunction = readFileSync(
    new URL("../../supabase/functions/provider-status-api/index.ts", import.meta.url),
    "utf8",
);

test("parsea el estado degradado actual, sus componentes, incidente y línea de tiempo", () => {
    const parsed = parseBetterStackStatus(fixture, "https://status.chatwoot.com");
    assert.equal(parsed.aggregateStatus, "degraded");
    assert.equal(parsed.components.length, 4);
    assert.equal(parsed.components[0].publicName, "Application (Dashboard & API)");
    assert.equal(parsed.components.find((item) => item.publicName === "WhatsApp").status, "degraded");
    assert.equal(parsed.incidents[0].externalId, "976975");
    assert.deepEqual(parsed.incidents[0].affectedComponents, ["WhatsApp", "Facebook Messenger", "Instagram"]);
    assert.equal(parsed.incidents[0].updates.length, 1);
    assert.match(parsed.incidents[0].sourceUrl, /\/incident\/976975$/);
});

test("el estado actual viene de status, no del 100% histórico", () => {
    const parsed = parseBetterStackStatus(fixture, "https://status.chatwoot.com");
    const whatsapp = parsed.components.find((item) => item.publicName === "WhatsApp");
    assert.equal(whatsapp.availability, 100);
    assert.equal(whatsapp.status, "degraded");
});

test("bootstrap no envía históricos y resume únicamente incidentes activos", () => {
    assert.equal(classifyIncidentNotification({
        isBootstrap: true,
        previousStatus: null,
        currentStatus: "degraded",
    }), "bootstrap_active");
    assert.equal(classifyIncidentNotification({
        isBootstrap: true,
        previousStatus: null,
        currentStatus: "resolved",
    }), null);
    assert.equal(shouldNotifyIncidentUpdate({
        isBootstrap: true,
        incidentIsNew: true,
        incidentJustResolved: false,
        updateVersionExists: false,
    }), false);
});

test("clasifica incidente nuevo, actualización, resolución y repetición idempotente", () => {
    assert.equal(classifyIncidentNotification({
        isBootstrap: false,
        previousStatus: null,
        currentStatus: "degraded",
    }), "incident_new");
    assert.equal(classifyIncidentNotification({
        isBootstrap: false,
        previousStatus: "degraded",
        currentStatus: "resolved",
    }), "incident_resolved");
    assert.equal(shouldNotifyIncidentUpdate({
        isBootstrap: false,
        incidentIsNew: false,
        incidentJustResolved: false,
        updateVersionExists: true,
    }), false);
    assert.equal(shouldNotifyIncidentUpdate({
        isBootstrap: false,
        incidentIsNew: false,
        incidentJustResolved: false,
        updateVersionExists: false,
    }), true);
});

test("un cambio de contenido con el mismo id produce otra huella", () => {
    const update = parseBetterStackStatus(fixture, "https://status.chatwoot.com").incidents[0].updates[0];
    const original = providerUpdateFingerprintInput("976975", update);
    const changed = providerUpdateFingerprintInput("976975", { ...update, message: `${update.message} Updated.` });
    assert.notEqual(original, changed);
});

test("mantenimiento y valores desconocidos se normalizan de forma segura", () => {
    assert.equal(normalizeProviderStatus("maintenance"), "maintenance");
    assert.equal(normalizeProviderStatus("not_monitored"), "unknown");
    assert.equal(normalizeProviderStatus("invented"), "unknown");
});

test("Better Stack marca resueltos con aggregate_state aunque ends_at sea null", () => {
    const resolvedFixture = structuredClone(fixture);
    const report = resolvedFixture.included.find((item) => item.type === "status_report");
    report.attributes.aggregate_state = "resolved";
    report.attributes.ends_at = null;
    assert.equal(parseBetterStackStatus(resolvedFixture, "https://status.chatwoot.com").incidents[0].status, "resolved");
});

test("normaliza availability tanto si Better Stack entrega ratio como porcentaje", () => {
    const ratioFixture = structuredClone(fixture);
    const resource = ratioFixture.included.find((item) => item.type === "status_page_resource");
    resource.attributes.availability = 0.999968;
    const parsed = parseBetterStackStatus(ratioFixture, "https://status.chatwoot.com");
    assert.equal(parsed.components[0].availability, 99.9968);
});

test("la tercera falla alerta una sola vez y la frescura caduca a los 15 minutos", () => {
    assert.deepEqual(nextMonitorFailureState(1, false), { consecutiveFailures: 2, shouldAlert: false });
    assert.deepEqual(nextMonitorFailureState(2, false), { consecutiveFailures: 3, shouldAlert: true });
    assert.deepEqual(nextMonitorFailureState(3, true), { consecutiveFailures: 4, shouldAlert: false });
    const now = Date.parse("2026-07-29T12:20:01.000Z");
    assert.equal(isProviderStatusStale("2026-07-29T12:05:00.000Z", now), true);
    assert.equal(effectiveProviderStatus({ aggregateStatus: "downtime", lastSuccessAt: "2026-07-29T12:05:00.000Z" }, now), "unknown");
});

test("ordena por severidad y todas las etiquetas están en español", () => {
    const incident = (status, startsAt) => ({
        id: status,
        externalId: status,
        title: status,
        status,
        startsAt,
        endsAt: null,
        sourceUrl: "",
        affectedComponents: [],
        acknowledgedAt: null,
        acknowledgedBy: null,
        assignedTo: null,
        internalNote: null,
        updates: [],
    });
    assert.deepEqual(
        sortProviderIncidents([
            incident("resolved", "2026-07-29T12:00:00Z"),
            incident("degraded", "2026-07-29T12:00:00Z"),
            incident("downtime", "2026-07-29T11:00:00Z"),
        ]).map((item) => item.status),
        ["downtime", "degraded", "resolved"],
    );
    for (const status of ["operational", "degraded", "downtime", "maintenance", "resolved", "unknown"]) {
        assert.equal(typeof PROVIDER_STATUS_LABELS[status], "string");
        assert.ok(PROVIDER_STATUS_LABELS[status].length > 0);
    }
});

test("RLS cierra datos internos y el cron exige el bearer de servicio exacto", () => {
    for (const table of [
        "provider_status_sources",
        "provider_status_components",
        "provider_status_incidents",
        "provider_status_updates",
        "provider_status_sync_runs",
        "provider_status_notification_deliveries",
        "customer_service_notices",
    ]) {
        assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`, "i"));
        assert.match(migration, new RegExp(`revoke all on table public\\.${table} from anon, authenticated`, "i"));
    }
    assert.match(edgeFunction, /hasExpectedServiceRoleClaims/);
    assert.match(edgeFunction, /paragraphsHtml:/);
    assert.match(cronMigration, /provider_status_cron_jwt/);
    assert.match(edgeFunction, /allowedSelected\.has/);
});

test("el cron acepta solo claims service_role del proyecto esperado", () => {
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const header = encode({ alg: "HS256", typ: "JWT" });
    const signature = "gateway-validates-signature";
    const expectedIssuer = "https://imfgvtcqisknzuyzhsur.supabase.co/auth/v1";
    const expectedProjectRef = "imfgvtcqisknzuyzhsur";
    const serviceJwt = `${header}.${encode({ role: "service_role", iss: expectedIssuer })}.${signature}`;
    const legacyServiceJwt = `${header}.${encode({
        role: "service_role",
        iss: "supabase",
        ref: expectedProjectRef,
    })}.${signature}`;
    const userJwt = `${header}.${encode({ role: "authenticated", iss: expectedIssuer })}.${signature}`;
    const foreignJwt = `${header}.${encode({ role: "service_role", iss: "https://otro.supabase.co/auth/v1" })}.${signature}`;
    const foreignLegacyJwt = `${header}.${encode({
        role: "service_role",
        iss: "supabase",
        ref: "otro",
    })}.${signature}`;

    assert.equal(hasExpectedServiceRoleClaims(serviceJwt, expectedIssuer, expectedProjectRef), true);
    assert.equal(hasExpectedServiceRoleClaims(legacyServiceJwt, expectedIssuer, expectedProjectRef), true);
    assert.equal(hasExpectedServiceRoleClaims(userJwt, expectedIssuer, expectedProjectRef), false);
    assert.equal(hasExpectedServiceRoleClaims(foreignJwt, expectedIssuer, expectedProjectRef), false);
    assert.equal(hasExpectedServiceRoleClaims(foreignLegacyJwt, expectedIssuer, expectedProjectRef), false);
    assert.equal(hasExpectedServiceRoleClaims("not-a-jwt", expectedIssuer, expectedProjectRef), false);
});
