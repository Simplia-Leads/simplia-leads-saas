// Un borrador que solo cambia lo que el motor lee de la instantánea (alias) debe anunciarse como cambio,
// o el negocio no lo publica y el alias nunca llega al runtime. supabase/functions/_shared/runtime-rules-summary.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const { describeRuntimeRules, RUNTIME_RULES_BLOCK_KEY } = jiti("../../supabase/functions/_shared/runtime-rules-summary.ts");

const tree = (options) => ({
    config: { enabled: true, maxQuestionsPerConversation: 4 },
    questions: [{ id: "q-uuid-1", nodeKey: "seguro", question: "¿Qué seguro busca?", isRoot: true, isRequired: false, answerKind: "single_choice", options }],
});

test("una versión vieja sin la clave aliases equivale a una con aliases vacíos, aunque cambien los id", () => {
    const viejo = tree([{ id: "a", optionKey: "veh", label: "Seguro Vehicular", outcome: "continue", displayOrder: 0 }]);
    const nuevo = tree([{ id: "b", optionKey: "veh", label: "Seguro Vehicular", outcome: "continue", displayOrder: 0, aliases: [] }]);
    assert.equal(describeRuntimeRules(viejo), "");
    assert.equal(describeRuntimeRules(nuevo), describeRuntimeRules(viejo));
    assert.equal(describeRuntimeRules(null), "");
});

test("agregar, cambiar o quitar un alias cambia el resumen, en orden estable", () => {
    const sinAlias = tree([{ optionKey: "veh", label: "Seguro Vehicular", outcome: "continue", displayOrder: 0 }]);
    const conAlias = tree([
        { optionKey: "med", label: "Seguro Médico", outcome: "continue", displayOrder: 1, aliases: ["salud"] },
        { optionKey: "veh", label: "Seguro Vehicular", outcome: "continue", displayOrder: 0, aliases: [" carro ", "", "auto"] },
    ]);
    const resumen = describeRuntimeRules(conAlias);
    assert.notEqual(resumen, describeRuntimeRules(sinAlias));
    assert.equal(resumen, [
        "«Seguro Vehicular» (en «¿Qué seguro busca?») también se reconoce como: carro, auto",
        "«Seguro Médico» (en «¿Qué seguro busca?») también se reconoce como: salud",
    ].join("\n"));
});

test("«Pedir los datos en dos mensajes» entra al resumen con el nombre de cada dato; apagada, no", () => {
    const fields = [
        { fieldKey: "phone", customKey: null, label: "Número de celular" },
        { fieldKey: "custom", customKey: "placa", label: "Placa o RAMV" },
    ];
    const apagada = tree([]);
    apagada.config = { ...apagada.config, splitLeadRequest: false, leadMessageGroups: { placa: 2 } };
    assert.equal(describeRuntimeRules(apagada, fields), "");
    const encendida = tree([]);
    encendida.config = { ...encendida.config, splitLeadRequest: true, secondMessageLead: null, leadMessageGroups: { placa: 2, phone: 1 } };
    assert.equal(describeRuntimeRules(encendida, fields), [
        "Pide los datos en dos mensajes. El segundo empieza con: «Para cotizar su {producto}, compártame:»",
        "En el primer mensaje: Número de celular",
        "En el segundo mensaje: Placa o RAMV",
    ].join("\n"));
    const otroTexto = tree([]);
    otroTexto.config = { ...encendida.config, secondMessageLead: "Ahora, los de su vehículo:" };
    assert.notEqual(describeRuntimeRules(otroTexto, fields), describeRuntimeRules(encendida, fields));
});

test("«Pedir datos antes de pasar al equipo» entra al resumen solo en una opción que deriva", () => {
    const pide = tree([
        { optionKey: "asesoria", label: "Quiero asesoría", outcome: "handoff", displayOrder: 0, collectDataBeforeHandoff: true },
        { optionKey: "veh", label: "Seguro Vehicular", outcome: "qualify", displayOrder: 1, collectDataBeforeHandoff: true },
    ]);
    assert.equal(describeRuntimeRules(pide), "«Quiero asesoría» (en «¿Qué seguro busca?») pide los datos antes de pasar al equipo");
    assert.equal(describeRuntimeRules(tree([{ optionKey: "asesoria", label: "Quiero asesoría", outcome: "handoff", displayOrder: 0 }])), "");
});

test("«Ofrecer contacto con un asesor sin agendar» entra al resumen con su momento y su texto", () => {
    const off = tree([]);
    assert.equal(describeRuntimeRules(off), "");
    const on = tree([]);
    on.config = { ...on.config, offerContactEnabled: true, offerContactMoment: "data" };
    assert.equal(describeRuntimeRules(on),
        "Ofrece contacto con un asesor sin agendar, al pedir los datos: «Si prefiere que un asesor le contacte sin agendar, dígamelo.»");
    const booking = tree([]);
    booking.config = { ...on.config, offerContactMoment: "booking" };
    assert.notEqual(describeRuntimeRules(booking), describeRuntimeRules(on));
});

test("el resumen decide el diff del guardado y de la comparación, con etiqueta en español y sin entrar al CHECK", () => {
    const api = readFileSync(new URL("../../supabase/functions/onboarding-bre-api/index.ts", import.meta.url), "utf8");
    assert.match(api, /computeChangedBlocks\(assets\.blocks,\s*describeRuntimeRules\(data\.qualifying, data\.leadFieldRows\.map\(leadFieldRowToPayload\)\)\)/);
    assert.match(api, /blocks\.push\(\{ blockKey: RUNTIME_RULES_BLOCK_KEY/);
    // Un literal `blockKey: "runtime_rules"` obligaría a admitirlo en bre.prompt_blocks, y no es un bloque guardado.
    assert.doesNotMatch(api, /blockKey:\s*"runtime_rules"/);
    const labels = readFileSync(new URL("../../src/features/sales-assistant/domain/botSettings.ts", import.meta.url), "utf8");
    assert.match(labels, new RegExp(`${RUNTIME_RULES_BLOCK_KEY}: '`));
});
