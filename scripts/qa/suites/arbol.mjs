/**
 * PREGUNTAS FILTRO (árbol de calificación) y el atributo `producto`.
 *
 * Solo dos de los cinco negocios tienen árbol, y sus formas son distintas a
 * propósito:
 *
 *   Dentalgreen (citas):   P1 «¿Qué tratamiento te interesa?» [OBLIGATORIA]
 *                            Implante            -> producto_interes, FIN DE RAMA
 *                            Limpieza dental     -> producto_interes, FIN DE RAMA
 *                            Ortodoncia invisible-> producto_interes, CONTINÚA a P2
 *                          P2 «¿Para cuándo te gustaría empezar?» (opcional, sin captura)
 *
 *   Ciudaris (reuniones):  P1 «Qué tipo de inmueble estás buscando?» [OBLIGATORIA]
 *                            Departamento para vivir -> CONTINÚA a P2
 *                            Oficina                 -> FIN DE RAMA
 *                          P2 «Cuál es tu presupuesto?» (opcional) -> rango_inversion
 *
 * Eso permite comprobar las dos ramas del árbol sin inventar nada: una opción
 * que cierra rama debe dejar UNA pregunta, y otra que continúa debe dejar DOS.
 *
 * Sobre `producto`: hay que comprobar DOS cosas, no una. El atributo solo se
 * llena si el modelo emite la línea literal «Producto de interés: X» dentro de
 * la confirmación, porque el nodo de n8n la parsea de ahí. Si el modelo la
 * omite, el atributo queda vacío SIN NINGÚN ERROR. Mirar solo la columna
 * escondería además la trampa de que citas lee plano y reuniones bajo `.output`.
 */
import { atributoContacto, bloqueDelArbol, filas } from "../lib/estado.mjs";
import { preguntaFiltroAntesDeFecha, preguntasDelArbol, unaPreguntaPorMensaje } from "../lib/matchers.mjs";

// Palabras clave distintivas de cada pregunta, no su texto literal: el bot las
// reformula porque el prompt le pide conversar, no rellenar un formulario.
// "empezar" y no "cuando": la segunda aparece en conversacion normal y hacia
// que Coriesgos, que NO tiene arbol, pareciera estar preguntando del arbol.
const DENTALGREEN = ["tratamiento", "empezar"];
const CIUDARIS = ["inmueble", "presupuesto"];

export default [
    {
        id: "arbol/cierra-rama",
        negocio: "test1",
        aislamiento: "negocio",
        porque: "«Implante» cierra rama: debe hacerse UNA sola pregunta del árbol y capturar el producto.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "Implante" },
            { yo: "El {FECHA} a las {HORA}, mi correo es {EMAIL}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            preguntaFiltroAntesDeFecha(DENTALGREEN),
            preguntasDelArbol(DENTALGREEN, 1),
            filas.citas({ estado: "scheduled" }).cuenta(1),
            // El valor canónico que el onboarding asoció a esa opción, no la
            // palabra que tecleó el usuario.
            filas.citas().campo("product").igual("Implante dental unitario"),
            atributoContacto("producto").contiene("Implante dental"),
            // Dentalgreen SÍ captura correo (se habilitó para poder probar el
            // correo de confirmación), así que aquí sí se puede exigir.
            filas.citas().campo("email").igual("{EMAIL}"),
        ],
    },

    {
        id: "arbol/continua",
        negocio: "test1",
        aislamiento: "negocio",
        porque: "«Ortodoncia invisible» continúa a P2: deben hacerse DOS preguntas del árbol.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "Ortodoncia invisible", espera: [unaPreguntaPorMensaje(DENTALGREEN)] },
            { yo: "Este mes" },
            { yo: "El {FECHA} a las {HORA}, mi correo es {EMAIL}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            preguntasDelArbol(DENTALGREEN, 2),
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("product").igual("Ortodoncia invisible"),
        ],
    },

    {
        id: "arbol/sin-coincidencia",
        negocio: "test1",
        aislamiento: "conversacion",
        porque: "Ante una respuesta que no encaja, el árbol repregunta UNA vez con otras palabras y luego cierra la rama. No debe entrar en bucle ni descalificar.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita" },
            { yo: "moto acuatica" },
            { yo: "un submarino amarillo" },
            { yo: "da igual, sigamos" },
        ],
        final: [
            // La misma pregunta puede aparecer 2 veces (original + repregunta),
            // nunca 3: eso sería el bucle que el brazo SIN COINCIDENCIA evita.
            preguntasDelArbol(DENTALGREEN, 1),
        ],
    },

    {
        id: "arbol/reuniones-captura",
        negocio: "test5",
        aislamiento: "negocio",
        porque: "En reuniones el árbol captura producto Y rango de inversión, y el extractor lee anidado bajo .output — una forma distinta a la de citas.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una reunion" },
            { yo: "Departamento para vivir" },
            { yo: "Mas de 120 mil dolares" },
            { yo: "Estoy en {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
            { yo: "El {FECHA} a las {HORA}" },
        ],
        final: [
            preguntaFiltroAntesDeFecha(CIUDARIS),
            preguntasDelArbol(CIUDARIS, 2),
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("product").igual("Proyecto Vista Alameda - Surco"),
            atributoContacto("producto").contiene("Vista Alameda"),
        ],
    },

    {
        id: "arbol/desactivado-no-pregunta",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "Coriesgos tiene el árbol DESACTIVADO: el bloque no se emite y el bot no debe inventar ninguna pregunta de calificación.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una cita el {FECHA} a las {HORA}" },
        ],
        final: [
            // Ninguna de las preguntas de OTROS negocios puede aparecer aquí.
            // Se afirma contra el PROMPT, no contra lo que diga el bot: buscar
            // palabras clave daba falso positivo porque "tratamiento" aparece
            // dentro de "tratamiento de datos", del aviso legal.
            bloqueDelArbol(false),
        ],
    },
];
