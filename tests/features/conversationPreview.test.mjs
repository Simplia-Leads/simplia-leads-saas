// Vista previa de la conversación (Plan 7, paso 4, 2026-11-19): src/domain/bre/conversationPreview.ts.
// Lo que el negocio ve antes de encender «Pedir los datos en varios mensajes» u «Ofrecer contacto con un asesor
// sin agendar» tiene que ser lo que leerá su cliente: los textos fijos existen tal cual en n8n y en el runtime,
// los datos salen de la misma regla (leadFieldApplies + leadMessageChunks) y los ejemplos de la explicación
// pasan por el mismo reconocedor que el runtime (acceptsContactOffer).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const preview = jiti("../../src/domain/bre/conversationPreview.ts");
const messagesTs = jiti("../../src/domain/bre/leadMessages.ts");
const grouping = jiti("../../supabase/functions/_shared/lead-field-grouping.ts");
const offerTs = jiti("../../src/domain/bre/contactOffer.ts");
const { acceptsContactOffer } = jiti("../../supabase/functions/_shared/contact-offer.ts");
const { enumerateQualifyingRoutes } = jiti("../../src/domain/bre/qualifyingRoutes.ts");
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const prodeseg = JSON.parse(read("tests/conversation/fixtures/real/prodeseg.json"));
const runtime = read("supabase/functions/qualification-runtime-api/index.ts");
// Solo los nodos vivos: el JSON exportado trae además `activeVersion`, la copia que n8n guarda de la versión publicada, y
// esa copia puede estar atrasada. Hasta el 2026-12-29 esta prueba pasaba leyendo ahí un texto que el código vivo ya no
// tenía (la línea de transición antes del parche del trato de tú o de usted).
const workflows = ["citas", "reuniones"].map((name) => JSON.stringify(JSON.parse(read(`n8n/workflows/${name}.json`)).nodes));

// En el JSON de n8n el código va escapado: comparar contra el texto tal como queda dentro del JSON.
const inWorkflow = (text) => workflows.every((json) => json.includes(JSON.stringify(text).slice(1, -1)));

const bot = (messages) => messages.filter((message) => message.from === "bot").map((message) => message.text);
const offer = (moment) => ({ enabled: true, text: null, moment });

test("los textos fijos de la vista previa son los del asistente real", () => {
    assert(inWorkflow(preview.PREVIEW_HANDOFF_TEXT), "handoffText de QUALIFICATION_DIRECT_REPLY");
    assert(inWorkflow(preview.PREVIEW_RESUME_LINE), "resumeLine de QUALIFICATION_DIRECT_REPLY");
    // Con el parche del trato de tú o de usted (2026-12-21) la línea pasa por addressForm(): en «usted» es este mismo texto.
    assert(inWorkflow("addressForm('Perfecto. Para que un asesor de nuestro equipo le contacte') + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'"));
    assert(inWorkflow("addressForm('Perfecto. Para coordinar su ' + (r.objective === 'appointments' ? 'cita' : 'reunión') + ' con un asesor') + (r.product ? ' sobre ' + r.product : '') + ', necesito algunos datos.'"));
    assert.equal(preview.previewTransitionLine("meetings", false, "Seguro Vehicular"), "Perfecto. Para coordinar su reunión con un asesor sobre Seguro Vehicular, necesito algunos datos.");
    assert.equal(preview.previewTransitionLine("appointments", true, null), "Perfecto. Para que un asesor de nuestro equipo le contacte, necesito algunos datos.");
    // Un dato suelto se pide con la pregunta de fieldQuestion del runtime.
    for (const key of ["full_name", "phone", "email", "city", "national_id"]) {
        const [ask] = bot(preview.buildConversationPreview({ objective: "meetings", fields: [{ fieldKey: key, label: key, enabled: true }], splitLeadRequest: false }));
        const question = ask.split("\n\n").at(-1);
        assert(runtime.includes(`"${question}"`), `${key}: «${question}» no está en el runtime`);
    }
});

test("las etiquetas y la pregunta agrupada son las del runtime", () => {
    for (const [key, label] of [["full_name", "Nombre completo"], ["email", "Correo"], ["phone", "Celular"], ["city", "Ciudad"],
        ["national_id", "Cédula"], ["age", "Edad"], ["custom", "placa del vehículo"], ["custom", ""]]) {
        assert.equal(messagesTs.groupedLeadFieldLabel(key, label), grouping.groupedLeadFieldLabel(key, label));
    }
    for (const lead of [undefined, "Para su Seguro Vehicular, compártame:"]) {
        assert.equal(messagesTs.groupedLeadFieldsQuestion(["Nombre y apellido", "Edad"], lead), grouping.groupedLeadFieldsQuestion(["Nombre y apellido", "Edad"], lead));
    }
});

test("los ejemplos de la explicación hacen lo que dice la pantalla", () => {
    for (const phrase of offerTs.CONTACT_OFFER_TRIGGER_EXAMPLES) assert.equal(acceptsContactOffer(phrase), true, phrase);
    for (const phrase of offerTs.CONTACT_OFFER_NON_TRIGGER_EXAMPLES) assert.equal(acceptsContactOffer(phrase), false, phrase);
    assert.equal(acceptsContactOffer(preview.PREVIEW_OFFER_ACCEPTANCE), true);
    assert.equal(offerTs.RECOMMENDED_CONTACT_OFFER_MOMENT, "booking");
});

test("PRODESEG: vehicular en dos mensajes (5 y 3), y la oferta junto a los horarios", () => {
    const { routes } = enumerateQualifyingRoutes(prodeseg.tree);
    const vehicular = routes.find((route) => route.result === "qualify" && route.steps.at(-1).answer === "Seguro Vehicular");
    const messages = preview.buildConversationPreview({ objective: "meetings", steps: vehicular.steps, path: vehicular.path,
        captures: vehicular.captures, fields: prodeseg.leadFields, splitLeadRequest: true, contactOffer: offer("booking") });
    const texts = bot(messages);
    const data = texts.filter((text) => text.includes("• "));
    assert.equal(data.length, 2);
    assert.equal(data[0].split("\n").filter((line) => line.startsWith("• ")).length, 5);
    assert.equal(data[1].split("\n").filter((line) => line.startsWith("• ")).length, 3);
    assert.match(data[0], /^Perfecto\. Para coordinar su reunión con un asesor sobre Seguro Vehicular, necesito algunos datos\.\n\nPara continuar, compártame por favor:/);
    // El aviso de protección de datos sale con la respuesta que sigue al primer dato, antes de la segunda tanda.
    assert.match(data[1], /^🔒 Al compartir sus datos, acepta que sean tratados[^\n]*\n\nGracias\. Ahora, para su Seguro Vehicular, compártame:/);
    assert(texts.at(-1).endsWith(offerTs.DEFAULT_CONTACT_OFFER_TEXT), "la oferta va con los horarios");
    assert.equal(texts.filter((text) => text.includes(offerTs.DEFAULT_CONTACT_OFFER_TEXT)).length, 1);
    // Apagada, todo en un mensaje.
    const single = bot(preview.buildConversationPreview({ objective: "meetings", steps: vehicular.steps, path: vehicular.path,
        captures: vehicular.captures, fields: prodeseg.leadFields, splitLeadRequest: false }));
    assert.equal(single.filter((text) => text.includes("• ")).length, 1);
});

test("matriz: citas y reuniones, con y sin preguntas, agenda o equipo, C y D", () => {
    const withTeam = structuredClone(prodeseg.tree);
    for (const option of withTeam.questions.find((item) => item.nodeKey === "seguro_asesoria").options) option.collectDataBeforeHandoff = true;
    const { routes } = enumerateQualifyingRoutes(withTeam);
    const teamRoutes = routes.filter((route) => route.collectsData);
    assert.equal(teamRoutes.length, 6, "las seis respuestas de asesoría piden datos antes de pasar al equipo");
    const many = [...prodeseg.leadFields, ...Array.from({ length: 4 }, (_, index) => ({ fieldKey: "custom", customKey: `extra_${index}`, label: `Extra ${index}`, enabled: true }))];
    const cases = [{ steps: [], path: [], captures: {}, toTeam: false }, ...routes.filter((route) => route.result === "qualify" || route.collectsData)
        .map((route) => ({ steps: route.steps, path: route.path, captures: route.captures, toTeam: route.collectsData === true }))];
    for (const objective of ["appointments", "meetings"]) {
        for (const route of cases) {
            for (const split of [false, true]) {
                for (const moment of [null, "booking", "data"]) {
                    for (const fields of [prodeseg.leadFields, many]) {
                        const label = `${objective} ${route.steps.map((step) => step.answer).join(" > ") || "sin preguntas"} split=${split} offer=${moment}`;
                        const texts = bot(preview.buildConversationPreview({ objective, ...route, fields, splitLeadRequest: split,
                            contactOffer: moment ? offer(moment) : null, showOfferAccepted: true }));
                        const offers = texts.filter((text) => text.includes(offerTs.DEFAULT_CONTACT_OFFER_TEXT));
                        if (!moment || route.toTeam) assert.equal(offers.length, 0, label);
                        else assert.equal(offers.length, 1, label);
                        if (route.toTeam) assert.equal(texts.at(-1), preview.PREVIEW_HANDOFF_TEXT, label);
                        for (const text of texts.filter((item) => item.includes("• "))) {
                            const bullets = text.split("\n").filter((line) => line.startsWith("• ")).length;
                            if (split) assert(bullets <= 5, `${label}: ${bullets} datos en un mensaje`);
                            assert.doesNotMatch(text, /cotizar/i, label);
                        }
                        if (moment === "data" && !route.toTeam) {
                            const firstData = texts.find((text) => text.startsWith("Perfecto. Para coordinar"));
                            assert(firstData.endsWith(offerTs.DEFAULT_CONTACT_OFFER_TEXT), label);
                        }
                    }
                }
            }
        }
    }
});

test("pasar al equipo usa su propia selección: sin correo ni ciudad si el negocio no los eligió", () => {
    const tree = structuredClone(prodeseg.tree);
    for (const option of tree.questions.find((item) => item.nodeKey === "seguro_asesoria").options) option.collectDataBeforeHandoff = true;
    const fields = prodeseg.leadFields.map((field) => (["email", "city"].includes(field.fieldKey) ? { ...field, generalScope: "booking" } : field));
    const route = enumerateQualifyingRoutes(tree).routes.find((item) => item.collectsData);
    const texts = bot(preview.buildConversationPreview({ objective: "meetings", steps: route.steps, path: route.path, captures: route.captures,
        toTeam: true, fields, splitLeadRequest: false, contactOffer: offer("data") }));
    const data = texts.find((text) => text.startsWith("Perfecto. Para que un asesor"));
    assert(data);
    assert.doesNotMatch(data, /Correo electrónico|Ciudad/);
    assert.match(data, /Nombre y apellido/);
});
