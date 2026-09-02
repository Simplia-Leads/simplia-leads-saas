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
        negocio: "test3",
        aislamiento: "negocio",
        porque: "Coriesgos tiene cupo 1: una persona agenda y el bloque queda completo. El límite superior NO se puede probar desde aquí, ver la nota.",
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
        negocio: "test3",
        aislamiento: "negocio",
        // El 23505 del indice unico es el MECANISMO que se esta probando, no un
        // fallo: sin el habria dos filas. Cualquier otro error sigue fallando.
        erroresEsperados: /duplicate key value violates unique constraint/i,
        porque: "La MISMA persona pidiendo dos veces el mismo bloque debe dejar UNA sola fila. Lo impide el índice único, no el conteo de aforo.",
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
        negocio: "test4",
        aislamiento: "negocio",
        porque: "El bloque ya esta lleno con OTRAS personas, en otras conversaciones. El bot confirma porque no puede saberlo, y ahi es donde el flujo tiene que frenar y DECIRLO. Antes del arreglo la rama del IF no llevaba a ningun sitio: se creaba el evento de Calendar, salian los dos correos y el enlace, y despues silencio y ninguna fila.",
        // Migrado de test5 (cupo 1) a test4 (cupo 3) el 2026-09-02. Con cupo 3
        // hay que sembrar TRES rivales, no uno: con uno solo quedarian dos
        // huecos libres, el bot agendaria correctamente y el caso fallaria
        // acusando al producto de un fallo del guion. De paso queda mejor que
        // antes, porque el bug original (reuniones ignoraba `capacity_per_slot`
        // y se comportaba como cupo 1) SOLO es visible con cupo > 1.
        preparar: async ({ negocio, vars }) => {
            const filas = [1, 2, 3].map((n) => ({
                organization_id: negocio.orgId,
                bre_project_id: negocio.proyecto,
                full_name: `${OCUPANTE} ${n}`,
                appointment_date: vars.FECHA,
                appointment_time: `${vars.HORA}:00`,
                status: "scheduled",
                // Conversacion distinta de la del arnes, y distinta entre si: es
                // lo que convierte esto en "el hueco de otros" y no en
                // duplicados propios.
                conversation_id: `99999${n}`,
            }));
            for (const fila of filas) await sembrarCita(fila);
            return { filas };
        },
        // Corre SIEMPRE, tambien si el caso falla: dejar reuniones fantasma
        // ocupando huecos de un negocio real bloquearia las suites siguientes
        // (y `--limpiar` solo borra las filas de la persona QA).
        limpiar: async ({ negocio }) => {
            for (const n of [1, 2, 3]) await borrarCita(negocio.proyecto, `${OCUPANTE} ${n}`);
        },
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero agendar una reunion" },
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

    // ELIMINADO 2026-09-02: `cupos/reuniones-cupo-uno` vivía en Ciudaris (test5),
    // que era el ÚNICO negocio de reuniones con cupo 1. De los dos que quedan,
    // test4 (reuniones) tiene cupo 3 y test3 (cupo 1) es de citas, así que el par
    // "reuniones + cupo 1" ya no existe y el caso no es migrable sin cambiarle el
    // aforo a un negocio.
    //
    // Qué se pierde exactamente: el control de que el arreglo del aforo no aflojó
    // el límite en el borde inferior de reuniones. NO queda descubierto del todo
    // — `cupos/citas-limite` cubre cupo 1 (en citas) y `cupos/reuniones-cupo-tres`
    // cubre reuniones (con cupo 3) —, pero la combinación concreta se deja de
    // probar. Recuperarla exige un tercer negocio de reuniones con cupo 1.
];
