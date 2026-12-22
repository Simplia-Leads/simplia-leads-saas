import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    SIMPLIA_LABELS,
    SIMPLIA_CONTACT_ATTRIBUTES,
    SIMPLIA_ATTRIBUTES,
    SIMPLIA_CONVERSATION_ATTRIBUTES,
    CATALOG_DESCRIPTION_MAX,
    planMissingLabels,
    planMissingContactAttributes,
    planLabelChanges,
    planAttributeChanges,
    toExistingAttributes,
} = jiti("../../supabase/functions/_shared/chatwoot-provisioning.ts");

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

const HEX = /^#[0-9A-Fa-f]{6}$/;

const EXPECTED_LABEL_TITLES = [
    "bienvenida",
    "solicita_informacion",
    "interesado",
    "desinteresado",
    "cita_agendada",
    "tiene_dudas",
    "gestion_humana",
    "venta_exitosa",
    "seguimiento_humano",
    "cita_agendada_humano",
    "venta_perdida",
    "fuera_de_horario",
];

const EXPECTED_ATTRIBUTE_KEYS = [
    "nombre_completo",
    "fecha_visita",
    "hora_visita",
    "agencia",
    "celular",
    "correo",
    "campana",
    "ciudad",
    "edad",
    "canal",
    "agente",
    "score_interes",
    "monto_operacion",
    "fecha_monto_operacion",
    "responsable",
    "producto",
    // Lo escribe el sistema al derivar (2026-12-21): el producto con el que se repartió el lead. No es `producto`.
    "producto_relacionado",
    "identificacion",
    "zona_horaria",
    // Capturas del arbol de preguntas filtro (2026-08-24). `producto` ya cubria
    // `producto_interes`; estas tres completan QUALIFYING_PERSISTED_CAPTURES.
    "necesidad_principal",
    "volumen_o_frecuencia",
    "rango_inversion",
];

const VALID_TYPES = new Set(["text", "number", "date", "checkbox"]);

// --- Labels catalog ---

test("catalog has exactly 12 labels with the required Simplia titles", () => {
    assert.equal(SIMPLIA_LABELS.length, 12);
    assert.deepEqual(
        SIMPLIA_LABELS.map((l) => l.title),
        EXPECTED_LABEL_TITLES,
    );
});

test("label titles are unique", () => {
    const titles = SIMPLIA_LABELS.map((l) => l.title);
    assert.equal(new Set(titles).size, titles.length);
});

test("every label has a valid 6-digit hex color", () => {
    for (const label of SIMPLIA_LABELS) {
        assert.match(label.color, HEX, `bad color for ${label.title}`);
    }
});

// --- Contact attributes catalog ---

test("catalog has exactly 22 contact attributes with the required keys", () => {
    assert.equal(SIMPLIA_CONTACT_ATTRIBUTES.length, 22);
    assert.deepEqual(
        SIMPLIA_CONTACT_ATTRIBUTES.map((a) => a.key),
        EXPECTED_ATTRIBUTE_KEYS,
    );
});

test("attribute keys are unique", () => {
    const keys = SIMPLIA_CONTACT_ATTRIBUTES.map((a) => a.key);
    assert.equal(new Set(keys).size, keys.length);
});

test("every attribute has a non-empty description and a valid type", () => {
    for (const attr of SIMPLIA_CONTACT_ATTRIBUTES) {
        assert.ok(attr.description && attr.description.trim().length > 0, `empty description for ${attr.key}`);
        assert.ok(VALID_TYPES.has(attr.type), `invalid type "${attr.type}" for ${attr.key}`);
    }
});

test("special attribute types match the spec; everything else is text", () => {
    const byKey = Object.fromEntries(SIMPLIA_CONTACT_ATTRIBUTES.map((a) => [a.key, a.type]));
    assert.equal(byKey.agente, "checkbox");
    assert.equal(byKey.score_interes, "number");
    assert.equal(byKey.fecha_monto_operacion, "date");
    const special = new Set(["agente", "score_interes", "fecha_monto_operacion"]);
    for (const attr of SIMPLIA_CONTACT_ATTRIBUTES) {
        if (!special.has(attr.key)) {
            assert.equal(attr.type, "text", `${attr.key} should be text`);
        }
    }
});

test("identificacion uses the corrected spelling (no typo)", () => {
    const keys = SIMPLIA_CONTACT_ATTRIBUTES.map((a) => a.key);
    assert.ok(keys.includes("identificacion"));
    assert.ok(!keys.includes("identificaicon"));
});

// --- planMissingLabels ---

test("planMissingLabels returns all 12 when the account has none", () => {
    const missing = planMissingLabels([]);
    assert.equal(missing.length, 12);
    assert.deepEqual(missing.map((l) => l.title), EXPECTED_LABEL_TITLES);
});

test("planMissingLabels returns empty when all already exist", () => {
    assert.deepEqual(planMissingLabels([...EXPECTED_LABEL_TITLES]), []);
});

test("planMissingLabels returns only the missing subset", () => {
    const existing = ["bienvenida", "interesado", "venta_exitosa"];
    const missing = planMissingLabels(existing).map((l) => l.title);
    assert.ok(!missing.includes("bienvenida"));
    assert.ok(!missing.includes("interesado"));
    assert.ok(!missing.includes("venta_exitosa"));
    assert.equal(missing.length, 9);
});

test("planMissingLabels is tolerant of case and surrounding whitespace", () => {
    const existing = EXPECTED_LABEL_TITLES.map((t) => `  ${t.toUpperCase()}  `);
    assert.deepEqual(planMissingLabels(existing), []);
});

// --- planMissingContactAttributes ---

test("planMissingContactAttributes returns all 22 when the account has none", () => {
    const missing = planMissingContactAttributes([]);
    assert.equal(missing.length, 22);
    assert.deepEqual(missing.map((a) => a.key), EXPECTED_ATTRIBUTE_KEYS);
});

test("planMissingContactAttributes returns empty when all already exist", () => {
    assert.deepEqual(planMissingContactAttributes([...EXPECTED_ATTRIBUTE_KEYS]), []);
});

test("planMissingContactAttributes returns only the missing subset", () => {
    const existing = ["nombre_completo", "celular", "correo"];
    const missing = planMissingContactAttributes(existing).map((a) => a.key);
    assert.ok(!missing.includes("nombre_completo"));
    assert.ok(!missing.includes("celular"));
    assert.ok(!missing.includes("correo"));
    assert.equal(missing.length, 19);
});

// --- One label per conversation (2026-12-08) ---

test("every label and attribute has a readable description (at most CATALOG_DESCRIPTION_MAX)", () => {
    for (const item of [...SIMPLIA_LABELS, ...SIMPLIA_ATTRIBUTES]) {
        const name = item.title ?? item.key;
        assert.ok(item.description.trim().length > 20, `description too short for ${name}`);
        assert.ok(item.description.length <= CATALOG_DESCRIPTION_MAX, `description too long for ${name} (${item.description.length})`);
    }
});

test("the catalog covers every label of the label policy", () => {
    const { POLICY_LABELS } = jiti("../../supabase/functions/_shared/label-policy.ts");
    assert.deepEqual([...POLICY_LABELS].sort(), SIMPLIA_LABELS.map((label) => label.title).sort());
});

test("en_historial is a CONVERSATION checkbox: a returning customer's new lead must not inherit it", () => {
    assert.deepEqual(SIMPLIA_CONVERSATION_ATTRIBUTES.map((attr) => [attr.key, attr.type]), [["en_historial", "checkbox"]]);
    assert.ok(!SIMPLIA_CONTACT_ATTRIBUTES.some((attr) => attr.key === "en_historial"));
    assert.equal(SIMPLIA_ATTRIBUTES.find((attr) => attr.key === "en_historial").model, "conversation_attribute");
    assert.equal(SIMPLIA_ATTRIBUTES.length, 23);
});

test("producto describes what the lead wants to buy, not what it sells", () => {
    const producto = SIMPLIA_CONTACT_ATTRIBUTES.find((attr) => attr.key === "producto");
    assert.match(producto.description, /le interesa al lead/);
    assert.doesNotMatch(producto.description, /^producto que vende/);
});

test("existing accounts: create what is missing and rewrite only a different description", () => {
    const labels = planLabelChanges([
        { id: 1, title: "bienvenida", description: SIMPLIA_LABELS[0].description },
        { id: 2, title: "Interesado", description: "" },
    ]);
    assert.equal(labels.create.length, 10);
    assert.deepEqual(labels.update.map((item) => [item.id, item.spec.title, item.from]), [[2, "interesado", ""]]);

    const existing = toExistingAttributes([
        { id: 7, attribute_key: "producto", attribute_model: "contact_attribute", attribute_description: "producto que vende" },
        { id: 8, attribute_key: "en_historial", attribute_model: 1, attribute_description: "" },
    ]);
    const attributes = planAttributeChanges(existing);
    assert.deepEqual(attributes.update.map((item) => [item.id, item.spec.key]), [[7, "producto"]]);
    assert.ok(attributes.create.some((attr) => attr.key === "en_historial" && attr.model === "conversation_attribute"),
        "a contact attribute named en_historial is not the conversation one");
    assert.equal(attributes.create.length, 22);
});
