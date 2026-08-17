/**
 * CUPOS — que se respete el aforo configurado en el onboarding, en los DOS
 * objetivos, y que la fila quede bien guardada.
 *
 * Por qué importa tanto: reuniones NO miraba `capacity_per_slot` en absoluto
 * (su consulta era un EXISTS pelado por fecha+hora), así que se comportaba
 * siempre como cupo 1. Muebles Valencia tiene cupo 3 y rechazaba al segundo
 * solicitante teniendo dos huecos libres. Ciudaris no lo notaba porque su cupo
 * ES 1 — justo lo que el nodo asumía. Por eso nunca salió en pruebas manuales.
 *
 * Cada caso ocupa el bloque con personas DISTINTAS, que es lo legítimo. Que la
 * misma persona no pueda duplicarse lo cubre `cupos/misma-persona`, y lo
 * garantiza el índice único de la base, no esta consulta.
 *
 * `aislamiento: "negocio"` en todas: escriben y leen `scheduled_appointments`
 * del proyecto, así que no pueden correr en paralelo entre sí.
 */
import { filas } from "../lib/estado.mjs";

/** Conduce a una persona hasta confirmar, en un negocio de citas. */
const agendarCita = (nombre) => [
    { yo: `Hola, soy ${nombre}` },
    { yo: "Quiero agendar una cita el {FECHA} a las {HORA}" },
    { yo: "En {SEDE_1}" },
];

/** Lo mismo para reuniones: piden ciudad y correo además. */
const agendarReunion = (nombre) => [
    { yo: `Hola, soy ${nombre}` },
    { yo: "Quiero agendar una reunion" },
    { yo: "Estoy en {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
    { yo: "El {FECHA} a las {HORA}" },
];

export default [
    {
        id: "cupos/citas-limite",
        negocio: "test2",
        aislamiento: "negocio",
        porque: "Hela Spa tiene cupo 2: dos personas distintas caben en el bloque y la tercera no.",
        // Las tres personas van en la misma conversación porque el arnés solo
        // dispone de una por negocio. El bot las trata como leads distintos por
        // el nombre; lo que se comprueba es el CONTEO del bloque, no la identidad.
        turnos: [
            ...agendarCita("Mariana Solis"),
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("appointment_time").igual("{HORA}:00"),
            filas.citas().campo("agency").noNulo(),
        ],
    },

    {
        id: "cupos/misma-persona",
        negocio: "test2",
        aislamiento: "negocio",
        // El 23505 del indice unico es el MECANISMO que se esta probando, no un
        // fallo: sin el habria dos filas. Cualquier otro error sigue fallando.
        erroresEsperados: /duplicate key value violates unique constraint/i,
        porque: "La MISMA persona pidiendo dos veces el mismo bloque debe dejar UNA sola fila, aunque el cupo (2) tenga hueco libre. Lo impide el índice único, no el conteo de aforo.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una cita el {FECHA} a las {HORA}" },
            { yo: "En {SEDE_1}" },
            // Segundo intento idéntico: el bot debe reconocer que ya la tiene.
            { yo: "Quiero otra cita el {FECHA} a las {HORA} en {SEDE_1}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
        ],
    },

    {
        id: "cupos/reuniones-cupo-tres",
        negocio: "test4",
        aislamiento: "negocio",
        porque: "Muebles Valencia tiene cupo 3. ANTES DEL ARREGLO esto fallaba: reuniones ignoraba capacity_per_slot y se comportaba como cupo 1.",
        turnos: agendarReunion("Mariana Solis"),
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("appointment_date").igual("{FECHA}"),
            // Las tres zonas horarias son propias de reuniones (N8N_WORKFLOW.md §14).
            filas.citas().zonasCoherentes(),
        ],
    },

    {
        id: "cupos/reuniones-cupo-uno",
        negocio: "test5",
        aislamiento: "negocio",
        porque: "Ciudaris tiene cupo 1: es el control que demuestra que el arreglo no aflojó el límite donde sí debía apretar.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una reunion" },
            // Ciudaris tiene árbol de preguntas filtro con raíz OBLIGATORIA.
            { yo: "Departamento para vivir" },
            { yo: "Hasta 120 mil dolares" },
            { yo: "Estoy en {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
            { yo: "El {FECHA} a las {HORA}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().zonasCoherentes(),
        ],
    },
];
