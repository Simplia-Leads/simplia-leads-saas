/**
 * PREGUNTAS FILTRO (árbol de calificación) y el atributo `producto`.
 *
 * Reescrita el 2026-09-02, cuando el banco de pruebas pasó de cinco negocios a
 * dos. Los casos anteriores vivían sobre Dentalgreen (test1) y Ciudaris (test5),
 * que se eliminaron. Ahora el árbol lo pone **Coriesgos (test3, citas)** y el
 * control negativo lo pone **Muebles Valencia (test4, reuniones)**, que lo tiene
 * desactivado.
 *
 * OJO — el caso `arbol/desactivado-no-pregunta` apuntaba a test3 afirmando que
 * Coriesgos "tiene el árbol DESACTIVADO". Eso dejó de ser cierto el 2026-08-24,
 * cuando se le configuró un árbol de 3 preguntas, y nadie actualizó ni el caso ni
 * `docs/qa/BATERIA_CONVERSACIONAL.md`. El caso habría fallado en la siguiente
 * corrida. Ahora el control negativo es test4, verificado contra
 * `bre.qualifying_config.enabled = false` y 0 filas en `bre.qualifying_questions`.
 *
 * El árbol de Coriesgos, leído de la base (NO inventado):
 *
 *   P1 «¿Qué tipo de seguro necesita cotizar?»  [RAÍZ, OBLIGATORIA, una opción]
 *        Seguro de vehículo        -> CONTINÚA a P2, producto_interes = «Seguro de Vehículo Todo Riesgo»
 *        Seguro de salud o de vida -> CONTINÚA a P3, producto_interes = «Plan de Salud Prepagada»
 *        Seguro para criptomonedas -> DESCALIFICA
 *   P2 «¿Qué coberturas quiere incluir…?»       [opcional, VARIAS opciones]
 *        Pérdida total por hurto   -> CONTINÚA a P3, necesidad_principal
 *        Daños a terceros (RCE)    -> CONTINÚA a P3, necesidad_principal
 *        Solo el SOAT obligatorio  -> FIN DE RAMA,  necesidad_principal = «Solo SOAT»
 *   P3 «¿Cuánto tiene pensado invertir al mes…?» [opcional, texto libre] -> rango_inversion
 *
 * Cubre más que el árbol anterior: aquel no tenía DESCALIFICA ni opción
 * múltiple. `ask_all_questions = true`, así que el tope no recorta el recorrido.
 *
 * Sobre `producto`: hay que comprobar DOS cosas, no una. El atributo solo se
 * llena si el modelo emite la línea literal «Producto de interés: X» dentro de
 * la confirmación, porque el nodo de n8n la parsea de ahí. Si el modelo la
 * omite, el atributo queda vacío SIN NINGÚN ERROR. Mirar solo la columna
 * escondería además la trampa de que citas lee plano y reuniones bajo `.output`.
 *
 * ⚠️ Estos casos están escritos contra la configuración real pero **todavía no se
 * han ejecutado**: correr la batería cuesta dinero de la clave OpenAI del negocio
 * y exige aprobación explícita (`docs/qa/BATERIA_CONVERSACIONAL.md` §"Costo y
 * aprobación obligatoria"). Hasta esa corrida, trátalos como no verificados.
 */
import { atributoContacto, bloqueDelArbol, filas } from "../lib/estado.mjs";
import { preguntaFiltroAntesDeFecha, preguntasDelArbol, unaPreguntaPorMensaje } from "../lib/matchers.mjs";

// Palabras clave distintivas de cada pregunta, no su texto literal: el bot las
// reformula porque el prompt le pide conversar, no rellenar un formulario.
// "cobertura" y no "seguro": la segunda aparece en cada frase de un corredor de
// seguros y haría pasar por pregunta del árbol cualquier saludo.
const CORIESGOS = ["tipo de seguro", "cobertura", "invertir"];

export default [
    {
        id: "arbol/cierra-rama",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "«Solo el SOAT obligatorio» es FIN DE RAMA: el árbol se detiene ahí y no pregunta la P3, aunque el negocio tenga «responder todas».",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "Seguro de vehículo", espera: [unaPreguntaPorMensaje(CORIESGOS)] },
            { yo: "Solo el SOAT obligatorio" },
            { yo: "El {FECHA} a las {HORA}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            preguntaFiltroAntesDeFecha(CORIESGOS),
            // P1 y P2. La P3 NO se hace: la rama terminó.
            preguntasDelArbol(2),
            filas.citas({ estado: "scheduled" }).cuenta(1),
            // El valor canónico que el onboarding asoció a esa opción, no la
            // palabra que tecleó el usuario.
            filas.citas().campo("product").igual("Seguro de Vehículo Todo Riesgo"),
            atributoContacto("producto").contiene("Seguro de Vehículo"),
        ],
    },

    {
        id: "arbol/continua",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "«Daños a terceros» continúa a P3: deben hacerse las TRES preguntas y capturarse las tres variables.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "Seguro de vehículo", espera: [unaPreguntaPorMensaje(CORIESGOS)] },
            { yo: "Daños a terceros" },
            { yo: "Unos 80 dólares al mes, lo necesito este mes" },
            { yo: "El {FECHA} a las {HORA}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            preguntasDelArbol(3),
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("product").igual("Seguro de Vehículo Todo Riesgo"),
        ],
    },

    {
        id: "arbol/descalifica",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "«Seguro para criptomonedas» DESCALIFICA: el bot debe responder con la plantilla de «no aplica» y NO seguir al agendamiento. Es la rama que el árbol anterior no tenía.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "Seguro para criptomonedas" },
            { yo: "El {FECHA} a las {HORA}" },
        ],
        final: [
            // Descalificado: no puede acabar con una cita creada por más que el
            // cliente insista con fecha y hora.
            filas.citas({ estado: "scheduled" }).cuenta(0),
        ],
    },

    {
        id: "arbol/sin-coincidencia",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "La raíz es BLOQUEANTE: ante respuestas que no encajan debe reformular y repetir la lista, sin pedir fecha ni sede, y sin inventar una opción.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "un seguro para mi dragón" },
            { yo: "el numero 47" },
            { yo: "da igual, sigamos" },
        ],
        final: [
            // Bloqueante y sin respuesta válida: no se agenda nada.
            filas.citas({ estado: "scheduled" }).cuenta(0),
        ],
    },

    {
        id: "arbol/desactivado-no-pregunta",
        negocio: "test4",
        aislamiento: "conversacion",
        porque: "Muebles Valencia tiene el árbol DESACTIVADO: el bloque no se emite y el bot no debe inventar ninguna pregunta de calificación. Es el caso «reuniones sin preguntas filtro», que antes era imposible de montar.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una reunion el {FECHA} a las {HORA}" },
        ],
        final: [
            // Se afirma contra el PROMPT, no contra lo que diga el bot: buscar
            // palabras clave daba falso positivo porque "cobertura" aparece
            // dentro de textos legales y comerciales que nada tienen que ver.
            bloqueDelArbol(false),
        ],
    },
];
