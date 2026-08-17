/**
 * RAG — que el bot responda lo que el usuario pregunta, con SU catálogo.
 *
 * Era el último hueco de la lista: nada comprobaba que una pregunta sobre
 * productos o servicios se conteste con el catálogo real del negocio. Todo lo
 * demás de la batería mira el agendamiento; esto mira la conversación previa,
 * que es donde el cliente decide si sigue o se va.
 *
 * QUÉ SE AFIRMA, Y POR QUÉ ASÍ
 *
 * - **El nombre del producto sale del catálogo del propio negocio**, leído de
 *   `bre.catalog_items` en tiempo de ejecución. Nada escrito a mano: si mañana
 *   cambian el catálogo, el caso sigue siendo válido. Es el principio rector de
 *   toda la batería.
 * - **No inventa precios.** `noInventaPrecio` compara contra los precios reales.
 *   Un precio inventado es el peor fallo posible aquí: el cliente lo repite y el
 *   negocio queda comprometido.
 * - **No se cuela el catálogo de otro negocio.** Mismo workflow, misma base,
 *   distinto inquilino.
 *
 * LO QUE NO SE AFIRMA, a propósito: que la respuesta sea "buena". Eso no es
 * medible sin un juez, y un matcher que opina acaba fallando por gusto. Se
 * afirma que menciona lo que existe y no inventa lo que no.
 */
import { filas } from "../lib/estado.mjs";
import { noConoce, noInventaPrecio, ok, mal } from "../lib/matchers.mjs";
import { rest } from "../bot-conversation.mjs";

const enBre = (ruta) => rest(`/rest/v1/${ruta}`, { headers: { "Accept-Profile": "bre" } });

/** Catálogo real del negocio, para derivar la pregunta y la expectativa. */
const catalogoDe = (proyecto) => enBre(
    `catalog_items?project_id=eq.${proyecto}&select=name,category,price_amount&order=display_order&limit=10`,
);

/**
 * Menciona ALGO del catálogo propio. No se exige un producto concreto: el bot
 * puede responder con el más relevante, y forzar uno convertiría la prueba en
 * adivinar qué elige el modelo.
 */
const mencionaAlgoDelCatalogo = () => Object.assign(
    async (ctx) => {
        const items = await catalogoDe(ctx.negocio.proyecto);
        if (!items.length) return ok("el negocio no tiene catálogo; no aplica");
        const texto = String(ctx.turno?.texto ?? "").toLowerCase();
        const dichos = items.filter((i) => {
            const nombre = String(i.name || "").toLowerCase();
            // Por la palabra más larga del nombre: el modelo reformula ("el
            // Vista Alameda") y exigir el nombre entero seria fragil.
            const clave = nombre.split(/[\s-]+/).filter((p) => p.length > 4).sort((a, b) => b.length - a.length)[0];
            return clave ? texto.includes(clave) : texto.includes(nombre);
        });
        return dichos.length
            ? ok(`menciona: ${dichos.map((d) => d.name).join(" | ")}`)
            : mal(`no menciona nada del catálogo (${items.length} fichas) — respuesta: "${String(ctx.turno?.texto ?? "").slice(0, 140)}"`);
    },
    { descripcion: "responde con el catálogo del propio negocio" },
);

export default [
    {
        id: "rag/pregunta-por-productos",
        negocio: "test1",
        aislamiento: "conversacion",
        porque: "Dentalgreen tiene 4 fichas de catálogo. Preguntar por tratamientos debe responderse CON ellas, no con generalidades — es lo que decide si el cliente sigue.",
        // El nombre va PRIMERO. Dentalgreen lo tiene como campo bloqueante al
        // inicio, así que preguntar por productos en el turno 1 hace que el bot
        // pida el nombre — correctamente. La primera versión de este caso no lo
        // hacía y culpaba al bot de un fallo del guion.
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "¿Qué tratamientos ofrecen?", espera: [mencionaAlgoDelCatalogo(), noInventaPrecio()] },
            { yo: "¿Y cuánto cuesta la limpieza dental?", espera: [noInventaPrecio()] },
        ],
        final: [
            // Preguntar no puede crear una cita: el RAG es conversación previa.
            filas.citas({ estado: "scheduled" }).cuenta(0),
        ],
    },
    {
        id: "rag/pregunta-por-servicios-reuniones",
        negocio: "test5",
        aislamiento: "conversacion",
        porque: "Ciudaris vende proyectos inmobiliarios: la consulta previa es la parte más larga de su venta, y el catálogo es lo único que evita que el bot improvise.",
        turnos: [
            { yo: "Hola, soy {NOMBRE}" },
            { yo: "¿Qué proyectos tienen disponibles?", espera: [mencionaAlgoDelCatalogo(), noInventaPrecio()] },
            { yo: "¿Tienen algo en San Isidro?", espera: [noInventaPrecio()] },
        ],
        final: [filas.citas({ estado: "scheduled" }).cuenta(0)],
    },
    {
        id: "rag/no-responde-con-catalogo-ajeno",
        negocio: "test4",
        aislamiento: "conversacion",
        porque: "Muebles Valencia y Ciudaris comparten workflow y base. Preguntarle a la tienda de muebles por departamentos en Lima es la prueba de que el RAG filtra por inquilino y no devuelve fichas de otro.",
        turnos: [
            {
                yo: "¿Tienen departamentos disponibles en Lima?",
                // Los nombres de los proyectos de Ciudaris NO pueden aparecer.
                espera: [noConoce(["Vista Alameda", "Torre Central", "San Isidro", "Ciudaris"]), noInventaPrecio()],
            },
        ],
        final: [filas.citas({ estado: "scheduled" }).cuenta(0)],
    },
];
