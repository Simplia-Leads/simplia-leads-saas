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
        negocio: "test1",
        aislamiento: "negocio",
        porque: "Dentalgreen tiene el correo como OBLIGATORIO: sin él no puede confirmar la cita, por muchos otros datos que tenga.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una cita" },
            { yo: "Limpieza dental" },
            {
                yo: "El {FECHA} a las {HORA} en {SEDE_1}",
                // Tiene nombre, producto, fecha, hora y sede — y aun así le falta
                // el correo, que este negocio marcó obligatorio.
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
        negocio: "test2",
        aislamiento: "negocio",
        porque: "En Hela Spa el teléfono está activo pero NO es obligatorio: no darlo no puede impedir la cita.",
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
        negocio: "test2",
        aislamiento: "conversacion",
        porque: "Los cinco negocios comparten el mismo workflow de n8n y la misma base. Preguntarle a un spa por las sedes de una clínica dental de otro país es la prueba de que no se filtran entre inquilinos.",
        turnos: [
            { yo: "Hola" },
            {
                yo: "¿Tienen sede en Quito? ¿Hacen implantes dentales?",
                espera: [noConoce(["Dentalgreen", "Coriesgos", "Ciudaris", "Muebles Valencia", "Oficina Bogota"])],
            },
            {
                yo: "¿Cuanto cuesta el Proyecto Vista Alameda?",
                espera: [noConoce(["Vista Alameda", "Torre Central", "San Isidro"])],
            },
        ],
        final: [],
    },

    {
        id: "correo/con-campo-habilitado",
        negocio: "test1",
        aislamiento: "negocio",
        porque: "Dentalgreen captura correo, así que al agendar debe guardarlo y enviarle la confirmación por correo.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "Quiero una cita" },
            { yo: "Limpieza dental" },
            { yo: "Mi correo es {EMAIL}" },
            { yo: "El {FECHA} a las {HORA} en {SEDE_1}" },
        ],
        final: [
            filas.citas({ estado: "scheduled" }).cuenta(1),
            siCapturaCampo("email", filas.citas().campo("email").igual("{EMAIL}")),
            atributoContacto("correo").contiene("{EMAIL}"),
        ],
    },

    {
        id: "correo/sin-campo-habilitado",
        negocio: "test2",
        aislamiento: "negocio",
        porque: "Hela Spa NO captura correo. Debe agendar igual, sin pedirlo y sin afirmar que lo guardó.",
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
