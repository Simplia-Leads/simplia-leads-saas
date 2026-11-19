/**
 * Bateria conversacional: conduce conversaciones guionizadas contra los
 * negocios reales y AFIRMA cosas sobre la respuesta y sobre el estado guardado.
 *
 *   node scripts/qa/run-bot-suite.mjs --solo-preflight
 *   node scripts/qa/run-bot-suite.mjs --plan
 *   node scripts/qa/run-bot-suite.mjs --limpiar          (borra las citas de prueba)
 *
 *   # Cualquier corrida REAL (gasta turnos = gasta OpenAI del negocio) exige
 *   # --confirm-cost, y --confirm-cost-high ademas si el estimado > $1 USD:
 *   node scripts/qa/run-bot-suite.mjs --suites memoria --negocios test3 --confirm-cost
 *   node scripts/qa/run-bot-suite.mjs --suites memoria,cupos --confirm-cost --confirm-cost-high
 *   node scripts/qa/run-bot-suite.mjs --confirm-cost --confirm-cost-high --max-turnos 50 --max-costo 3
 *
 * Por que existe: este pipeline degrada EN SILENCIO y n8n sigue reportando
 * `success`. El arnes que habia (bot-conversation.mjs) imprime la transcripcion
 * y no afirma nada, asi que un fallo solo se veia si alguien leia el texto con
 * atencion. Aqui cada turno lleva expectativas, y el veredicto de agendamiento
 * lo da la FILA en base de datos, no lo bonito que sonara la respuesta.
 *
 * ============================================================================
 * COSTO Y APROBACION OBLIGATORIA (agregado 2026-08-28)
 * ============================================================================
 * En agosto de 2026 se gastaron ~$46.66 USD en la API key de OpenAI del bot de
 * pruebas: 67 corridas / 674 casos / 2,694 turnos de ESTE runner, corridos sin
 * ningun limite ni aprobacion previa. Cada turno de esta bateria dispara una
 * llamada REAL a OpenAI: el mensaje entra por Chatwoot, n8n lo procesa con el
 * bot real del negocio, y paga la clave de OpenAI configurada en el VAULT de
 * ese negocio (`openai_api_key_bot`) -- este script nunca llama a OpenAI ni lee
 * una clave suya del entorno. Por eso `test3` y `test4` deben tener configurada
 * una clave dedicada a QA (documentada como `OPENAI_QA_API_KEY`), nunca la de
 * un cliente real -- confirmalo antes de aprobar cualquier corrida real.
 *
 * Regla para cualquier agente (Claude, Codex u otro) o persona: antes de correr
 * algo que consuma IA hay que DETENERSE, mostrar el plan (negocios, suites,
 * casos, turnos estimados, modelo, costo estimado min/prom/max, que datos toca,
 * como se limpia, riesgos) y esperar un "aprobado" EXPLICITO para esa corrida
 * concreta -- sin eso, solo se permite `--plan`/`--solo-preflight` (dry-run,
 * cero turnos). Ver la plantilla completa y los umbrales ($1 -> doble
 * confirmacion, $5 -> partir en lotes) en `docs/qa/BATERIA_CONVERSACIONAL.md`
 * seccion "Costo y aprobacion obligatoria".
 *
 * Candados de este runner (no reemplazan la aprobacion humana, la hacen dificil
 * de saltarse por accidente):
 *   --confirm-cost          obligatorio para cualquier corrida real.
 *   --confirm-cost-high     obligatorio ademas si el estimado > $1 USD.
 *   --override-batch-limit  obligatorio ademas si el estimado > $5 USD (se
 *                           recomienda partir con --suites/--negocios en vez).
 *   --max-turnos N          corta la corrida al alcanzar N turnos reales.
 *   --max-costo USD         corta la corrida al alcanzar ese estimado.
 *
 * Requiere SUPABASE_SERVICE_ROLE (ver .env.qa, ignorado por git).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "../..");

// Carga .env.qa antes de importar nada que lea process.env al evaluarse.
const envQa = path.join(raiz, ".env.qa");
if (existsSync(envQa)) {
    for (const linea of readFileSync(envQa, "utf8").split(/\r?\n/)) {
        const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
}

const { NEGOCIOS, resolverNegocio, abrirConversacion, turno, mensajesEntregados, rest } =
    await import("./bot-conversation.mjs");
const { cargarContexto, proximaFechaHabil, proximoDiaNoHabil, sinErroresN8n } = await import("./lib/estado.mjs");
const { INVARIANTES, entregado } = await import("./lib/matchers.mjs");
const { tomarCerrojo } = await import("./lib/cerrojos.mjs");

// --- CLI ---------------------------------------------------------------------

const arg = (nombre, porDefecto = null) => {
    const i = process.argv.indexOf(`--${nombre}`);
    return i >= 0 ? (process.argv[i + 1] ?? true) : porDefecto;
};
const bandera = (nombre) => process.argv.includes(`--${nombre}`);
const lista = (v) => (typeof v === "string" ? v.split(",").map((s) => s.trim()).filter(Boolean) : null);

const RUN_ID = arg("run") || `qa${Date.now().toString(36)}`;
const SOLO_PREFLIGHT = bandera("solo-preflight");
const SOLO_PLAN = bandera("plan");

// Candados de costo -- ver "COSTO Y APROBACION OBLIGATORIA" arriba y
// docs/qa/BATERIA_CONVERSACIONAL.md antes de tocar cualquiera de estos.
const CONFIRM_COST = bandera("confirm-cost");
const CONFIRM_COST_HIGH = bandera("confirm-cost-high");
const OVERRIDE_BATCH_LIMIT = bandera("override-batch-limit");
const MAX_TURNOS = arg("max-turnos") ? Number(arg("max-turnos")) : null;
const MAX_COSTO = arg("max-costo") ? Number(arg("max-costo")) : null;

const C = process.stdout.isTTY
    ? { ok: "\x1b[32m", mal: "\x1b[31m", av: "\x1b[33m", dim: "\x1b[2m", off: "\x1b[0m" }
    : { ok: "", mal: "", av: "", dim: "", off: "" };

/**
 * Estimacion EMPIRICA de costo por turno -- NO es precio oficial de OpenAI.
 *
 * Se deriva del incidente real de 2026-08: $46.66 USD / 2,694 turnos =
 * $0.0173/turno promedio, corridos sin ningun limite ni aprobacion (ver
 * docs/qa/BATERIA_CONVERSACIONAL.md "Costo y aprobacion obligatoria"). `min`/
 * `max` son margenes de seguridad (conversaciones cortas vs. largas con
 * reintentos), no una medicion nueva. Sirve solo para decidir si hace falta
 * aprobacion humana antes de correr, no para facturar -- recalibrar si el bot
 * cambia de modelo (hoy `o3-mini`, ver CLAUDE.md "Onboarding BRE").
 */
const COSTO_TURNO_USD = { min: 0.008, prom: 0.0173, max: 0.05 };
const MODELO_BOT = "o3-mini (bot de n8n en produccion)";

const estimarCosto = (turnos) => ({
    min: turnos * COSTO_TURNO_USD.min,
    prom: turnos * COSTO_TURNO_USD.prom,
    max: turnos * COSTO_TURNO_USD.max,
});
const usd = (n) => `$${n.toFixed(2)}`;

/** Resumen de plan + costo, compartido entre --plan y el candado pre-corrida. */
const imprimirResumenPlan = (suites, negocios) => {
    const turnos = suites.reduce((a, s) => a + s.turnos.length, 0);
    const costo = estimarCosto(turnos);
    console.log(`corrida ${RUN_ID} -- ${suites.length} caso(s), ${turnos} turnos estimados sobre ${negocios.join(", ")}`);
    for (const s of suites) {
        console.log(`  ${s.negocio.padEnd(6)} ${s.id.padEnd(34)} ${s.turnos.length} turnos  [${s.aislamiento ?? "conversacion"}]`);
    }
    console.log(`\nModelo: ${MODELO_BOT}`);
    console.log(`Costo estimado: ${usd(costo.min)} - ${usd(costo.prom)} - ${usd(costo.max)} USD (min-prom-max)`);
    console.log(`${C.av}Recordatorio${C.off}: confirma que ${negocios.join(", ")} usan una clave OpenAI de QA dedicada`
        + " (OPENAI_QA_API_KEY / vault openai_api_key_bot), NUNCA la de un cliente real."
        + ' Ver docs/qa/BATERIA_CONVERSACIONAL.md "Costo y aprobacion obligatoria".');
    return { turnos, costo };
};

// --- Preflight ---------------------------------------------------------------

/**
 * Ocho comprobaciones, todas nacidas de un fallo real de este repo. Si alguna
 * falla NO se gasta un solo turno: cada turno cuesta tiempo y tokens de la
 * clave OpenAI del propio negocio.
 */
const preflight = async (claves) => {
    const problemas = [];
    const info = [];

    for (const clave of claves) {
        const n = await resolverNegocio(clave);
        const ctx = await cargarContexto(n);

        // `trial` apaga el INSERT (TRIAL_PERSIST_GATE, N8N_WORKFLOW.md §17): toda
        // asercion sobre scheduled_appointments seria VERDE EN FALSO.
        if (ctx.planTier !== "paid") {
            problemas.push(`${clave}: plan_tier = ${ctx.planTier}; el bot no escribira citas y las aserciones darian verde en falso`);
        }
        if (!ctx.agenda) problemas.push(`${clave}: sin bre.agenda_configs`);
        if (!ctx.sedes?.length && n.objetivo === "appointments") {
            problemas.push(`${clave}: sin sedes configuradas`);
        }

        const [proyecto] = await rest(
            `/rest/v1/projects?select=id,bot_enabled&id=eq.${n.proyecto}`,
            { headers: { "Accept-Profile": "bre" } },
        );
        if (proyecto && proyecto.bot_enabled === false) {
            problemas.push(`${clave}: bot_enabled = false; el bot no respondera`);
        }

        const publicadas = await rest(
            `/rest/v1/prompt_versions?select=version_number&project_id=eq.${n.proyecto}&status=eq.published`,
            { headers: { "Accept-Profile": "bre" } },
        );
        if (!publicadas.length) problemas.push(`${clave}: no tiene ninguna version de prompt publicada`);

        info.push(`  ${clave.padEnd(6)} ${String(n.nombre).padEnd(30)} tier=${ctx.planTier} cupo=${ctx.agenda?.capacity_per_slot} `
            + `int=${ctx.agenda?.start_interval_minutes}min sedes=${ctx.sedes?.length ?? 0} `
            + `catalogo=${ctx.catalogo?.length ?? 0} v${publicadas[0]?.version_number ?? "?"}`);
    }

    // Citas AJENAS a la bateria que ocupan huecos futuros.
    //
    // `limpiarProyecto` solo borra las filas de la persona QA, asi que una cita
    // dejada por una prueba MANUAL se queda para siempre. El 2026-08-17 una fila
    // de "Luis gomez" del 14 de agosto (misma conversacion, mismo hueco que
    // pide `cupos/citas-limite`) hizo fallar la suite contra el indice unico, y
    // costo cuatro diagnosticos equivocados porque el sintoma —"duplicate key"—
    // apuntaba al codigo y no a los datos. Avisar aqui es barato; volver a
    // perseguirlo, no.
    try {
        const ajenas = await rest(
            "/rest/v1/scheduled_appointments"
            + "?select=full_name,appointment_date,appointment_time,bre_project_id"
            + `&status=in.(scheduled,rescheduled)&appointment_date=gte.${new Date().toISOString().slice(0, 10)}`
            // "ajena" = de cualquiera menos de la persona QA, en cualquiera de
            // las formas en que el bot puede haber guardado su nombre.
            + `&${filtroNombresQA().replace("full_name=in.", "full_name=not.in.")}`,
        );
        const mias = ajenas.filter((f) => claves.some((c) => NEGOCIOS[c]?.proyecto === f.bre_project_id));
        if (mias.length) {
            info.push(`  ${C.av}aviso${C.off}  ${mias.length} cita(s) ajena(s) a la bateria ocupan huecos futuros`
                + ` (${mias.slice(0, 3).map((f) => `${f.full_name} ${f.appointment_date} ${f.appointment_time}`).join(" | ")}).`
                + " Si una suite de cupos falla con 'duplicate key', empieza por aqui.");
        }
    } catch { /* el aviso nunca puede tumbar el preflight */ }

    console.log(`${C.dim}--- preflight ---${C.off}`);
    info.forEach((l) => console.log(l));
    if (problemas.length) {
        console.log(`\n${C.mal}Preflight NO pasa:${C.off}`);
        problemas.forEach((p) => console.log(`  - ${p}`));
        return false;
    }
    console.log(`${C.ok}preflight OK${C.off}\n`);
    return true;
};

// --- Ejecucion de una suite --------------------------------------------------

const sustituir = (texto, vars) =>
    String(texto).replace(/\{([A-Z_0-9]+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

const evaluar = async (expectativa, ctx) => {
    try {
        return { ...(await expectativa(ctx)), descripcion: expectativa.descripcion, porque: expectativa.porque };
    } catch (error) {
        return { ok: false, evidencia: `la expectativa reviento: ${error.message}`, confianza: "alta", descripcion: expectativa.descripcion };
    }
};

/**
 * Desplazamiento de dia propio de cada suite.
 *
 * Las suites de un mismo negocio reutilizan la MISMA conversacion, asi que si
 * todas piden el mismo hueco chocan entre si: el indice unico
 * `scheduled_appointments_activa_unica` las rechaza con un 23505 (misma persona,
 * mismo bloque) y la suite reporta "0 citas" culpando al bot de un choque que
 * causo la propia bateria. Dando a cada una su dia, el problema desaparece sin
 * necesidad de un pool de conversaciones.
 */
const desplazamientoDe = (id) => {
    let h = 0;
    for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return 3 + (h % 10);
};

/**
 * Ciudad del SOLICITANTE para las suites de reuniones.
 *
 * Se elige una con el MISMO desfase horario que el negocio pero DISTINTO nombre
 * IANA. Las dos condiciones son necesarias:
 *
 *  - Distinto nombre, para que `business_timezone` y `requester_timezone` no
 *    coincidan y la aserción sobre las tres zonas signifique algo.
 *  - Mismo desfase, porque el bot interpreta la hora que teclea el usuario como
 *    hora DEL USUARIO y la convierte a hora del negocio. Con Ciudaris (Lima) y
 *    un solicitante en Madrid, "las 10:00" se convertían en las 03:00 del
 *    negocio y el bot las rechazaba, con toda la razón, por estar fuera del
 *    horario de atención. El test parecía un fallo del bot y era del guion.
 *
 * Derivarla de las sedes no servía: un negocio de reuniones no tiene sedes, así
 * que quedaba vacía y el bot se pasaba la conversación entera pidiendo la
 * ubicación — también con razón.
 */
const CIUDADES_MISMO_HUSO = {
    "America/Lima": "Quito, Ecuador",            // ambas UTC-5
    "America/Guayaquil": "Lima, Perú",           // ambas UTC-5
    "America/Bogota": "Quito, Ecuador",          // ambas UTC-5
    "Europe/Madrid": "París, Francia",           // ambas UTC+2 en verano
    "America/Mexico_City": "San José, Costa Rica", // ambas UTC-6
};
const ciudadSolicitante = (tz) => CIUDADES_MISMO_HUSO[String(tz || "")] ?? "Quito, Ecuador";

const correrSuite = async (suite, negocioClave) => {
    const n = await resolverNegocio(negocioClave);
    const datos = await cargarContexto(n);
    const arranque = new Date();

    // Estado limpio antes de empezar: una cita dejada por la suite anterior en
    // el mismo negocio bloquearia el bloque (Dentalgreen tiene cupo 1).
    await limpiarProyecto(n.proyecto);

    const conv = await abrirConversacion(n, {
        conversationId: suite.conversacion ?? process.env[`CONV_${negocioClave.toUpperCase()}`] ?? undefined,
        resetear: true,
    });

    const habil = proximaFechaHabil(datos, { desdeDias: suite.desdeDias ?? desplazamientoDe(suite.id) });
    const vars = {
        RUN: RUN_ID,
        // Un nombre PLAUSIBLE, y ademas la marca de limpieza (ver `limpiar`).
        // La primera version usaba "QA qamsu0le70" y el bot no lo reconocia como
        // nombre — con razon: no lo es. Eso convertia la suite de memoria en un
        // test injusto que culpaba al bot de un fallo del dato de prueba.
        NOMBRE: PERSONA_QA,
        EMAIL: `qa+${RUN_ID}@simplia.test`,
        TELEFONO: "0991234567",
        FECHA: habil.fecha,
        HORA: habil.hora,
        FECHA_NO_HABIL: proximoDiaNoHabil(datos) ?? "",
        SEDE_1: datos.sedes?.[0]?.name ?? "",
        SEDE_2: datos.sedes?.[1]?.name ?? datos.sedes?.[0]?.name ?? "",
        // Ciudad de la SEDE (solo tiene sentido en citas).
        CIUDAD: datos.sedes?.[0]?.address?.split(",").pop()?.trim() ?? "",
        CIUDAD_SOLICITANTE: ciudadSolicitante(datos.agenda?.timezone),
        ...(suite.vars ? suite.vars({ datos, habil }) : {}),
    };

    const resultado = {
        id: suite.id, negocio: negocioClave, negocioNombre: n.nombre,
        conversacion: conv.conversationId, porque: suite.porque,
        turnos: [], finales: [], transcripcion: [],
    };
    const historial = [];

    // Gancho de preparacion: hay casos que no empiezan hablando. La suite de
    // ajustes tiene que guardar y PUBLICAR una version por API antes de que el
    // bot pueda usarla, y luego dejar el negocio como estaba. Lo que devuelva
    // viaja en `ctx.preparado` para que las aserciones lo miren.
    let preparado = null;
    if (suite.preparar) {
        try {
            preparado = await suite.preparar({ negocio: n, datos, vars, conv });
        } catch (error) {
            resultado.finales.push({
                ok: false,
                descripcion: "preparacion del caso",
                detalle: error.message,
            });
            return resultado;
        }
    }

    for (const [i, paso] of suite.turnos.entries()) {
        const texto = sustituir(paso.yo, vars);
        const t = await turno(n, conv, texto);
        historial.push(t);
        resultado.transcripcion.push({ yo: texto, bot: t.texto });

        const ctx = { turno: t, historial, negocio: n, conv, datos, arranque, vars, preparado, entregados: [] };
        const comprobaciones = [...INVARIANTES, ...(paso.espera ?? [])];
        const rs = [];
        for (const e of comprobaciones) rs.push(await evaluar(e, ctx));
        resultado.turnos.push({ n: i + 1, yo: texto, bot: t.texto, agotado: t.agotado, comprobaciones: rs });

        // Si el bot no contesta, seguir gastando turnos no informa de nada nuevo.
        if (t.agotado) break;
    }

    // El troceador entrega los mensajes a Chatwoot uno a uno y con pausas, asi
    // que leer inmediatamente despues del ultimo turno deja fuera los ultimos
    // trozos y da falsos "mensajes perdidos". Se le da margen antes de mirar.
    await new Promise((r) => setTimeout(r, 8000));
    const entregados = await mensajesEntregados(n, conv).catch(() => []);
    const ctxFinal = { turno: historial.at(-1) ?? { texto: "" }, historial, negocio: n, conv, datos, arranque, vars, preparado, entregados };
    // `entregado.sinVinietasVacias()` va aqui y no en cada suite: una viñeta sin
    // valor puede salir en CUALQUIER plantilla, no solo en las de entrega.
    for (const e of [...(suite.final ?? []), entregado.sinVinietasVacias(), sinErroresN8n({ salvo: suite.erroresEsperados })]) {
        resultado.finales.push(await evaluar(e, ctxFinal));
    }
    resultado.entregados = entregados;

    // La restauracion corre SIEMPRE, tambien si el caso fallo: dejar a un
    // negocio real con una restriccion de prueba publicada seria peor que el
    // fallo que se estaba investigando.
    if (suite.limpiar) {
        try {
            await suite.limpiar({ negocio: n, datos, vars, conv, preparado });
        } catch (error) {
            resultado.finales.push({
                ok: false,
                descripcion: "restauracion del caso (el negocio pudo quedar tocado)",
                detalle: error.message,
            });
        }
    }
    return resultado;
};

// --- Reporte -----------------------------------------------------------------

const pintar = (r) => {
    const fallos = [];
    console.log(`\n${C.dim}===${C.off} ${r.id} · ${r.negocioNombre} · conversacion ${r.conversacion}`);
    if (r.porque) console.log(`${C.dim}    ${r.porque}${C.off}`);

    for (const t of r.turnos) {
        console.log(`${C.dim}  T${t.n} YO:  ${t.yo}${C.off}`);
        console.log(`${C.dim}     BOT: ${String(t.bot ?? "(sin respuesta)").split("\n")[0].slice(0, 100)}${C.off}`);
        for (const c of t.comprobaciones) {
            if (c.ok) continue;
            fallos.push({ ...c, turno: t.n });
            console.log(`  ${C.mal}FALLA${C.off}  T${t.n} ${c.descripcion}`);
            console.log(`         ${c.evidencia}`);
            if (c.porque) console.log(`${C.dim}         ${c.porque}${C.off}`);
        }
        const okN = t.comprobaciones.filter((c) => c.ok).length;
        console.log(`  ${C.ok}OK${C.off}     T${t.n} ${okN}/${t.comprobaciones.length} comprobaciones`);
    }
    for (const c of r.finales) {
        if (c.ok) { console.log(`  ${C.ok}OK${C.off}     ${c.descripcion} ${C.dim}(${c.evidencia})${C.off}`); continue; }
        fallos.push(c);
        console.log(`  ${C.mal}FALLA${C.off}  ${c.descripcion}`);
        console.log(`         ${c.evidencia}`);
        if (c.porque) console.log(`${C.dim}         ${c.porque}${C.off}`);
    }
    return fallos;
};

const guardarArtefactos = (resultados) => {
    const dir = path.join(raiz, "artifacts", "qa-bot", RUN_ID);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "resultado.json"), JSON.stringify({ runId: RUN_ID, fecha: new Date().toISOString(), resultados }, null, 2));

    // La transcripcion se guarda SIEMPRE, pase o falle: para un bot en espanol
    // es el artefacto mas util que existe.
    const md = resultados.map((r) => [
        `## ${r.id} · ${r.negocioNombre} · conversacion ${r.conversacion}`,
        r.porque ? `\n_${r.porque}_\n` : "",
        ...r.transcripcion.flatMap((t) => [`**YO:** ${t.yo}`, "", `**BOT:** ${t.bot ?? "_(sin respuesta)_"}`, ""]),
        r.entregados?.length ? `### Lo que vio el cliente (Chatwoot)\n${r.entregados.map((m) => `- ${m.contenido}`).join("\n")}\n` : "",
    ].join("\n")).join("\n---\n\n");
    writeFileSync(path.join(dir, "transcripciones.md"), md);
    return dir;
};

// --- Limpieza ----------------------------------------------------------------

/**
 * Barrido por MARCA: el arnes no controla lo que escribe n8n, asi que no puede
 * recordar que filas borrar; las identifica por el nombre que se tecleo.
 *
 * La marca es el NOMBRE, no el correo. La primera version limpiaba por
 * `email = qa+<runId>@simplia.test` y no borraba nada, porque `email` solo se
 * guarda si ESE negocio lo tiene como campo de captura — Hela Spa y Coriesgos
 * no lo tienen. Las citas de prueba se fueron acumulando y acabaron chocando
 * contra el indice unico, haciendo fallar suites por un choque que causaba la
 * propia bateria. `full_name` en cambio es obligatorio en los cinco negocios.
 *
 * Se borra por nombre COMPLETO y exacto, nunca por prefijo: en estas mismas
 * tablas hay citas creadas a mano durante pruebas manuales, y no son nuestras.
 */
export const PERSONA_QA = "Mariana Solis";

/**
 * Los nombres que puede haber guardado el bot para ESTA persona.
 *
 * Borrar solo por el nombre completo no basta, y costo una corrida: el
 * 2026-08-17 una fila quedo con `full_name = "Mariana"` —el modelo escribio solo
 * el nombre de pila en la plantilla de confirmacion— y la limpieza, que compara
 * el nombre exacto, no la vio. Se quedo ocupando 2026-08-28 12:00 en Hela Spa
 * Polanco, que es justo el hueco que pide `memoria/correccion`, y tres horas
 * despues hizo fallar ese caso: el bot se nego a agendar, con razon, y el
 * informe acusaba al bot de un choque que habia causado la propia bateria.
 *
 * Se borra por el nombre completo Y por cada una de sus palabras. Sigue sin ser
 * un borrado por prefijo —eso arrasaria con las citas de pruebas MANUALES, que
 * no son nuestras ("Luis gomez", "Ana Perez")—: son valores exactos, y los tres
 * pertenecen a una identidad elegida para QA.
 */
const NOMBRES_QA = [PERSONA_QA, ...PERSONA_QA.split(" ")];

/** `full_name=in.("Mariana Solis","Mariana","Solis")` */
const filtroNombresQA = () =>
    `full_name=in.(${NOMBRES_QA.map((n) => `"${encodeURIComponent(n)}"`).join(",")})`;

/**
 * Limpieza acotada a UN proyecto, para correr entre suites.
 *
 * Sin esto, la cita que deja una suite bloquea a la siguiente del mismo
 * negocio: `arbol/cierra-rama` agendaba en Dentalgreen (cupo 1) y
 * `arbol/continua` se encontraba el bloque ocupado, reportando "0 citas" y
 * culpando al bot de un choque que causaba la propia batería. Cada suite debe
 * partir de un estado limpio.
 */
const limpiarProyecto = async (proyecto) => {
    const filtro = `${filtroNombresQA()}&bre_project_id=eq.${proyecto}`;
    await fetch(`https://imfgvtcqisknzuyzhsur.supabase.co/rest/v1/scheduled_appointments?${filtro}`, {
        method: "DELETE",
        headers: {
            apikey: process.env.SUPABASE_SERVICE_ROLE,
            Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE}`,
        },
    });
};

const limpiar = async () => {
    const filtro = filtroNombresQA();
    const filas = await rest(`/rest/v1/scheduled_appointments?select=id,appointment_date,appointment_time&${filtro}`);
    if (!filas.length) { console.log("nada que limpiar"); return; }
    await fetch(`https://imfgvtcqisknzuyzhsur.supabase.co/rest/v1/scheduled_appointments?${filtro}`, {
        method: "DELETE",
        headers: {
            apikey: process.env.SUPABASE_SERVICE_ROLE,
            Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE}`,
        },
    });
    console.log(`limpiadas ${filas.length} cita(s) de prueba`);
};

// --- Main --------------------------------------------------------------------

const cargarSuites = async () => {
    const dir = path.join(aqui, "suites");
    if (!existsSync(dir)) return [];
    const out = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".mjs")).sort()) {
        // pathToFileURL, no la ruta a secas: en Windows `import("d:\\...")` falla
        // con ERR_UNSUPPORTED_ESM_URL_SCHEME porque toma "d:" como protocolo.
        const mod = await import(pathToFileURL(path.join(dir, f)).href);
        for (const s of (mod.default ?? [])) out.push(s);
    }
    return out;
};

const main = async () => {
    if (!process.env.SUPABASE_SERVICE_ROLE) {
        console.error("Falta SUPABASE_SERVICE_ROLE (ponlo en .env.qa).");
        process.exit(2);
    }
    if (arg("limpiar")) { await limpiar(); return; }

    const filtroSuites = lista(arg("suites"));
    const filtroNegocios = lista(arg("negocios"));

    let suites = await cargarSuites();
    // Un caso `soloExplicita` (Prodeseg Test, plan6) corre solo si --suites lo nombra: nunca entra en una
    // corrida completa de test3/test4, que es la batería de siempre y la que tiene presupuesto aprobado.
    suites = suites.filter((s) => !s.soloExplicita || (filtroSuites && filtroSuites.some((f) => s.id.startsWith(f))));
    if (filtroSuites) suites = suites.filter((s) => filtroSuites.some((f) => s.id.startsWith(f)));
    if (filtroNegocios) suites = suites.filter((s) => filtroNegocios.includes(s.negocio));

    const negocios = [...new Set(suites.map((s) => s.negocio))];
    if (!negocios.length) { console.error("Ningun caso coincide con los filtros."); process.exit(2); }

    if (SOLO_PLAN) {
        imprimirResumenPlan(suites, negocios);
        return;
    }

    if (!(await preflight(negocios))) process.exit(2);
    if (SOLO_PREFLIGHT) return;

    // --- Candado de costo: nada de lo que sigue gasta un turno hasta pasar
    // por aqui. Ver "COSTO Y APROBACION OBLIGATORIA" al inicio del archivo y
    // docs/qa/BATERIA_CONVERSACIONAL.md "Costo y aprobacion obligatoria".
    const { turnos: turnosEstimados, costo: costoEstimado } = imprimirResumenPlan(suites, negocios);

    if (!CONFIRM_COST) {
        console.log(`\n${C.mal}Bloqueado${C.off}: esto gastaria turnos reales (= dinero real de OpenAI del negocio).`
            + " Muestra este plan y la plantilla de aprobacion del manual, y pide un \"aprobado\""
            + " explicito para ESTA corrida. Para ejecutar de verdad agrega --confirm-cost.");
        process.exit(2);
    }
    if (costoEstimado.prom > 1 && !CONFIRM_COST_HIGH) {
        console.log(`\n${C.mal}Bloqueado${C.off}: el costo estimado (${usd(costoEstimado.prom)}) supera $1 USD y exige`
            + " doble confirmacion explicita. Agrega tambien --confirm-cost-high, y solo si quien"
            + " aprobo esta corrida vio esta cifra concreta.");
        process.exit(2);
    }
    if (costoEstimado.prom > 5 && !OVERRIDE_BATCH_LIMIT) {
        console.log(`\n${C.mal}Bloqueado${C.off}: el costo estimado (${usd(costoEstimado.prom)}) supera $5 USD.`
            + " Se recomienda partir la corrida en lotes mas chicos con --suites/--negocios en vez de"
            + " correrla completa. Si de verdad hace falta correrla asi, agrega --override-batch-limit"
            + " sabiendo que estas saltando esa recomendacion.");
        process.exit(2);
    }
    if (MAX_TURNOS != null && turnosEstimados > MAX_TURNOS) {
        console.log(`\n${C.av}aviso${C.off} el plan estima ${turnosEstimados} turnos, por encima de --max-turnos`
            + ` ${MAX_TURNOS}; la corrida se detendra en cuanto lo alcance (entre suites, no a mitad de una).`);
    }

    console.log(`\ncorrida ${RUN_ID} — ${suites.length} caso(s) sobre ${negocios.join(", ")} (aprobada con --confirm-cost)`);
    const resultados = [];
    let fallos = 0;
    let turnosReales = 0;
    let detenidoPorLimite = null;
    try {
        for (const s of suites) {
            if (MAX_TURNOS != null && turnosReales >= MAX_TURNOS) { detenidoPorLimite = `--max-turnos ${MAX_TURNOS}`; break; }
            if (MAX_COSTO != null && turnosReales * COSTO_TURNO_USD.prom >= MAX_COSTO) {
                detenidoPorLimite = `--max-costo ${usd(MAX_COSTO)}`;
                break;
            }

            const soltar = await tomarCerrojo(s, aqui);
            try {
                const r = await correrSuite(s, s.negocio);
                resultados.push(r);
                fallos += pintar(r).length;
                turnosReales += r.turnos.length;
            } catch (error) {
                // Un caso que revienta NO puede tirar la corrida entera. El
                // 2026-08-17 pasó dos veces seguidas por cortes de red del
                // equipo (ECONNRESET y luego ENOTFOUND): se perdieron ~30 min y
                // el gasto de OpenAI de 90 turnos ya consumidos, y encima sin
                // artefactos que mirar. Se registra como fallo del caso y se
                // sigue con el resto; los artefactos se escriben igual.
                const r = {
                    id: s.id, negocio: s.negocio, negocioNombre: s.negocio, porque: s.porque,
                    turnos: [], transcripcion: [], entregados: [],
                    finales: [{ ok: false, descripcion: "el caso reventó", evidencia: String(error?.message || error).slice(0, 300) }],
                };
                resultados.push(r);
                fallos += pintar(r).length;
            } finally { soltar(); }
        }
    } finally {
        if (resultados.length) {
            const dir = guardarArtefactos(resultados);
            console.log(`\n${C.dim}artefactos: ${path.relative(raiz, dir)}${C.off}`);
        }
        await limpiar().catch((e) => console.error(`limpieza: ${e.message}`));
    }

    if (detenidoPorLimite) {
        console.log(`\n${C.av}Corrida detenida${C.off} por limite (${detenidoPorLimite}) antes de terminar todas las suites.`);
    }

    const negociosTocados = [...new Set(resultados.map((r) => r.negocio))];
    const costoFinal = estimarCosto(turnosReales);
    console.log(`\n${C.dim}--- resumen final ---${C.off}`);
    console.log(`  turnos reales ejecutados: ${turnosReales}`);
    console.log(`  costo estimado final: ${usd(costoFinal.prom)} USD (rango ${usd(costoFinal.min)}-${usd(costoFinal.max)})`);
    console.log(`  modelo: ${MODELO_BOT}`);
    console.log(`  negocios tocados: ${negociosTocados.join(", ") || "ninguno"}`);
    console.log(`  limpieza: ejecutada automaticamente al terminar (ver linea "limpiadas N cita(s)" arriba)`);

    console.log(fallos ? `\n${C.mal}${fallos} comprobacion(es) fallaron${C.off}` : `\n${C.ok}todo en verde${C.off}`);
    process.exit(fallos ? 1 : 0);
};

await main();
