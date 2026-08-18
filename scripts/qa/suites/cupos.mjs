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
import { entregado } from "../lib/matchers.mjs";
import { rest } from "../bot-conversation.mjs";

/**
 * El "otro" que ya tiene el hueco. Nombre propio y distinto del de la persona
 * QA a proposito: `--limpiar` borra por `full_name` exacto, asi que esta fila no
 * la barre nadie por accidente — y por eso el caso la borra el mismo.
 */
const OCUPANTE = "Rival De Prueba QA";

const sembrarCita = (fila) => rest("/rest/v1/scheduled_appointments", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(fila),
});

const borrarCita = (proyecto, nombre) => rest(
    `/rest/v1/scheduled_appointments?bre_project_id=eq.${proyecto}&full_name=eq.${encodeURIComponent(nombre)}`,
    { method: "DELETE", headers: { Prefer: "return=representation" } },
);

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
        porque: "Hela Spa tiene cupo 2: una persona agenda y la fila queda completa. El límite superior NO se puede probar desde aquí, ver la nota.",
        // NOTA, corregida 2026-08-17: este texto prometía "dos personas caben y
        // la tercera no" y el guion agenda UNA. La promesa era imposible, no
        // estaba a medias: el arnés dispone de UNA conversación por negocio, y
        // el gate `ya_tiene_cita` identifica al solicitante por
        // `conversation_id` (contact_id es siempre NULL en producción, §31), así
        // que un segundo intento desde la misma conversación se rechaza como
        // DUPLICADO aunque el aforo tenga hueco — comportamiento correcto.
        // Ampliar el guion habría creado un test que falla con el producto
        // funcionando. Lo que sí queda probado del aforo lleno es
        // `cupos/reuniones-cupo-lleno`, donde cupo 1 hace que ambas condiciones
        // coincidan y la rama de rechazo tenga que responder igual.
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
        /**
         * El hueco OCUPADO POR OTRO. Nadie lo probaba, en ningun objetivo.
         *
         * El primer intento de escribir este caso pedia el hueco dos veces desde
         * la MISMA conversacion, y no valia: el modelo se acuerda de que acaba de
         * reservarlo y contesta correctamente el solo, sin que el flujo llegue
         * siquiera a consultar el aforo. Medido en vivo — "ese horario ya no se
         * encuentra disponible", dicho por el modelo, no por el workflow.
         *
         * El caso que de verdad duele es el que el arnes no puede montar
         * hablando: OTRA persona, en OTRA conversacion, ya tiene el hueco. El
         * modelo no tiene forma de saberlo, confirma, y solo entonces el flujo
         * comprueba el aforo. Por eso la fila rival se SIEMBRA en la base.
         */
        id: "cupos/reuniones-hueco-de-otro",
        negocio: "test5",
        aislamiento: "negocio",
        porque: "Ciudaris tiene cupo 1 y el hueco ya es de otra persona, en otra conversacion. El bot confirma porque no puede saberlo, y ahi es donde el flujo tiene que frenar y DECIRLO. Antes del arreglo la rama del IF no llevaba a ningun sitio: se creaba el evento de Calendar, salian los dos correos y el enlace, y despues silencio y ninguna fila.",
        preparar: async ({ negocio, vars }) => {
            const fila = {
                organization_id: negocio.orgId,
                bre_project_id: negocio.proyecto,
                full_name: OCUPANTE,
                appointment_date: vars.FECHA,
                appointment_time: `${vars.HORA}:00`,
                status: "scheduled",
                // Conversacion distinta de la del arnes: es lo que convierte
                // esto en "el hueco de otro" y no en un duplicado propio.
                conversation_id: "999999",
            };
            await sembrarCita(fila);
            return { fila };
        },
        // Corre SIEMPRE, tambien si el caso falla: dejar una reunion fantasma
        // ocupando un hueco de un negocio real bloquearia las suites siguientes
        // (y `--limpiar` solo borra las filas de la persona QA).
        limpiar: async ({ negocio }) => borrarCita(negocio.proyecto, OCUPANTE),
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una reunion" },
            { yo: "Departamento para vivir" },
            { yo: "Hasta 120 mil dolares" },
            { yo: "Estoy en {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
            { yo: "El {FECHA} a las {HORA}" },
        ],
        final: [
            // Ninguna fila NUESTRA: el hueco era del otro y sigue siendolo.
            filas.citas({ estado: "scheduled" }).cuenta(0),
            entregado.avisaDeCupoLleno(),
            // La prueba de que no se creo el evento ni salieron los correos: el
            // enlace de la reunion no llega NUNCA. Es la mitad que convierte
            // esto de "no guardo la fila" en "no prometio nada que no existe".
            entregado.cuantos("link de la reunión", 0, "el enlace de la reunion"),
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
