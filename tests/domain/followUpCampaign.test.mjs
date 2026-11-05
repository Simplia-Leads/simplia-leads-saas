import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    DEFAULT_CAMPAIGN_SETTINGS,
    MAX_HANDOFF_DELAY_MINUTES,
    PIPELINE_STAGES,
    PIPELINE_STAGE_LABELS,
    TERMINAL_PIPELINE_STAGES,
    campaignSettingsAreValid,
    formatDelayLabel,
    messagesPerUnansweredLead,
    validateCampaignSettings,
} = jiti("../../src/domain/campaigns/followUpCampaign.ts");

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

/** Una campaña lista para activarse, sobre la que cada caso rompe una sola cosa. */
const valid = {
    ...DEFAULT_CAMPAIGN_SETTINGS,
    enabled: true,
    step1Message: "¿Seguimos? Quedo atento a tu respuesta.",
    step2Message: "Te recuerdo que puedo ayudarte a agendar cuando gustes.",
};

test("los valores por defecto (20 min / 3 h / 16 h) son válidos mientras la campaña esté apagada", () => {
    assert.equal(campaignSettingsAreValid(DEFAULT_CAMPAIGN_SETTINGS), true);
});

test("una campaña completa y activa es válida", () => {
    assert.deepEqual(validateCampaignSettings(valid), {});
});

test("los pasos tienen que ir en orden: primero, segundo, traspaso", () => {
    assert.ok(validateCampaignSettings({ ...valid, step2DelayMinutes: 20 }).step2DelayMinutes);
    assert.ok(validateCampaignSettings({ ...valid, step2DelayMinutes: 10 }).step2DelayMinutes);
    assert.ok(validateCampaignSettings({ ...valid, handoffDelayMinutes: 100 }).handoffDelayMinutes);
});

test("el primer recordatorio no puede salir antes de 5 minutos", () => {
    assert.ok(validateCampaignSettings({ ...valid, step1DelayMinutes: 4, quietRecentMinutes: 0 }).step1DelayMinutes);
    // Con el mínimo (5 min) hay que bajar también la espera anti-interrupción:
    // con la de por defecto (15) las dos condiciones se excluirían.
    assert.deepEqual(validateCampaignSettings({ ...valid, step1DelayMinutes: 5, quietRecentMinutes: 3 }), {});
});

test("el traspaso se topa en 20 h para no rozar la ventana de 24 h de WhatsApp", () => {
    assert.deepEqual(validateCampaignSettings({ ...valid, handoffDelayMinutes: MAX_HANDOFF_DELAY_MINUTES }), {});
    const error = validateCampaignSettings({ ...valid, handoffDelayMinutes: MAX_HANDOFF_DELAY_MINUTES + 1 });
    assert.ok(error.handoffDelayMinutes);
    assert.match(error.handoffDelayMinutes, /24 horas/);
});

test("el margen de envío y la espera anti-interrupción tienen límites", () => {
    assert.ok(validateCampaignSettings({ ...valid, graceMinutes: 4 }).graceMinutes);
    assert.ok(validateCampaignSettings({ ...valid, graceMinutes: 61 }).graceMinutes);
    assert.deepEqual(validateCampaignSettings({ ...valid, graceMinutes: 60 }), {});
    assert.ok(validateCampaignSettings({ ...valid, quietRecentMinutes: -1 }).quietRecentMinutes);
    assert.ok(validateCampaignSettings({ ...valid, quietRecentMinutes: 121 }).quietRecentMinutes);
    assert.deepEqual(validateCampaignSettings({ ...valid, quietRecentMinutes: 0 }), {});
});

test("la espera anti-interrupción no puede alcanzar al primer recordatorio", () => {
    // Si la espera fuese >= al primer recordatorio, las dos condiciones se
    // excluyen y la campaña no enviaría NUNCA nada, sin error visible.
    // Los valores por defecto (20 y 15) ya lo cumplen.
    assert.deepEqual(validateCampaignSettings(DEFAULT_CAMPAIGN_SETTINGS), {});
    const igual = validateCampaignSettings({ ...valid, step1DelayMinutes: 20, quietRecentMinutes: 20 });
    assert.ok(igual.quietRecentMinutes);
    assert.match(igual.quietRecentMinutes, /nunca/);
    assert.ok(validateCampaignSettings({ ...valid, step1DelayMinutes: 20, quietRecentMinutes: 30 }).quietRecentMinutes);
    assert.deepEqual(validateCampaignSettings({ ...valid, step1DelayMinutes: 20, quietRecentMinutes: 19 }), {});
});

test("los minutos tienen que ser enteros: 20.5 no es un retraso válido", () => {
    assert.ok(validateCampaignSettings({ ...valid, step1DelayMinutes: 20.5 }).step1DelayMinutes);
    assert.ok(validateCampaignSettings({ ...valid, graceMinutes: Number.NaN }).graceMinutes);
});

test("activar exige los dos mensajes; apagada se pueden guardar los tiempos sin textos", () => {
    const sinTextos = { ...valid, step1Message: "   ", step2Message: "" };
    const errores = validateCampaignSettings(sinTextos);
    assert.ok(errores.step1Message);
    assert.ok(errores.step2Message);
    assert.deepEqual(validateCampaignSettings({ ...sinTextos, enabled: false }), {});
});

test("por defecto se les escribe a los recién llegados, a los que preguntan y a los interesados", () => {
    // `interesado` desde 2026-11-05: son los más valiosos. Nunca a quien dijo que no le interesa ni a quien ya agendó.
    assert.deepEqual(DEFAULT_CAMPAIGN_SETTINGS.eligibleStages, ['bienvenida', 'solicita_informacion', 'interesado']);
});

test("hay que elegir al menos un tipo de lead", () => {
    const error = validateCampaignSettings({ ...valid, eligibleStages: [] });
    assert.ok(error.eligibleStages);
    assert.match(error.eligibleStages, /al menos un/);
});

test("no se aceptan etapas que no existen en el embudo", () => {
    assert.ok(validateCampaignSettings({ ...valid, eligibleStages: ["inventada"] }).eligibleStages);
});

test("las 6 etapas del embudo tienen etiqueta y explicación para el negocio", () => {
    // Si el matcher añade una etapa y aquí no está, el formulario la mostraría
    // en blanco o la ocultaría sin que nadie se entere.
    for (const stage of PIPELINE_STAGES) {
        assert.ok(PIPELINE_STAGE_LABELS[stage]?.label, `falta la etiqueta de ${stage}`);
        assert.ok(PIPELINE_STAGE_LABELS[stage]?.hint, `falta la explicación de ${stage}`);
    }
    assert.equal(PIPELINE_STAGES.length, 6);
    // Las terminales tienen que ser un subconjunto real del vocabulario.
    assert.ok(TERMINAL_PIPELINE_STAGES.every((stage) => PIPELINE_STAGES.includes(stage)));
    // Ninguna terminal puede venir marcada por defecto.
    assert.ok(TERMINAL_PIPELINE_STAGES.every((stage) => !DEFAULT_CAMPAIGN_SETTINGS.eligibleStages.includes(stage)));
});

test("formatDelayLabel traduce minutos a algo legible", () => {
    assert.equal(formatDelayLabel(20), "20 min");
    assert.equal(formatDelayLabel(59), "59 min");
    assert.equal(formatDelayLabel(60), "1 h");
    assert.equal(formatDelayLabel(180), "3 h");
    assert.equal(formatDelayLabel(150), "2 h 30 min");
    assert.equal(formatDelayLabel(960), "16 h");
    assert.equal(formatDelayLabel(-1), "—");
});

test("messagesPerUnansweredLead cuenta solo lo que se factura: el traspaso no envía nada", () => {
    assert.equal(messagesPerUnansweredLead(valid), 2);
    assert.equal(messagesPerUnansweredLead({ ...valid, step2Message: "  " }), 1);
    assert.equal(messagesPerUnansweredLead(DEFAULT_CAMPAIGN_SETTINGS), 0);
});
