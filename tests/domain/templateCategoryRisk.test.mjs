/**
 * Revisión previa de categoría: ¿Meta pasará a Marketing una plantilla pedida
 * como Utilidad? Casos reales de Prodeseg Test (2026-11-11), donde Meta
 * reclasificó las tres plantillas pedidas como Utilidad.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const risk = jiti("../../src/domain/campaigns/templateCategoryRisk.ts");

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

const draft = (bodyText, extra = {}) => ({ headerText: "", bodyText, footerText: "", buttons: [], ...extra });

test("«recordatorio_test» (caso real): solo saluda y dice «test» → alto riesgo, con sus motivos", () => {
    const result = risk.assessUtilityCategoryRisk(draft("Hola {{nombre}}\nEste es un test de recordatorio de prueba de flujo"));
    assert.equal(result.level, "high");
    const text = result.reasons.map((reason) => reason.message).join(" ");
    assert.match(text, /transacción concreta/);
    assert.match(text, /«test»/);
    assert.match(text, /cita, pedido, pago/);
});

test("«seguimiento_test_saas» (caso real): invitación de lanzamiento → promocional", () => {
    const result = risk.assessUtilityCategoryRisk(draft(
        "Hola {{nombre}}, soy José, de SimpliaLeads. Cerramos el seguimiento del lanzamiento con esta última invitación.",
    ));
    assert.equal(result.level, "high");
    assert.match(result.reasons[0].message, /«ultima invitacion»|«invitacion»|«lanzamiento»/);
});

test("un recordatorio de cita con fecha y hora concretas no levanta alertas", () => {
    const result = risk.assessUtilityCategoryRisk(draft(
        "Hola {{nombre}}, te recordamos tu cita del {{fecha}} a las {{hora}} en {{sede}}. Si necesitas cambiarla, responde a este mensaje.",
    ));
    assert.deepEqual(result, { level: "low", reasons: [] });
});

test("«tu pedido sale hoy» no se confunde con «sale» (rebaja en inglés)", () => {
    const result = risk.assessUtilityCategoryRisk(draft("Hola {{nombre}}, tu pedido {{numero_pedido}} sale hoy hacia {{ciudad}}."));
    assert.equal(result.level, "low");
});

test("los acentos y las mayúsculas no esconden una promoción", () => {
    const result = risk.assessUtilityCategoryRisk(draft("Tu cita {{fecha}} está confirmada. ¡PROMOCIÓN: 20% de DESCUENTO en tu próxima visita!"));
    assert.equal(result.level, "high");
});

test("un botón a un sitio web suma un aviso medio", () => {
    const result = risk.assessUtilityCategoryRisk(draft("Tu pago {{monto}} del pedido {{numero}} fue recibido.", {
        buttons: [{ type: "URL", text: "Ver tienda", url: "https://tienda.example" }],
    }));
    assert.equal(result.level, "medium");
    assert.equal(result.reasons.length, 1);
});

test("los datos del encabezado también cuentan como datos concretos", () => {
    const result = risk.assessUtilityCategoryRisk(draft("Hola {{nombre}}, tu reserva está confirmada.", { headerText: "Reserva {{codigo}}" }));
    assert.equal(result.level, "low");
});
