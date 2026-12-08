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
    computeServiceHoursLiveStatus,
} = jiti("../../src/features/sales-assistant/domain/botSettings.ts");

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

test("PROMPT_BLOCK_LABELS cubre los 10 bloques que ve el negocio", () => {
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
    ];
    for (const key of expectedKeys) {
        assert.ok(typeof PROMPT_BLOCK_LABELS[key] === "string" && PROMPT_BLOCK_LABELS[key].length > 0, `falta label para ${key}`);
    }
});

test("compiled_prompt NO tiene etiqueta: no se le muestra al negocio", () => {
    // Es el prompt ya ensamblado (el resto de bloques concatenados más el
    // andamiaje del sistema). El backend lo excluye de compare_prompt_versions
    // para que ni siquiera viaje al navegador; tener etiqueta aquí invitaría a
    // volver a pintarlo. Si algún día se decide mostrarlo, hay que cambiar
    // BLOQUES_INTERNOS en onboarding-bre-api, no solo esta tabla.
    assert.equal(PROMPT_BLOCK_LABELS.compiled_prompt, undefined);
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

// Mismo esqueleto que evalúa n8n en "activation schedule" (N8N_WORKFLOW.md §9.1):
// day-of-week lookup + rango que puede cruzar medianoche.
const allDays = (overrides = {}) => ({
    monday: { enabled: true, start: "09:00", end: "18:00" },
    tuesday: { enabled: true, start: "09:00", end: "18:00" },
    wednesday: { enabled: false, start: "09:00", end: "18:00" },
    thursday: { enabled: true, start: "09:00", end: "18:00" },
    friday: { enabled: true, start: "09:00", end: "18:00" },
    saturday: { enabled: false, start: "09:00", end: "13:00" },
    sunday: { enabled: true, start: "20:00", end: "02:00" },
    timezone: "America/Guayaquil",
    ...overrides,
});

test("computeServiceHoursLiveStatus: dentro del rango normal de un día habilitado", () => {
    // Lunes 2026-07-27 15:00 America/Guayaquil (UTC-5) = 20:00Z.
    const status = computeServiceHoursLiveStatus(allDays(), new Date("2026-07-27T20:00:00Z"));
    assert.equal(status.day, "monday");
    assert.equal(status.timeLabel, "15:00");
    assert.equal(status.withinWindow, true);
});

test("computeServiceHoursLiveStatus: un día deshabilitado nunca está dentro de rango", () => {
    // Miércoles 2026-07-29 15:00 America/Guayaquil = 20:00Z, pero wednesday.enabled=false.
    const status = computeServiceHoursLiveStatus(allDays(), new Date("2026-07-29T20:00:00Z"));
    assert.equal(status.day, "wednesday");
    assert.equal(status.withinWindow, false);
});

test("computeServiceHoursLiveStatus: rango que cruza medianoche (domingo 20:00-02:00)", () => {
    // Domingo 2026-08-02 23:00 America/Guayaquil = 04:00Z del lunes.
    const lateNight = computeServiceHoursLiveStatus(allDays(), new Date("2026-08-03T04:00:00Z"));
    assert.equal(lateNight.day, "sunday");
    assert.equal(lateNight.timeLabel, "23:00");
    assert.equal(lateNight.withinWindow, true);

    // Domingo 2026-08-02 10:00 America/Guayaquil = 15:00Z — fuera del rango 20:00-02:00.
    const midday = computeServiceHoursLiveStatus(allDays(), new Date("2026-08-02T15:00:00Z"));
    assert.equal(midday.withinWindow, false);
});

// 2026-12-08 (Metrovalores): «Asistente activo» con el asistente apagado en 3 de 4 canales. Seis días sin responder ahí.
test("describeChannelsWithAssistantOff: avisa qué canales no responden aunque el asistente esté activo", () => {
    const { describeChannelsWithAssistantOff } = jiti("../../src/features/sales-assistant/domain/botSettings.ts");
    const channel = (name, botEnabled) => ({ name, botEnabled });
    assert.equal(describeChannelsWithAssistantOff([]), null);
    assert.equal(describeChannelsWithAssistantOff([channel("Telegram Test", true)]), null, "todo encendido: sin aviso");
    const metrovalores = describeChannelsWithAssistantOff([
        channel("Simplialeads", false), channel("Metrovalores Casa de Valores S.A.", false),
        channel("metrovalores", false), channel("Telegram Test", true),
    ]);
    assert.equal(metrovalores.title, "El asistente está apagado en 3 de 4 canales");
    assert.match(metrovalores.detail, /^En «Simplialeads», «Metrovalores Casa de Valores S\.A\.» y «metrovalores» no responde/);
    assert.match(metrovalores.detail, /Integraciones → Canales/);
    assert.equal(describeChannelsWithAssistantOff([channel("Web", false)]).title, "El asistente está apagado en todos tus canales");
    const one = describeChannelsWithAssistantOff([channel("Instagram", false), channel("Web", true)]);
    assert.equal(one.title, "El asistente está apagado en 1 canal");
    assert.match(one.detail, /^En «Instagram» no responde/);
    assert.match(describeChannelsWithAssistantOff([channel("  ", false), channel("Web", true)]).detail, /«Sin nombre»/);
});
