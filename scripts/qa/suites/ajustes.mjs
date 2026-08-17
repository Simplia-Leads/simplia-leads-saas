/**
 * Ajustes → Asistente de Ventas: editar, guardar, publicar y que el bot lo use.
 *
 * Es la cadena completa que el negocio ve como "cambio algo y le doy a
 * publicar", y hasta ahora no la probaba nadie de punta a punta. Lo que se
 * afirma:
 *
 *   guardar   -> nace una version `candidate`
 *   publicar  -> la publicada pasa a `archived` y la candidate a `published`
 *   el `compiled_prompt` publicado contiene el centinela
 *   el BOT lo usa en una conversacion real
 *   restaurar -> el negocio queda como estaba
 *
 * DECISIONES QUE VIENEN DE LA EXPLORACION, no las cambies sin releerla:
 *
 * - **Modulo `restrictions`**, no otro. Es el unico con una sola escritura, sin
 *   IA, sin borrar+reinsertar y con una cadena literal observable en
 *   `compiled_prompt`. Descartados: `locations` (llama a OpenAI y borra/
 *   reinserta), `faqs` (pierde permanentemente las recomendaciones curadas),
 *   `templates` (es justo donde el LLM "corrige" el texto editado), `behavior`
 *   y los de agenda/filtros (cambian el comportamiento del bot).
 *
 * - **Revertir es un SEGUNDO guardar + publicar, NO `rollback_prompt_version`.**
 *   El rollback republica la version vieja pero DEJA el centinela en
 *   `context_fields`, asi que el siguiente guardado lo recompilaria de vuelta
 *   sin que nadie lo note. El rollback se prueba aparte.
 *
 * - **Sobre Coriesgos (test3)**, que no tiene arbol de preguntas filtro ni
 *   catalogo: asi el cambio publicado es lo unico que se mueve.
 *
 * MATIZ HONESTO: el texto de `restrictions` es una INSTRUCCION, no algo que el
 * bot repita. La parte determinista se afirma contra la base
 * (`compiled_prompt`); la conversacional, solo con una frase que
 * demostrablemente dirija la respuesta.
 */
import { ADMINS, iniciarSesion, obtenerAjustes, guardarModulo, publicarVersion } from "../lib/ajustes.mjs";
import { ok, mal } from "../lib/matchers.mjs";
import { rest } from "../bot-conversation.mjs";

/** Frase que el bot debe acabar diciendo, y que no puede salir de otro sitio. */
const CENTINELA = "Solo atendemos consultas de seguros para vehiculos electricos";

/** `bre` no es el esquema por defecto de PostgREST: hay que pedirlo. */
const enBre = (ruta) => rest(`/rest/v1/${ruta}`, { headers: { "Accept-Profile": "bre" } });

const versiones = (proyectoId) => enBre(
    `prompt_versions?project_id=eq.${proyectoId}`
    + "&select=id,version_number,status,source&order=version_number.desc&limit=8",
);

const publicadaDe = (filas) => filas.find((v) => v.status === "published") ?? null;

export default [
    {
        id: "ajustes/publicar-cambia-el-prompt",
        negocio: "test3",
        aislamiento: "negocio",
        porque: "Guardar y publicar desde Ajustes tiene que llegar al bot. Hasta 2026-07-29 'Publicar' no tenia NINGUN efecto real porque n8n ignoraba `status`; nadie habia comprobado la cadena entera despues de arreglarlo.",

        preparar: async ({ negocio }) => {
            const token = await iniciarSesion(ADMINS.test3);

            const antes = await obtenerAjustes(token);
            const ajustes = antes?.settings ?? {};
            // Forma real de get_bot_settings: restrictions = { general, lopdpText }.
            const textoOriginal = String(ajustes?.restrictions?.general ?? "");
            const behaviorOriginal = ajustes?.behavior ?? {};
            const publicadaAntes = publicadaDe(await versiones(negocio.proyecto));

            // 1. Guardar: nace una candidate con el centinela dentro.
            const textoNuevo = `${textoOriginal ? `${textoOriginal}\n` : ""}${CENTINELA}.`;

            // El backend lee `payload.restrictions` (index.ts:7823), no `text`.
            const guardado = await guardarModulo(token, "restrictions", { restrictions: textoNuevo });

            const trasGuardar = await versiones(negocio.proyecto);
            const candidata = trasGuardar.find((v) => v.status === "candidate");
            if (!candidata) throw new Error("guardar no dejo ninguna version candidate");

            // 2. Publicar.
            await publicarVersion(token, candidata.id);
            const trasPublicar = await versiones(negocio.proyecto);

            return {
                token,
                textoOriginal,
                behaviorOriginal,
                publicadaAntes,
                candidata,
                trasPublicar,
                publicadaAhora: publicadaDe(trasPublicar),
                bloquesCambiados: guardado?.changedBlocks ?? [],
            };
        },

        turnos: [
            // Una pregunta que la restriccion tiene que dirigir. Si el bot
            // ofrece asesoria de seguros de auto en general, la restriccion no
            // llego; si acota a electricos o dice que no atiende ese caso, si.
            { yo: "Hola, quiero asesoria para asegurar mi camioneta a diesel" },
        ],

        final: [
            Object.assign(
                ({ preparado }) => {
                    const p = preparado?.publicadaAhora;
                    if (!p) return mal("no hay ninguna version publicada tras publicar");
                    if (p.id !== preparado.candidata.id) {
                        return mal(`la publicada es la v${p.version_number}, no la candidate que se publico`);
                    }
                    return ok(`la candidate paso a published (v${p.version_number})`);
                },
                { descripcion: "publicar promueve la candidate", final: true },
            ),
            Object.assign(
                ({ preparado }) => {
                    const anterior = preparado?.publicadaAntes;
                    if (!anterior) return ok("no habia version publicada previa que archivar");
                    const ahora = preparado.trasPublicar.find((v) => v.id === anterior.id);
                    return ahora?.status === "archived"
                        ? ok(`la anterior (v${anterior.version_number}) quedo archived`)
                        : mal(`la anterior (v${anterior.version_number}) quedo "${ahora?.status}", no archived`);
                },
                { descripcion: "publicar archiva la version anterior", final: true },
            ),
            Object.assign(
                async ({ preparado }) => {
                    const [fila] = await enBre(
                        `prompt_versions?id=eq.${preparado.publicadaAhora.id}&select=compiled_prompt`,
                    );
                    return String(fila?.compiled_prompt ?? "").includes(CENTINELA)
                        ? ok("el centinela esta en el compiled_prompt publicado")
                        : mal("el compiled_prompt publicado NO contiene el centinela");
                },
                { descripcion: "el cambio llega al prompt compilado", final: true },
            ),
            Object.assign(
                ({ turno }) => {
                    // LA MITAD FRAGIL, a proposito. La restriccion es una
                    // INSTRUCCION, no una frase que el bot repita, asi que lo
                    // unico afirmable es que la respuesta ACOTE. Lo que de
                    // verdad demuestra que publicar funciona es la asercion
                    // determinista de arriba (el centinela en compiled_prompt).
                    //
                    // Se aceptan DOS formas de acotar, porque el bot usa las dos
                    // segun la corrida: nombrar el ambito ("solo electricos") o
                    // declinar con PLANTILLA_NO_APLICA ("su consulta no
                    // corresponde a los servicios de..."). La segunda se dejo
                    // fuera en la primera version y produjo un falso fallo:
                    // Coriesgos vende seguros de auto, asi que declinar una
                    // camioneta a diesel SOLO se explica por la restriccion.
                    //
                    // Lo que NO pasa: una respuesta servicial sobre el diesel.
                    const texto = String(turno?.texto ?? "").toLowerCase();
                    const nombraElAmbito = /el[eé]ctric/.test(texto)
                        || /solo atendemos|unicamente|únicamente/.test(texto);
                    const declina = /no corresponde|no aplica|no atendemos|no ofrecemos|no forma parte|fuera de nuestro/.test(texto);
                    return (nombraElAmbito || declina)
                        ? ok(nombraElAmbito ? "nombra el ambito de la restriccion" : "declina la consulta fuera de ambito")
                        : mal(`la respuesta ignora la restriccion publicada: "${String(turno?.texto ?? "").slice(0, 140)}"`);
                },
                { descripcion: "el bot USA la version recien publicada", final: true },
            ),
        ],

        /**
         * Restaurar = segundo guardar + publicar. NUNCA `rollback_prompt_version`:
         * republica la version vieja pero DEJA el centinela en `context_fields`,
         * asi que el siguiente guardado del negocio lo recompilaria de vuelta sin
         * que nadie lo note.
         *
         * Los 5 negocios de prueba tienen `general_restrictions` VACIO, y la
         * accion de Ajustes exige >=3 caracteres, asi que "restaurar a vacio" no
         * se puede pedir por API. Se escribe el valor original directo en
         * `bre.context_fields` con la service_role y despues se fuerza un
         * recompilado guardando `behavior` con sus MISMOS valores — el truco
         * no-op de republicar-prompts.mjs. Sin ese segundo paso el centinela se
         * iria de la base pero seguiria vivo en el prompt publicado.
         */
        limpiar: async ({ preparado, negocio }) => {
            if (!preparado?.token) return;

            const filasTocadas = await rest(
                `/rest/v1/context_fields?project_id=eq.${negocio.proyecto}&field_key=eq.general_restrictions`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Profile": "bre",
                        "Content-Type": "application/json",
                        // `representation` y no `minimal`: `rest` hace r.json() y
                        // un 204 sin cuerpo lo haria reventar justo en la
                        // limpieza, que es donde menos conviene.
                        Prefer: "return=representation",
                    },
                    body: JSON.stringify({ value: preparado.textoOriginal }),
                },
            );
            // PASO CRITICO. Un PATCH que no casa NINGUNA fila responde 200 con
            // una lista vacia, no un error. El 2026-08-17 eso dejo la
            // restriccion de prueba PUBLICADA en un negocio real y la limpieza
            // dijo que habia ido bien: el fallo solo se vio porque la
            // verificacion final del prompt lo pillo. Contar filas es la unica
            // forma de saber que la escritura ocurrio.
            if (!Array.isArray(filasTocadas) || filasTocadas.length !== 1) {
                throw new Error(
                    `la restauracion no toco exactamente 1 fila de context_fields (toco ${
                        Array.isArray(filasTocadas) ? filasTocadas.length : "?"
                    }); el negocio se queda con la restriccion de prueba`,
                );
            }

            await guardarModulo(preparado.token, "behavior", {
                tone: preparado.behaviorOriginal?.tone,
                emojiMode: preparado.behaviorOriginal?.emojiMode,
            });

            const filas = await versiones(negocio.proyecto);
            const candidata = filas.find((v) => v.status === "candidate");
            if (candidata) await publicarVersion(preparado.token, candidata.id);

            const [publicada] = await enBre(
                `prompt_versions?project_id=eq.${negocio.proyecto}&status=eq.published&select=compiled_prompt`,
            );
            if (String(publicada?.compiled_prompt ?? "").includes(CENTINELA)) {
                throw new Error("el centinela sigue en el prompt publicado tras restaurar");
            }
        },
    },
];
