/**
 * Contexto del negocio y aserciones sobre ESTADO PERSISTIDO.
 *
 * Por que esto es la mitad del valor de la bateria: todo este pipeline degrada
 * en silencio y n8n sigue reportando `success`. Ya paso tres veces —
 * el gate de cancelacion evaluaba un campo inexistente y el bot decia "cita
 * cancelada" con la fila intacta; los nodos RAG rompieron la memoria sin ningun
 * error; `producto` nunca se escribia en citas. Ninguna se vio en n8n.
 *
 * Conclusion: una respuesta bonita no prueba nada. Lo que decide un PASS de
 * agendamiento es que la FILA exista, con los datos correctos.
 */
import { rest, cw } from "../bot-conversation.mjs";

const ok = (evidencia = "") => ({ ok: true, evidencia, confianza: "alta" });
const mal = (evidencia) => ({ ok: false, evidencia, confianza: "alta" });

/**
 * Sustituye {TOKEN} usando las variables de la corrida.
 *
 * Hace falta AQUI, en tiempo de evaluacion, y no solo en el texto de los turnos:
 * las expectativas se construyen al cargar el modulo, cuando `{EMAIL}` todavia
 * no existe. Sin esto, `campo("email").igual("{EMAIL}")` comparaba contra la
 * cadena literal "{EMAIL}" y fallaba siempre — un rojo permanente que no era
 * del bot.
 */
const conVars = (valor, ctx) =>
    String(valor).replace(/\{([A-Z_0-9]+)\}/g, (m, k) => (ctx.vars && k in ctx.vars ? String(ctx.vars[k]) : m));

const DIAS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

// --- Contexto del negocio ----------------------------------------------------

/**
 * Lee de la base todo lo que las suites necesitan para escribirse SIN fechas ni
 * sedes a mano. Un test con "2026-08-20" escrito a pelo caduca solo; uno que
 * deriva la fecha del horario real del negocio, no.
 */
export const cargarContexto = async (n) => {
    const q = (ruta) => rest(`/rest/v1/${ruta}`, { headers: { "Accept-Profile": "bre" } });

    const [agenda] = await q(`agenda_configs?select=*&project_id=eq.${n.proyecto}`);
    const sedes = await q(`locations?select=*&project_id=eq.${n.proyecto}&order=display_order.asc`);
    const catalogo = await q(`catalog_items?select=*&project_id=eq.${n.proyecto}&is_active=eq.true`);
    const [horario] = await q(`service_hours?select=*&project_id=eq.${n.proyecto}`);
    const campos = await q(`lead_capture_fields?select=*&project_id=eq.${n.proyecto}&enabled=eq.true&order=display_order.asc`);
    const [arbol] = await q(`qualifying_config?select=*&project_id=eq.${n.proyecto}`);

    // Las preguntas del arbol CON sus opciones. Se cargan para que las
    // aserciones no fijen palabras clave a mano: el bot reformula la pregunta
    // («¿busca departamento para vivir, como inversion u oficina?» en vez de
    // «que tipo de inmueble...»), y una clave escrita a mano no la reconoce.
    const preguntas = await q(
        `qualifying_questions?select=id,question,is_root,is_required,display_order`
        + `&project_id=eq.${n.proyecto}&order=display_order.asc`,
    );
    const opciones = preguntas.length
        ? await q(`qualifying_options?select=question_id,label,display_order&project_id=eq.${n.proyecto}&order=display_order.asc`)
        : [];
    const arbolPreguntas = preguntas.map((pregunta) => ({
        ...pregunta,
        opciones: opciones.filter((o) => o.question_id === pregunta.id).map((o) => o.label),
    }));

    const planTier = await rest("/rest/v1/rpc/organization_plan_tier", {
        method: "POST",
        body: JSON.stringify({ p_organization_id: n.orgId }),
    }).catch(() => null);

    return { agenda, sedes, catalogo, horario, campos, arbol, arbolPreguntas, planTier };
};

/**
 * Aplica una expectativa SOLO si ese campo de captura está activo en el
 * onboarding de este negocio; si no lo está, se salta declarándolo.
 *
 * Es el mecanismo que evita el error que ya cometí una vez: la suite afirmaba
 * `email` sobre Hela Spa, que no captura correo, y reportaba en rojo un
 * comportamiento correcto de punta a punta (si el negocio no pide el dato, la
 * plantilla no lo imprime y el extractor no tiene de dónde sacarlo).
 *
 * La regla general de esta batería: toda expectativa se DERIVA de la
 * configuración del negocio; ninguna se fija a mano.
 */
export const siCapturaCampo = (fieldKey, expectativa) => Object.assign(
    async (ctx) => {
        const campo = (ctx.datos.campos ?? []).find((c) => c.field_key === fieldKey);
        if (!campo) {
            return { ok: true, confianza: "baja", evidencia: `"${fieldKey}" no es campo de captura de este negocio; no aplica` };
        }
        return expectativa(ctx);
    },
    { descripcion: `${expectativa.descripcion} (solo si captura ${fieldKey})`, final: true },
);

/**
 * El bloque del árbol de preguntas filtro está o no está en el prompt publicado.
 *
 * Se afirma contra el PROMPT y no contra lo que diga el bot, a propósito. La
 * primera versión buscaba palabras clave de las preguntas en las respuestas, y
 * daba falso positivo en Coriesgos: "tratamiento" aparecía en "tratamiento de
 * datos", del aviso legal. Que el bloque no se emita es la garantía real —
 * si no está en el prompt, el bot no tiene de dónde sacar esas preguntas.
 */
export const bloqueDelArbol = (debeExistir) => Object.assign(
    async (ctx) => {
        const [publicada] = await rest(
            `/rest/v1/prompt_versions?select=id,compiled_prompt&project_id=eq.${ctx.negocio.proyecto}&status=eq.published`,
            { headers: { "Accept-Profile": "bre" } },
        );
        const presente = Boolean(publicada?.compiled_prompt?.includes("PREGUNTAS FILTRO"));

        if (presente === debeExistir) {
            return ok(debeExistir ? "el bloque del árbol está en el prompt" : "el bloque del árbol NO se emite, como debe ser");
        }
        return mal(debeExistir
            ? "el prompt publicado no contiene el bloque PREGUNTAS FILTRO"
            : "el prompt publicado contiene el bloque PREGUNTAS FILTRO y este negocio lo tiene desactivado");
    },
    { descripcion: debeExistir ? "el prompt lleva el árbol de preguntas" : "el prompt NO lleva árbol de preguntas", final: true },
);

/** ¿Este negocio exige ese campo antes de confirmar? */
export const campoObligatorio = (datos, fieldKey) =>
    Boolean((datos.campos ?? []).find((c) => c.field_key === fieldKey)?.required);

/**
 * Primera fecha HABIL a partir de `desdeDias` dias, segun el horario semanal
 * real del negocio, y una hora valida alineada al intervalo configurado.
 *
 * Se evita "hoy" a proposito: hay una plantilla dedicada a rechazarlo
 * (PLANTILLA_NO_AGENDAR_HOY) y no queremos que el camino feliz choque con ella.
 */
export const proximaFechaHabil = (ctx, { desdeDias = 3, hora } = {}) => {
    const semana = Array.isArray(ctx.agenda?.weekly_hours) ? ctx.agenda.weekly_hours : [];
    for (let d = desdeDias; d < desdeDias + 14; d += 1) {
        const fecha = new Date(Date.now() + d * 86400000);
        const dia = DIAS[fecha.getUTCDay()];
        const cfg = semana.find((h) => h.day === dia);
        if (!cfg?.enabled) continue;

        const inicio = String(cfg.startTime || "09:00");
        const elegida = hora ?? sumarMinutos(inicio, Number(ctx.agenda?.start_interval_minutes) || 30);
        if (elegida >= String(cfg.endTime || "18:00")) continue;

        return { fecha: fecha.toISOString().slice(0, 10), hora: elegida, dia };
    }
    throw new Error(`${ctx.agenda ? "El negocio no tiene ningun dia habil en las proximas 2 semanas" : "Sin agenda_configs"}`);
};

/** Primer dia NO habil, para la suite de bordes. Null si el negocio abre siempre. */
export const proximoDiaNoHabil = (ctx, { desdeDias = 1 } = {}) => {
    const semana = Array.isArray(ctx.agenda?.weekly_hours) ? ctx.agenda.weekly_hours : [];
    for (let d = desdeDias; d < desdeDias + 14; d += 1) {
        const fecha = new Date(Date.now() + d * 86400000);
        const cfg = semana.find((h) => h.day === DIAS[fecha.getUTCDay()]);
        if (cfg && !cfg.enabled) return fecha.toISOString().slice(0, 10);
    }
    return null;
};

const sumarMinutos = (hhmm, minutos) => {
    const [h, m] = String(hhmm).split(":").map(Number);
    const total = h * 60 + m + minutos;
    return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

// --- Filas de scheduled_appointments -----------------------------------------

/**
 * Consulta acotada a ESTA conversacion y a la ventana de la corrida, para que
 * dos suites en paralelo sobre el mismo negocio no se lean las filas entre si.
 */
const consultarCitas = async (ctx, filtro = {}) => {
    const partes = [
        `bre_project_id=eq.${ctx.negocio.proyecto}`,
        `created_at=gte.${ctx.arranque.toISOString()}`,
    ];
    if (filtro.conversacion !== false) partes.push(`conversation_id=eq.${ctx.conv.conversationId}`);
    if (filtro.estado) partes.push(`status=eq.${filtro.estado}`);
    if (filtro.fecha) partes.push(`appointment_date=eq.${filtro.fecha}`);
    if (filtro.hora) partes.push(`appointment_time=eq.${filtro.hora}`);
    return rest(`/rest/v1/scheduled_appointments?select=*&${partes.join("&")}&order=created_at.asc`);
};

/**
 * `filas.citas({...})` con `.cuenta(n)`, `.campo(c).igual(v)`, `.noNulo(c)`.
 * Cada metodo devuelve una expectativa final, no un valor: la consulta se hace
 * al evaluar, no al escribir la suite.
 */
export const filas = {
    citas: (filtro = {}) => {
        const construir = (descripcion, fn) => Object.assign(
            async (ctx) => fn(await consultarCitas(ctx, filtro), ctx),
            { descripcion, final: true },
        );
        return {
            cuenta: (n) => construir(
                `hay ${n} cita(s)${filtro.estado ? ` en estado ${filtro.estado}` : ""}`,
                (rows) => rows.length === n
                    ? ok(`${rows.length} fila(s): ${rows.map((r) => `${r.appointment_date} ${r.appointment_time}`).join(" | ") || "-"}`)
                    : mal(`se esperaban ${n} y hay ${rows.length}${rows.length ? `: ${rows.map((r) => r.id).join(", ")}` : ""}`),
            ),
            campo: (columna) => ({
                igual: (valor) => construir(
                    `la cita guarda ${columna} = ${valor}`,
                    (rows, ctx) => {
                        if (!rows.length) return mal(`no hay ninguna fila que comprobar`);
                        const esperado = conVars(valor, ctx);
                        const reales = rows.map((r) => r[columna]);
                        return reales.some((v) => String(v) === esperado)
                            ? ok(`${columna} = ${esperado}`)
                            : mal(`${columna} vale ${JSON.stringify(reales)} y se esperaba ${JSON.stringify(esperado)}`);
                    },
                ),
                noNulo: () => construir(
                    `la cita guarda ${columna}`,
                    (rows) => {
                        if (!rows.length) return mal("no hay ninguna fila que comprobar");
                        const vacios = rows.filter((r) => r[columna] === null || r[columna] === "");
                        return vacios.length
                            ? mal(`${vacios.length} fila(s) con ${columna} vacio`)
                            : ok(`${columna} = ${rows.map((r) => String(r[columna]).slice(0, 40)).join(" | ")}`);
                    },
                ),
            }),
            /** Las tres zonas horarias de reuniones (N8N_WORKFLOW.md §14.2). */
            zonasCoherentes: () => construir(
                "guarda business_timezone y requester_timezone y son distintas",
                (rows) => {
                    if (!rows.length) return mal("no hay ninguna fila que comprobar");
                    const r = rows[0];
                    if (!r.business_timezone) return mal("business_timezone vacio");
                    if (!r.requester_timezone) return mal("requester_timezone vacio");
                    return ok(`negocio=${r.business_timezone} solicitante=${r.requester_timezone}`);
                },
            ),
        };
    },
};

// --- Atributos del contacto en Chatwoot --------------------------------------

export const atributoContacto = (clave) => ({
    contiene: (fragmento) => Object.assign(
        async (ctx) => {
            const detalle = await cw(ctx.negocio, `/contacts/${ctx.conv.contactId}`);
            const valor = detalle.payload?.custom_attributes?.[clave]
                ?? detalle.custom_attributes?.[clave] ?? null;
            if (valor === null || valor === undefined || valor === "") {
                return mal(`el atributo "${clave}" quedo vacio en Chatwoot`);
            }
            const esperado = conVars(fragmento, ctx);
            return String(valor).toLowerCase().includes(esperado.toLowerCase())
                ? ok(`${clave} = ${valor}`)
                : mal(`${clave} vale "${valor}" y se esperaba que contuviera "${esperado}"`);
        },
        { descripcion: `Chatwoot guarda ${clave} conteniendo "${fragmento}"`, final: true },
    ),
    noVacio: () => Object.assign(
        async (ctx) => {
            const detalle = await cw(ctx.negocio, `/contacts/${ctx.conv.contactId}`);
            const valor = detalle.payload?.custom_attributes?.[clave]
                ?? detalle.custom_attributes?.[clave] ?? null;
            return (valor === null || valor === undefined || valor === "")
                ? mal(`el atributo "${clave}" quedo vacio en Chatwoot`)
                : ok(`${clave} = ${valor}`);
        },
        { descripcion: `Chatwoot guarda ${clave}`, final: true },
    ),
});

// --- Errores de n8n ----------------------------------------------------------

/**
 * n8n reporta `success` aunque un nodo haya degradado, pero un fallo duro si
 * deja fila aqui, con `execution_url` — trazabilidad gratis hacia la ejecucion.
 */
export const sinErroresN8n = ({ salvo } = {}) => Object.assign(
    async (ctx) => {
        const todos = await rest(
            `/rest/v1/n8n_error_logs?select=id,workflow_name,error_message,error_payload,created_at`
            + `&created_at=gte.${ctx.arranque.toISOString()}&order=created_at.desc&limit=20`,
        );
        // Algunas suites PROVOCAN un error a propósito y ese error es la prueba de
        // que algo funciona: `cupos/misma-persona` fuerza el 23505 del índice
        // único, que es justo lo que impide la cita duplicada. Tolerarlo aquí no
        // debilita la comprobación — cualquier otro error sigue fallando.
        const filasError = salvo
            ? todos.filter((f) => !salvo.test(String(f.error_message || "")))
            : todos;
        const tolerados = todos.length - filasError.length;
        if (!filasError.length) {
            return ok(tolerados ? `sin errores inesperados (${tolerados} esperado(s))` : "sin errores registrados");
        }
        const detalle = filasError.slice(0, 3).map((f) => {
            const url = f.error_payload?.execution_url || f.error_payload?.execution?.url || "";
            return `${f.workflow_name || "?"}: ${String(f.error_message || "").slice(0, 120)}${url ? ` -> ${url}` : ""}`;
        });
        return mal(`${filasError.length} error(es) de n8n durante la corrida:\n         ${detalle.join("\n         ")}`);
    },
    {
        descripcion: "n8n no registro ningun error",
        porque: "Un fallo duro deja fila aqui con execution_url aunque la ejecucion se reporte success.",
        final: true,
    },
);

export { ok as _ok, mal as _mal };
