import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    templateContentIsValid,
    canPublishVersion,
    canRollbackToVersion,
    PROMPT_BLOCK_LABELS,
    serviceHoursWindowIsValid,
    serviceHoursHasAtLeastOneWindow,
} = jiti("../../src/features/settings/domain/botSettings.ts");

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

test("templateContentIsValid acepta texto literal con marcadores [campo]", () => {
    assert.equal(templateContentIsValid("Hola [nombre], su cita quedó confirmada para el [fecha]."), true);
});

test("templateContentIsValid rechaza contenido demasiado corto", () => {
    assert.equal(templateContentIsValid("Hola"), false);
    assert.equal(templateContentIsValid("   "), false);
});

test("templateContentIsValid rechaza expresiones {{ }} (regla N8N_WORKFLOW §4.2)", () => {
    assert.equal(templateContentIsValid("Hola {{ $json.nombre }}, bienvenido a la clínica."), false);
    assert.equal(templateContentIsValid("Su hora: {{hora}} queda registrada correctamente."), false);
});

test("canPublishVersion: solo un borrador candidate se puede publicar", () => {
    assert.equal(canPublishVersion({ status: "candidate" }), true);
    assert.equal(canPublishVersion({ status: "published" }), false);
    assert.equal(canPublishVersion({ status: "archived" }), false);
    assert.equal(canPublishVersion(null), false);
});

test("canRollbackToVersion: solo una versión archivada se puede restaurar", () => {
    assert.equal(canRollbackToVersion({ status: "archived" }), true);
    assert.equal(canRollbackToVersion({ status: "published" }), false);
    assert.equal(canRollbackToVersion({ status: "candidate" }), false);
});

test("PROMPT_BLOCK_LABELS cubre los 11 block keys del prompt segmentado", () => {
    const expectedKeys = [
        "business_context",
        "objective_config",
        "locations_block",
        "agenda_block",
        "lead_fields_block",
        "filters_block",
        "lopdp_block",
        "templates_block",
        "variables_block",
        "faq_products_block",
        "compiled_prompt",
    ];
    for (const key of expectedKeys) {
        assert.ok(typeof PROMPT_BLOCK_LABELS[key] === "string" && PROMPT_BLOCK_LABELS[key].length > 0, `falta label para ${key}`);
    }
});

test("serviceHoursWindowIsValid: una ventana deshabilitada siempre es válida", () => {
    assert.equal(serviceHoursWindowIsValid({ enabled: false, start: "", end: "" }), true);
});

test("serviceHoursWindowIsValid: una ventana habilitada exige HH:MM válido", () => {
    assert.equal(serviceHoursWindowIsValid({ enabled: true, start: "09:00", end: "18:00" }), true);
    assert.equal(serviceHoursWindowIsValid({ enabled: true, start: "25:00", end: "18:00" }), false);
    assert.equal(serviceHoursWindowIsValid({ enabled: true, start: "", end: "18:00" }), false);
});

test("serviceHoursHasAtLeastOneWindow: rechaza que los 7 días estén apagados", () => {
    const allDisabled = {
        monday: { enabled: false, start: "09:00", end: "18:00" },
        tuesday: { enabled: false, start: "09:00", end: "18:00" },
        wednesday: { enabled: false, start: "09:00", end: "18:00" },
        thursday: { enabled: false, start: "09:00", end: "18:00" },
        friday: { enabled: false, start: "09:00", end: "18:00" },
        saturday: { enabled: false, start: "09:00", end: "13:00" },
        sunday: { enabled: false, start: "09:00", end: "13:00" },
    };
    assert.equal(serviceHoursHasAtLeastOneWindow(allDisabled), false);
    assert.equal(serviceHoursHasAtLeastOneWindow({ ...allDisabled, wednesday: { ...allDisabled.wednesday, enabled: true } }), true);
    assert.equal(serviceHoursHasAtLeastOneWindow({ ...allDisabled, monday: { ...allDisabled.monday, enabled: true } }), true);
});
