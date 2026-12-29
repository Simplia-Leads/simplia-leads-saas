// Sedes en la conversación (2026-12-21): cómo se muestran, qué se contesta sin modelo cuando el cliente pregunta por
// ellas, cuándo una hora queda fuera del horario de la sede y cuándo su última cita ya pasó.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const branches = jiti("../../supabase/functions/_shared/branch-questions.ts");
const agenda = jiti("../../supabase/functions/_shared/agenda-slots.ts");
const cases = jiti("../../supabase/functions/_shared/qualification-case.ts");
const engine = jiti("../../supabase/functions/_shared/qualifying-runtime.ts");
const { formatLocationForCustomer } = jiti("../../supabase/functions/_shared/qualifying-locations.ts");
const { renderQualifyingQuestionForCustomer } = jiti("../../supabase/functions/_shared/qualifying-tree.ts");

const fixture = JSON.parse(await readFile(new URL("../conversation/fixtures/synthetic/city-branches.json", import.meta.url), "utf8"));
const tree = fixture.tree;
const questionOf = (key) => tree.questions.find((item) => item.nodeKey === key);
const norte = questionOf("sede_quito").options[0].location;
const start = () => engine.advanceQualifyingTurn(tree, null, { text: "hola", intent: "advance" }).state;
const ask = (message, state = start(), awaiting = "question") => branches.planBranchQuestion({ tree, state, message, awaiting });

test("la pregunta que recibe el cliente es la misma forma que la vista previa", () => {
    const shown = branches.presentQuestion(questionOf("sede_quito"));
    assert.ok(renderQualifyingQuestionForCustomer(questionOf("sede_quito")).includes(formatLocationForCustomer(norte)));
    assert.ok(shown.options[0].endsWith(formatLocationForCustomer(norte)));
    assert.deepEqual(branches.presentQuestion(questionOf("ciudad")).options, questionOf("ciudad").options.map((option) => option.label), "sin sede, el texto de siempre");
});

test("«¿dónde tienen agencias?» lista las ciudades con sus sedes y deja la pregunta de la ciudad", () => {
    for (const message of ["¿dónde tienen agencias?", "donde estan ubicados", "¿Cuáles son sus sedes?", "¿en qué ciudades atienden?".replace("atienden", "tienen agencias")]) {
        const plan = ask(message);
        assert.ok(plan, message);
        assert.match(plan.text, /Quito: .*Condado Shopping/);
        assert.match(plan.text, /Cuenca: /);
        assert.equal(plan.question.nodeKey, "ciudad");
    }
});

test("«¿tienen agencia en Quito?» muestra las sedes de Quito y espera cuál elige", () => {
    const plan = ask("¿tienen agencia en Quito?");
    assert.match(plan.text, /^En Quito contamos con estas sedes\.$/);
    assert.equal(plan.question.nodeKey, "sede_quito");
    assert.equal(plan.state.nodeKey, "sede_quito");
    assert.equal(plan.state.status, "active");
    assert.equal(plan.state.exit, undefined, "preguntar no es elegir: no hay salida");
});

test("el horario de una sede nombrada, y un «sí» después la elige", () => {
    const plan = ask("¿qué horario tiene el Condado Shopping?");
    assert.match(plan.text, /^Horario de atención de .*Condado Shopping:\nLunes/);
    assert.match(plan.text, /¿Desea agendar su cita en esta sede\?$/);
    const yes = branches.planBranchOffer(tree, plan.state, "sí, por favor");
    assert.equal(yes.kind, "accept");
    assert.equal(yes.decision.action, "qualified");
    assert.equal(yes.decision.state.location.name, norte.name);
    assert.equal(yes.decision.state.exit.kind, "option");
    assert.equal(yes.decision.state.locationOffer, undefined);
    const no = branches.planBranchOffer(tree, plan.state, "no");
    assert.equal(no.kind, "decline");
    assert.equal(no.question.nodeKey, "ciudad", "un «no» rechaza esa sede, no la cita");
    assert.equal(branches.planBranchOffer(tree, plan.state, "¿y cuánto cuesta un anillo?"), null, "otra cosa se lee como siempre");
    assert.equal(branches.planBranchOffer(tree, start(), "sí"), null, "sin oferta pendiente no hay nada que aceptar");
});

test("lo que las sedes no contestan sigue su camino normal", () => {
    for (const message of ["¿tienen agencia en Otavalo?", "¿tienen joyas de oro?", "¿qué horarios tienen disponibles?", "¿cuánto cuesta un anillo?",
        "quiero una cita en el Condado Shopping", "Quito", "hola", "¿hacen envíos a Quito?", "¿la garantía dónde se reclama?"]) {
        assert.equal(ask(message), null, message);
    }
});

test("mientras da sus datos o elige la hora solo se informa: el recorrido no se mueve", () => {
    const done = engine.advanceQualifyingTurn(tree, null, { text: "quiero una cita en el Condado Shopping", intent: "advance" }).state;
    assert.equal(done.status, "qualified");
    for (const awaiting of ["field", "booking"]) {
        const plan = ask("¿dónde queda?", done, awaiting);
        assert.ok(plan.text.includes(formatLocationForCustomer(norte)));
        assert.equal(plan.state, null);
        assert.equal(plan.question, null);
    }
});

test("los árboles reales, que no tienen sedes, nunca pasan por aquí y muestran el texto de siempre", async () => {
    for (const name of ["prodeseg", "prodeseg-test", "test-100", "test-3-leads-saas", "testpayhone", "metrovalores-casa-de-valores"]) {
        const real = JSON.parse(await readFile(new URL(`../conversation/fixtures/real/${name}.json`, import.meta.url), "utf8")).tree;
        for (const message of ["¿dónde están?", "¿tienen agencia en Quito?", "¿qué horario tienen?"]) {
            assert.equal(branches.planBranchQuestion({ tree: real, state: null, message, awaiting: "question" }), null);
        }
        for (const question of real.questions) {
            assert.deepEqual(branches.presentQuestion(question), { nodeKey: question.nodeKey, text: question.question,
                options: question.options.map((option) => option.label), answerKind: question.answerKind });
        }
    }
});

// ---------------------------------------------------------------------------------------------------------------------
const now = new Date("2027-01-04T15:00:00Z"); // lunes 4 de enero, 10:00 en Guayaquil
const freeDays = [{ date: "2027-01-05", label: "martes 5 de enero", slots: ["10:00", "10:30", "18:00", "18:30"] }, { date: "2027-01-09", label: "sábado 9 de enero", slots: ["10:00"] }];
const outside = (message, extra = {}) => agenda.outsideBranchHoursReply({ branchName: norte.name, weeklyHours: norte.weeklyHours, durationMinutes: 30,
    timezone: "America/Guayaquil", now, message, freeDays, ...extra });

test("una hora fuera del horario de la sede se responde con su horario de ese día y horas libres", () => {
    assert.match(outside("el martes a las 8 pm"), /Los martes atendemos en .* de 10:00 a 19:00, así que a las 20:00 no es posible\. Ese día tengo libre: .*18:30/);
    assert.match(outside("mañana a las 7:00 am"), /a las 07:00 no es posible/);
    assert.match(outside("el 5 de enero a las 21h00"), /a las 21:00/);
    assert.match(outside("el domingo a las 11"), /^Los domingos no atendemos en .*horarios libres más cercanos:\n- martes 5 de enero: .*\n- sábado 9 de enero/);
    assert.match(outside("¿puede ser el domingo?"), /^Los domingos no atendemos/, "sin hora también: ese día no atiende");
    assert.match(outside("a las 21:00", { previous: "Para el martes 5 de enero tengo libre: 10:00, 10:30. ¿Cuál prefiere?" }), /a las 21:00/, "el día sale de lo que se le mostró");
});

test("lo que cabe en el horario, o no se entiende con certeza, lo sigue el modelo con las horas libres reales", () => {
    for (const message of ["el martes a las 10:00", "el martes", "a las 21:00", "mañana a las 5", "el martes o el jueves a las 21:00", "¿cuánto dura?", "sí", "a las 25:00 del martes"]) {
        assert.equal(outside(message), null, message);
    }
});

test("la barrera antes de guardar: cerrado, fuera de hora y la última cita que cabe", () => {
    const check = (date, time) => agenda.branchHoursProblem({ weeklyHours: norte.weeklyHours, durationMinutes: 30, date, time });
    assert.equal(check("2027-01-10", "11:00"), "closed");
    assert.equal(check("2027-01-05", "09:30"), "outside");
    assert.equal(check("2027-01-05", "18:45"), "outside", "terminaría con la sede cerrada");
    assert.equal(check("2027-01-05", "18:30"), null);
    assert.equal(check("no es fecha", "18:30"), null);
});

test("el cupo se cuenta por sede; una reserva sin sede ocupa en todas", () => {
    assert.equal(agenda.isSameBranch("Condado Shopping", "Centro Comercial Condado Shopping"), true);
    assert.equal(agenda.isSameBranch("Sede Norte", "norte"), true);
    assert.equal(agenda.isSameBranch("Mall del Río", norte.name), false);
    assert.equal(agenda.isSameBranch(null, norte.name), true);
});

test("la última cita ya pasó: en el huso del negocio, y las canceladas no cierran nada", () => {
    const row = (appointment_date, appointment_time, extra = {}) => ({ appointment_date, appointment_time, business_timezone: "America/Guayaquil", status: "scheduled", ...extra });
    assert.equal(cases.appointmentHasPassed([row("2027-01-04", "09:30")], now), true);
    assert.equal(cases.appointmentHasPassed([row("2027-01-04", "10:30")], now), false);
    assert.equal(cases.appointmentHasPassed([row("2026-12-01", "10:00"), row("2027-01-20", "10:00")], now), false, "queda una por venir");
    assert.equal(cases.appointmentHasPassed([row("2026-12-01", "10:00", { status: "cancelled" })], now), false);
    assert.equal(cases.appointmentHasPassed([], now), false);
});

test("la salida lleva el mensaje del cliente que la produjo, sin sufijos internos, y no se reescribe", () => {
    const state = engine.advanceQualifyingTurn(tree, null, { text: "quiero una cita en el Condado Shopping", intent: "advance" }).state;
    const stamped = cases.stampExit(state, "991:start", now);
    assert.equal(stamped.exit.messageId, "991");
    assert.equal(stamped.exit.at, now.toISOString());
    assert.equal(cases.stampExit(stamped, "992#phone", new Date()).exit.messageId, "991");
    assert.equal(cases.inboundMessageId("992#phone"), "992");
    assert.equal(cases.stampExit(null, "1"), null);
    assert.equal(cases.stampExit(start(), "1").exit, undefined);
});
