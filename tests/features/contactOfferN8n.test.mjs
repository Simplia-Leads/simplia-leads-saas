// «Ofrecer contacto con un asesor sin agendar» en n8n: la línea la entrega el runtime y n8n solo la agrega
// en código. scripts/n8n_contact_offer_2026-11-18.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { MARK, PARSE_BLOCK, patchWorkflow } from "../../scripts/n8n_contact_offer_2026-11-18.mjs";

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const OFFER = "Si prefiere que un asesor le contacte sin agendar, dígamelo.";
const run = (runtime, output) => new Function("runtime", "output", `${PARSE_BLOCK}\nreturn output;`)(runtime, output);
const booking = { stage: "enforce", action: "ready_to_book", offerContact: OFFER };

test("los dos flujos versionados ya llevan el parche, es idempotente y el código compila", () => {
    for (const flow of ["citas", "reuniones"]) {
        const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), "utf8"));
        const before = JSON.stringify(workflow);
        assert.equal(JSON.stringify(patchWorkflow(structuredClone(workflow))), before, `${flow}: aplicarlo dos veces no cambia nada`);
        for (const name of ["QUALIFICATION_DIRECT_REPLY", "BOT_PARSE_RESPONSE"]) {
            const code = workflow.nodes.find((node) => node.name === name).parameters.jsCode;
            assert.ok(code.includes(MARK), `${flow}/${name} sin el parche`);
            assert.doesNotThrow(() => new AsyncFunction("$", "$input", "$json", "$items", "$now", code));
        }
    }
});

test("al pasar a los horarios, la oferta va al final de la respuesta del modelo, una sola vez", () => {
    const slots = "Estos son los horarios disponibles:\n• Martes 10:00\n• Martes 11:00\n¿Cuál prefiere?";
    assert.equal(run(booking, slots), `${slots}\n\n${OFFER}`);
    assert.equal(run(booking, `${slots}\n\n${OFFER}`), `${slots}\n\n${OFFER}`, "no se duplica");
});

test("sin oferta, en una confirmación o fuera del motor, la respuesta no cambia", () => {
    const slots = "Estos son los horarios disponibles: martes 10:00.";
    assert.equal(run({ ...booking, offerContact: undefined }, slots), slots);
    assert.equal(run({ ...booking, offerContact: "  " }, slots), slots);
    assert.equal(run({ ...booking, stage: "off" }, slots), slots);
    assert.equal(run({ ...booking, action: "ask_field" }, slots), slots, "al pedir los datos la agrega QUALIFICATION_DIRECT_REPLY");
    const confirmation = "✅ ¡Su cita ha sido agendada con éxito! Le esperamos el martes a las 10:00.";
    assert.equal(run(booking, confirmation), confirmation);
    assert.equal(run(null, slots), slots);
});
