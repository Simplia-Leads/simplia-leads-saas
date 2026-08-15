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
    appointments: "https://primary-production-407f7.up.railway.app/webhook/a78de2b5-d79a-458d-a7aa-29e6f7ad12be",
    meetings: "https://primary-production-407f7.up.railway.app/webhook/d0a94982-0199-4cf8-9a10-fc517a470caa",
};

export const NEGOCIOS = {
    test1: { objetivo: "appointments", org: "Test 1 Leads SaaS", proyecto: "149bf1e1-c319-49ac-991d-b123dcbcc5ec", nombre: "Dentalgreen (citas)" },
    test2: { objetivo: "appointments", org: "Test 2 Leads SaaS", proyecto: "f3b07a5d-79d1-4c90-ab97-426e4c567a78", nombre: "Hela Spa (citas)" },
    test3: { objetivo: "appointments", org: "Test 3 Leads SaaS", proyecto: "c17cce97-577d-42be-96b3-73717a37dd1b", nombre: "Coriesgos (citas)" },
    test4: { objetivo: "meetings", org: "Test 4 Leads SaaS", proyecto: "2cd01495-ebfb-4262-834d-e96021f3ea04", nombre: "Muebles Valencia (reuniones)" },
    test5: { objetivo: "meetings", org: "Test 5 Leads SaaS", proyecto: "8b677523-de65-4253-ae57-8a905dd9f131", nombre: "Ciudaris (reuniones)" },
};

const rest = async (ruta, init = {}) => {
    const r = await fetch(`${SUPABASE_URL}${ruta}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
    if (!r.ok) throw new Error(`${ruta} -> HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return r.json();
};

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

const cw = async (n, ruta, init = {}) => {
    const r = await fetch(`${n.base}/api/v1/accounts/${n.cuenta}${ruta}`, {
        ...init,
        headers: { api_access_token: n.token, "Content-Type": "application/json", ...(init.headers || {}) },
        signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(`Chatwoot ${ruta} -> HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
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
export const abrirConversacion = async (n, { conversationId } = {}) => {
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
    return { conversationId: id, contactId };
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
        .map((f) => f.message?.data?.content ?? f.message?.content ?? "");
};

/**
 * Manda un mensaje y espera a que el bot conteste de verdad, sondeando la
 * memoria. Devuelve la respuesta o null si se agotó el tiempo.
 */
export const decir = async (n, conv, texto, { timeoutMs = 120000 } = {}) => {
    const sessionId = `${n.proyecto}::${conv.conversationId}`;
    const antes = await ultimoIdBot(sessionId);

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

    const r = await fetch(WEBHOOKS[n.objetivo], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw new Error(`webhook n8n -> HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);

    const limite = Date.now() + timeoutMs;
    while (Date.now() < limite) {
        await new Promise((res) => setTimeout(res, 3000));
        const respuestas = await leerRespuestas(sessionId, antes);
        if (respuestas.length) return respuestas.join("\n---\n");
    }
    return null;
};

// --- Uso directo desde la linea de comandos ---------------------------------
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`
    || process.argv[1]?.endsWith("bot-conversation.mjs")) {
    const [clave, ...mensajes] = process.argv.slice(2);
    if (!clave || !mensajes.length) {
        console.error('Uso: node scripts/qa/bot-conversation.mjs test1 "Hola" "Quiero una cita"');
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
