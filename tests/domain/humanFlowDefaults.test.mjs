import assert from "node:assert/strict";
import path from "node:path";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": path.resolve("src") } });
const {
    DEFAULT_TAG_CONFIG,
    normalizeTagConfig,
    pruneTagConfigToAvailableLabels,
} = jiti("../../src/domain/dashboard/tagConfig.ts");

// Las 10 etiquetas que ensureChatwootLabels aprovisiona en cada activación.
const PROVISIONED_LABELS = [
    "bienvenida", "solicita_informacion", "interesado", "desinteresado", "cita_agendada",
    "tiene_dudas", "venta_exitosa", "seguimiento_humano", "cita_agendada_humano", "venta_perdida",
];

// Forma EXACTA de cw.dashboard_tag_settings en producción: nadie abrió nunca el
// panel de flujo humano, así que los destinos quedaron en "" y los campos sin
// escribir. Desde que "Configurar flujo humano" es admin-view-as-only, el
// negocio ya no tiene dónde arreglarlo — estos defaults son el único camino.
const STORED_IN_PRODUCTION = {
    humanAppointmentTargetLabel: "",
    humanSaleTargetLabel: "",
    humanAppointmentFieldKeys: null,
    humanSaleFieldKeys: null,
};

// --- Regresión 1: los campos vacíos bloqueaban marcar cita/venta -----------

{
    const config = normalizeTagConfig(STORED_IN_PRODUCTION);
    assert.deepEqual(
        config.humanAppointmentFieldKeys,
        ["fecha_visita", "hora_visita"],
        "sin campos de cita, openAppointmentDialog aborta con 'Configura primero los campos…'",
    );
    assert.deepEqual(
        config.humanSaleFieldKeys,
        ["monto_operacion", "fecha_monto_operacion"],
        "sin campos de venta, openOperationDialog aborta igual",
    );
}

// --- Regresión 2: el destino "" guardaba nextLabels: [""] silenciosamente ---

{
    const config = normalizeTagConfig(STORED_IN_PRODUCTION);
    assert.equal(
        config.humanAppointmentTargetLabel,
        "cita_agendada_humano",
        "una cadena vacía guardada significa 'nunca se configuró', no 'sin etiqueta'",
    );
    assert.equal(config.humanSaleTargetLabel, "venta_exitosa");
}

{
    // La poda contra las etiquetas reales no debe volver a vaciarlo.
    const pruned = pruneTagConfigToAvailableLabels(STORED_IN_PRODUCTION, PROVISIONED_LABELS);
    assert.equal(pruned.humanAppointmentTargetLabel, "cita_agendada_humano");
    assert.equal(pruned.humanSaleTargetLabel, "venta_exitosa");
    assert.deepEqual(pruned.humanAppointmentFieldKeys, ["fecha_visita", "hora_visita"]);
    assert.deepEqual(pruned.humanSaleFieldKeys, ["monto_operacion", "fecha_monto_operacion"]);
}

{
    // Nunca se puede guardar una etiqueta vacía: sería un cambio de estado que
    // no cambia nada y que el usuario ve como "no se guardó".
    for (const stored of [{}, { humanAppointmentTargetLabel: "   " }, { humanAppointmentTargetLabel: null }]) {
        const pruned = pruneTagConfigToAvailableLabels(stored, PROVISIONED_LABELS);
        assert.ok(
            pruned.humanAppointmentTargetLabel.trim(),
            `el destino de cita nunca queda vacío (entrada: ${JSON.stringify(stored)})`,
        );
        assert.ok(pruned.humanSaleTargetLabel.trim(), "el destino de venta nunca queda vacío");
    }
}

{
    // Una elección explícita del admin (view-as) sigue mandando sobre el default.
    const custom = pruneTagConfigToAvailableLabels(
        { humanAppointmentTargetLabel: "cita_agendada", humanSaleTargetLabel: "venta_exitosa" },
        PROVISIONED_LABELS,
    );
    assert.equal(custom.humanAppointmentTargetLabel, "cita_agendada", "el default no pisa lo configurado a mano");
}

// --- Los defaults tienen que existir de verdad en Chatwoot -----------------

{
    const available = new Set(PROVISIONED_LABELS);
    assert.ok(
        available.has(DEFAULT_TAG_CONFIG.humanAppointmentTargetLabel),
        "el destino de cita por defecto debe ser una de las 10 etiquetas aprovisionadas",
    );
    assert.ok(available.has(DEFAULT_TAG_CONFIG.humanSaleTargetLabel));
    for (const label of [...DEFAULT_TAG_CONFIG.appointmentTags, ...DEFAULT_TAG_CONFIG.saleTags,
        ...DEFAULT_TAG_CONFIG.sqlTags, ...DEFAULT_TAG_CONFIG.unqualifiedTags]) {
        assert.ok(available.has(label), `el embudo estándar usa "${label}", que debe estar aprovisionada`);
    }
}

// --- Regresión 3: TODO array activo está en [] en producción ---------------
// cw.dashboard_tag_settings guarda las sugerencias autodescubiertas en
// autoTagGroups y deja los arrays activos en []. Como [] es un array,
// normalizeTagArray lo respetaba y DEFAULT_TAG_CONFIG no se aplicaba nunca:
// embudo sin etiquetas, colas de Seguimiento vacías con "Sin estados
// configurados", y Calidad sin scoreAppointmentLabels.

// Copia literal de la fila de producción (cuenta 160227).
const STORED_EVERYTHING_EMPTY = {
    sqlTags: [], saleTags: [], appointmentTags: [], unqualifiedTags: [],
    humanSalesQueueTags: [], humanFollowupQueueTags: [], scoreAppointmentLabels: [],
    humanAppointmentTargetLabel: "", humanSaleTargetLabel: "",
    autoTagGroups: {
        sqlTags: ["bienvenida", "interesado", "solicita_informacion"],
        humanFollowupQueueTags: ["seguimiento_humano"],
    },
};

{
    const config = pruneTagConfigToAvailableLabels(STORED_EVERYTHING_EMPTY, PROVISIONED_LABELS);

    // Embudo: sin esto, Estrategia y Embudo no clasifican ningún lead.
    assert.deepEqual(config.sqlTags, ["interesado"]);
    assert.deepEqual(config.appointmentTags, ["cita_agendada", "cita_agendada_humano"]);
    assert.deepEqual(config.saleTags, ["venta_exitosa"]);
    assert.deepEqual(config.unqualifiedTags, ["desinteresado"]);

    // Seguimiento: sin esto, ambas colas muestran "Sin estados configurados".
    assert.deepEqual(
        config.humanFollowupQueueTags,
        ["seguimiento_humano"],
        "un lead con seguimiento_humano tiene que entrar a la Cola de Trabajo Diaria",
    );
    assert.deepEqual(config.humanSalesQueueTags, ["cita_agendada", "cita_agendada_humano"]);

    // Calidad.
    assert.ok(config.scoreAppointmentLabels.length > 0, "scoreAppointmentLabels no puede quedar vacío");
}

{
    // Las sugerencias de autoTagGroups NUNCA se promueven a config activa:
    // incluyen etiquetas como "bienvenida" que no son SQL en el estándar.
    const config = pruneTagConfigToAvailableLabels(STORED_EVERYTHING_EMPTY, PROVISIONED_LABELS);
    assert.ok(
        !config.sqlTags.includes("bienvenida"),
        "autoTagGroups es solo sugerencia de descubrimiento, no la config activa",
    );
}

{
    // Una configuración real de Simplia (view-as) manda sobre el default.
    const config = pruneTagConfigToAvailableLabels(
        { sqlTags: ["solicita_informacion"], humanFollowupQueueTags: ["tiene_dudas"] },
        PROVISIONED_LABELS,
    );
    assert.deepEqual(config.sqlTags, ["solicita_informacion"], "un valor no vacío se respeta tal cual");
    assert.deepEqual(config.humanFollowupQueueTags, ["tiene_dudas"]);
}

{
    // Las listas donde vaciar SÍ es una elección legítima siguen respetándose.
    const config = normalizeTagConfig({ excelExportFields: [] });
    assert.deepEqual(
        config.excelExportFields,
        [],
        "desmarcar todas las columnas de export es una elección válida, no 'sin configurar'",
    );
}

console.log("ok - human flow defaults: campos y etiqueta destino resuelven con los datos reales de producción");
