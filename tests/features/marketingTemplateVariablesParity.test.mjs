/**
 * Paridad entre src/domain/marketing/templateVariables.ts (frontend) y
 * supabase/functions/_shared/marketing/template-variables.ts (Deno).
 *
 * Por qué importa: el editor de plantillas AVISA de las variables que no se
 * van a sustituir, pero quien realmente sustituye es la Edge Function al
 * enviar. Si las dos listas se separan, el editor daría por buena una
 * variable que el envío deja literal en el correo del cliente — un fallo
 * silencioso y visible sólo para el destinatario.
 */
import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const frontend = jiti("../../src/domain/marketing/templateVariables.ts");
const backend = jiti("../../supabase/functions/_shared/marketing/template-variables.ts");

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

test("el catálogo de variables es idéntico en ambos lados", () => {
    assert.deepEqual(
        JSON.parse(JSON.stringify(frontend.MARKETING_TEMPLATE_VARIABLES)),
        JSON.parse(JSON.stringify(backend.MARKETING_TEMPLATE_VARIABLES)),
    );
});

test("la sustitución produce el mismo texto en ambos lados", () => {
    const contacto = { email: "ana@x.com", first_name: "Ana", last_name: "Pérez", company_name: "Muebles Valencia" };
    const texto = "Hola {{firstName}} {{lastName}} de {{companyName}} ({{email}})";
    assert.equal(
        frontend.interpolateMarketingTemplate(texto, contacto),
        backend.interpolateMarketingTemplate(texto, contacto),
    );
    assert.equal(
        frontend.interpolateMarketingTemplate(texto, contacto),
        "Hola Ana Pérez de Muebles Valencia (ana@x.com)",
    );
});

test("un dato ausente se sustituye por vacío, nunca por 'undefined' ni por el token", () => {
    const resultado = backend.interpolateMarketingTemplate("Hola {{firstName}},", { email: "x@y.com" });
    assert.equal(resultado, "Hola ,");
});

test("detecta como desconocida una variable inexistente, con espacios o con otras mayúsculas", () => {
    const texto = "{{nombre}} {{ firstName }} {{FirstName}} {{firstName}}";
    const esperado = ["nombre", " firstName ", "FirstName"];
    assert.deepEqual(backend.findUnknownPlaceholders(texto), esperado);
    assert.deepEqual(frontend.findUnknownPlaceholders(texto), esperado);
});

test("las tres formas mal escritas NO se sustituyen — llegan literales al cliente", () => {
    const contacto = { first_name: "Ana" };
    assert.equal(backend.interpolateMarketingTemplate("{{ firstName }}", contacto), "{{ firstName }}");
    assert.equal(backend.interpolateMarketingTemplate("{{FirstName}}", contacto), "{{FirstName}}");
    assert.equal(backend.interpolateMarketingTemplate("{{nombre}}", contacto), "{{nombre}}");
});

test("las variables usadas se derivan del contenido, en el orden del catálogo", () => {
    assert.deepEqual(
        backend.detectUsedVariables("{{email}} y {{firstName}}", "<p>{{companyName}}</p>"),
        ["firstName", "companyName", "email"],
    );
    assert.deepEqual(backend.detectUsedVariables("sin variables", ""), []);
});

test("el contacto de ejemplo cubre todas las variables del catálogo", () => {
    const ejemplo = backend.sampleMarketingContact();
    for (const variable of backend.MARKETING_TEMPLATE_VARIABLES) {
        assert.equal(ejemplo[variable.contactField], variable.sample);
    }
    assert.deepEqual(frontend.sampleMarketingContact(), ejemplo);
});
