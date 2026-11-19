/**
 * Conversa con el bot de un negocio y devuelve la transcripción.
 *
 *   node scripts/qa/bot-conversation.mjs <clave-negocio> "mensaje 1" "mensaje 2" ...
 *
 * Inyecta cada mensaje como ENTRANTE en una conversación de Chatwoot, que es
 * exactamente lo que hace Telegram: dispara el webhook `message_created` y n8n
 * procesa el turno igual. Lo único que no se ejercita es el transporte de
 * Telegram.
 *
 * Espera la respuesta real del bot leyendo `public.n8n_chat_histories` (donde
 * BOT_SAVE_MEMORY la guarda) en vez de dormir un rato fijo, así el test no
 * depende de lo que tarde OpenAI.
 *
 * Requiere SUPABASE_SERVICE_ROLE en el entorno.
 */
const SUPABASE_URL = "https://imfgvtcqisknzuyzhsur.supabase.co";
const SR = process.env.SUPABASE_SERVICE_ROLE;
if (!SR) { console.error("Falta SUPABASE_SERVICE_ROLE."); process.exit(2); }
const H = { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" };

/** Negocio -> su proyecto BRE. La cuenta y el token se resuelven en caliente. */
/** Webhooks de n8n, uno por objetivo (N8N_WORKFLOW.md). */
const WEBHOOKS = {
    appointments: "https://n8n-padre.simpliaconsulting.com/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be",
    meetings: "https://n8n-padre.simpliaconsulting.com/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa",
};

/**
 * El banco de pruebas son DOS negocios desde el 2026-09-02.
 *
 * Antes eran cinco. `test1` (Dentalgreen), `test2` (Hela Spa) y `test5`
 * (Ciudaris) se eliminaron por completo — organización, proyecto BRE, su
 * Chatwoot autohospedado y sus datos — porque mantener cinco instancias en
 * Railway solo para QA costaba dinero todos los meses. Qué cubre cada uno de los
 * que quedan, y qué cobertura se fue con ellos, está en
 * `docs/qa/BATERIA_CONVERSACIONAL.md`.
 *
 * Los dos que quedan NO son intercambiables: uno es de citas y el otro de
 * reuniones, y entre los dos sostienen los dos lados de casi todos los pares que
 * la batería necesita (con árbol / sin árbol, captura correo / no lo captura,
 * cupo 1 / cupo 3, América / Europa). Quitar cualquiera de los dos deja la
 * batería sin control negativo.
 */
export const NEGOCIOS = {
    test3: { objetivo: "appointments", org: "Test 3 Leads SaaS", proyecto: "c17cce97-577d-42be-96b3-73717a37dd1b", nombre: "Coriesgos (citas)" },
    test4: { objetivo: "meetings", org: "Test 4 Leads SaaS", proyecto: "2cd01495-ebfb-4262-834d-e96021f3ea04", nombre: "Muebles Valencia (reuniones)" },
    // Copia de la configuración de PRODESEG (cliente real) para probar lo que su equipo ve sin tocarlo. Solo la
    // usan suites `soloExplicita` (plan6, 2026-11-18): no entra en las corridas de siempre.
    prodesegtest: { objetivo: "meetings", org: "Prodeseg Test", proyecto: "ed0d9ba9-c5d3-4127-b805-d7aeb3024d90", nombre: "Prodeseg Test (reuniones, copia de PRODESEG)" },
};

/**
 * Reintenta ante fallos TRANSITORIOS de red o del servidor.
 *
 * Una corrida completa son 96 turnos y ~30 minutos, y cada turno lo paga la
 * clave OpenAI del negocio. El 2026-08-17 la bateria entera murio por un
 * `ECONNRESET` leyendo respuestas: un corte de TCP entre miles de peticiones
 * tiro el proceso y se perdio la corrida. No es un defecto del producto, pero
 * el coste de no reintentar lo paga el negocio igual.
 *
 * Solo se reintenta lo que puede arreglarse solo: cortes de conexion y 5xx/429.
 * Un 4xx es un error de programacion de la bateria y debe fallar de inmediato,
 * porque reintentarlo solo retrasaria el diagnostico.
 */
const esTransitorio = (error, status) => {
    if (status) return status >= 500 || status === 429;
    const causa = String(error?.cause?.code || error?.code || "");
    return ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "EAI_AGAIN", "UND_ERR_SOCKET", "ENOTFOUND"].includes(causa)
        || /fetch failed|socket hang up|network/i.test(String(error?.message || ""));
};

/**
 * Reintenta una peticion HTTP ante fallos transitorios.
 *
 * Vive aparte de `rest` porque el corte de red no distingue destinos: el
 * 2026-08-18 una corrida completa perdio CUATRO casos con `fetch failed`, y
 * ninguno era de Supabase — el arnes llama a Chatwoot en cada turno (inyectar
 * el mensaje, leer lo entregado, leer el contacto) y esas llamadas iban con
 * `fetch` pelado. Cada caso caido son turnos ya pagados por la clave OpenAI del
 * negocio, asi que ahorrarse el reintento sale caro.
 *
 * `descripcion` es lo que se ve si agota los intentos; sin ella, un
 * "fetch failed" no dice ni a quien se estaba llamando.
 *
 * 6 intentos con espera creciente llegan a ~31s de tolerancia. Con 4 (~3.5s) no
 * basto: un corte de DNS del equipo tiro la corrida en el turno 90.
 */
export const conReintentos = async (descripcion, hacer, intentos = 6) => {
    let ultimo;
    for (let intento = 1; intento <= intentos; intento += 1) {
        try {
            const r = await hacer();
            if (!r.ok) {
                const cuerpo = (await r.text()).slice(0, 200);
                const error = new Error(`${descripcion} -> HTTP ${r.status}: ${cuerpo}`);
                // Un 4xx es un error de programacion de la bateria y debe fallar
                // de inmediato: reintentarlo solo retrasa el diagnostico.
                if (intento < intentos && esTransitorio(error, r.status)) {
                    ultimo = error;
                } else {
                    throw error;
                }
            } else {
                return r;
            }
        } catch (error) {
            if (intento >= intentos || !esTransitorio(error)) throw error;
            ultimo = error;
        }
        // Espera creciente: 0.5s, 1s, 2s...
        await new Promise((res) => setTimeout(res, 500 * 2 ** (intento - 1)));
    }
    throw ultimo;
};

export const rest = async (ruta, init = {}, intentos = 6) => {
    const r = await conReintentos(
        ruta,
        () => fetch(`${SUPABASE_URL}${ruta}`, { ...init, headers: { ...H, ...(init.headers || {}) } }),
        intentos,
    );
    return r.json();
};

export { SUPABASE_URL, H as CABECERAS_SUPABASE };

export const resolverNegocio = async (clave) => {
    const cfg = NEGOCIOS[clave];
    if (!cfg) throw new Error(`Negocio desconocido: ${clave}`);
    const [org] = await rest(`/rest/v1/organizations?select=id,name&name=eq.${encodeURIComponent(cfg.org)}`);
    const [cuenta] = await rest(`/rest/v1/organization_chatwoot_accounts?select=chatwoot_account_id,chatwoot_base_url&organization_id=eq.${org.id}`);
    const token = await rest(`/rest/v1/rpc/get_organization_secret`, {
        method: "POST",
        body: JSON.stringify({ p_organization_id: org.id, p_secret_key: "chatwoot_api_token" }),
    });
    return {
        ...cfg,
        orgId: org.id,
        cuenta: cuenta.chatwoot_account_id,
        base: (cuenta.chatwoot_base_url || "https://app.chatwoot.com").replace(/\/+$/, ""),
        token,
    };
};

export const cw = async (n, ruta, init = {}) => {
    // El AbortSignal se crea DENTRO del callback, no fuera: un signal ya
    // disparado aborta todos los reintentos siguientes al instante y el
    // reintento no serviria de nada.
    const r = await conReintentos(`Chatwoot ${ruta}`, () => fetch(
        `${n.base}/api/v1/accounts/${n.cuenta}${ruta}`,
        {
            ...init,
            headers: { api_access_token: n.token, "Content-Type": "application/json", ...(init.headers || {}) },
            signal: AbortSignal.timeout(30000),
        },
    ));
    return r.json();
};

/**
 * Reutiliza una conversación existente del negocio y BORRA su memoria, para
 * partir siempre de cero.
 *
 * Se reutiliza en vez de crear contacto nuevo porque la API de contactos de
 * estas instancias devuelve 500 al crear sobre un inbox de Telegram (el
 * `source_id` lo asigna el propio canal). Borrar la memoria da el mismo efecto
 * util: el bot trata el siguiente mensaje como el inicio de la conversación.
 */
export const abrirConversacion = async (n, { conversationId, resetear = false } = {}) => {
    let id = conversationId;
    if (!id) {
        const abiertas = await cw(n, "/conversations?status=open");
        const lista = abiertas.data?.payload || abiertas.payload || [];
        if (!lista.length) throw new Error("El negocio no tiene ninguna conversacion abierta que reutilizar.");
        id = lista[0].id;
    }
    const sessionId = `${n.proyecto}::${id}`;
    await fetch(`${SUPABASE_URL}/rest/v1/n8n_chat_histories?session_id=eq.${encodeURIComponent(sessionId)}`, {
        method: "DELETE", headers: H,
    });
    const detalle = await cw(n, `/conversations/${id}`);
    const contactId = detalle.meta?.sender?.id ?? detalle.contact?.id ?? null;
    const conv = { conversationId: id, contactId, sessionId };

    if (resetear) {
        // Los custom_attributes del contacto SOBREVIVEN al borrado de la memoria,
        // y el nodo `retrieve values from custom attributes` los sigue leyendo.
        // Sin vaciarlos, un test de "no vuelvas a pedir el nombre" pasaria porque
        // el dato quedo de la corrida anterior, no porque el bot recuerde: un
        // falso verde en la suite que mas importa.
        if (contactId) {
            await cw(n, `/contacts/${contactId}`, {
                method: "PUT",
                // `agente: false` se conserva a proposito: es el interruptor que
                // silencia al bot (nodo `Agent?`), y dejarlo sin definir haria
                // que el resto de la suite no recibiera ni una respuesta.
                body: JSON.stringify({ custom_attributes: { agente: false } }),
            });
        }
        // Marca de corte para poder leer DESPUES solo los mensajes salientes de
        // esta corrida. La memoria guarda el nombre de la plantilla y el mensaje
        // entregado no (n8n_strip_template_name.mjs), asi que son dos fuentes
        // distintas y hay que mirar las dos.
        conv.desdeMensajeId = await ultimoMensajeChatwoot(n, id);
    }
    return conv;
};

/** Id del ultimo mensaje ya existente en la conversacion, como punto de corte. */
export const ultimoMensajeChatwoot = async (n, conversationId) => {
    const r = await cw(n, `/conversations/${conversationId}/messages`);
    const lista = r.payload || r.data?.payload || [];
    return lista.reduce((max, m) => Math.max(max, Number(m.id) || 0), 0);
};

/** Mensajes SALIENTES no privados posteriores al corte: lo que ve el cliente. */
export const mensajesEntregados = async (n, conv) => {
    const r = await cw(n, `/conversations/${conv.conversationId}/messages`);
    const lista = r.payload || r.data?.payload || [];
    return lista
        .filter((m) => Number(m.id) > (conv.desdeMensajeId ?? 0))
        .filter((m) => m.message_type === 1 || m.message_type === "outgoing")
        .filter((m) => !m.private)
        .map((m) => ({ id: m.id, contenido: m.content ?? "", creadoEn: m.created_at }));
};

const ultimoIdBot = async (sessionId) => {
    const filas = await rest(
        `/rest/v1/n8n_chat_histories?select=id&session_id=eq.${encodeURIComponent(sessionId)}&order=id.desc&limit=1`,
    );
    return filas[0]?.id ?? 0;
};

const leerRespuestas = async (sessionId, desdeId) => {
    const filas = await rest(
        `/rest/v1/n8n_chat_histories?select=id,message&session_id=eq.${encodeURIComponent(sessionId)}&id=gt.${desdeId}&order=id.asc`,
    );
    return filas
        .filter((f) => f.message?.type === "ai")
        // `.data.content` primero: BOT_SAVE_MEMORY anida un nivel mas desde el
        // rework de la clave OpenAI por negocio (N8N_WORKFLOW.md §12).
        .map((f) => f.message?.data?.content ?? f.message?.content ?? "");
};

/**
 * Manda un mensaje y espera la respuesta real del bot, devolviendo ademas todo
 * lo que hace falta para poder AFIRMAR algo sobre el turno: cuando se envio,
 * cuando contesto y cuantos mensajes produjo.
 *
 * `decir()` se conserva encima de esto con su firma intacta, porque el CLI del
 * final del fichero y los scripts sueltos ya la usan.
 */
export const turno = async (n, conv, texto, { timeoutMs = 120000 } = {}) => {
    const sessionId = conv.sessionId ?? `${n.proyecto}::${conv.conversationId}`;
    const antes = await ultimoIdBot(sessionId);
    const enviadoEn = new Date();

    // Se llama al webhook de n8n directamente porque Chatwoot rechaza inyectar
    // mensajes entrantes en un inbox que no sea de tipo API
    // ("Incoming messages are only allowed in Api inboxes"). El payload imita el
    // de `message_created`, así que el flujo procesa el turno igual que si
    // viniera de Telegram; lo unico que no se ejercita es el transporte.
    const payload = {
        account: { id: n.cuenta },
        content: texto,
        message_type: "incoming",
        conversation: {
            channel: "Channel::Telegram",
            contact_inbox: { contact_id: conv.contactId },
            messages: [{
                conversation_id: conv.conversationId,
                attachments: [],
                sender: { custom_attributes: {} },
            }],
        },
        sender: { custom_attributes: { agente: false }, phone_number: null },
    };

    await conReintentos(`webhook n8n (${n.objetivo})`, () => fetch(WEBHOOKS[n.objetivo], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
    }));

    const limite = Date.now() + timeoutMs;
    let sondeos = 0;
    while (Date.now() < limite) {
        await new Promise((res) => setTimeout(res, 3000));
        sondeos += 1;
        const respuestas = await leerRespuestas(sessionId, antes);
        if (respuestas.length) {
            return {
                yo: texto,
                texto: respuestas.join("\n---\n"),
                partes: respuestas,
                enviadoEn,
                respondidoEn: new Date(),
                sessionId,
                sondeos,
                agotado: false,
            };
        }
    }
    return { yo: texto, texto: null, partes: [], enviadoEn, respondidoEn: null, sessionId, sondeos, agotado: true };
};

/** Firma historica: solo el texto de la respuesta, o null si se agoto el tiempo. */
export const decir = async (n, conv, texto, opciones) => (await turno(n, conv, texto, opciones)).texto;

// --- Uso directo desde la linea de comandos ---------------------------------
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`
    || process.argv[1]?.endsWith("bot-conversation.mjs")) {
    const [clave, ...mensajes] = process.argv.slice(2);
    if (!clave || !mensajes.length) {
        console.error('Uso: node scripts/qa/bot-conversation.mjs test3 "Hola" "Quiero una cita"');
        process.exit(2);
    }
    const n = await resolverNegocio(clave);
    const conv = await abrirConversacion(n, { conversationId: process.env.CONV_ID });
    console.log(`### ${n.nombre} · conversacion ${conv.conversationId}\n`);
    for (const mensaje of mensajes) {
        console.log(`YO:  ${mensaje}`);
        const respuesta = await decir(n, conv, mensaje);
        console.log(`BOT: ${respuesta ?? "(sin respuesta en el tiempo limite)"}\n`);
    }
}
