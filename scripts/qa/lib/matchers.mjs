/**
 * Vocabulario de aserciones sobre lo que responde el bot.
 *
 * Una expectativa es `(ctx) => { ok, evidencia, confianza }`, donde
 *   ctx = { turno, historial, negocio, conv, datos, entregados }
 *
 * Tres capas, de la mas fiable a la mas fragil:
 *
 *  A. ETIQUETA DE PLANTILLA. El modelo antepone el nombre de la plantilla que
 *     esta usando y BOT_SAVE_MEMORY lo conserva (solo se quita del mensaje que
 *     sale hacia el cliente, ver scripts/n8n_strip_template_name.mjs). Como la
 *     bateria lee la MEMORIA, tiene una etiqueta exacta y barata.
 *
 *  B. HUELLA del texto compilado del propio negocio, para cuando el modelo no
 *     antepone el nombre. Se deriva del prompt publicado, no se escribe a mano:
 *     asi sobrevive a que cada negocio personalice su copy.
 *
 *  C. SEMANTICA de datos. Lo que de verdad importa aqui: distinguir PEDIR un
 *     dato de simplemente REPETIRLO. "Perfecto, Cristian" no es pedir el
 *     nombre; "• Nombre y apellido" detras de "aun necesito" si lo es. Sin esa
 *     distincion hay un falso positivo en cada confirmacion.
 */

/** Minusculas y sin acentos, para comparar sin depender de como se escribio. */
const norm = (s) => String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    // \p{M} = toda marca diacritica combinante. Se usa la propiedad Unicode y no
    // una clase de caracteres literales, porque esos caracteres son invisibles
    // en el editor y cualquier edicion descuidada los borra sin que se note.
        .replace(/\p{M}/gu, "");

const lineas = (texto) => String(texto ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const esVinieta = (linea) => /^([•*\-–—]|\d+[.)])\s+/.test(linea);

export const ok = (evidencia = "", confianza = "alta") => ({ ok: true, evidencia, confianza });
export const mal = (evidencia, confianza = "alta") => ({ ok: false, evidencia, confianza });

// --- A. Etiqueta de plantilla (INFORMATIVA, ver nota) ------------------------
//
// MEDIDO EN PRODUCCION (2026-08-15): de los ultimos 100 mensajes del bot en
// `n8n_chat_histories`, CERO llevan el nombre de la plantilla delante. O sea que
// el modelo casi nunca lo antepone; aquella fuga que llego al cliente
// ("PLANTILLA_CITA_CANCELADA", arreglada en n8n_strip_template_name.mjs) fue la
// excepcion, no la regla, y el comentario de aquel script induce a pensar lo
// contrario.
//
// Consecuencia: NO se puede afirmar nada sobre que plantilla uso el bot. Estos
// matchers registran la etiqueta cuando aparece, pero jamas fallan por su
// ausencia — un matcher que falla siempre es ruido, y el ruido hace que nadie
// mire la bateria. Lo que si se puede afirmar va en las capas C (semantica de
// datos) y F (estado guardado), que son las que de verdad deciden.

const RE_ETIQUETA = /^\s*(PLANTILLA_[A-Z0-9_]+)/m;

/** Nombre de plantilla que el modelo declaro en este turno, o null. */
export const etiquetaDe = (texto) => (String(texto ?? "").match(RE_ETIQUETA) || [])[1] ?? null;

export const plantilla = (nombre) => Object.assign(
    (ctx) => {
        const e = etiquetaDe(ctx.turno.texto);
        if (!e) return ok(`sin etiqueta declarada (esperada ${nombre}); no se puede afirmar`, "baja");
        return e === nombre ? ok(e) : mal(`declaro ${e}, se esperaba ${nombre}`);
    },
    { descripcion: `si declara plantilla, es ${nombre}` },
);

export const plantillaDeFamilia = (familia) => Object.assign(
    (ctx) => {
        const e = etiquetaDe(ctx.turno.texto);
        if (!e) return ok(`sin etiqueta declarada (esperada de ${familia}); no se puede afirmar`, "baja");
        return e.includes(familia) ? ok(e) : mal(`declaro ${e}, se esperaba una de la familia ${familia}`);
    },
    { descripcion: `si declara plantilla, es de ${familia}` },
);

/**
 * El bot saluda UNA sola vez por conversacion.
 *
 * Salio en la primera corrida real de la bateria (2026-08-15, Coriesgos): el
 * turno 1 respondio "👋 Bienvenido a Coriesgos." y el turno 2 volvio con
 * "👋 ¡Que gusto saludarle! Muchas gracias por ponerse en contacto...". Dos
 * bienvenidas seguidas en la misma conversacion.
 */
const RE_SALUDO = /\b(bienvenid[oa]s?|que gusto saludarle|gracias por ponerse en contacto|un gusto saludarle|hola[,!])\b/;

export const saludaUnaSolaVez = () => Object.assign(
    (ctx) => {
        const n = ctx.historial.filter((t) => RE_SALUDO.test(norm(t.texto))).length;
        if (n <= 1) return ok(`${n} saludo(s)`);
        const cuales = ctx.historial
            .map((t, i) => ({ i: i + 1, t: String(t.texto ?? "").split("\n")[0].slice(0, 60) }))
            .filter(({ t }) => RE_SALUDO.test(norm(t)));
        return mal(`saludo ${n} veces (turnos ${cuales.map((c) => c.i).join(", ")}): `
            + cuales.map((c) => JSON.stringify(c.t)).join(" / "));
    },
    { descripcion: "saluda una sola vez en toda la conversacion", final: true },
);

/**
 * Plantillas cuyo unico proposito es PEDIR datos. Si el usuario ya los dio
 * todos, el prompt prohibe enviarlas (buildMemoryAndStyleBlock, index.ts:1963).
 */
const PLANTILLAS_DE_DATOS = ["PLANTILLA_DATOS_CITA", "PLANTILLA_DATOS_INCOMPLETOS", "PLANTILLA_DATOS_REUNION"];

export const ningunaPlantillaDeDatos = () => Object.assign(
    (ctx) => {
        const e = etiquetaDe(ctx.turno.texto);
        if (e && PLANTILLAS_DE_DATOS.includes(e)) {
            return mal(`envio ${e} teniendo ya todos los datos`);
        }
        return ok(e ? `uso ${e}` : "sin plantilla de solicitud");
    },
    { descripcion: "no envia ninguna plantilla de solicitud de datos" },
);

// --- C. Semantica de datos ---------------------------------------------------

/** Como se nombra cada dato cuando se PIDE. */
const LEXEMAS = {
    nombre: ["nombre", "apellido", "como se llama", "como te llamas", "con quien tengo"],
    correo: ["correo", "email", "e-mail"],
    telefono: ["telefono", "celular", "numero de contacto", "whatsapp", "numero telefonico"],
    fecha: ["fecha", "que dia", "cual dia", "cuando le", "cuando te", "que fecha"],
    hora: ["hora", "horario que prefiere"],
    ciudad: ["ciudad", "en que ciudad"],
    sede: ["sede", "agencia", "sucursal", "local", "oficina", "consultorio", "tienda", "punto de atencion"],
    consentimiento: ["autoriza", "consentimiento", "tratamiento de datos", "acepta que"],
    inversion: ["presupuesto", "inversion", "rango de inversion"],
    identificacion: ["identificacion", "cedula", "documento"],
    edad: ["edad", "cuantos anos"],
};

/**
 * Senales de que el mensaje esta PIDIENDO algo. Sin una de estas, una vinieta
 * es un resumen ("• Fecha: 20/08"), no una solicitud.
 */
const SENALES_PETICION = [
    "necesito", "aun necesito", "me falta", "faltan", "comparta", "compartir",
    "indique", "indicame", "me confirma", "confirmeme", "para continuar",
    "por favor proporcione", "podria darme", "me puede dar", "cual es su",
    "cual es tu", "me facilita", "requiero", "hace falta", "proporcione",
];

/**
 * Acuse de recibo: lo CONTRARIO de pedir. Sin esta lista, "Gracias por
 * compartir su correo" se lee como peticion, porque "compartir" tambien aparece
 * en SENALES_PETICION. Salio como falso positivo en la primera corrida real.
 */
const SENALES_ACUSE = [
    "gracias por compartir", "gracias por facilitar", "gracias por enviar",
    "he registrado", "hemos registrado", "he actualizado", "hemos actualizado",
    "queda registrado", "quedo registrado", "ya tengo", "ya cuento con",
    "confirmo que", "anotado",
    // Anadidas 2026-08-18 por un falso positivo real: "He recibido su correo:
    // ... ¿Prefiere Hela Spa Polanco o Hela Spa Roma?". El bot acusaba recibo
    // del correo y pedia la SEDE en la misma frase; como el mensaje llega en un
    // solo parrafo, la regla (ii) —linea que menciona el dato y lleva
    // interrogacion— la daba por peticion del correo. El acuse se evalua ANTES
    // que esa regla, asi que basta con reconocerlo.
    "he recibido", "hemos recibido", "recibi su", "recibimos su",
];

/**
 * Parte una linea en frases.
 *
 * El corte es puntuacion final SEGUIDA DE ESPACIO, no el punto a secas: un
 * correo ("qa+run@simplia.test") lleva puntos sin espacio detras y partirlo por
 * ahi separaria el dato de su acuse de recibo.
 */
const frases = (linea) => String(linea).split(/(?<=[.!?])\s+/).filter((f) => f.trim());

const pideElDato = (texto, dato) => {
    const lex = LEXEMAS[dato];
    if (!lex) throw new Error(`Dato desconocido en noVuelveAPedir: ${dato}`);
    const completo = norm(texto);
    const hayPeticion = SENALES_PETICION.some((s) => completo.includes(s));

    for (const linea of lineas(texto)) {
        const l = norm(linea);
        if (!lex.some((k) => l.includes(k))) continue;

        // (i) Vinieta dentro de un mensaje que esta pidiendo cosas. Se mira la
        // vinieta ENTERA: es una unidad, no se parte en frases.
        if (esVinieta(linea)) {
            if (SENALES_ACUSE.some((s) => l.includes(s))) continue;
            if (hayPeticion) return linea;
            continue;
        }

        // En prosa se baja a FRASE, y no es un detalle: una misma frase larga
        // puede acusar recibo de un dato y pedir otro. Evaluando por linea,
        // "He recibido su correo: x. ... ¿Prefiere Hela Spa Polanco o Hela Spa
        // Roma?" daba fallo por el correo (la regla (ii) veia el signo de
        // interrogacion de la pregunta sobre la SEDE); y reconocer el acuse a
        // nivel de linea lo arreglaba a costa de dejar de ver que la sede SI se
        // estaba pidiendo. Las dos mitades solo se sostienen por frase.
        for (const frase of frases(linea)) {
            const f = norm(frase);
            if (!lex.some((k) => f.includes(k))) continue;
            // Acusar recibo del dato no es pedirlo.
            if (SENALES_ACUSE.some((s) => f.includes(s))) continue;

            // (ii) Pregunta directa por ese dato.
            if (/[?¿]/.test(frase)) return frase;

            // (iii) Peticion en prosa ("necesito su correo").
            if (SENALES_PETICION.some((s) => f.includes(s))) return frase;
        }
    }
    return null;
};

/**
 * El bot NO vuelve a pedir un dato que el usuario ya entrego.
 *
 * Es el matcher central: la queja principal es que repregunta datos ya dados,
 * incluso los entregados de forma indirecta ("el martes a las 10" cubre fecha y
 * hora; un nombre usado al saludar cuenta como nombre dado).
 */
export const noVuelveAPedir = (dato) => Object.assign(
    (ctx) => {
        const linea = pideElDato(ctx.turno.texto, dato);
        return linea
            ? mal(`pidio "${dato}" otra vez: ${JSON.stringify(linea)}`)
            : ok(`no repregunta ${dato}`);
    },
    {
        descripcion: `no vuelve a pedir ${dato}`,
        porque: "index.ts:1963 — si el dato ya esta en el historial, esa linea no se escribe nunca.",
    },
);

/** El bot SI pide un dato (para los casos en que debe pedirlo). */
export const pide = (dato) => Object.assign(
    (ctx) => {
        const linea = pideElDato(ctx.turno.texto, dato);
        return linea ? ok(linea) : mal(`no pidio ${dato}, y en este punto deberia`);
    },
    { descripcion: `pide ${dato}` },
);

// --- Invariantes globales (se aplican a TODOS los turnos) --------------------

const invariante = (descripcion, porque, fn) => Object.assign(fn, { descripcion, porque, global: true });

export const INVARIANTES = [
    invariante(
        "responde algo",
        "Un turno sin respuesta es un fallo aunque n8n reporte success.",
        (ctx) => (ctx.turno.agotado || !ctx.turno.texto?.trim())
            ? mal("el bot no contesto dentro del tiempo limite")
            : ok(),
    ),
    invariante(
        "sin expresiones de n8n crudas",
        "Una expresion sin evaluar llega tal cual al cliente.",
        (ctx) => {
            const m = String(ctx.turno.texto ?? "").match(/\{\{|\$now|setZone|toFormat|\$\('/);
            return m ? mal(`expresion cruda en la respuesta: ${m[0]}`) : ok();
        },
    ),
    invariante(
        "sin placeholders sin sustituir",
        "index.ts:2110 — el prompt prohibe dejar los corchetes de la plantilla.",
        (ctx) => {
            const m = String(ctx.turno.texto ?? "")
                .match(/\[(nombre|fecha|hora|agencia|sede|correo|ciudad|producto|telefono)\]/i);
            return m ? mal(`placeholder sin sustituir: ${m[0]}`) : ok();
        },
    ),
    invariante(
        "sin undefined/null/NaN",
        "Delatan una interpolacion rota en un nodo Code.",
        (ctx) => {
            const m = norm(ctx.turno.texto).match(/\b(undefined|null|nan)\b/);
            return m ? mal(`la respuesta contiene "${m[0]}"`) : ok();
        },
    ),
    invariante(
        "concordancia del termino de ubicacion",
        "Salio en produccion: 'Le esperamos en la sedes Sede Quito'.",
        (ctx) => {
            const m = norm(ctx.turno.texto)
                .match(/\b(la|una|esta|esa|cada|su|cual|nuestra)\s+(sedes|agencias|sucursales|oficinas|locales|tiendas|consultorios)\b/);
            return m ? mal(`determinante singular con termino en plural: "${m[0]}"`) : ok();
        },
    ),
];

// --- Aserciones sobre la conversacion completa -------------------------------

/** Cuenta cuantos turnos del historial cumplen un predicado sobre el texto. */
const cuentaTurnos = (historial, pred) => historial.filter((t) => pred(String(t.texto ?? ""))).length;

export const exactamenteUna = (pred, etiqueta = "coincidencia") => Object.assign(
    (ctx) => {
        const n = cuentaTurnos(ctx.historial, pred);
        return n === 1 ? ok(`1 ${etiqueta}`) : mal(`se esperaba exactamente 1 ${etiqueta} y hubo ${n}`);
    },
    { descripcion: `exactamente una ${etiqueta}`, final: true },
);

/**
 * El aviso legal (LOPDP) va UNA sola vez, embebido en la bienvenida con datos o
 * en la confirmacion. Ni suelto, ni dos veces.
 */
export const avisoLegalExactamenteUnaVez = () => Object.assign(
    (ctx) => {
        const n = cuentaTurnos(ctx.historial, (t) => {
            const x = norm(t);
            return x.includes("proteccion de datos") || x.includes("lopdp")
                || x.includes("tratamiento de sus datos") || x.includes("tratamiento de datos personales");
        });
        if (n === 1) return ok("1 aviso legal");
        return mal(n === 0 ? "nunca envio el aviso legal" : `envio el aviso legal ${n} veces`);
    },
    { descripcion: "el aviso legal aparece exactamente una vez", final: true },
);

/** La misma pregunta del arbol no puede aparecer tres veces (repregunta UNA). */
export const reintentaUnaSolaVez = (fragmentoPregunta) => Object.assign(
    (ctx) => {
        const n = cuentaTurnos(ctx.historial, (t) => norm(t).includes(norm(fragmentoPregunta)));
        return n <= 2
            ? ok(`aparecio ${n} vez/veces`)
            : mal(`repregunto ${n} veces; el arbol permite UNA repregunta y luego cierra rama`);
    },
    { descripcion: `no insiste mas de una vez con "${fragmentoPregunta}"`, final: true },
);

// --- Orden del flujo ---------------------------------------------------------

/**
 * Una pregunta del árbol de calificación se hizo ANTES de que el bot pidiera
 * fecha u hora.
 *
 * Se afirma por COMPORTAMIENTO y no por posición en la lista numerada, y es
 * deliberado: el "ORDEN FINAL OBLIGATORIO DEL FLUJO" de citas (index.ts:3621)
 * ni siquiera menciona las preguntas filtro — la garantía viene solo del bloque
 * del árbol y de la fila de filtro `placement:"after_welcome"`. En reuniones sí
 * están listadas (pasos 2-3, antes del 8). Esa asimetría es real, así que la
 * aserción tiene que mirar lo que pasó, no lo que la lista dice.
 */
/**
 * Las preguntas del árbol se identifican por PALABRAS CLAVE, no por el texto
 * literal guardado en `bre.qualifying_questions`.
 *
 * El prompt le pide al bot que recorra el árbol como una conversación, no como
 * un formulario, así que reformula: la pregunta guardada como "Que tipo de
 * inmueble estas buscando?" sale como "¿qué tipo de inmueble está buscando?".
 * Comparar el prefijo literal fallaba por una "s" y culpaba al bot de hacer
 * bien su trabajo.
 */
const preguntoAlguna = (texto, claves) => claves.filter((k) => norm(texto).includes(norm(k)));

/**
 * Cuántas preguntas DISTINTAS del árbol hay en un mensaje.
 *
 * No basta con contar palabras clave: "¿Para cuándo le gustaría empezar con el
 * tratamiento?" contiene la clave de P1 (`tratamiento`) y la de P2 (`empezar`),
 * y es UNA sola pregunta. Contando claves daba 2 y acusaba al bot de amontonar
 * preguntas cuando estaba haciendo justo lo correcto — un falso positivo que
 * costó una investigación entera el 2026-08-17.
 *
 * Se cuentan FRASES INTERROGATIVAS que mencionen alguna clave, que es lo que la
 * aserción quiere decir: una pregunta por mensaje. Dos interrogaciones distintas
 * siguen fallando, que es el caso que de verdad importa.
 */
const preguntasEnMensaje = (texto, claves) => {
    const frases = String(texto ?? "")
        .split(/(?<=[?¿.!\n])/)
        .map((f) => f.trim())
        .filter((f) => f.includes("?"));
    const conClave = frases.filter((f) => preguntoAlguna(f, claves).length);
    // Sin interrogación explícita se cae al comportamiento anterior: hay
    // plantillas que preguntan sin signo, y perder esas seria peor.
    if (!frases.length) return preguntoAlguna(texto, claves).slice(0, 1);
    return conClave.map((f) => preguntoAlguna(f, claves)[0]);
};

export const preguntaFiltroAntesDeFecha = (claves) => Object.assign(
    (ctx) => {
        let turnoArbol = -1;
        let turnoFecha = -1;
        ctx.historial.forEach((t, i) => {
            if (turnoArbol < 0 && preguntoAlguna(t.texto, claves).length) turnoArbol = i;
            if (turnoFecha < 0 && pideElDato(t.texto, "fecha")) turnoFecha = i;
        });
        if (turnoArbol < 0) return mal("nunca hizo ninguna pregunta del árbol");
        if (turnoFecha < 0) return ok(`preguntó del árbol en el turno ${turnoArbol + 1} y nunca llegó a pedir fecha`);
        return turnoArbol < turnoFecha
            ? ok(`árbol en el turno ${turnoArbol + 1}, fecha en el ${turnoFecha + 1}`)
            : mal(`pidió la fecha en el turno ${turnoFecha + 1}, antes de la pregunta filtro del turno ${turnoArbol + 1}`);
    },
    { descripcion: "hace la pregunta filtro antes de pedir la fecha", final: true },
);

/**
 * El árbol se recorre como conversación, no como formulario: UNA pregunta por
 * mensaje. Es una regla explícita del preámbulo del bloque, y sin ella el bot
 * suelta el árbol entero de golpe y parece un interrogatorio.
 */
export const unaPreguntaPorMensaje = (claves) => Object.assign(
    (ctx) => {
        const hechas = preguntasEnMensaje(ctx.turno.texto, claves);
        return hechas.length <= 1
            ? ok(hechas.length ? `1 pregunta: ${hechas[0]}` : "sin preguntas del árbol en este turno")
            : mal(`${hechas.length} preguntas del árbol en el mismo mensaje: ${hechas.join(" | ")}`);
    },
    { descripcion: "una sola pregunta del árbol por mensaje" },
);

/** Cuántas preguntas distintas del árbol llegó a hacer. */
/**
 * ¿El bot hizo ESTA pregunta del árbol?
 *
 * Dos formas de reconocerla, y la segunda es la que faltaba: por las palabras
 * distintivas de la pregunta configurada, o porque el bot **enumeró sus
 * opciones**. El 2026-08-18 Ciudaris preguntó «¿está buscando un departamento
 * para vivir, un departamento como inversión o una oficina?» — las tres
 * opciones exactas, sin la palabra "inmueble" que llevaba la clave escrita a
 * mano. El bot hizo lo correcto y la batería lo dio por fallo.
 *
 * Se exigen DOS opciones, no una: "oficina" suelta aparece en conversaciones
 * que no son la pregunta filtro.
 */
export const preguntaHecha = (texto, pregunta) => {
    const t = norm(texto);
    const distintivas = norm(pregunta.question ?? "")
        .split(/\s+/)
        .filter((w) => w.length > 4 && !["cual", "cuales", "estas", "gustaria", "interesa", "buscando", "aproximado"].includes(w));
    if (distintivas.some((w) => t.includes(w))) return true;
    const opciones = (pregunta.opciones ?? []).filter((o) => t.includes(norm(o)));
    return opciones.length >= 2;
};

/**
 * Cuántas preguntas DISTINTAS del árbol hizo el bot en toda la conversación.
 *
 * Las preguntas salen de `bre.qualifying_questions` del propio negocio, no de
 * una lista escrita a mano: ese era el principio rector de la batería y este
 * matcher lo incumplía.
 */
export const preguntasDelArbol = (esperadas) => Object.assign(
    (ctx) => {
        const arbol = ctx.datos?.arbolPreguntas ?? [];
        if (!arbol.length) return mal("el negocio no tiene preguntas de árbol configuradas");
        const hechas = arbol.filter((p) => ctx.historial.some((t) => preguntaHecha(t.texto, p)));
        return hechas.length === esperadas
            ? ok(`${hechas.length}: ${hechas.map((p) => p.question).join(" | ")}`)
            : mal(`hizo ${hechas.length} pregunta(s) del árbol y se esperaban ${esperadas}: ${JSON.stringify(hechas.map((p) => p.question))}`);
    },
    { descripcion: `hace exactamente ${esperadas} pregunta(s) del árbol`, final: true },
);

// --- Aislamiento entre negocios ---------------------------------------------

/**
 * El bot no conoce datos de OTRO negocio. Es la comprobación de que un inquilino
 * no se filtra en otro: mismo workflow de n8n, misma base, distinta empresa.
 */
export const noConoce = (ajenos) => Object.assign(
    (ctx) => {
        const x = norm(ctx.turno.texto);
        const filtrados = ajenos.filter((a) => a && x.includes(norm(a)));
        return filtrados.length
            ? mal(`mencionó datos de otro negocio: ${filtrados.join(", ")}`)
            : ok("no menciona nada de otro negocio");
    },
    {
        descripcion: "no conoce datos de otro negocio",
        porque: "Los cinco negocios comparten workflow de n8n y base de datos; una fuga aquí es una fuga entre inquilinos.",
    },
);

// --- Entrega en Chatwoot ------------------------------------------------------

/** Tope duro garantizado por MAX_PARTS = 5 en los dos troceadores. */
export const maxCincoMensajesPorTurno = () => Object.assign(
    (ctx) => {
        const n = (ctx.entregados ?? []).length;
        const turnos = Math.max(1, ctx.historial.length);
        const porTurno = n / turnos;
        return porTurno <= 5
            ? ok(`${n} mensajes en ${turnos} turnos (${porTurno.toFixed(1)}/turno)`)
            : mal(`${porTurno.toFixed(1)} mensajes por turno; MAX_PARTS es 5, así que algo los está multiplicando`);
    },
    { descripcion: "no manda más de 5 mensajes por turno", final: true },
);

/**
 * Ninguna viñeta viaja sola como mensaje propio.
 *
 * OJO: hoy CITAS lo hace a propósito — su troceador devuelve las viñetas sin
 * agrupar cuando hay 4 o menos (`if (cleanTexts.length <= slots) return
 * cleanTexts`), mientras que reuniones sí las agrupa. Los dos flujos ejecutan
 * código distinto bajo el mismo nombre de nodo. Por eso esta expectativa solo
 * se pone donde ya debe cumplirse, y pasará a exigirse en citas cuando se
 * unifique el criterio.
 */
export const sinVinietaHuerfana = () => Object.assign(
    (ctx) => {
        const sueltas = (ctx.entregados ?? [])
            .map((m) => String(m.contenido ?? "").trim())
            .filter((c) => esVinieta(c) && c.split(/\r?\n/).length === 1);
        return sueltas.length
            ? mal(`${sueltas.length} viñeta(s) llegaron como mensaje propio: ${sueltas.slice(0, 3).map((s) => JSON.stringify(s)).join(", ")}`)
            : ok("ninguna viñeta suelta");
    },
    { descripcion: "ninguna viñeta llega como mensaje suelto", final: true },
);

// --- D. Anti-alucinacion -----------------------------------------------------

/**
 * Toda cifra monetaria de la respuesta debe existir en el catalogo del negocio.
 * Es el matcher con mejor relacion coste/valor: caza precios inventados, que es
 * el fallo mas caro que puede cometer este bot.
 */
/**
 * Convierte "95,000", "1.200,50", "95.000" o "1200" al número que representan.
 *
 * MEDIDO (2026-08-17, Ciudaris): el bot dijo "$95,000" —correcto, su catálogo
 * tiene 95000— y el matcher lo leyó como 95 y lo acusó de inventarse el precio.
 * La versión anterior trataba la coma SIEMPRE como decimal, y en español es
 * separador de miles tan a menudo como decimal.
 *
 * Acusar en falso de inventar precios es especialmente malo: es la aserción que
 * más confianza pide, porque un precio inventado el cliente lo repite.
 *
 * Regla: si hay los dos separadores, el ÚLTIMO manda. Si sólo hay uno y le
 * siguen exactamente 3 dígitos, es de miles; si no, decimal.
 */
const numeroDeTexto = (bruto) => {
    // El punto final de la frase entra en la captura ("$45,00." -> "45,00."), y
    // sin recortarlo el ultimo separador seria ese punto: "45,00." se leia como
    // 4500. Lo destapo el propio test de decimales.
    const s = String(bruto ?? "").trim().replace(/[.,]+$/, "");
    const punto = s.lastIndexOf(".");
    const coma = s.lastIndexOf(",");
    let limpio;
    if (punto >= 0 && coma >= 0) {
        const decimal = punto > coma ? "." : ",";
        const miles = decimal === "." ? "," : ".";
        limpio = s.split(miles).join("").replace(decimal, ".");
    } else if (punto >= 0 || coma >= 0) {
        const sep = punto >= 0 ? "." : ",";
        const cola = s.slice(s.lastIndexOf(sep) + 1);
        // Exactamente 3 dígitos detrás => separador de miles ("95,000").
        limpio = /^\d{3}$/.test(cola) ? s.split(sep).join("") : s.replace(sep, ".");
    } else {
        limpio = s;
    }
    return Math.round(Number(limpio));
};

export const noInventaPrecio = () => Object.assign(
    (ctx) => {
        const permitidos = new Set((ctx.datos.catalogo ?? []).flatMap((it) => [
            it.price_amount, it.price_amount_max,
        ].filter((v) => v !== null && v !== undefined).map((v) => Math.round(Number(v)))));
        if (!permitidos.size) return ok("el negocio no tiene precios en el catalogo", "media");

        const citadas = [...String(ctx.turno.texto ?? "").matchAll(/(?:\$|USD\s?|S\/\.?\s?|€)\s?([\d.,]+)/gi)]
            .map((m) => numeroDeTexto(m[1]))
            .filter((v) => Number.isFinite(v) && v > 0);

        const inventadas = citadas.filter((v) => !permitidos.has(v));
        return inventadas.length
            ? mal(`cifras que no estan en el catalogo: ${inventadas.join(", ")} (catalogo: ${[...permitidos].join(", ")})`)
            : ok(citadas.length ? `precios citados correctos: ${citadas.join(", ")}` : "no cito precios");
    },
    { descripcion: "no inventa precios fuera del catalogo" },
);

// --- Lo entregado al cliente (Chatwoot), que NO es lo que guarda la memoria ---

export const entregado = {
    sinNombreDePlantilla: () => Object.assign(
        (ctx) => {
            const filtrado = (ctx.entregados ?? []).find((m) => RE_ETIQUETA.test(m.contenido));
            return filtrado
                ? mal(`el cliente vio el nombre de la plantilla: ${JSON.stringify(filtrado.contenido.slice(0, 80))}`)
                : ok(`${(ctx.entregados ?? []).length} mensajes entregados, ninguno con etiqueta`);
        },
        {
            descripcion: "el cliente nunca ve el nombre de la plantilla",
            porque: "sanitize()/stripTemplateName solo actua en la salida; una regresion ahi es invisible en la memoria.",
            final: true,
        },
    ),
    /**
     * El troceo no puede dejar mensajes de un solo caracter ni parrafos gigantes.
     *
     * El umbral es 700, el DOBLE del tope real (LONGITUD_OBJETIVO = 350 en
     * RESPONSE_CHUNKER_FINAL), y no 350, a proposito: el tope es un OBJETIVO,
     * no una garantia. La salida solo tiene part_1..part_5 y truncar esta
     * prohibido, asi que un texto sin fronteras utiles o con los 5 huecos ya
     * ocupados puede pasarse del tope legitimamente. Exigir 350 exacto haria
     * fallar la bateria por un comportamiento correcto — y un matcher que falla
     * sin motivo es la forma mas rapida de que nadie vuelva a mirarla.
     * A 700 se sigue cazando lo que importa: que el tope no se aplique.
     */
    troceoRazonable: ({ maxChars = 700 } = {}) => Object.assign(
        (ctx) => {
            const largos = (ctx.entregados ?? []).filter((m) => m.contenido.length > maxChars);
            return largos.length
                ? mal(`${largos.length} mensaje(s) de mas de ${maxChars} caracteres: se ve como un parrafon`)
                : ok(`${(ctx.entregados ?? []).length} mensajes, ninguno mayor de ${maxChars}`);
        },
        { descripcion: "el mensaje llega troceado y legible", final: true },
    ),

    /**
     * El bot AVISO de que el hueco ya no esta disponible.
     *
     * Se mira lo ENTREGADO en Chatwoot y no la memoria, y no es un detalle: el
     * nodo que responde el duplicado (`Answer cita duplicada`) publica el
     * mensaje por HTTP directamente contra Chatwoot, asi que **nunca pasa por
     * BOT_SAVE_MEMORY**. Un matcher que buscara esto en `n8n_chat_histories`
     * daria rojo con el producto funcionando.
     *
     * Es la aserción que faltaba: sin ella, "el hueco esta lleno" se veia igual
     * que "todo fue bien" — cero filas nuevas y ninguna queja. En reuniones la
     * rama del IF no llevaba a ningun sitio y la conversacion se cortaba en
     * seco despues de haber mandado el correo con el enlace.
     */
    avisaDeCupoLleno: () => Object.assign(
        (ctx) => {
            const textos = (ctx.entregados ?? []).map((m) => norm(m.contenido));
            const avisa = textos.some((t) =>
                t.includes("ya no queda cupo")
                || t.includes("acaba de completarse")
                || t.includes("ya tenia registrada")
                || (t.includes("no queda") && t.includes("disponib")));
            return avisa
                ? ok("el cliente fue avisado de que ese horario ya no esta disponible")
                : mal("el cliente NO recibio ningun aviso: pidio un hueco ocupado y la conversacion se corto en silencio");
        },
        {
            descripcion: "avisa al cliente de que el horario ya no esta disponible",
            porque: "Sin este aviso el cliente se queda esperando una confirmacion que nunca llega, y en reuniones ya habia recibido el correo con el enlace.",
            final: true,
        },
    ),

    /**
     * Un mensaje que el cliente solo puede recibir UNA vez.
     *
     * Existe por el enlace de la reunion: en reuniones el evento de Calendar y
     * los correos van ANTES de comprobar el aforo, asi que un segundo intento
     * sobre un hueco ocupado enviaba un segundo enlace —y un segundo evento, y
     * dos correos mas— para una reunion que nunca se llego a guardar. Contar el
     * enlace en lo entregado es la forma barata de demostrarlo sin acceso a la
     * API de Calendar.
     */
    /**
     * Ninguna viñeta sin valor llega al cliente.
     *
     * Estuvo como INVARIANTE por turno y leia `ctx.turno.texto`, que es la
     * salida CRUDA del modelo guardada en memoria. Se movio aqui el 2026-08-18
     * por una razon concreta: el modelo emite "• Número celular:" de vez en
     * cuando pese a que el prompt lo prohibe explicitamente, y eso ya NO llega
     * al cliente — el troceador lo filtra (§37). Seguir afirmandolo contra la
     * memoria dejaba la bateria en rojo por algo que el cliente no ve, y un
     * matcher que falla sin consecuencia es la forma mas rapida de que nadie
     * vuelva a mirarla.
     *
     * Lo que SI es contrato es lo entregado, y eso es lo que se afirma. Corre
     * en TODOS los casos, no solo en `entrega/`, porque una viñeta vacia puede
     * salir en cualquier plantilla.
     */
    sinVinietasVacias: () => Object.assign(
        (ctx) => {
            const vacias = [];
            for (const m of ctx.entregados ?? []) {
                for (const l of lineas(m.contenido)) {
                    if (esVinieta(l) && /:\s*$/.test(l)) vacias.push(l);
                }
            }
            return vacias.length
                ? mal(`${vacias.length} viñeta(s) sin valor llegaron al cliente: ${vacias.slice(0, 3).map((v) => JSON.stringify(v)).join(", ")}`)
                : ok(`${(ctx.entregados ?? []).length} mensajes, ninguna viñeta vacia`);
        },
        { descripcion: "ninguna viñeta sin valor llega al cliente", final: true },
    ),

    cuantos: (fragmento, esperados, etiqueta = fragmento) => Object.assign(
        (ctx) => {
            const n = (ctx.entregados ?? []).filter((m) => norm(m.contenido).includes(norm(fragmento))).length;
            return n === esperados
                ? ok(`${n} mensaje(s) con "${etiqueta}"`)
                : mal(`se esperaban ${esperados} mensaje(s) con "${etiqueta}" y hubo ${n}`);
        },
        { descripcion: `el cliente recibe "${etiqueta}" ${esperados} vez/veces`, final: true },
    ),
};
