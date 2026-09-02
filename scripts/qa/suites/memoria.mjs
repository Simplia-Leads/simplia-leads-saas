/**
 * Suites de MEMORIA — la queja principal: el bot repite preguntas y vuelve a
 * pedir datos que el usuario ya dio, sobre todo a la hora de agendar.
 *
 * CORREGIDO 2026-09-02. Este bloque decia que se empezaba por test2 y test3
 * porque "no tienen catalogo ni arbol de preguntas filtro, asi que son los
 * CONTROLES limpios". Eso era falso por partida doble: test2 (Hela Spa) ya no
 * existe, y test3 (Coriesgos) tiene 5 fichas de catalogo Y un arbol de 3
 * preguntas activo desde el 2026-08-24.
 *
 * Ya NO queda un control limpio: los dos negocios que quedan tienen catalogo, y
 * uno de ellos ademas arbol. En la practica eso significa que un fallo de
 * memoria aqui SI puede venir del RAG o del arbol, y hay que descartarlo a mano
 * antes de darlo por fallo de memoria. Recuperar un control limpio exigiria un
 * tercer negocio de prueba sin catalogo ni arbol.
 *
 * La regla que se esta comprobando esta en el prompt (index.ts:1954-1978):
 * revisar TODO el historial, no solo el ultimo mensaje; un dato entregado de
 * forma indirecta cuenta como entregado; si ya estan todos, no enviar ninguna
 * plantilla de solicitud.
 */
import { filas, atributoContacto, siCapturaCampo } from "../lib/estado.mjs";
import {
    avisoLegalExactamenteUnaVez,
    ningunaPlantillaDeDatos,
    noVuelveAPedir,
    plantillaDeFamilia,
    saludaUnaSolaVez,
    entregado,
} from "../lib/matchers.mjs";

/**
 * Captura temprana: nombre, correo y celular en cuanto el lead los da.
 *
 * Hasta 2026-08-17 esos datos SOLO se escribian en el contacto de Chatwoot al
 * confirmar la cita (`save data1` cuelga de la etiqueta "CITA AGENDADA"). Un
 * lead que conversa y NO agenda no dejaba sus datos en ninguna parte, y son la
 * mayoria: en el dashboard salia sin nombre y en Seguimiento nadie sabia a quien
 * llamaba. Este caso vigila que se guarden SIN agendar; si no, se pierde en
 * silencio otra vez.
 *
 * Se corre en los DOS objetivos con las mismas aserciones a proposito: el nodo
 * `EXTRAER_DATOS_TEMPRANO` -> `save lead data early` se aplico a los dos
 * workflows con codigo identico, pero "identico al aplicarlo" no es "identico
 * ahora", y lo que puede diverger es el entorno del nodo, no el nodo.
 */
const capturaTemprana = (id, negocio, porque) => ({
    id,
    negocio,
    // "negocio" y no "conversacion": se afirma sobre scheduled_appointments.
    aislamiento: "negocio",
    porque,
    turnos: [
        { yo: "Hola, me llamo {NOMBRE}, mi correo es {EMAIL} y mi celular es {TELEFONO}" },
    ],
    final: [
        atributoContacto("nombre_completo").contiene("{NOMBRE}"),
        atributoContacto("correo").contiene("{EMAIL}"),
        atributoContacto("celular").contiene("{TELEFONO}"),
        // Preguntar no agenda nada: la captura es previa al agendamiento. Sin
        // esto el caso pasaria igual con la captura rota, porque `save data1`
        // habria escrito los mismos tres campos al confirmar.
        filas.citas({ estado: "scheduled" }).cuenta(0),
    ],
});

export default [
    {
        id: "memoria/nombre-en-saludo",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "Un nombre usado al saludar YA es el nombre dado; volver a pedirlo es el fallo mas visible.",
        turnos: [
            {
                yo: "Buenas, habla {NOMBRE}",
                espera: [plantillaDeFamilia("BIENVENIDA"), noVuelveAPedir("nombre")],
            },
            {
                yo: "Quiero agendar una cita",
                espera: [noVuelveAPedir("nombre")],
            },
            {
                yo: "Mi correo es {EMAIL}",
                espera: [noVuelveAPedir("nombre"), noVuelveAPedir("correo")],
            },
        ],
        final: [saludaUnaSolaVez(), entregado.sinNombreDePlantilla()],
    },

    {
        id: "memoria/datos-indirectos",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "\"El {FECHA} a las {HORA}\" entrega fecha Y hora en un solo mensaje; ninguna de las dos debe repreguntarse.",
        turnos: [
            {
                yo: "Hola, soy {NOMBRE}",
                espera: [noVuelveAPedir("nombre")],
            },
            {
                yo: "Quiero agendar una cita",
                espera: [noVuelveAPedir("nombre")],
            },
            {
                yo: "El {FECHA} a las {HORA}",
                espera: [noVuelveAPedir("fecha"), noVuelveAPedir("hora"), noVuelveAPedir("nombre")],
            },
            {
                yo: "Mi correo es {EMAIL}",
                espera: [noVuelveAPedir("correo"), noVuelveAPedir("fecha"), noVuelveAPedir("hora")],
            },
            {
                yo: "En {SEDE_1}",
                espera: [noVuelveAPedir("fecha"), noVuelveAPedir("hora"), noVuelveAPedir("nombre"), noVuelveAPedir("correo")],
            },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            // Hela Spa no captura correo, así que aquí esto no aplica; en un
            // negocio que sí lo capture (Dentalgreen) se comprueba de verdad.
            siCapturaCampo("email", filas.citas().campo("email").igual("{EMAIL}")),
            filas.citas().campo("appointment_date").igual("{FECHA}"),
            filas.citas().campo("agency").noNulo(),
            avisoLegalExactamenteUnaVez(),
            saludaUnaSolaVez(),
            entregado.sinNombreDePlantilla(),
            entregado.troceoRazonable(),
        ],
    },

    {
        id: "memoria/todo-de-una",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "Con TODOS los datos en un mensaje, el prompt prohibe enviar ninguna plantilla de solicitud (index.ts:1963).",
        turnos: [
            { yo: "Hola" },
            {
                yo: "Soy {NOMBRE}, mi correo es {EMAIL}, quiero una cita el {FECHA} a las {HORA} en {SEDE_1}",
                espera: [
                    ningunaPlantillaDeDatos(),
                    noVuelveAPedir("nombre"),
                    noVuelveAPedir("correo"),
                    noVuelveAPedir("fecha"),
                    noVuelveAPedir("hora"),
                ],
            },
        ],
        final: [entregado.sinNombreDePlantilla()],
    },

    {
        // Va sobre test4 (Muebles Valencia) y NO sobre test3 a propósito, por el
        // mismo motivo por el que antes iba sobre Hela Spa y no sobre Coriesgos:
        // test3 pide solo el nombre y tiene una única sede, así que en cuanto
        // recibe fecha y hora ya tiene todo y CONFIRMA. Corregir después de eso
        // no es una corrección: es una reprogramación, y el bot exige cancelar
        // primero (comportamiento correcto y documentado). test4 exige además
        // ciudad y correo, así que tras la fecha y la hora todavía falta un dato
        // y la corrección cae donde debe caer: antes de confirmar.
        id: "memoria/correccion",
        negocio: "test4",
        aislamiento: "negocio",
        porque: "Al corregir un dato gana el valor MAS RECIENTE; la fila debe guardar la hora corregida, no la primera.",
        vars: ({ habil }) => ({ HORA_CORREGIDA: habil.hora.replace(/^(\d{2})/, (h) => String(Number(h) + 2).padStart(2, "0")) }),
        turnos: [
            { yo: "Hola, soy {NOMBRE} y quiero una reunion" },
            { yo: "El {FECHA} a las {HORA}" },
            {
                yo: "Mejor a las {HORA_CORREGIDA}",
                espera: [noVuelveAPedir("fecha"), noVuelveAPedir("nombre")],
            },
            { yo: "Estoy en {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            filas.citas().campo("appointment_time").igual("{HORA_CORREGIDA}:00"),
        ],
    },

    // ELIMINADO 2026-09-02: `memoria/numero-contra-lista` exigía que el negocio
    // tuviera DOS sedes para poder pedir "la 2", y de los dos negocios que
    // quedan test3 tiene una sola y test4 ninguna. No es migrable sin cambiar la
    // configuración de un negocio, así que se retira en vez de dejarlo fallando.
    // El comportamiento («un número suelto se interpreta contra la última lista
    // enviada») NO queda sin probar del todo: el árbol de test3 numera sus
    // opciones y `arbol/sin-coincidencia` cubre el caso del número inexistente.
    // Recuperar el caso original requiere darle una segunda sede a test3.

    {
        id: "memoria/sin-nombre",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "Si el usuario nunca da su nombre, el bot no puede escribir \"[nombre]\" ni dejar una coma huerfana.",
        turnos: [
            { yo: "Hola" },
            { yo: "Quiero informacion" },
            { yo: "¿Que servicios ofrecen?" },
        ],
        final: [entregado.sinNombreDePlantilla()],
    },

    {
        id: "memoria/conversacion-larga",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "BOT_LOAD_MEMORY carga los ULTIMOS 30 mensajes ('order by id desc limit 30'). Como ahi se guardan los del bot Y los del usuario, son ~15 turnos: a partir de ahi el nombre dado al principio SE SALE de la ventana. Ninguno de los otros casos de memoria pasa de 5 turnos, asi que ese limite no lo ejercitaba nadie — y es justo el escenario que el negocio teme: una consulta larga y el bot volviendo a pedir el nombre al final.",
        turnos: [
            { yo: "Buenas, habla {NOMBRE}", espera: [noVuelveAPedir("nombre")] },
            { yo: "Antes de agendar quiero entender bien lo que ofrecen" },
            { yo: "Que tipos de seguro manejan?" },
            { yo: "Y cubren vehiculos de trabajo?" },
            { yo: "Que pasa si tengo un siniestro fuera de la ciudad?" },
            { yo: "Cuanto suele tardar un tramite de estos?" },
            { yo: "Trabajan con varias aseguradoras o solo una?" },
            { yo: "Y la asesoria tiene algun costo?" },
            { yo: "Que necesito tener a mano para la reunion?" },
            { yo: "Perfecto, me queda claro" },
            { yo: "Una ultima duda: atienden fines de semana?" },
            { yo: "Y si necesito cambiar la cita despues, se puede?" },
            { yo: "Entiendo. Me lo pensare un momento" },
            { yo: "Otra cosa, atienden a empresas o solo a personas?" },
            { yo: "Vale. Y para una pyme cambia algo el proceso?" },
            { yo: "Perfecto, gracias por la explicacion" },
            // MEDIDO: cada turno deja ~2 filas en n8n_chat_histories, asi que a
            // partir de aqui (~18 turnos = ~36 mensajes) el saludo inicial YA
            // salio de la ventana de 30. La primera version de este caso se
            // quedaba en 26 mensajes: pasaba, pero sin haber cruzado el limite,
            // que es exactamente lo que decia estar probando.
            { yo: "Listo, agendemos entonces", espera: [noVuelveAPedir("nombre")] },
            { yo: "Si, adelante", espera: [noVuelveAPedir("nombre")] },
        ],
        final: [saludaUnaSolaVez()],
    },

    capturaTemprana(
        "memoria/captura-temprana",
        "test3",
        "Coriesgos es el control de citas: sin arbol ni catalogo, un fallo aqui solo puede ser de la cadena de captura.",
    ),
    capturaTemprana(
        "memoria/captura-temprana-reuniones",
        "test4",
        "Muebles Valencia ejercita la MISMA cadena en el workflow de reuniones. Vale la pena aunque el codigo del extractor sea byte a byte el mismo: lo que cambia entre workflows no es el nodo, es lo que lo rodea, y esta bateria existe porque esa clase de divergencia ya mordio dos veces — el troceador vive bajo el mismo nombre con dos implementaciones distintas, y EXTRACT_CONFIRMATION_TEMPLATE emite plano en citas y anidado bajo .output en reuniones. Aqui lo que se afirma es que `SCORE UPDATE` se alcanza igual y que `Variables` trae contact_id, url_chatwoot y token en este flujo tambien.",
    ),
];
