// Regresiones del matcher determinístico del bot BRE (supabase/functions/_shared/bre-matcher.ts).
//
// Por qué existe este archivo: el matcher decide la etiqueta de pipeline que se
// escribe en el Chatwoot del negocio. Cuando falla NO lanza ningún error — solo
// etiqueta mal, en silencio, y el negocio ve un embudo equivocado. Los casos de
// abajo son mensajes reales del bot en producción.
//
// Clasificación oficial por plantilla: docs/ajustes/PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md
// (aprobada 2026-08-24, reemplaza al criterio anterior de este mismo archivo).

import assert from "node:assert/strict";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const {
    extractTemplatePhrases,
    inferMatcherStageForTemplate,
    buildMatcherConfigFromTemplates,
    classifyAgentMessage,
    normalizeMatcherText,
    hasExplicitCommercialIntent,
} = jiti("../../supabase/functions/_shared/bre-matcher.ts");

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

const LOPDP = "¡Recuerde [nombre]! Al registrar sus datos, está aceptando que sean tratados conforme a la Ley Orgánica de Protección de Datos Personales (LOPDP) de Ecuador. Puede solicitar el acceso, corrección o eliminación de sus datos en cualquier momento.";
const LOPDP_RENDERED = LOPDP.replace("[nombre]", "");

const appointmentTemplates = [
    { name: "PLANTILLA_LOPDP", content: `${LOPDP}\\n` },
    { name: "PLANTILLA_NO_INTERES", content: `Apreciamos mucho su tiempo [nombre].\\n\nSi en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.\\n\nMonte Midas siempre estará a su disposición.\\n` },
    { name: "PLANTILLA_CLIENTE_TIENE_DUDAS", content: `Entiendo [nombre] que tiene dudas y prefiere conversar con un asesor.\\n\nUno de nuestros agentes se pondrá en contacto con usted muy pronto para asistirle directamente.\\n` },
    { name: "PLANTILLA_BIENVENIDA_CON_DATOS", content: `${LOPDP}\\n\n✅ Perfecto [nombre], ya tengo sus datos iniciales.\\n\nAhora puedo ayudarle a elegir la sede y revisar una fecha y hora disponible para su cita.\\n` },
    { name: "PLANTILLA_UBICACIONES_CON_CIUDAD", content: `Con mucho gusto [nombre]. Estas son nuestras sedes en {zona_o_ciudad}:\\n\n{listado_agencias_con_formato}\\n\n¿En qué sedes desea agendar su cita?\\n` },
    { name: "PLANTILLA_REFERENCIA_MATCH", content: `¡Gracias por compartir su ubicación [nombre]!\\n\nPor la referencia que nos da, la sede más cercana sería:\\n\n• Agencia Ofelia\\nDirección: Av. Diego de Vásquez\\nHorario: 10:00 - 18:00\\nGoogle Maps: [link]\\n\n¿Desea agendar su cita en esta sede?\\n` },
    { name: "PLANTILLA_VISITA_SIN_CITA", content: `Comprendo perfectamente [nombre].\\n\nPuede acercarse directamente a cualquiera de nuestras sedes en el horario de atención.\\n\nSin embargo, le recomiendo agendar su cita para asegurar una atención más rápida y organizada.\\n` },
    { name: "PLANTILLA_CLIENTE_INTERESADO", content: `¡Qué bueno saber que le interesa [nombre]!\\n\nPara ayudarle a agendar correctamente, necesito confirmar la sede donde desea atenderse.\\n\n¿En cuál de nuestras sedes le gustaría agendar su cita?\\n` },
    { name: "PLANTILLA_DATOS_CITA", content: `📅 ¡Monte Midas! Encantados de atenderle [nombre]\\n\nPara agendar su cita y brindarle una atención segura y personalizada, necesitamos los siguientes datos:\\n\n• Nombre y Apellido\\n• Fecha de Visita\\n• Hora de Visita\\n` },
    { name: "PLANTILLA_DATOS_INCOMPLETOS", content: `¡Gracias por compartir su información [nombre]!\\n\nPara dejar todo listo, aún necesito:\\n\n• La fecha en que desea visitarnos\\n• La hora en que desea visitarnos\\n` },
    { name: "PLANTILLA_CONFIRMACION", content: `${LOPDP}\\n\n✅ Hemos recibido todos sus datos, le agradecemos mucho [nombre].\\n\n¡Su cita ha sido agendada con éxito!\\n\nLe esperamos el [fecha] a las [hora] en la sedes [agencia].\\n` },
];

const meetingTemplates = [
    { name: "PLANTILLA_LOPDP", content: `${LOPDP}\\n` },
    { name: "PLANTILLA_PEDIR_UBICACION_REUNION", content: `Para coordinar correctamente el horario de la reunión, ¿desde qué ciudad y país se conectará?\\n\nEjemplos:\\nQuito, Ecuador\\n` },
    { name: "PLANTILLA_MOSTRAR_HORARIOS", content: `Tengo estos horarios disponibles para una reunión de 30 minutos:\\n\n[lista_horarios]\\n\n¿Cuál prefiere?\\n` },
    { name: "PLANTILLA_DATOS_REUNION", content: `¡Simplia! Encantados de atenderle [nombre]\\n\nPara agendar su reunion y brindarle una atención segura y personalizada, necesitamos los siguientes datos:\\n\n• Nombre y Apellido\\n• Fecha de Reunión\\n• Hora de Reunión\\n` },
    { name: "PLANTILLA_CONSULTA_SIN_REUNIONES", content: `Actualmente no veo reuniones agendadas a su nombre.\\n\nSi desea, puedo ayudarle a agendar una nueva reunión comercial con el equipo de Simplia.\\n` },
    { name: "PLANTILLA_CANCELACION_ABORTADA", content: `Perfecto [nombre]. No se realizará ningún cambio sobre su reunión.\\n\nSu reunión se mantiene como estaba agendada.\\n` },
    { name: "PLANTILLA_CONFIRMACION_REUNION", content: `${LOPDP}\\n\nListo, [nombre_apellido]. Su reunión ha sido registrada correctamente.\\n\n🎥 Plataforma: Google Meet\\n📩 Invitación enviada a: [correo]\\n` },
];

const appointmentGroups = buildMatcherConfigFromTemplates(appointmentTemplates, true);
const meetingGroups = buildMatcherConfigFromTemplates(meetingTemplates, false);

// --- extracción de frases -------------------------------------------------

test("una frase con placeholder intercalado sigue haciendo match con el mensaje ya renderizado", () => {
    const phrases = extractTemplatePhrases("✅ Hemos recibido todos sus datos, le agradecemos mucho [nombre].");
    const rendered = normalizeMatcherText("✅ Hemos recibido todos sus datos, le agradecemos mucho Juan Pereira.");
    // La propiedad que importa: al menos una frase de la plantilla debe seguir
    // siendo substring del mensaje real ya con el nombre resuelto. Antes el
    // placeholder dejaba un hueco ("...mucho .") y nunca hacía match.
    assert.ok(
        phrases.some((phrase) => rendered.includes(normalizeMatcherText(phrase))),
        `ninguna frase hace match con el mensaje renderizado: ${JSON.stringify(phrases)}`,
    );
});

test("los bloques {{ }} no pegan líneas independientes en una sola frase", () => {
    const phrases = extractTemplatePhrases("Primera línea de la plantilla\\n{{ $('Webhook').first().json.x }}\\nSegunda línea de la plantilla");
    assert.ok(phrases.includes("Primera línea de la plantilla"));
    assert.ok(phrases.includes("Segunda línea de la plantilla"));
});

// --- clasificación estática por plantilla ---------------------------------

// Revertido el 2026-08-24 (PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md §7.3):
// listar/navegar sedes por ciudad o zona es solo información de ubicación, no
// una acción hacia agendar. Habían pasado a `interesado` el 2026-08-03 por una
// interpretación propia del matcher que el documento aprobado revierte.
test("citas: mostrar/listar sedes por ciudad o zona es solicita_informacion, no interesado", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_UBICACIONES_CON_CIUDAD", content: "Estas son nuestras sedes:" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CIUDADES", content: "¿Desde qué ciudad nos escribe?" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA", content: "Su zona corresponde a:" }, true), "solicita_informacion");
});

test("PLANTILLA_AGRADECIMIENTO_UTIL es solicita_informacion, no interesado", () => {
    // Es un cierre genérico de una interacción informativa ("me alegra haber
    // podido ayudar con la información que necesita") — sin avance comercial
    // confirmado, mismo caso que PLANTILLA_AGRADECIMIENTO_LIMITADO.
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_AGRADECIMIENTO_UTIL", content: "Con mucho gusto." }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_AGRADECIMIENTO_UTIL", content: "Con mucho gusto." }, false), "solicita_informacion");
});

test("PLANTILLA_LEAD_CALIFICADO es solicita_informacion (la etiqueta se activa en el turno siguiente, no al enviarla)", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_LEAD_CALIFICADO", content: "" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_LEAD_CALIFICADO", content: "" }, false), "solicita_informacion");
});

// --- plantillas condicionales: PLANTILLA_REFERENCIA_MATCH / PLANTILLA_VISITA_SIN_CITA ---
//
// Su etapa BASE sigue siendo `interesado` (así lo asigna inferMatcherStageForTemplate,
// ver appointmentInterestedTemplates), pero solo cuentan como tal en runtime si el
// último mensaje del USUARIO también muestra intención comercial explícita —
// PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md §7.2: "Consultar cuál sede
// queda cerca no es suficiente" / "No marca si solo pregunta si se puede
// acudir sin cita".

test("hasExplicitCommercialIntent detecta frases de avance y no falsos positivos obvios", () => {
    assert.equal(hasExplicitCommercialIntent("sí quiero agendar en esa sede"), true);
    assert.equal(hasExplicitCommercialIntent("dale, agendemos"), true);
    assert.equal(hasExplicitCommercialIntent("¿dónde queda la más cercana?"), false);
    assert.equal(hasExplicitCommercialIntent("¿puedo ir sin cita?"), false);
    // Ejemplo textual de DEFINICION_OPERATIVA_SQL_v2.0.md §9.
    assert.equal(hasExplicitCommercialIntent("Me interesa el plan premium. Quiero que un asesor me llame hoy."), true);
    assert.equal(hasExplicitCommercialIntent("Me interesa."), false);
});

test("PLANTILLA_REFERENCIA_MATCH: su etapa base sigue siendo interesado", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_REFERENCIA_MATCH", content: "" }, true), "interesado");
});

test("PLANTILLA_VISITA_SIN_CITA: su etapa base sigue siendo interesado", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_VISITA_SIN_CITA", content: "" }, true), "interesado");
});

test("runtime — referencia de sede SIN intención comercial del usuario => solicita_informacion, no interesado", () => {
    const result = classifyAgentMessage(
        `¡Gracias por compartir su ubicación Luis!\nPor la referencia que nos da, la sede más cercana sería:\n• Agencia Ofelia\nDirección: Av. Diego de Vásquez\nHorario: 10:00 - 18:00\n¿Desea agendar su cita en esta sede?`,
        appointmentGroups,
        "¿cuál es la sede más cercana a mi casa?",
    );
    assert.notEqual(result.stage, "interesado");
});

test("runtime — referencia de sede CON intención comercial del usuario => interesado", () => {
    const result = classifyAgentMessage(
        `¡Gracias por compartir su ubicación Luis!\nPor la referencia que nos da, la sede más cercana sería:\n• Agencia Ofelia\nDirección: Av. Diego de Vásquez\nHorario: 10:00 - 18:00\n¿Desea agendar su cita en esta sede?`,
        appointmentGroups,
        "sí quiero agendar en esa sede",
    );
    assert.equal(result.stage, "interesado");
});

test("runtime — pregunta sobre visitar sin cita, SIN intención de visitar => no interesado", () => {
    const result = classifyAgentMessage(
        `Comprendo perfectamente Luis.\nPuede acercarse directamente a cualquiera de nuestras sedes en el horario de atención.\nSin embargo, le recomiendo agendar su cita para asegurar una atención más rápida y organizada.`,
        appointmentGroups,
        "¿puedo ir sin cita?",
    );
    assert.notEqual(result.stage, "interesado");
});

// --- PLANTILLA_CLIENTE_INTERESADO también pasa a ser condicional (2026-08-25) ---
// DEFINICION_OPERATIVA_SQL_v2.0.md §6/§9: "Me interesa." suelto es ambiguo y NO
// debe marcar SQL; solo cuenta si el mensaje del usuario trae un disparador claro.

test("PLANTILLA_CLIENTE_INTERESADO: su etapa base sigue siendo interesado", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CLIENTE_INTERESADO", content: "" }, true), "interesado");
});

test("runtime — 'me interesa' suelto, sin disparador claro => no interesado", () => {
    const result = classifyAgentMessage(
        `¡Qué bueno saber que le interesa Luis!\n¿En cuál de nuestras sedes le gustaría agendar su cita?`,
        appointmentGroups,
        "me interesa",
    );
    assert.notEqual(result.stage, "interesado");
});

test("runtime — interés con disparador comercial explícito => interesado", () => {
    const result = classifyAgentMessage(
        `¡Qué bueno saber que le interesa Luis!\n¿En cuál de nuestras sedes le gustaría agendar su cita?`,
        appointmentGroups,
        "me interesa el plan premium, quiero que me llamen hoy",
    );
    assert.equal(result.stage, "interesado");
});

test("runtime — expresa intención real de visitar => interesado", () => {
    const result = classifyAgentMessage(
        `Comprendo perfectamente Luis.\nPuede acercarse directamente a cualquiera de nuestras sedes en el horario de atención.\nSin embargo, le recomiendo agendar su cita para asegurar una atención más rápida y organizada.`,
        appointmentGroups,
        "quiero ir mañana en la tarde",
    );
    assert.equal(result.stage, "interesado");
});

test("citas: consultar/cancelar citas propias sigue siendo solicita_informacion", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_MIS_CITAS", content: "" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_SIN_CITAS", content: "" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR", content: "" }, true), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_NUMERO_OBLIGATORIO", content: "" }, true), "solicita_informacion");
});

test("citas: sedes sin cobertura son desinteresado, no interesado", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_UBICACIONES_SIN_CIUDAD", content: "" }, true), "desinteresado");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CIUDAD_SIN_AGENCIA", content: "" }, true), "desinteresado");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_UBICACION_DESCONOCIDA", content: "" }, true), "desinteresado");
});

test("citas: el detalle de UNA sede con dirección/horario + invitación a agendar es interesado", () => {
    const stage = inferMatcherStageForTemplate({
        name: "PLANTILLA_SEDE_DETALLE_AD_HOC",
        content: "Dirección: Av. Diego de Vásquez. Horario: 10:00 - 18:00. ¿Desea agendar su cita en esta sede?",
    }, true);
    assert.equal(stage, "interesado");
});

test("reuniones: mostrar horarios y pedir datos son interesado; consultas son solicita_informacion", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_MOSTRAR_HORARIOS", content: "" }, false), "interesado");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_DATOS_REUNION", content: "" }, false), "interesado");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_PEDIR_UBICACION_REUNION", content: "" }, false), "interesado");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CONSULTA_SIN_REUNIONES", content: "" }, false), "solicita_informacion");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CANCELACION_ABORTADA", content: "" }, false), "solicita_informacion");
});

test("confirmaciones son cita_agendada y las dudas tiene_dudas en ambos objetivos", () => {
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CONFIRMACION", content: "" }, true), "cita_agendada");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CONFIRMACION_REUNION", content: "" }, false), "cita_agendada");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CLIENTE_TIENE_DUDAS", content: "" }, true), "tiene_dudas");
    assert.equal(inferMatcherStageForTemplate({ name: "PLANTILLA_CLIENTE_TIENE_DUDAS", content: "" }, false), "tiene_dudas");
});

// --- el aviso legal compartido no puede secuestrar la clasificación -------

test("PLANTILLA_LOPDP no entra al matcher como regla propia (es un fragmento incrustado)", () => {
    const allTemplates = Object.values(appointmentGroups).flat().map((rule) => rule.template);
    assert.ok(!allTemplates.includes("PLANTILLA_LOPDP"), `LOPDP no debería ser una regla: ${allTemplates.join(", ")}`);
});

test("un saludo que incluye el aviso legal NO se etiqueta como cita_agendada", () => {
    // Bug real: el aviso legal va literal dentro de la bienvenida Y de la
    // confirmación; como cita_agendada tiene la prioridad más alta, cualquier
    // mensaje con ese párrafo se etiquetaba como cita agendada.
    const result = classifyAgentMessage(
        `${LOPDP_RENDERED}\n✅ Perfecto Luis Gomez, ya tengo sus datos iniciales.\nAhora puedo ayudarle a elegir la sede y revisar una fecha y hora disponible para su cita.`,
        appointmentGroups,
    );
    assert.notEqual(result.stage, "cita_agendada");
    assert.equal(result.stage, "bienvenida");
});

test("sin ninguna frase distintiva el fallback es solicita_informacion, nunca cita_agendada", () => {
    const result = classifyAgentMessage(LOPDP_RENDERED, appointmentGroups);
    assert.equal(result.stage, "solicita_informacion");
});

// --- mensajes reales del bot en producción --------------------------------

const runtimeCases = [
    {
        label: "citas: confirmación real",
        groups: appointmentGroups,
        expect: "cita_agendada",
        msg: `${LOPDP_RENDERED}\n✅ Hemos recibido todos sus datos, le agradecemos mucho Juan Pereira.\n¡Su cita ha sido agendada con éxito!\nLe esperamos el 2026-08-03 a las 10:00 en la sedes Agencia Quitumbe.`,
    },
    {
        // Listar sedes por ciudad/zona es solo navegación de ubicación, no una
        // acción hacia agendar: solicita_informacion (revertido 2026-08-24).
        label: "citas: listado de sedes por nombre",
        groups: appointmentGroups,
        expect: "solicita_informacion",
        msg: `📍 Con mucho gusto Luis Gomez. Estas son nuestras sedes en quito sur:\n• Agencia Marianitas\n• Agencia Ofelia\n¿En qué sedes desea agendar su cita?`,
    },
    {
        // El fallback por contenido (ninguna plantilla conocida hizo match) exige
        // el mismo requisito de intención comercial que PLANTILLA_REFERENCIA_MATCH,
        // por ser el mismo caso ambiguo (detalle de sede + "agendar").
        label: "citas: detalle completo de una sede (fallback por contenido, con intención confirmada)",
        groups: appointmentGroups,
        expect: "interesado",
        msg: `📍 La Agencia Ofelia se ubica en:\nDirección: Av. Diego de Vásquez de Cepeda y Bellavista.\nHorario de atención:\n• Lunes a jueves: 10:00 - 18:00\n¿Desea agendar su cita en esta sede?`,
        userMessage: "sí, quiero agendar ahí",
    },
    {
        label: "citas: detalle completo de una sede (fallback por contenido, SIN intención) => solicita_informacion",
        groups: appointmentGroups,
        expect: "solicita_informacion",
        msg: `📍 La Agencia Ofelia se ubica en:\nDirección: Av. Diego de Vásquez de Cepeda y Bellavista.\nHorario de atención:\n• Lunes a jueves: 10:00 - 18:00\n¿Desea agendar su cita en esta sede?`,
        userMessage: "¿cuál es la sede más cercana?",
    },
    {
        label: "citas: pedir datos de la cita",
        groups: appointmentGroups,
        expect: "interesado",
        msg: `📅 ¡Monte Midas! Encantados de atenderle Luis Gomez\nPara agendar su cita y brindarle una atención segura y personalizada, necesitamos los siguientes datos:\n• Nombre y Apellido\n• Fecha de Visita\n• Hora de Visita`,
    },
    {
        label: "citas: datos incompletos",
        groups: appointmentGroups,
        expect: "interesado",
        msg: `¡Gracias por compartir su información Jheol Suarez!\nPara dejar todo listo, aún necesito:\n• La fecha en que desea visitarnos\n• La hora en que desea visitarnos`,
    },
    {
        label: "citas: cliente tiene dudas",
        groups: appointmentGroups,
        expect: "tiene_dudas",
        msg: `Entiendo Luis que tiene dudas y prefiere conversar con un asesor.\nUno de nuestros agentes se pondrá en contacto con usted muy pronto para asistirle directamente.`,
    },
    {
        label: "citas: no interés",
        groups: appointmentGroups,
        expect: "desinteresado",
        msg: `Apreciamos mucho su tiempo Luis.\nSi en otra ocasión desea conocer más sobre nuestros servicios, será un placer atenderle.\nMonte Midas siempre estará a su disposición.`,
    },
    {
        label: "reuniones: mostrar horarios",
        groups: meetingGroups,
        expect: "interesado",
        msg: `Tengo estos horarios disponibles para una reunión de 30 minutos:\n1. Martes 5 de agosto, 09:00\n¿Cuál prefiere?`,
    },
    {
        label: "reuniones: pedir ubicación",
        groups: meetingGroups,
        expect: "interesado",
        msg: `Para coordinar correctamente el horario de la reunión, ¿desde qué ciudad y país se conectará?\nEjemplos:\nQuito, Ecuador`,
    },
    {
        label: "reuniones: sin reuniones agendadas",
        groups: meetingGroups,
        expect: "solicita_informacion",
        msg: `Actualmente no veo reuniones agendadas a su nombre.\nSi desea, puedo ayudarle a agendar una nueva reunión comercial con el equipo de Simplia.`,
    },
    {
        label: "reuniones: confirmación",
        groups: meetingGroups,
        expect: "cita_agendada",
        msg: `${LOPDP_RENDERED}\nListo, Ana Torres. Su reunión ha sido registrada correctamente.\n🎥 Plataforma: Google Meet\n📩 Invitación enviada a: ana@test.com`,
    },
];

for (const testCase of runtimeCases) {
    test(`runtime — ${testCase.label} => ${testCase.expect}`, () => {
        const result = classifyAgentMessage(testCase.msg, testCase.groups, testCase.userMessage || "");
        assert.equal(
            result.stage,
            testCase.expect,
            `esperaba ${testCase.expect}, obtuvo ${result.stage} (via ${result.via}, plantilla ${result.template})`,
        );
    });
}
