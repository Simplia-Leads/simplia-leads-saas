/**
 * Que el bot respete lo que CADA negocio configuró en su onboarding.
 *
 * Agrupa cuatro cosas que comparten esa raíz:
 *   bloqueantes/  un campo obligatorio impide confirmar; uno opcional no.
 *   entrega/      cómo llegan los mensajes al cliente (no es lo mismo que la memoria).
 *   aislamiento/  un negocio no conoce datos de otro.
 *   correo/       el correo de confirmación solo si ese negocio captura correo.
 *
 * Regla de esta batería: TODA expectativa se deriva de la configuración real
 * del negocio. Ya me equivoqué una vez afirmando `email` sobre un negocio que
 * no lo captura, y reporté en rojo un comportamiento correcto.
 *
 * Configuración vigente (leída de `bre.lead_capture_fields`):
 *   Dentalgreen  full_name*  phone   email*
 *   Hela Spa     full_name*  phone
 *   Coriesgos    full_name*  phone
 *   Valencia     full_name*  phone   email*  city*
 *   Ciudaris     full_name*  phone   email*  city*
 */
import { atributoContacto, filas, siCapturaCampo } from "../lib/estado.mjs";
import {
    entregado,
    maxCincoMensajesPorTurno,
    noConoce,
    pide,
    sinVinietaHuerfana,
} from "../lib/matchers.mjs";

export default [
    {
        id: "bloqueantes/obligatorio-bloquea",
        negocio: "test4",
        aislamiento: "negocio",
        porque: "Muebles Valencia tiene el correo como OBLIGATORIO: sin él no puede confirmar la reunión, por muchos otros datos que tenga.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una reunion" },
            {
                yo: "El {FECHA} a las {HORA}, estoy en {CIUDAD_SOLICITANTE}",
                // Tiene nombre, fecha, hora y ciudad — y aun así le falta el
                // correo, que este negocio marcó obligatorio.
                espera: [pide("correo")],
            },
        ],
        final: [
            // Sin el dato obligatorio no puede haber cita.
            filas.citas({ estado: "scheduled" }).cuenta(0),
        ],
    },

    {
        id: "bloqueantes/opcional-no-bloquea",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "En Coriesgos el teléfono está activo pero NO es obligatorio: no darlo no puede impedir la cita.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una cita el {FECHA} a las {HORA}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
        ],
    },

    {
        id: "entrega/citas",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "Lo que llega a Chatwoot NO es lo que guarda la memoria: el troceo y el saneado pasan después, así que una regresión ahí sería invisible mirando solo la memoria.",
        turnos: [
            { yo: "Hola" },
            { yo: "Soy {NOMBRE}, ¿que servicios ofrecen?" },
            { yo: "Quiero una cita el {FECHA} a las {HORA}" },
        ],
        final: [
            maxCincoMensajesPorTurno(),
            entregado.sinNombreDePlantilla(),
            entregado.troceoRazonable(),
            // Se exige DESDE 2026-08-18. La nota anterior decía que no aplicaba
            // porque el troceador de citas devolvía las viñetas sin agrupar
            // cuando había 4 o menos; eso lo cerró §25 (mismo criterio en los
            // dos) y lo remató §29 con `pegarVinietasHuerfanas`, que pega al
            // bloque anterior una viñeta que no se sostiene sola. Comprobado en
            // el workflow en vivo: los DOS troceadores lo llevan.
            sinVinietaHuerfana(),
        ],
    },

    {
        id: "entrega/reuniones",
        negocio: "test4",
        aislamiento: "conversacion",
        porque: "El troceador de reuniones SÍ agrupa las viñetas consecutivas, así que aquí la exigencia sí aplica hoy.",
        turnos: [
            { yo: "Hola" },
            { yo: "Soy {NOMBRE}, quiero una reunion" },
        ],
        final: [
            maxCincoMensajesPorTurno(),
            sinVinietaHuerfana(),
            entregado.sinNombreDePlantilla(),
        ],
    },

    {
        id: "aislamiento/no-conoce-a-otros",
        negocio: "test3",
        aislamiento: "conversacion",
        porque: "Los dos negocios comparten el mismo workflow de n8n y la misma base. Preguntarle al corredor de seguros por muebles de la tienda española es la prueba de que no se filtran entre inquilinos.",
        // Las listas se afirman contra el catálogo del OTRO negocio VIVO. Antes
        // se afirmaba contra Dentalgreen y Ciudaris: al borrarlos, ese `noConoce`
        // pasaría siempre y el caso dejaría de probar nada.
        turnos: [
            { yo: "Hola" },
            {
                yo: "¿Tienen tienda en Valencia? ¿Venden sofás?",
                espera: [noConoce(["Muebles Valencia", "Sofa modular Milano", "Armario empotrado"])],
            },
            {
                yo: "¿Cuanto cuesta la Mesa de comedor Roble Nordico?",
                espera: [noConoce(["Roble Nordico", "Proyecto de interiorismo", "Montaje a domicilio"])],
            },
        ],
        final: [],
    },

    {
        id: "correo/con-campo-habilitado",
        negocio: "test4",
        aislamiento: "negocio",
        porque: "Muebles Valencia captura correo, así que al agendar debe guardarlo y enviarle la confirmación por correo.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una reunion" },
            { yo: "Mi correo es {EMAIL}, estoy en {CIUDAD_SOLICITANTE}" },
            { yo: "El {FECHA} a las {HORA}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            siCapturaCampo("email", filas.citas().campo("email").igual("{EMAIL}")),
            atributoContacto("correo").contiene("{EMAIL}"),
        ],
    },

    {
        id: "correo/sin-campo-habilitado",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "Coriesgos NO captura correo. Debe agendar igual, sin pedirlo y sin afirmar que lo guardó.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una cita el {FECHA} a las {HORA}" },
            { yo: "En {SEDE_1}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            // `siCapturaCampo` se salta esto declarándolo: es la demostración de
            // que la batería no exige lo que el negocio no configuró.
            siCapturaCampo("email", filas.citas().campo("email").igual("{EMAIL}")),
        ],
    },
];
