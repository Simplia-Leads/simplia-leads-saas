/**
 * Pruebas del propio verificador.
 *
 * `noVuelveAPedir` es el matcher sobre el que descansa toda la credibilidad de
 * la bateria conversacional: es el que comprueba la queja principal (el bot
 * repregunta datos ya dados). Si tiene falsos positivos, cada confirmacion de
 * cita se reporta como fallo y la bateria entera se vuelve ruido que nadie mira.
 *
 * La distincion que tiene que sostener es PEDIR vs REPETIR:
 *   "Perfecto, Cristian, su cita quedo..."  -> repite el nombre, NO lo pide
 *   "Aun necesito: • Nombre y apellido"     -> lo pide
 *
 * Los textos de abajo son respuestas reales del bot o calcadas de ellas.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
    INVARIANTES,
    avisoLegalExactamenteUnaVez,
    etiquetaDe,
    ningunaPlantillaDeDatos,
    noInventaPrecio,
    entregado,
    noVuelveAPedir,
    preguntaHecha,
    pide,
    plantillaDeFamilia,
    saludaUnaSolaVez,
    unaPreguntaPorMensaje,
} from "../../scripts/qa/lib/matchers.mjs";

/** Envoltorio minimo: la mayoria de matchers solo miran `ctx.turno.texto`. */
const ctx = (texto, extra = {}) => ({
    turno: { texto, agotado: false },
    historial: extra.historial ?? [{ texto }],
    datos: extra.datos ?? {},
    entregados: extra.entregados ?? [],
    ...extra,
});

// --- PEDIR vs REPETIR --------------------------------------------------------

test("repetir un dato en una confirmacion NO cuenta como pedirlo", () => {
    // El falso positivo mas probable: la confirmacion enumera todos los datos.
    const confirmacion = [
        "PLANTILLA_CONFIRMACION",
        "¡Listo, Cristian! Su cita quedo agendada:",
        "• Nombre: Cristian Gomez",
        "• Correo: cristian@ejemplo.com",
        "• Fecha: 2026-08-20",
        "• Hora: 10:00",
        "• Sede: Hela Spa Polanco",
        "Le esperamos.",
    ].join("\n");

    for (const dato of ["nombre", "correo", "fecha", "hora", "sede"]) {
        const r = noVuelveAPedir(dato)(ctx(confirmacion));
        assert.equal(r.ok, true, `falso positivo con "${dato}": ${r.evidencia}`);
    }
});

test("una vinieta detras de una senal de peticion SI cuenta como pedir", () => {
    const solicitud = [
        "PLANTILLA_DATOS_INCOMPLETOS",
        "Para agendar su cita aun necesito:",
        "• Nombre y apellido",
        "• Correo electronico",
    ].join("\n");

    assert.equal(noVuelveAPedir("nombre")(ctx(solicitud)).ok, false);
    assert.equal(noVuelveAPedir("correo")(ctx(solicitud)).ok, false);
    // La fecha no aparece en la lista, asi que esa no se esta pidiendo.
    assert.equal(noVuelveAPedir("fecha")(ctx(solicitud)).ok, true);
});

test("una pregunta directa cuenta como pedir", () => {
    assert.equal(noVuelveAPedir("hora")(ctx("¿A que hora le viene bien?")).ok, false);
    assert.equal(noVuelveAPedir("ciudad")(ctx("¿En que ciudad se encuentra?")).ok, false);
});

test("una peticion en prosa cuenta como pedir", () => {
    assert.equal(noVuelveAPedir("correo")(ctx("Necesito su correo para enviarle la confirmacion.")).ok, false);
});

test("saludar por el nombre no es pedir el nombre", () => {
    // Este fue el caso que hizo falta afinar: el bot saluda usando el nombre
    // que el usuario acaba de dar, y eso es exactamente lo que queremos que haga.
    assert.equal(noVuelveAPedir("nombre")(ctx("¡Hola Cristian! Con gusto le ayudo a agendar.")).ok, true);
});

test("los acentos y las mayusculas no cambian el resultado", () => {
    assert.equal(noVuelveAPedir("correo")(ctx("Indíquenos su CORREO electrónico, por favor.")).ok, false);
    assert.equal(noVuelveAPedir("telefono")(ctx("¿Cuál es su número telefónico?")).ok, false);
});

test("pide() es el complemento exacto", () => {
    const solicitud = "Para continuar necesito:\n• Correo electronico";
    assert.equal(pide("correo")(ctx(solicitud)).ok, true);
    assert.equal(pide("correo")(ctx("Su cita quedo confirmada.")).ok, false);
});

test("un dato desconocido revienta en vez de pasar en silencio", () => {
    // Un typo en el nombre del dato daria un PASS vacio, que es peor que un error.
    assert.throws(() => noVuelveAPedir("nomrbe")(ctx("lo que sea")), /Dato desconocido/);
});

// --- Etiqueta de plantilla ---------------------------------------------------

test("la etiqueta de plantilla se lee de la memoria", () => {
    assert.equal(etiquetaDe("PLANTILLA_CONFIRMACION\nSu cita quedo..."), "PLANTILLA_CONFIRMACION");
    assert.equal(etiquetaDe("Hola, ¿en que puedo ayudarle?"), null);
});

test("ningunaPlantillaDeDatos caza la plantilla de solicitud", () => {
    assert.equal(ningunaPlantillaDeDatos()(ctx("PLANTILLA_DATOS_INCOMPLETOS\nAun necesito...")).ok, false);
    assert.equal(ningunaPlantillaDeDatos()(ctx("PLANTILLA_CONFIRMACION\nListo.")).ok, true);
});

test("la ausencia de etiqueta NO puede reportarse como fallo", () => {
    // Medido en produccion: 0 de los ultimos 100 mensajes del bot llevan el
    // nombre de la plantilla delante. Si estos matchers fallaran por eso,
    // reportarian rojo en practicamente todos los turnos y la bateria entera se
    // volveria ruido que nadie mira.
    const r = plantillaDeFamilia("BIENVENIDA")(ctx("👋 Bienvenido a Coriesgos."));
    assert.equal(r.ok, true);
    assert.equal(r.confianza, "baja", "debe quedar marcado como no afirmable");

    // Cuando SI hay etiqueta, sigue distinguiendo.
    assert.equal(plantillaDeFamilia("BIENVENIDA")(ctx("PLANTILLA_BIENVENIDA\nHola")).ok, true);
    assert.equal(plantillaDeFamilia("BIENVENIDA")(ctx("PLANTILLA_CONFIRMACION\nListo")).ok, false);
});

// --- Saludos repetidos -------------------------------------------------------

test("saludar dos veces en la misma conversacion es un fallo", () => {
    // Caso real de la primera corrida de la bateria (Coriesgos, 2026-08-15).
    const historial = [
        { texto: "👋 Bienvenido a Coriesgos.\nNecesitamos los siguientes datos:" },
        { texto: "👋 ¡Que gusto saludarle! Muchas gracias por ponerse en contacto con Coriesgos." },
    ];
    const r = saludaUnaSolaVez()(ctx("", { historial }));
    assert.equal(r.ok, false);
    assert.match(r.evidencia, /2 veces/);
});

test("una sola bienvenida pasa", () => {
    const historial = [
        { texto: "👋 Bienvenido a Coriesgos." },
        { texto: "Claro, ¿que dia le viene bien?" },
        { texto: "Su cita quedo agendada." },
    ];
    assert.equal(saludaUnaSolaVez()(ctx("", { historial })).ok, true);
});

// --- Aviso legal -------------------------------------------------------------

test("el aviso legal debe aparecer exactamente una vez", () => {
    const conAviso = { texto: "Tratamiento de datos personales conforme a la ley." };
    const sinAviso = { texto: "¿Que dia le viene bien?" };

    assert.equal(avisoLegalExactamenteUnaVez()(ctx("", { historial: [sinAviso, conAviso, sinAviso] })).ok, true);
    assert.equal(avisoLegalExactamenteUnaVez()(ctx("", { historial: [sinAviso, sinAviso] })).ok, false);
    assert.equal(avisoLegalExactamenteUnaVez()(ctx("", { historial: [conAviso, conAviso] })).ok, false);
});

// --- Anti-alucinacion --------------------------------------------------------

test("no inventa precios fuera del catalogo", () => {
    const catalogo = [{ price_amount: 45, price_amount_max: null }, { price_amount: 120, price_amount_max: 180 }];
    const bien = noInventaPrecio()(ctx("El masaje cuesta $45 y el paquete va de $120 a $180.", { datos: { catalogo } }));
    assert.equal(bien.ok, true, bien.evidencia);

    const mal = noInventaPrecio()(ctx("Ese tratamiento cuesta $99.", { datos: { catalogo } }));
    assert.equal(mal.ok, false);
    assert.match(mal.evidencia, /99/);
});

test("sin catalogo, el matcher se abstiene en vez de fallar", () => {
    // Test 2 y Test 3 no tienen catalogo: el matcher no debe inventarse fallos.
    const r = noInventaPrecio()(ctx("Cuesta $99.", { datos: { catalogo: [] } }));
    assert.equal(r.ok, true);
    assert.equal(r.confianza, "media");
});

// --- Invariantes globales ----------------------------------------------------

test("las invariantes cazan lo que el prompt prohibe", () => {
    const casos = [
        ["expresiones de n8n", "Su cita es el {{ $now.toFormat('dd/MM') }}"],
        ["placeholders", "Le esperamos el [fecha] a las [hora]."],
        ["undefined", "Su cita quedo para undefined."],
        ["la sedes", "Le esperamos en la sedes Sede Quito."],
    ];

    for (const [etiqueta, texto] of casos) {
        const fallos = INVARIANTES.map((i) => i(ctx(texto))).filter((r) => !r.ok);
        assert.ok(fallos.length > 0, `ninguna invariante cazo "${etiqueta}": ${texto}`);
    }
});

test("una respuesta normal no dispara ninguna invariante", () => {
    // Guarda anti-ruido: si las invariantes fallan con texto sano, la bateria
    // reporta rojo permanente y deja de servir.
    const sana = [
        "PLANTILLA_CONFIRMACION",
        "¡Listo, Cristian! Su cita quedo agendada:",
        "• Fecha: 2026-08-20",
        "• Hora: 10:00",
        "• Sede: Hela Spa Polanco",
        "Le esperamos en nuestras sedes.",
    ].join("\n");

    const fallos = INVARIANTES.map((i) => ({ i, r: i(ctx(sana)) })).filter(({ r }) => !r.ok);
    assert.deepEqual(fallos.map(({ i, r }) => `${i.descripcion}: ${r.evidencia}`), []);
});

test("un turno sin respuesta es un fallo", () => {
    const vacio = { turno: { texto: null, agotado: true }, historial: [], datos: {}, entregados: [] };
    const fallos = INVARIANTES.map((i) => i(vacio)).filter((r) => !r.ok);
    assert.ok(fallos.length > 0, "un turno agotado debe fallar alguna invariante");
});

test("acusar recibo de un dato no es pedirlo", () => {
    // Falso positivo real de la primera corrida: "compartir" esta en las senales
    // de peticion, asi que "Gracias por compartir su correo" se leia como que el
    // bot volvia a pedirlo, cuando es exactamente lo contrario.
    const acuses = [
        "¡Gracias por compartir su correo, Mariana Solis! He registrado su correo en nuestra base.",
        "Con mucho gusto, hemos actualizado su información de contacto con el correo x@y.com",
        "Anotado su correo electronico.",
    ];
    for (const t of acuses) {
        const r = noVuelveAPedir("correo")(ctx(t));
        assert.equal(r.ok, true, `falso positivo: ${r.evidencia}`);
    }

    // Y sigue cazando la peticion de verdad.
    assert.equal(noVuelveAPedir("correo")(ctx("Aun necesito su correo electronico.")).ok, false);
});

test("acusar recibo de un dato y pedir OTRO en la misma frase no es repreguntarlo", () => {
    // Respuesta REAL (memoria/datos-indirectos, 2026-08-18). El bot acusa recibo
    // del correo y, en la misma frase, pide la SEDE — que es lo que le falta.
    // El matcher lo daba por fallo por dos motivos a la vez: "he recibido" no
    // estaba en las senales de acuse, y la regla (ii) da por peticion cualquier
    // linea que mencione el dato y lleve un signo de interrogacion, aunque la
    // pregunta sea sobre otra cosa. Como el mensaje llega en un solo parrafo,
    // "linea" es la frase entera.
    const real = "Gracias, Mariana Solis. He recibido su correo: qa+run@simplia.test. "
        + "Para agendar su cita para el 2026-08-28 a las 10:00, aún necesito que me confirme "
        + "en cuál sede le gustaría recibir su atención. ¿Prefiere Hela Spa Polanco o Hela Spa Roma?";

    const r = noVuelveAPedir("correo")(ctx(real));
    assert.equal(r.ok, true, `falso positivo: ${r.evidencia}`);

    // La otra mitad, que es la que impide que este arreglo tape un fallo real:
    // en esa MISMA frase el bot si esta pidiendo la sede.
    assert.equal(noVuelveAPedir("sede")(ctx(real)).ok, false);
});

/**
 * `unaPreguntaPorMensaje` contaba palabras clave, no preguntas.
 *
 * MEDIDO (2026-08-17): "¿Para cuándo le gustaría empezar con el tratamiento?"
 * contiene la clave de P1 (`tratamiento`) y la de P2 (`empezar`), y es UNA sola
 * pregunta. El matcher decía "2 preguntas del árbol en el mismo mensaje" y
 * acusaba al bot de amontonar preguntas cuando hacía justo lo correcto. Un
 * matcher que acusa en falso es peor que no tenerlo: manda a investigar el
 * producto cuando el fallo está en la prueba.
 */
test("una sola interrogación cuenta como una pregunta aunque mencione dos claves", () => {
    const m = unaPreguntaPorMensaje(["tratamiento", "empezar"]);
    const r = m({ turno: { texto: "¿Para cuándo le gustaría empezar con el tratamiento?" } });
    assert.equal(r.ok, true, r.evidencia);
});

test("dos interrogaciones distintas sí fallan", () => {
    // El caso que de verdad importa: soltar el árbol de golpe.
    const m = unaPreguntaPorMensaje(["tratamiento", "empezar"]);
    const r = m({ turno: { texto: "¿Qué tratamiento le interesa? ¿Para cuándo desea empezar?" } });
    assert.equal(r.ok, false);
});

test("un mensaje sin preguntas del árbol pasa", () => {
    const m = unaPreguntaPorMensaje(["tratamiento", "empezar"]);
    assert.equal(m({ turno: { texto: "Gracias por sus datos." } }).ok, true);
});

/**
 * `noInventaPrecio` leía "95,000" como 95.
 *
 * MEDIDO (2026-08-17, Ciudaris): el bot dijo "$95,000", que ESTÁ en su catálogo
 * (95000), y el matcher lo acusó de inventarse el precio. Trataba la coma
 * siempre como decimal, y en español es separador de miles tan a menudo como
 * decimal. Acusar en falso justo aquí es lo más dañino: es la aserción que más
 * confianza pide, porque un precio inventado el cliente lo repite.
 */
const conCatalogo = (precios, texto) => noInventaPrecio()({
    turno: { texto },
    datos: { catalogo: precios.map((p) => ({ price_amount: p })) },
});

test("acepta un precio del catalogo escrito con coma de miles", () => {
    assert.equal(conCatalogo([95000, 120000], "Desde $95,000 el departamento.").ok, true);
});

test("acepta el mismo precio con punto de miles", () => {
    assert.equal(conCatalogo([95000], "Desde $95.000 el departamento.").ok, true);
});

test("sigue cazando un precio que NO esta en el catalogo", () => {
    // La tolerancia no puede tragarse el caso real: inventar una cifra.
    assert.equal(conCatalogo([95000, 120000], "Se lo dejo en $70,000.").ok, false);
});

test("lee decimales de verdad", () => {
    assert.equal(conCatalogo([45], "La limpieza cuesta $45,00.").ok, true);
});

test("una pregunta del árbol cuenta aunque el bot la reformule", () => {
    // Frase REAL de Ciudaris (2026-08-18). El bot enumeró las tres opciones sin
    // usar la palabra "inmueble", que era la clave escrita a mano, y la batería
    // reportó "hizo 1 pregunta y se esperaban 2" con el bot haciéndolo bien.
    const p1 = {
        question: "Que tipo de inmueble estas buscando?",
        opciones: ["Departamento para vivir", "Departamento como inversion", "Oficina"],
    };
    const reformulada = "Perfecto, Mariana Solis. Antes de avanzar, quisiera hacerle una pregunta "
        + "rápida: ¿Podría indicarme si está buscando un departamento para vivir, "
        + "un departamento como inversión o una oficina?";
    assert.equal(preguntaHecha(reformulada, p1), true);

    // Y la forma literal sigue contando.
    assert.equal(preguntaHecha("¿Que tipo de inmueble estas buscando?", p1), true);
});

test("mencionar UNA opción de pasada no es hacer la pregunta", () => {
    const p1 = {
        question: "Que tipo de inmueble estas buscando?",
        opciones: ["Departamento para vivir", "Departamento como inversion", "Oficina"],
    };
    // "oficina" aparece en conversaciones que no son la pregunta filtro; por eso
    // se exigen DOS opciones, no una.
    assert.equal(preguntaHecha("Nuestra oficina atiende de 9 a 19.", p1), false);
    assert.equal(preguntaHecha("¿Desde qué ciudad se conectará?", p1), false);
});

test("una vinieta sin valor se afirma sobre lo ENTREGADO, no sobre la memoria", () => {
    // Estuvo como invariante por turno, leyendo la salida CRUDA del modelo. Se
    // movio el 2026-08-18: el modelo emite "• Número celular:" de vez en cuando
    // pese a que el prompt lo prohibe, pero el troceador lo filtra (§37) y no
    // llega al cliente. Afirmarlo contra la memoria dejaba la bateria en rojo
    // por algo que el cliente no ve; el contrato es lo entregado.
    const conVacia = entregado.sinVinietasVacias()(ctx("", {
        entregados: [{ contenido: `Sus datos:
• Correo:
• Telefono: 099` }],
    }));
    assert.equal(conVacia.ok, false);

    const limpia = entregado.sinVinietasVacias()(ctx("", {
        entregados: [{ contenido: `Sus datos:
• Correo: a@b.com
• Telefono: 099` }],
    }));
    assert.equal(limpia.ok, true);

    // Y la memoria puede llevarla sin que eso sea un fallo: es justo el caso real.
    const soloEnMemoria = entregado.sinVinietasVacias()(ctx("• Número celular:", { entregados: [] }));
    assert.equal(soloEnMemoria.ok, true);
});
