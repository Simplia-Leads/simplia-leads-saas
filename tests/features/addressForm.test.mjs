/**
 * Trato de tú o de usted: el catálogo cubre TODO el texto fijo del asistente.
 *
 * La prueba que pidió el dueño: recorre en «tú» cada texto fijo de los tres sitios donde viven —las
 * plantillas que compila `onboarding-bre-api`, los textos del motor (`qualification-runtime-api`,
 * `_shared/lead-field-grouping.ts`, `_shared/contact-offer.ts`, `_shared/lopd-notice.ts`) y los nodos de
 * n8n— y falla si queda una marca de «usted» que el catálogo no cubra. Sin ella, una plantilla nueva
 * escrita en «usted» saldría en «usted» aunque el negocio haya elegido «tú», y nadie lo vería hasta que
 * un cliente lo leyera.
 *
 * También protege lo que más duele si se rompe: el reconocimiento de plantillas. `TEAM_HANDOFF_GUARD`
 * deriva un lead cuando el modelo escribe la plantilla de dudas; si el matcher solo reconociera la
 * versión en «usted», un negocio en «tú» dejaría de derivar.
 *
 * supabase/functions/_shared/address-form.ts ↔ src/domain/bre/addressForm.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const af = jiti("../../supabase/functions/_shared/address-form.ts");
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");

// ---------------------------------------------------------------------------
// Extracción del texto fijo real, desde el código que lo escribe.
// ---------------------------------------------------------------------------

/** Las cadenas de una región de código, con las interpolaciones `${...}` como corte. */
const stringLiteralsOf = (region) => {
    const withoutComments = region.split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .join("\n");
    const pieces = [];
    const pattern = /`((?:[^`\\]|\\.)*)`|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
    let match;
    while ((match = pattern.exec(withoutComments)) !== null) {
        const raw = match[1] ?? match[2] ?? match[3] ?? "";
        for (const piece of raw.split(/\$\{[\s\S]*?\}/)) pieces.push(piece);
    }
    return pieces;
};

/** Una cadena que es código (una expresión de n8n dentro de la plantilla), no texto para el cliente. */
const looksLikeCode = (value) =>
    /\$\(|\bconst\b|\breturn\b|\bfunction\b|=>|\.json|includes\(|replace\(|\bnew RegExp\b|\btypeof\b/.test(value);

const sentencesOf = (region) => [...new Set(stringLiteralsOf(region)
    .map((value) => value.replace(/\\\\n|\\n/g, "\n").replace(/\\"/g, '"').replace(/\\'/g, "'"))
    .flatMap((value) => value.split("\n"))
    .map((value) => value.trim())
    .filter((value) => value && !looksLikeCode(value) && /[a-zA-ZáéíóúñÁÉÍÓÚÑ]{3}/.test(value)))];

const regionBetween = (source, from, to, label) => {
    const start = source.indexOf(from);
    assert.notEqual(start, -1, `No se encontró «${from}» (${label}): si se renombró, actualiza el anclaje.`);
    const end = source.indexOf(to, start);
    assert.ok(end > start, `No se pudo delimitar ${label}.`);
    return source.slice(start, end);
};

const compilerSource = read("supabase", "functions", "onboarding-bre-api", "index.ts");
const runtimeSource = read("supabase", "functions", "qualification-runtime-api", "index.ts");

/** Las ~65 plantillas del compilador. */
const templateSentences = sentencesOf(regionBetween(
    compilerSource,
    "const buildUniversalTemplates = (",
    "const slugTemplateName = (",
    "las plantillas del compilador",
));

/**
 * Mensajes de la API, no del cliente: un 4xx que lee n8n en sus logs. No se traducen porque nunca
 * llegan a un chat. Si uno de estos pasa a mostrarse al cliente, hay que sacarlo de aquí.
 */
const API_ONLY_MESSAGES = new Set([
    "Método no permitido.",
    "Runtime no configurado.",
    "JSON inválido.",
    "No autorizado.",
    "Identidad de conversación inválida.",
    "Intención de etiqueta inválida.",
    "Tipo inválido.",
    "Turno inválido.",
    "requestId inválido.",
    "Solicitud no encontrada.",
    "No se pudo abrir la solicitud.",
    "La conversación recibió mensajes simultáneos. Reintente el turno.",
    "Acción no soportada.",
]);

const engineSentences = [
    ...sentencesOf(runtimeSource),
    ...sentencesOf(read("supabase", "functions", "_shared", "lead-field-grouping.ts")),
    ...sentencesOf(read("supabase", "functions", "_shared", "contact-offer.ts")),
    ...sentencesOf(read("supabase", "functions", "_shared", "lopd-notice.ts")),
].filter((value) => !API_ONLY_MESSAGES.has(value));

// Los dos nodos que redactan texto propio para el cliente.
const N8N_TEXT_NODES = ["QUALIFICATION_DIRECT_REPLY", "BOT_PARSE_RESPONSE"];

const n8nNodeCode = (workflow, nodeName) => {
    const nodes = JSON.parse(read("n8n", "workflows", `${workflow}.json`)).nodes;
    const node = nodes.find((item) => item.name === nodeName);
    assert.ok(node, `${nodeName} no existe en ${workflow}.`);
    return String(node.parameters.jsCode || "");
};

const n8nSentences = ["citas", "reuniones"].flatMap((workflow) =>
    N8N_TEXT_NODES.flatMap((nodeName) => sentencesOf(n8nNodeCode(workflow, nodeName))));

const sweep = (label, sentences) => {
    assert.ok(sentences.length > 20, `${label}: se extrajeron ${sentences.length} textos, el anclaje se rompió.`);
    const failures = [];
    for (const sentence of sentences) {
        const leftovers = af.findUstedLeftovers(af.applyAddressForm(sentence, "tu"));
        if (leftovers.length) failures.push(`${leftovers.join(", ")}  ←  ${sentence}`);
    }
    assert.deepEqual(failures, [], `${label}: el catálogo no cubre estas formas de «usted»:\n${failures.join("\n")}`);
};

// ---------------------------------------------------------------------------

test("el catálogo pasa a «tú» cada plantilla del compilador, sin dejar un «usted»", () => {
    sweep("plantillas del compilador", templateSentences);
});

test("el catálogo pasa a «tú» cada texto fijo del motor, sin dejar un «usted»", () => {
    sweep("textos del motor", engineSentences);
});

test("el catálogo pasa a «tú» cada texto fijo de n8n, sin dejar un «usted»", () => {
    sweep("textos de n8n", n8nSentences);
});

test("un negocio sin elegir sigue en «usted», y «usted» no toca ni una letra", () => {
    assert.equal(af.DEFAULT_ADDRESS_FORM, "usted");
    assert.equal(af.normalizeAddressForm(undefined), "usted");
    assert.equal(af.normalizeAddressForm(null), "usted");
    assert.equal(af.normalizeAddressForm(""), "usted");
    assert.equal(af.normalizeAddressForm("cualquier cosa"), "usted");
    assert.equal(af.normalizeAddressForm("TU"), "tu");
    assert.equal(af.normalizeAddressForm("tu"), "tu");
    assert.equal(af.addressFormOfConfig(undefined), "usted");
    assert.equal(af.addressFormOfConfig({}), "usted");
    assert.equal(af.addressFormOfConfig({ addressForm: "tu" }), "tu");
    for (const sentence of [...templateSentences, ...engineSentences, ...n8nSentences]) {
        assert.equal(af.applyAddressForm(sentence, "usted"), sentence);
    }
});

test("traduce lo que tiene que traducir y respeta lo que no es del cliente", () => {
    const cases = [
        ["Su cita se mantiene como estaba agendada.", "Tu cita se mantiene como estaba agendada."],
        ["¿Desea agendar su cita en esta sede?", "¿Deseas agendar tu cita en esta sede?"],
        ["Con mucho gusto le ayudo a elegir la sede.", "Con mucho gusto te ayudo a elegir la sede."],
        ["Una persona de nuestro equipo continuará con usted.", "Una persona de nuestro equipo continuará contigo."],
        ["Compártanos esta información y le agendamos su cita hoy mismo.",
            "Compártenos esta información y te agendamos tu cita hoy mismo."],
        ["¿En qué ciudad se encuentra?", "¿En qué ciudad estás?"],
        // La sede, no el cliente: su horario sigue siendo suyo.
        ["La sede Norte no atiende el día seleccionado según su horario confirmado.",
            "La sede Norte no atiende el día seleccionado según su horario confirmado."],
        // La fecha, no el cliente.
        ["¿Para qué fecha desea agendar su cita? Puede ser desde mañana o un día posterior.",
            "¿Para qué fecha deseas agendar tu cita? Puede ser desde mañana o un día posterior."],
    ];
    for (const [usted, tu] of cases) assert.equal(af.applyAddressForm(usted, "tu"), tu, usted);
});

test("el catálogo no deja huecos ni entradas que se pisen", () => {
    const seen = new Map();
    for (const entry of af.ADDRESS_FORM_CATALOG) {
        assert.ok(entry.usted.trim(), "Una entrada del catálogo no tiene texto en «usted».");
        assert.ok(entry.tu.trim(), `«${entry.usted}» no tiene texto en «tú».`);
        const key = entry.usted.toLowerCase();
        assert.ok(!seen.has(key) || seen.get(key) === entry.tu,
            `«${entry.usted}» está dos veces en el catálogo con traducciones distintas.`);
        seen.set(key, entry.tu);
    }
    // Pasar dos veces no vuelve a traducir: lo ya traducido no tiene marcas que calcen.
    for (const sentence of templateSentences) {
        const once = af.applyAddressForm(sentence, "tu");
        assert.equal(af.applyAddressForm(once, "tu"), once, sentence);
    }
});

test("la app y las funciones comparten el mismo catálogo, byte a byte", () => {
    const frontend = jiti("../../src/domain/bre/addressForm.ts");
    assert.equal(frontend.DEFAULT_ADDRESS_FORM, af.DEFAULT_ADDRESS_FORM);
    assert.deepEqual(frontend.ADDRESS_FORMS, af.ADDRESS_FORMS);
    assert.deepEqual(frontend.ADDRESS_FORM_CATALOG, af.ADDRESS_FORM_CATALOG);
    assert.deepEqual(frontend.USTED_MARKERS, af.USTED_MARKERS);
    for (const sentence of [...templateSentences, ...engineSentences]) {
        assert.equal(frontend.applyAddressForm(sentence, "tu"), af.applyAddressForm(sentence, "tu"), sentence);
    }
});

// ---------------------------------------------------------------------------
// Reconocimiento de plantillas en los dos tratos.
// ---------------------------------------------------------------------------

test("el matcher reconoce la plantilla de dudas en los dos tratos (TEAM_HANDOFF_GUARD)", () => {
    const matcher = jiti("../../supabase/functions/_shared/bre-matcher.ts");
    const doubtsUsted = "Entiendo [nombre] que tiene dudas y prefiere conversar con un asesor.\\n\nUna persona de nuestro equipo se pondrá en contacto con usted muy pronto para asistirle directamente.\\n";
    for (const form of ["usted", "tu"]) {
        const content = af.applyAddressForm(doubtsUsted, form);
        const templates = [
            { name: "PLANTILLA_CLIENTE_TIENE_DUDAS", content },
            { name: "PLANTILLA_BIENVENIDA", content: af.applyAddressForm("¡Hola! Bienvenido. ¿En qué puedo ayudarle hoy?", form) },
        ];
        const groups = matcher.buildMatcherConfigFromTemplates(templates, true);
        const result = matcher.classifyAgentMessage(content.replace(/\\n/g, "\n"), groups, "tengo dudas");
        assert.equal(result.stage, "tiene_dudas", `trato ${form}: el modelo escribió la plantilla y el matcher no la reconoció`);
        assert.equal(result.template, "PLANTILLA_CLIENTE_TIENE_DUDAS");
    }
});

test("las reglas de contenido del matcher aceptan los dos tratos", () => {
    const matcher = jiti("../../supabase/functions/_shared/bre-matcher.ts");
    const availability = "Tengo estos horarios disponibles para una reunión de 30 minutos. ¿Cuál prefiere?";
    const emptyGroups = { bienvenida: [], solicita_informacion: [], interesado: [], desinteresado: [], cita_agendada: [], tiene_dudas: [] };
    for (const form of ["usted", "tu"]) {
        const result = matcher.classifyAgentMessage(af.applyAddressForm(availability, form), emptyGroups, "hola");
        assert.equal(result.stage, "interesado", `trato ${form}: mostrar horarios dejó de contar como interesado`);
        assert.equal(result.via, "meeting_availability");
    }
    // La misma regla dentro del nodo generado de n8n.
    const generated = regionBetween(compilerSource, "const buildMatcherCode = (", "const renderNamedItems = (", "el matcher generado");
    for (const needle of ["puede elegir", "puedes elegir", "cual prefiere", "cual prefieres"]) {
        assert.ok(generated.includes(needle), `El matcher de n8n no acepta «${needle}»: un negocio en ese trato pierde la etapa.`);
    }
});

test("los nodos de n8n copian el catálogo tal cual", () => {
    const snippet = af.addressFormN8nSnippet();
    for (const workflow of ["citas", "reuniones"]) {
        for (const nodeName of N8N_TEXT_NODES) {
            assert.ok(n8nNodeCode(workflow, nodeName).includes(snippet),
                `${nodeName} de ${workflow} no lleva el catálogo vigente: `
                + "vuelve a correr node scripts/n8n_address_form_2026-12-21.mjs --write-local.");
        }
    }
});

// Copiar el catálogo no basta: el nodo tiene que traducir IGUAL que `applyAddressForm`. Hasta el
// 2026-12-21 su copia de `matchCase` nunca bajaba la mayúscula del lado «tú» y escribía
// «Con gusto Te ayudo» en vez de «Con gusto te ayudo».
test("el catálogo de n8n traduce exactamente igual que el de la app", () => {
    const run = (form) => new Function("ADDRESS_FORM", `${af.addressFormN8nSnippet()}\nreturn addressForm;`)(form);
    const corpus = [...templateSentences, ...engineSentences, ...n8nSentences,
        "Con gusto le ayudo.", "Le ayudo con gusto.", "¿LE AGENDO LA CITA?", "Su cita y Su reunión."];
    for (const form of ["usted", "tu"]) {
        const n8n = run(form);
        const failures = corpus
            .map((sentence) => [sentence, af.applyAddressForm(sentence, form), n8n(sentence)])
            .filter(([, mine, theirs]) => mine !== theirs)
            .map(([sentence, mine, theirs]) => `${sentence}\n  app:  ${mine}\n  n8n:  ${theirs}`);
        assert.deepEqual(failures, [], `trato «${form}»: n8n y la app no coinciden:\n${failures.join("\n")}`);
    }
});

// El aviso de «estas plantillas quedaron en el otro trato» mira el trato CONTRARIO al elegido. Mirar
// «¿el texto cambia al pasarlo a tú?» no sirve: un texto sin ningún «usted» («Gracias por escribir.»)
// tampoco cambia, y la pantalla lo denunciaba como si estuviera en «tú».
test("el aviso del otro trato no acusa a un texto neutro", () => {
    const neutro = "Gracias por escribir. En seguida revisamos el caso.";
    assert.deepEqual(af.findOtherAddressFormMarks(neutro, "usted"), []);
    assert.deepEqual(af.findOtherAddressFormMarks(neutro, "tu"), []);
    assert.ok(af.findOtherAddressFormMarks("¿Deseas agendar tu cita?", "usted").length > 0,
        "un negocio de usted sí tiene que ver una plantilla escrita de tú");
    assert.ok(af.findOtherAddressFormMarks("¿Desea agendar su cita?", "tu").length > 0,
        "y al revés");
    assert.deepEqual(af.findOtherAddressFormMarks("¿Desea agendar su cita?", "usted"), [],
        "lo que ya está en el trato elegido no se avisa");
    assert.deepEqual(af.findOtherAddressFormMarks("Le esperamos según su horario confirmado.", "tu")
        .filter((mark) => /horario|confirmado/i.test(mark)), [],
        "una entrada neutra no delata a nadie");
});
