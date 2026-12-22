/**
 * SQL calificado v2 (migración 20261208110000, docs/ajustes/DEFINICION_OPERATIVA_SQL_v3.0.md).
 *
 * Lo que se protege:
 *   1. Un SQL es cada cita del asistente posterior al corte (billing_settings.sql_rule), una fila por cita.
 *   2. Reagendar no cobra otra vez, y la conversación ya cobrada como «interesado» en el período no cobra dos veces.
 *   3. Cada cita se decide una sola vez (billing_appointment_decisions): lo que no cobró no cobra al cambiar de período.
 *   4. Los `on conflict` apuntan a índices únicos PARCIALES con su predicado: sin él, Postgres responde 42P10 y la
 *      medición entera falla (la trampa de `onConflict` de CLAUDE.md).
 *   5. «Marcar SQL» no vuelve: nadie llama a record_qualification_billing_event ni a record_human_qualification.
 *   6. La evidencia solo la leen el propietario, los administradores del negocio y Simplia.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const migrationsDir = path.join(root, "supabase", "migrations");

const {
    parseSqlEvidenceRow, sqlEvidenceDecisionLabel, sqlEvidenceExplanation, summarizeSqlEvidence, describeLabelSet,
} = jiti("../../src/domain/billing/sqlEvidence.ts");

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

const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");
const migrationFiles = fs.readdirSync(migrationsDir).sort();
const latestBody = (signature) => {
    const latest = migrationFiles.filter((file) =>
        fs.readFileSync(path.join(migrationsDir, file), "utf8").includes(signature)).pop();
    assert.ok(latest, `ninguna migración define ${signature}`);
    const sql = stripComments(fs.readFileSync(path.join(migrationsDir, latest), "utf8"));
    const start = sql.indexOf(signature);
    return { file: latest, body: sql.slice(start, sql.indexOf("$$;", start)) };
};

test("la medición vigente cobra cada cita del asistente desde el corte", () => {
    const { file, body } = latestBody("create or replace function public.run_qualified_leads_metering()");
    assert.ok(file >= "20261208110000", `la medición vigente es ${file}`);
    assert.match(body, /from public\.billing_settings\s+where key = 'sql_rule'/);
    assert.match(body, /from public\.scheduled_appointments a/);
    assert.match(body, /a\.created_at >= v_effective/);
    assert.match(body, /'bot_booking', r\.id, v_evidence/);
    // SQL v3 (2026-12-21): la cita solo cobra hasta que ESE negocio aceptó SL-LEGAL-002. Sin este tope, la cita y la
    // salida de las preguntas cobrarían las dos y el mismo caso se cobraría dos veces.
    assert.match(body, /a\.created_at < coalesce\(public\.qualified_sql_terms_accepted_at\(a\.organization_id\), 'infinity'::timestamptz\)/);
    // La regla anterior solo termina de medir lo que pasó antes del corte.
    assert.match(body, /where e\.occurred_at < v_effective/);
    assert.doesNotMatch(body, /qualification_billing_events|qualification_billing_cutovers/);
});

test("reagendar no cobra otra vez y nada se cobra dos veces en el período", () => {
    const { body } = latestBody("create or replace function public.run_qualified_leads_metering()");
    assert.match(body, /\(prior\.created_at, prior\.id\) < \(r\.created_at, r\.id\)/, "solo cuenta una reserva ANTERIOR");
    assert.match(body, /\(prior\.appointment_date \+ prior\.appointment_time\)\s+at time zone[\s\S]*?> r\.created_at/,
        "la fecha de la reserva anterior todavía no había llegado");
    assert.match(body, /'rescheduled', v_prior_id/);
    assert.match(body, /b\.first_qualified_at >= v_period_start/);
    assert.match(body, /d\.decision = 'already_counted'/, "el crédito de «interesado» se usa una sola vez");
    assert.match(body, /not exists \(\s*select 1 from public\.billing_appointment_decisions d where d\.appointment_id = a\.id\s*\)/,
        "cada cita se decide una sola vez");
});

test("cada on conflict apunta al índice parcial con su predicado (evita 42P10)", () => {
    const { body } = latestBody("create or replace function public.run_qualified_leads_metering()");
    assert.match(body, /on conflict \(organization_id, chatwoot_conversation_id\) where rule_source = 'legacy_label' do nothing/);
    assert.match(body, /on conflict \(appointment_id\) where appointment_id is not null do nothing/);
    const migration = fs.readFileSync(path.join(migrationsDir, "20261208110000_sql_billing_v2_bot_bookings.sql"), "utf8");
    assert.match(migration, /billing_qualified_leads_legacy_conversation_key\s+on public\.billing_qualified_leads \(organization_id, chatwoot_conversation_id\)\s+where rule_source = 'legacy_label'/);
    assert.match(migration, /billing_qualified_leads_appointment_key\s+on public\.billing_qualified_leads \(appointment_id\)\s+where appointment_id is not null/);
    assert.match(migration, /drop constraint if exists billing_qualified_leads_organization_id_chatwoot_conversati_key/,
        "con la llave vieja, la segunda cita de una conversación chocaría");
});

test("«Marcar SQL» no vuelve", () => {
    for (const fn of ["record_qualification_billing_event", "record_human_qualification"]) {
        const redefined = migrationFiles.filter((file) => file > "20261208110000"
            && fs.readFileSync(path.join(migrationsDir, file), "utf8").includes(`function public.${fn}(`));
        assert.deepEqual(redefined, [], `${fn} reapareció en ${redefined.join(", ")}`);
    }
    const functionsDir = path.join(root, "supabase", "functions");
    const offenders = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith(".ts") && entry.name !== "database.types.ts") {
                const source = fs.readFileSync(full, "utf8");
                if (/record_qualification_billing_event|record_human_qualification|qualification_billing_cutovers/.test(source)) {
                    offenders.push(path.relative(root, full));
                }
            }
        }
    };
    walk(functionsDir);
    assert.deepEqual(offenders, []);
    const confirm = latestBody("create or replace function public.confirm_qualification_booking(").body;
    assert.doesNotMatch(confirm, /record_qualification_billing_event/);
});

test("la evidencia solo la leen propietario, administradores y Simplia", () => {
    const { body } = latestBody("create or replace function public.qualified_leads_evidence(");
    assert.match(body, /array\['company_owner', 'company_admin'\]::public\.app_role\[\]/);
    assert.match(body, /check_is_platform_admin\(\)/);
    assert.doesNotMatch(body, /'operator'|'marketing'|'viewer'/);
    const client = fs.readFileSync(path.join(root, "src", "infrastructure", "supabase", "QualifiedLeadsEvidenceClient.ts"), "utf8");
    assert.match(client, /supabase\.rpc\("qualified_leads_evidence"/);
});

test("el dominio explica cada decisión y resume lo que cuenta", () => {
    const base = {
        billed: true, rule_source: "bot_booking", decision: "billed", qualified_at: "2026-12-09T15:00:00Z",
        conversation_id: 42, appointment_id: "a1", appointment_status: "cancelled",
        label_timeline: [{ at: "2026-12-09T14:59:00Z", before: ["interesado"], after: ["cita_agendada"], source: "webhook" }],
    };
    const billed = parseSqlEvidenceRow(base);
    assert.equal(billed.conversationId, 42);
    assert.equal(sqlEvidenceDecisionLabel("billed"), "Cuenta (cita del asistente)");
    assert.match(sqlEvidenceExplanation(billed), /cuenta igual/, "cancelar después no devuelve el SQL");
    assert.equal(billed.labelTimeline.length, 1);
    assert.equal(describeLabelSet(billed.labelTimeline[0].after), "cita agendada");
    assert.equal(describeLabelSet([]), "sin etiqueta");
    const rescheduled = parseSqlEvidenceRow({ ...base, billed: false, rule_source: null, decision: "rescheduled" });
    assert.match(sqlEvidenceExplanation(rescheduled), /no cobra otra vez/);
    const counted = parseSqlEvidenceRow({ ...base, billed: false, rule_source: null, decision: "already_counted" });
    assert.match(sqlEvidenceExplanation(counted), /No se cobra dos veces/);
    const legacy = parseSqlEvidenceRow({ ...base, rule_source: "legacy_label", decision: "legacy", appointment_id: null });
    assert.match(sqlEvidenceExplanation(legacy), /regla anterior/);
    assert.equal(parseSqlEvidenceRow({ ...base, decision: "otra" }), null, "una decisión desconocida no se pinta");
    assert.deepEqual(summarizeSqlEvidence([billed, rescheduled, counted, legacy]),
        { counted: 2, qualified: 0, bookings: 1, legacy: 1, notCounted: 2 });
});
