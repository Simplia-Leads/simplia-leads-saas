/**
 * Estrategia → KPIs sin selector (decisión del dueño P-4,
 * docs/operacion/BANDEJAS_Y_APROBACIONES.md §9): «Citas agendadas» y «Cierre /
 * Ventas» cuentan la etapa vigente del lead. Ya no hay un selector «Hitos
 * acumulados / Etapa actual» que cambie el modo de las cuatro tarjetas a la vez.
 *
 * «Leads calificados» muestra los SQL que se COBRAN (SQL v3, SL-LEGAL-002,
 * docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md), leídos de
 * `billing_qualified_leads`. El hito acumulado del embudo (interesado alguna
 * vez) sigue calculándose —lo usan el embudo y la reportería— y queda como
 * respaldo de la tarjeta cuando el cobro no se puede leer.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { buildDashboardStageCounts } = jiti("../../src/application/dashboard/index.ts");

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

const sqlTags = ["interesado"];
const appointmentTags = ["cita_agendada"];
const saleTags = ["venta_exitosa"];
const unqualifiedTags = ["desinteresado"];
const start = new Date("2026-08-01T00:00:00Z");
const end = new Date("2026-08-31T23:59:59Z");

test("mezcla fija: calificados acumulado, citas y ventas por etapa vigente", () => {
    // El lead llegó a interesado y a cita_agendada dentro del período, pero ya
    // cerró como venta: su etapa vigente es "sale", no "appointment".
    const conversation = { id: 1, resolvedStage: "sale", labels: ["venta_exitosa"] };
    const labelEvents = [
        { chatwoot_conversation_id: 1, added_labels: ["interesado"], occurred_at: "2026-08-10T10:00:00Z" },
        { chatwoot_conversation_id: 1, added_labels: ["cita_agendada"], occurred_at: "2026-08-11T10:00:00Z" },
        { chatwoot_conversation_id: 1, added_labels: ["venta_exitosa"], occurred_at: "2026-08-12T10:00:00Z" },
    ];
    const base = {
        periodConversations: [conversation],
        allConversations: [conversation],
        labelEvents,
        start,
        end,
        sqlTags,
        appointmentTags,
        saleTags,
        unqualifiedTags,
    };

    const cumulative = buildDashboardStageCounts({ ...base, mode: "cumulative" });
    const currentStage = buildDashboardStageCounts({ ...base, mode: "current_stage" });

    // Leads calificados = acumulado: el lead pasó por interesado alguna vez.
    assert.equal(cumulative.interestedLeads, 1);
    // Citas agendadas = etapa vigente: ya no está "en cita", está en "venta".
    assert.equal(currentStage.scheduledAppointments, 0);
    // Cierre / Ventas = etapa vigente: sí cuenta, está vendido ahora mismo.
    assert.equal(currentStage.closedSales, 1);
});

test("ExecutiveOverview ya no tiene el selector global de modo de métricas", () => {
    const source = readFileSync(
        new URL("../../src/features/dashboard/components/ExecutiveOverview.tsx", import.meta.url),
        "utf8",
    );

    assert.ok(!source.includes("Hitos acumulados"), "no debe quedar el botón «Hitos acumulados»");
    assert.ok(!source.includes('aria-label="Modo de métricas"'), "no debe quedar el selector de modo de métricas");
    assert.ok(!source.includes("aria-pressed"), "no debe quedar ningún botón de modo con aria-pressed");
    assert.ok(!source.includes("setMetricMode"), "no debe quedar estado de modo de métricas");
    assert.ok(!source.includes("DashboardMetricMode"), "no debe importarse el tipo de modo global");
});

// SQL v3 (SL-LEGAL-002, decisión del dueño): «Leads calificados» debe mostrar los MISMOS SQL que se cobran, no los
// leads que pasaron por «interesado». Si vuelve a leer el hito del embudo, la tarjeta y la factura dirían números
// distintos y el negocio no podría cuadrar lo que paga (docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
test("«Leads calificados» lee los SQL que se cobran, con el acumulado solo como respaldo", () => {
    const source = readFileSync(
        new URL("../../src/features/dashboard/components/ExecutiveOverview.tsx", import.meta.url),
        "utf8",
    );
    assert.match(source, /useBilledQualifiedSqlCount/);
    assert.match(source, /value=\{\(billedSqls\.count \?\? kpis\.interestedLeads\)\.toLocaleString\(\)\}/,
        "null significa «no se pudo leer»: cae al acumulado, nunca pinta un 0 falso");
    assert.match(source, /SQL calificados que se cobran en el periodo/);

    const hook = readFileSync(
        new URL("../../src/features/dashboard/hooks/useBilledQualifiedSqlCount.ts", import.meta.url),
        "utf8",
    );
    assert.match(hook, /qualifiedSqlCountClient/);
    const client = readFileSync(
        new URL("../../src/infrastructure/supabase/QualifiedSqlCountClient.ts", import.meta.url),
        "utf8",
    );
    // La misma tabla y el mismo rango que cuenta close_due_billing_periods().
    assert.match(client, /from\("billing_qualified_leads"\)/);
    assert.match(client, /gte\("first_qualified_at", from\)/);
    assert.match(client, /lt\("first_qualified_at", to\)/);
});
await import("./adminViewBanner.test.mjs");
await import("./qualifyingMapVisible.test.mjs");
