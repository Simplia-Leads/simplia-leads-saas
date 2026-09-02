/**
 * REUNIONES — camino feliz completo en los dos negocios de este objetivo.
 *
 * Lo que de verdad se juega aquí son las TRES zonas horarias (N8N_WORKFLOW.md
 * §13-§16), que ya se rompieron una vez cada una:
 *
 *  - El evento de Calendar salía 7 horas corrido porque se leía la zona de
 *    `bre.service_hours` (el horario de atención del BOT) en vez de la de
 *    `bre.agenda_configs` (la agenda real del negocio).
 *  - El correo al cliente mostraba `appointment_time`, que es hora del NEGOCIO,
 *    en vez de su hora local.
 *  - `start_event` se dejaba al formato del modelo y Google devolvía 400.
 *
 * Por eso se afirma que `appointment_time` va en hora del negocio y que
 * `business_timezone` y `requester_timezone` están las dos guardadas: sin las
 * dos, el bot no puede volver a hablarle al cliente en su propia hora.
 *
 * `meeting_link`/`meeting_id` no nulos es la prueba de que el evento de
 * Calendar se creó de verdad. Es justo lo que fallaba en silencio cuando el
 * extractor no detectaba la confirmación: el bot decía "su reunión ha sido
 * registrada" y no había ni evento ni fila.
 *
 * `aislamiento: "negocio"` porque escriben en `scheduled_appointments`.
 */
import { filas } from "../lib/estado.mjs";

/**
 * El solicitante se conecta desde una ciudad DISTINTA a la del negocio, que es
 * el caso que rompe las cosas. `CIUDAD_SOLICITANTE` la deriva el runner de la
 * zona de la agenda del negocio, así que no hay ninguna ciudad escrita a mano.
 */
const caminoFeliz = (id, negocio, porque, extras = [], finalExtra = []) => ({
    id,
    negocio,
    aislamiento: "negocio",
    porque,
    turnos: [
        { yo: "Hola, soy {NOMBRE}" },
        { yo: "Quiero agendar una reunion" },
        ...extras,
        { yo: "Me conecto desde {CIUDAD_SOLICITANTE}, mi correo es {EMAIL}" },
        { yo: "El {FECHA} a las {HORA}" },
    ],
    final: [
        filas.citas({ estado: "scheduled" }).cuenta(1),
        // Hora del NEGOCIO: si esto guardara la hora del solicitante, el evento
        // y el aviso al negocio saldrían a una hora distinta de la real.
        filas.citas().campo("appointment_time").igual("{HORA}:00"),
        filas.citas().campo("appointment_date").igual("{FECHA}"),
        filas.citas().zonasCoherentes(),
        // La prueba de que el evento de Calendar existe de verdad.
        filas.citas().campo("meeting_link").noNulo(),
        filas.citas().campo("meeting_id").noNulo(),
        filas.citas().campo("email").igual("{EMAIL}"),
        ...finalExtra,
    ],
});

export default [
    caminoFeliz(
        "reuniones/camino-feliz-sin-arbol",
        "test4",
        "Muebles Valencia no tiene árbol de preguntas filtro, así que aquí el camino es el más corto posible y cualquier fallo es del núcleo de reuniones, no del árbol.",
    ),
    // ELIMINADO 2026-09-02: `reuniones/camino-feliz-con-arbol` vivía en Ciudaris
    // (test5), el único negocio que combinaba reuniones CON árbol de preguntas
    // filtro. De los dos que quedan, test4 (reuniones) tiene el árbol
    // desactivado y test3 (con árbol) es de citas, así que esa combinación ya no
    // existe y el caso no es migrable.
    //
    // Qué se pierde exactamente: que en REUNIONES el árbol se recorra antes de
    // agendar y el `product` canónico acabe en la fila. La mitad del árbol sigue
    // cubierta por `arbol/*` sobre test3, y la mitad de reuniones por
    // `reuniones/camino-feliz-sin-arbol`, pero el cruce de ambos deja de
    // probarse — y es justo donde vivía la trampa de que el extractor de
    // reuniones lee anidado bajo `.output` mientras citas lee plano
    // (`N8N_WORKFLOW.md` §22). Recuperarlo exige activarle el árbol a test4.
];
