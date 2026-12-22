/**
 * Sedes y producto dentro de «Qué preguntar antes» (2026-12-20): paridad TS <-> Deno, la migración corrida de verdad
 * en PGlite, y «correo y ciudad solo cuando la salida va a la reunión».
 * Doc: docs/onboarding-cliente/PREGUNTAS_Y_DATOS_POR_RUTA.md. Datos inventados.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import createJiti from "jiti";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const jiti = createJiti(import.meta.url);
const frontLoc = jiti("../../src/domain/bre/qualifyingLocations.ts");
const backLoc = jiti("../../supabase/functions/_shared/qualifying-locations.ts");
const frontTree = jiti("../../src/domain/bre/qualifyingTree.ts");
const backTree = jiti("../../supabase/functions/_shared/qualifying-tree.ts");

const results = [];
const test = (name, fn) => results.push(Promise.resolve().then(fn).then(
    () => console.log(`ok - ${name}`),
    (error) => {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    },
));

const hours = (spec) => frontLoc.WEEKDAYS.map((day) => spec[day]
    ? { day, enabled: true, startTime: spec[day][0], endTime: spec[day][1] }
    : { day, enabled: false, startTime: "09:00", endTime: "18:00" });
const DAY = ["09:00", "19:00"];
const sede = (name, extra = {}) => ({
    name, address: `Calle Falsa 1, ${name}`, mapsUrl: null, references: null,
    weeklyHours: hours({ monday: DAY, tuesday: DAY, wednesday: DAY, thursday: ["09:00", "14:00"], friday: DAY, saturday: DAY }),
    ...extra,
});
const opt = (optionKey, label, extra = {}) => ({ optionKey, label, outcome: "end_branch", ...extra });
const q = (nodeKey, question, options, extra = {}) => ({
    nodeKey, question, isRoot: false, isRequired: true, answerKind: "single_choice", displayOrder: 0, options, ...extra,
});
const mk = (questions) => ({
    config: { enabled: true, maxQuestionsPerConversation: 5 },
    questions: questions.map((question, index) => ({ ...question, isRoot: index === 0, displayOrder: index })),
});

const trees = [
    mk([q("tipo", "¿Qué necesitas?", [opt("a", "Joyas", { outcome: "continue", nextQuestionKey: "sede" }), opt("b", "Precios", { outcome: "continue", nextQuestionKey: "fin" })]),
        q("sede", "¿Cuál sede?", [opt("c", "Centro", { outcome: "continue", nextQuestionKey: "fin", location: sede("Centro") }), opt("n", "Norte", { outcome: "continue", nextQuestionKey: "fin", location: sede("Norte") })]),
        q("fin", "¿Agendamos?", [opt("si", "Sí", { outcome: "qualify" }), opt("no", "No", { outcome: "handoff", relatedProductName: "Plan Básico" })])]),
    mk([q("solo", "¿Cuál sede?", [opt("c", "Centro", { outcome: "qualify", location: sede("Centro", { mapsUrl: "https://maps.example.com/c", references: "Frente al parque" }) }), opt("x", "Otra", { outcome: "handoff" })])]),
    mk([q("libre", "Cuéntanos", [], { answerKind: "free_text", completionOutcome: "qualify" })]),
    frontTree.emptyQualifyingTree(),
];

test("el espejo declara de dónde viene", () => {
    const mirror = readFileSync(path.join(root, "supabase/functions/_shared/qualifying-locations.ts"), "utf8");
    assert.match(mirror, /ESPEJO EXACTO de src\/domain\/bre\/qualifyingLocations\.ts/);
});

test("paridad: horarios, sede y normalización", () => {
    const samples = [hours({}), hours({ monday: DAY }), hours({ monday: DAY, tuesday: DAY, sunday: ["10:00", "13:30"] }), hours({ monday: ["10:00", "09:00"] })];
    for (const sample of samples) {
        assert.deepEqual(frontLoc.groupWeeklyHoursForCustomer(sample), backLoc.groupWeeklyHoursForCustomer(sample));
        assert.deepEqual(frontLoc.validateWeeklyHours(sample), backLoc.validateWeeklyHours(sample));
    }
    for (const location of [sede("A"), sede("B", { mapsUrl: "x" }), sede("", { address: "" })]) {
        assert.deepEqual(frontLoc.validateQualifyingLocation(location), backLoc.validateQualifyingLocation(location));
        if (frontLoc.isCompleteQualifyingLocation(location)) {
            assert.equal(frontLoc.formatLocationForCustomer(location), backLoc.formatLocationForCustomer(location));
        }
        assert.deepEqual(frontLoc.normalizeQualifyingLocation(location), backLoc.normalizeQualifyingLocation(location));
    }
    assert.deepEqual(frontLoc.normalizeQualifyingLocation(null), backLoc.normalizeQualifyingLocation(null));
});

test("paridad: qué respuestas llevan a la cita y validación al guardar", () => {
    for (const tree of trees) {
        assert.deepEqual(frontLoc.listQualifyExitAvailability(tree), backLoc.listQualifyExitAvailability(tree));
        assert.deepEqual(frontLoc.collectQualifyingLocations(tree), backLoc.collectQualifyingLocations(tree));
        for (const objective of ["appointments", "meetings", undefined]) {
            for (const context of [{}, { catalogProductNames: ["Plan Básico"] }, { catalogProductNames: ["Otro"] }, { requireQuestions: false }]) {
                const ctx = { objective, ...context };
                assert.deepEqual(frontTree.validateQualifyingTreeForSave(tree, ctx), backTree.validateQualifyingTreeForSave(tree, ctx));
            }
            assert.equal(frontTree.buildQualifyingTreeBlock(tree, objective), backTree.buildQualifyingTreeBlock(tree, objective));
        }
        for (const question of tree.questions) {
            for (const style of ["numbered", "bullets"]) {
                assert.equal(frontTree.renderQualifyingQuestionForCustomer(question, style), backTree.renderQualifyingQuestionForCustomer(question, style));
            }
        }
    }
    assert.equal(frontTree.QUALIFYING_REQUIRED_MESSAGE, backTree.QUALIFYING_REQUIRED_MESSAGE);
    assert.equal(frontTree.foldProductName("  Crédito ÁÉ "), backTree.foldProductName("  Crédito ÁÉ "));
});

// ---------------------------------------------------------------------------
// La migración, corrida de verdad
// ---------------------------------------------------------------------------
const migration = readFileSync(path.join(root, "supabase/migrations/20261220120000_qualifying_locations_and_products.sql"), "utf8");

const freshDb = async () => {
    const db = new PGlite();
    await db.exec(`
        create role service_role; create role anon; create role authenticated;
        create schema bre;
        create table bre.qualifying_questions (
            id serial primary key, node_key text not null,
            completion_outcome text, fallback_outcome text
        );
        create table bre.qualifying_options (
            id serial primary key, question_id int, label text not null, outcome text not null
        );
        insert into bre.qualifying_questions (node_key, completion_outcome, fallback_outcome) values ('p1', 'handoff', null), ('p2', null, 'handoff');
        insert into bre.qualifying_options (question_id, label, outcome) values (1, 'Antes', 'continue'), (1, 'Otra', 'handoff');
    `);
    await db.exec(migration);
    return db;
};

const fails = async (db, sql, code = "23514") => {
    try {
        await db.exec(sql);
    } catch (error) {
        assert.equal(error.code, code, `${error.message}`);
        return;
    }
    assert.fail(`debía fallar con ${code}: ${sql}`);
};

const goodHours = JSON.stringify(hours({ monday: DAY, tuesday: DAY }));

test("migración: se aplica sobre una base vacía y dos veces seguidas", async () => {
    const db = await freshDb();
    await db.exec(migration);
    const columns = await db.query("select column_name from information_schema.columns where table_schema = 'bre' and table_name = 'qualifying_options'");
    for (const name of ["is_location", "location_name", "location_address", "location_weekly_hours", "location_maps_url", "location_references", "related_product_name"]) {
        assert.ok(columns.rows.some((row) => row.column_name === name), name);
    }
    const old = await db.query("select is_location, related_product_name from bre.qualifying_options order by id");
    assert.deepEqual(old.rows, [{ is_location: false, related_product_name: null }, { is_location: false, related_product_name: null }], "las filas existentes no cambian");
});

test("migración: una sede completa entra; una incompleta o inválida no", async () => {
    const db = await freshDb();
    await db.exec(`insert into bre.qualifying_options (question_id, label, outcome, is_location, location_name, location_address, location_weekly_hours, location_maps_url, location_references)
        values (1, 'Centro', 'qualify', true, 'Centro', 'Calle 1', '${goodHours}'::jsonb, 'https://maps.example.com/x', 'Frente al parque')`);
    const insert = (columns, values) => `insert into bre.qualifying_options (question_id, label, outcome, is_location${columns}) values (1, 'X', 'qualify', ${values})`;
    await fails(db, insert("", "true"));
    await fails(db, insert(", location_name, location_address", `true, 'Centro', 'Calle 1'`));
    await fails(db, insert(", location_name, location_address, location_weekly_hours", `true, '  ', 'Calle 1', '${goodHours}'::jsonb`));
    await fails(db, insert(", location_name, location_address, location_weekly_hours", `true, 'Centro', '', '${goodHours}'::jsonb`));
    const closed = JSON.stringify(hours({}));
    await fails(db, insert(", location_name, location_address, location_weekly_hours", `true, 'Centro', 'Calle 1', '${closed}'::jsonb`));
    const backwards = JSON.stringify(hours({ monday: ["10:00", "09:00"] }));
    await fails(db, insert(", location_name, location_address, location_weekly_hours", `true, 'Centro', 'Calle 1', '${backwards}'::jsonb`));
    await fails(db, insert(", location_name, location_address, location_weekly_hours, location_maps_url", `true, 'Centro', 'Calle 1', '${goodHours}'::jsonb, 'maps.example.com'`));
    await fails(db, insert(", location_name, location_address, location_weekly_hours, location_references", `true, 'Centro', 'Calle 1', '${goodHours}'::jsonb, '${"x".repeat(501)}'`));
    // Datos de sede en una respuesta que no es sede.
    await fails(db, insert(", location_name", `false, 'Centro'`));
});

test("migración: el horario del SQL coincide con la validación de TS", async () => {
    const db = await freshDb();
    const cases = [hours({}), hours({ monday: DAY }), hours({ monday: ["10:00", "09:00"] }), hours({ monday: ["09:00", "09:00"] }), hours({ sunday: ["00:00", "23:59"] })];
    for (const sample of cases) {
        const { rows } = await db.query("select bre.qualifying_weekly_hours_valid($1::jsonb) as valid", [JSON.stringify(sample)]);
        assert.equal(rows[0].valid, frontLoc.validateWeeklyHours(sample).length === 0, JSON.stringify(sample));
    }
    const nulls = await db.query("select bre.qualifying_weekly_hours_valid(null) as a, bre.qualifying_weekly_hours_valid('{}'::jsonb) as b");
    assert.deepEqual(nulls.rows[0], { a: false, b: false });
});

test("migración: el producto solo viaja con una salida que pasa al equipo", async () => {
    const db = await freshDb();
    await db.exec(`insert into bre.qualifying_options (question_id, label, outcome, related_product_name) values (1, 'Asesor', 'handoff', 'Plan Básico')`);
    await fails(db, `insert into bre.qualifying_options (question_id, label, outcome, related_product_name) values (1, 'Cita', 'qualify', 'Plan Básico')`);
    await fails(db, `insert into bre.qualifying_options (question_id, label, outcome, related_product_name) values (1, 'Asesor', 'handoff', '  ')`);
    await db.exec(`update bre.qualifying_questions set completion_related_product_name = 'Plan Básico' where node_key = 'p1'`);
    await fails(db, `update bre.qualifying_questions set completion_related_product_name = 'Plan Básico' where node_key = 'p2'`);
    await db.exec(`update bre.qualifying_questions set fallback_related_product_name = 'Plan Básico' where node_key = 'p2'`);
    await fails(db, `update bre.qualifying_questions set fallback_related_product_name = 'Plan Básico' where node_key = 'p1'`);
});

test("migración: la función auxiliar no queda abierta a los roles de la app", async () => {
    const db = await freshDb();
    const { rows } = await db.query(`select
        has_function_privilege('anon', 'bre.qualifying_weekly_hours_valid(jsonb)', 'execute') as anon,
        has_function_privilege('authenticated', 'bre.qualifying_weekly_hours_valid(jsonb)', 'execute') as authenticated,
        has_function_privilege('service_role', 'bre.qualifying_weekly_hours_valid(jsonb)', 'execute') as service_role`);
    assert.deepEqual(rows[0], { anon: false, authenticated: false, service_role: true });
    assert.doesNotMatch(migration, /grant all|truncate/i);
});

// ---------------------------------------------------------------------------
// Reuniones: correo y ciudad solo cuando la salida va a la reunión
// ---------------------------------------------------------------------------
test("reuniones: guardar es válido y al equipo se piden solo los datos de esa salida", () => {
    const engine = jiti("../../supabase/functions/_shared/qualifying-runtime.ts");
    const tree = mk([q("tipo", "¿Qué necesitas?", [
        opt("reunion", "Quiero una reunión", { outcome: "qualify" }),
        opt("asesor", "Hablar con un asesor", { outcome: "handoff", collectDataBeforeHandoff: true, handoffFieldKeys: ["full_name"] }),
    ])]);
    assert.deepEqual(frontTree.validateQualifyingTreeForSave(tree, { objective: "meetings" }), []);
    const started = engine.advanceQualifyingTurn(tree, null, { text: "", intent: "advance" });
    const toTeam = engine.advanceQualifyingTurn(tree, started.state, { text: "Hablar con un asesor", intent: "answer" });
    assert.deepEqual(toTeam.state.handoffFieldKeys, ["full_name"], "al equipo: sin correo ni ciudad");
    const toMeeting = engine.advanceQualifyingTurn(tree, started.state, { text: "Quiero una reunión", intent: "answer" });
    assert.ok(!toMeeting.state.handoffFieldKeys, "a la reunión: aplican los datos de la agenda, con correo y ciudad");
});

await Promise.all(results);
