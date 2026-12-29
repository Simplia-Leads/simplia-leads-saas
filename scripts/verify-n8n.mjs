// Comprueba que los workflows de n8n siguen teniendo los arreglos críticos.
//
// Por qué existe: los workflows viven FUERA del repo, en la instancia de n8n, y
// se editan a mano desde su interfaz. El 2026-08-04 una edición manual revirtió
// el horario por día (N8N_WORKFLOW.md §9.1) sin que nadie se enterara: el
// negocio configuró martes hasta las 23:00, el bot siguió leyendo las columnas
// viejas (09:00-18:00) y dejó de responder a las 18:01. Nada falló ni avisó —
// simplemente el bot se quedó callado.
//
// Ningún test del repo puede cubrir eso. Este script sí: es de SOLO LECTURA
// (GET) y se puede correr cuando se quiera, sobre todo después de tocar los
// workflows a mano.
//
// Uso (la llave: N8N_API_KEY o N8N_API_TOKEN del proceso, o N8N_API_KEY de .env.qa):
//   npm run verify:n8n                       producción
//   npm run verify:n8n -- --env=pruebas      pruebas (docs/operacion/ENTORNO_DE_PRUEBAS.md §14)
//
// En pruebas, cada flujo vivo primero no puede traer nada de producción (direcciones, credenciales,
// ids de flujos) y después pasa las MISMAS reglas, leído con la forma de producción (la inversa de
// scripts/n8n/environment-variant.mjs): así las reglas no se duplican por entorno.

import { SPINE, cleanNodeName } from "./n8n_no_customer_left_spine_2026-11-05.mjs";
import { resolveScriptEnvironment } from "./lib/environment.mjs";
import { AGENT_GATE_LEFT_VALUE, OUT_OF_HOURS_PERSON_ATTENDING, bodyReadsAfterDeliveryClaim } from "./n8n/agent-gate.mjs";
import { environmentWorkflowId, fromEnvironment, loadVariant, productionLeftovers } from "./n8n/environment-variant.mjs";

const setup = () => {
    try {
        const environment = resolveScriptEnvironment({ writes: false });
        const variant = loadVariant(environment);
        return {
            environment,
            variant,
            token: environment.n8nApiKey(),
            workflows: { citas: environmentWorkflowId(variant, "citas"), reuniones: environmentWorkflowId(variant, "reuniones") },
            campaignsId: environmentWorkflowId(variant, "campanas"),
        };
    } catch (error) {
        console.error(error.message);
        process.exit(2);
    }
};
const { environment: ENVIRONMENT, variant: VARIANT, token: TOKEN, workflows: WORKFLOWS, campaignsId: CAMPAIGNS_ID } = setup();
const BASE = ENVIRONMENT.n8nBaseUrl;

/**
 * Manejador de errores común al que apuntan todos los workflows. Es el id de producción: en pruebas las
 * reglas leen el flujo con la forma de producción, y la inversa ya tradujo el id de pruebas.
 */
const TECHNICAL_SUPPORT_ID = VARIANT.productionIds["soporte-tecnico"];

/** Pruebas: lo vivo no trae nada de producción; devuelve el flujo con la forma de producción o null si falla. */
const asProductionShape = (live, key) => {
    const leftovers = productionLeftovers(live, VARIANT);
    if (!leftovers.length) return fromEnvironment(live, VARIANT, key);
    console.error(`  FALLA  Aislamiento: el flujo de ${ENVIRONMENT.label} trae cosas de producción`);
    for (const item of leftovers) console.error(`         ${item}`);
    return null;
};

/** Cada regla dice qué debe cumplirse y por qué, para que un fallo se entienda sin buscar. */
const REGLAS = [
    {
        id: "«Seguimiento manual» calla al asistente (Agent? lee el Webhook)",
        ambos: true,
        porque: "Agent? y OUT_OF_HOURS_NOTICE leían agente de Incoming Message?, que corre después de BOT_DELIVERY_CLAIM y no trae body: daba vacío, se leía como falso y el asistente respondía con la casilla marcada (Metrovalores, 2026-12-23; N8N_WORKFLOW.md §18).",
        check: (w) => {
            const gate = nodo(w, "Agent?").parameters.conditions.conditions[0];
            const outOfHours = nodo(w, "OUT_OF_HOURS_NOTICE").parameters.jsCode ?? "";
            return gate.leftValue === AGENT_GATE_LEFT_VALUE
                && gate.operator?.operation === "false"
                && outOfHours.includes(OUT_OF_HOURS_PERSON_ATTENDING)
                && bodyReadsAfterDeliveryClaim(w).length === 0;
        },
    },
    {
        id: "Cobros en el chat pausado sin afectar citas normales",
        soloEn: "citas",
        porque: "El tab Cobros está en Próximamente. El bot no debe volver a pedir anticipos por una configuración o prompt publicado antiguo.",
        check: (w) => {
            const resolve = nodo(w, "Resolve Business").parameters.query ?? "";
            const gate = nodo(w, "PAYMENT_GATE").parameters.conditions.conditions[0];
            const renderer = nodo(w, "RENDER_PROMPT_FROM_DB").parameters.jsCode ?? "";
            return resolve.includes("false as payment_enabled")
                && gate.leftValue === "={{ false }}"
                && renderer.includes("CHAT_COBROS_PAUSED_2026_10_12")
                && renderer.includes("withoutChatCobros(promptBase)");
        },
    },
    {
        id: "§Microsoft proveedores de correo/calendario resueltos",
        ambos: true,
        porque: "Microsoft 365 se decide en runtime por organización. Sin estos campos en Resolve Business y Variables, el bot seguiría usando Google aunque el negocio haya activado Outlook o Teams.",
        check: (w) => {
            const q = nodo(w, "Resolve Business").parameters.query ?? "";
            const variables = nodo(w, "Variables").parameters?.assignments?.assignments ?? [];
            const names = variables.map((item) => item.name);
            return [
                "microsoft_client_id",
                "microsoft_client_secret",
                "microsoft_tenant_id",
                "microsoft_refresh_token",
                "email_provider",
                "calendar_provider",
            ].every((name) => q.includes(name) && names.includes(name))
                && q.includes("organization_integration_providers");
        },
    },
    {
        id: "§Microsoft correo Outlook sin parsear respuesta vacía",
        ambos: true,
        porque: "Graph sendMail responde 202 sin cuerpo. Si el nodo intenta JSON.parse de esa respuesta, el correo se envía pero la ejecución falla y dispara recuperación innecesaria.",
        check: (w) => {
            const emailNodes = w.nodes.filter((node) =>
                typeof node.parameters?.jsCode === "string"
                && node.parameters.jsCode.includes("gmail.googleapis.com/gmail/v1/users/me/messages/send"));
            // 4 desde el 2026-11-30: `Send a message2` (aviso de «tiene dudas» por el Gmail del negocio) se borró;
            // ese aviso lo manda el despachador por SES (TEAM_HANDOFF_GUARD, N8N_WORKFLOW.md §82).
            return emailNodes.length === 4 && emailNodes.every((node) => {
                const code = node.parameters.jsCode;
                const graphIndex = code.indexOf("https://graph.microsoft.com/v1.0/me/sendMail");
                const graphResult = graphIndex >= 0 ? code.slice(graphIndex, code.indexOf("return [{ json: { sent: true, to, microsoft: true } }]", graphIndex)) : "";
                return graphIndex >= 0
                    && code.includes("emailProvider === 'microsoft'")
                    && code.includes("return [{ json: { sent: true, to, microsoft: true } }]")
                    && !graphResult.includes("JSON.parse(resp");
            });
        },
        detalle: (w) => w.nodes
            .filter((node) => typeof node.parameters?.jsCode === "string" && node.parameters.jsCode.includes("gmail.googleapis.com/gmail/v1/users/me/messages/send"))
            .map((node) => node.name)
            .join(", "),
    },
    {
        id: "§Microsoft Teams normalizado como salida Calendar",
        soloEn: "reuniones",
        porque: "Los nodos aguas abajo leen $('Create an event').first().json.hangoutLink/htmlLink/organizer.email. La rama Teams debe normalizar esos alias para no romper el guardado ni los correos.",
        check: (w) => {
            const create = nodo(w, "Create an event").parameters.jsCode ?? "";
            const del = nodo(w, "Delete an event").parameters.jsCode ?? "";
            return create.includes("onlineMeetingProvider: 'teamsForBusiness'")
                && create.includes("ev.onlineMeeting && ev.onlineMeeting.joinUrl")
                && create.includes("hangoutLink")
                && create.includes("htmlLink")
                && create.includes("organizer")
                && del.includes("https://graph.microsoft.com/v1.0/me/events/")
                && del.includes("calendarProvider === 'microsoft'");
        },
    },
    {
        id: "§9.1 horario por día",
        ambos: true,
        porque: "Sin esto el bot lee las columnas weekday_* (09:00-18:00 por defecto) en vez del horario que configuró el negocio, y deja de responder fuera de esa franja.",
        check: (w) => {
            const q = nodo(w, "Resolve Business").parameters.query;
            const sc = nodo(w, "activation schedule").parameters.jsCode;
            const dias = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
            return dias.every((d) => q.includes(`service_hours_${d}_enabled`))
                && !/service_hours_weekday/.test(q)
                && /DAY_KEYS/.test(sc)
                && !/serviceHours\.weekday/.test(sc);
        },
    },
    {
        id: "§12 lectura del formato nuevo de memoria",
        ambos: true,
        porque: "Sin esto el bot confirma citas/reuniones al cliente pero no crea nada, y todas las conversaciones quedan etiquetadas igual.",
        check: (w) => /message\.data\?\.content/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode)
            && /message\.data\?\.content/.test(nodo(w, "EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL").parameters.jsCode),
    },
    {
        id: "§13 zona horaria real del negocio",
        soloEn: "reuniones",
        porque: "Sin esto la zona sale del horario de atención y el evento de Calendar cae con horas de desfase.",
        check: (w) => /as business_timezone/.test(nodo(w, "Resolve Business").parameters.query)
            && /json\.business_timezone/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode),
    },
    {
        id: "§14 aviso por correo al negocio",
        soloEn: "reuniones",
        porque: "Sin esto el negocio no se entera de las reuniones que le agendan.",
        check: (w) => w.nodes.some((n) => n.name === "Business Meeting Email")
            && w.nodes.some((n) => n.name === "Send business notification"),
    },
    {
        id: "§15 fecha del evento determinista",
        soloEn: "reuniones",
        porque: "Sin esto la creación del evento depende de cómo el modelo escriba la fecha, y Google responde 400.",
        check: (w) => /localIsoFromParts/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode),
    },
    {
        id: "§20 Meta CAPI solo se llama si está configurado",
        ambos: true,
        porque: "Meta CAPI es opcional por negocio. El gate debe comprobar configuración activa y conjunto principal; el endpoint vuelve a verificar token, plan y estado antes de enviar.",
        check: (w) => {
            const gate = nodo(w, "META_CAPI_GATE");
            const expresiones = JSON.stringify(gate.parameters?.conditions?.conditions ?? []);
            // El gate mira el conjunto y el estado del negocio, nunca un token expuesto a n8n.
            return /meta_capi_dataset_id/.test(expresiones)
                && /meta_capi_enabled/.test(expresiones)
                && w.connections?.META_CAPI_GATE?.main?.[0]?.[0]?.node === "payload Meta CAPI"
                && (w.connections?.META_CAPI_GATE?.main?.[1] ?? []).length === 0
                && alimentadores(w, "payload Meta CAPI").every((origen) => origen === "META_CAPI_GATE")
                && nodo(w, "CAPI meta").disabled !== true
                && nodo(w, "CAPI meta").onError === "continueRegularOutput";
        },
        detalle: (w) => `alimentan a payload Meta CAPI: ${alimentadores(w, "payload Meta CAPI").join(", ") || "nadie"}`,
    },
    {
        id: "§53 el negocio se resuelve por el token de la URL, no por account_id",
        ambos: true,
        porque: "Incidente 2026-09-24: dos Chatwoot self-hosted numeran sus cuentas desde 1 y el filtro solo por account_id (con 'limit 1') hizo que el bot de un negocio respondiera con los datos, la clave OpenAI y la memoria del otro. La consulta debe filtrar por webhook_route_token, sin interpolar nada del request (el valor iba crudo al SQL de un webhook público).",
        check: (w) => {
            const rb = nodo(w, "Resolve Business");
            const q = rb.parameters?.query ?? "";
            return /oca\.webhook_route_token::text = nullif\(\$1::text, ''\)/.test(q)
                && !/\{\{/.test(q)
                && /json\.query\?\.integration/.test(rb.parameters?.options?.queryReplacement ?? "")
                && rb.alwaysOutputData === true;
        },
    },
    {
        id: "§53 sin negocio resuelto el flujo se detiene (y alerta solo en entrantes)",
        ambos: true,
        porque: "Un webhook sin negocio identificable nunca debe seguir con datos vacíos o ajenos. Solo un mensaje ENTRANTE sin negocio es alarma real: los salientes del propio bot también pasan por Resolve Business.",
        // Desde §64 la rama resuelta pasa primero por la compuerta de cobranza;
        // solo una suscripción operable llega a firma. Desde la entrega durable,
        // la firma pasa por DURABLE_DELIVERY_SOURCE antes de Variables para que
        // un webhook directo legado no procese el mismo mensaje por segunda vez. Desde el 2026-11-05 pasa además por
        // BOT_DELIVERY_CLAIM: un reintento de la cola tampoco.
        check: (w) => w.connections?.["Resolve Business"]?.main?.[0]?.[0]?.node === "BUSINESS_RESOLVED_GATE"
            && w.connections?.BUSINESS_RESOLVED_GATE?.main?.[0]?.[0]?.node === "BILLING_AUTOMATION_ALLOWED"
            && w.connections?.BILLING_AUTOMATION_ALLOWED?.main?.[0]?.[0]?.node === "VERIFY_CHATWOOT_SIGNATURE"
            && w.connections?.BILLING_AUTOMATION_ALLOWED?.main?.[1]?.[0]?.node === "SUBSCRIPTION_AUTOMATION_BLOCKED"
            && w.connections?.VERIFY_CHATWOOT_SIGNATURE?.main?.[0]?.[0]?.node === "DURABLE_DELIVERY_SOURCE"
            && w.connections?.DURABLE_DELIVERY_SOURCE?.main?.[0]?.[0]?.node === "BOT_DELIVERY_CLAIM"
            && w.connections?.BOT_DELIVERY_CLAIM?.main?.[0]?.[0]?.node === "BOT_DELIVERY_FIRST_TIME"
            && w.connections?.BOT_DELIVERY_FIRST_TIME?.main?.[0]?.[0]?.node === "Variables"
            && (w.connections?.BOT_DELIVERY_FIRST_TIME?.main?.[1] ?? []).length === 0
            && (w.connections?.DURABLE_DELIVERY_SOURCE?.main?.[1] ?? []).length === 0
            && w.connections?.BUSINESS_RESOLVED_GATE?.main?.[1]?.[0]?.node === "UNRESOLVED_INCOMING?"
            && w.connections?.["UNRESOLVED_INCOMING?"]?.main?.[0]?.[0]?.node === "Webhook sin negocio identificable"
            && (w.connections?.["UNRESOLVED_INCOMING?"]?.main?.[1] ?? []).length === 0
            && alimentadores(w, "Variables").every((origen) => origen === "BOT_DELIVERY_FIRST_TIME"),
        detalle: (w) => `alimentan a Variables: ${alimentadores(w, "Variables").join(", ") || "nadie"}`,
    },
    {
        id: "§56 la firma HMAC del webhook del bot se verifica",
        ambos: true,
        porque: "Sin verificar la firma, cualquiera que conozca la URL del webhook puede hacerse pasar por Chatwoot. El Webhook necesita rawBody (los bytes exactos firmados), Resolve Business el secreto del negocio, y VERIFY_CHATWOOT_SIGNATURE el HMAC en JS puro (el sandbox no tiene crypto). Mientras ENFORCE=false solo registra.",
        check: (w) => {
            const webhook = nodo(w, "Webhook");
            const verify = nodo(w, "VERIFY_CHATWOOT_SIGNATURE").parameters?.jsCode ?? "";
            return webhook.parameters?.options?.rawBody === true
                && w.connections?.Webhook?.main?.[0]?.[0]?.node === "CAPTURE_RAW_BODY"
                && /getBinaryDataBuffer/.test(nodo(w, "CAPTURE_RAW_BODY").parameters?.jsCode ?? "")
                && /chatwoot_bot_webhook_secret/.test(nodo(w, "Resolve Business").parameters?.query ?? "")
                && /function hmacSha256Hex/.test(verify)
                && /const ENFORCE = (true|false);/.test(verify);
        },
        detalle: (w) => `ENFORCE: ${(/const ENFORCE = (true|false);/.exec(nodo(w, "VERIFY_CHATWOOT_SIGNATURE").parameters?.jsCode ?? "") ?? [])[1] ?? "?"}`,
    },
    {
        id: "§54 la configuración de Meta se une por negocio, no por account_id",
        ambos: true,
        porque: "cw.meta_capi_configs / cw.meta_ads_configs son únicas por organization_id desde el 2026-09-24. Unir por account_id hace que dos negocios en Chatwoot self-hosted distintos (ambos cuenta 1) lean el dataset y el token de Meta del otro.",
        check: (w) => {
            const q = nodo(w, "Resolve Business").parameters?.query ?? "";
            return /mcc\.organization_id = oca\.organization_id/.test(q)
                && /mac\.organization_id = oca\.organization_id/.test(q)
                && !/mcc\.account_id|mac\.account_id/.test(q);
        },
    },
    {
        id: "§5 el evento Meta sale de Variables, no de literales",
        ambos: true,
        porque: "El workflow debe enviar la identidad del negocio a la función interna. Esta resuelve el token, el conjunto de datos y el clic de WhatsApp sin exponer credenciales de Meta en n8n.",
        check: (w) => {
            const url = nodo(w, "CAPI meta").parameters.url ?? "";
            const payload = nodo(w, "payload Meta CAPI").parameters.jsCode ?? "";
            const headers = JSON.stringify(nodo(w, "CAPI meta").parameters.headerParameters ?? {});
            const query = nodo(w, "Resolve Business").parameters.query ?? "";
            return /\/functions\/v1\/meta-capi-bot$/.test(url)
                && /organizationId/.test(payload) && /conversationId/.test(payload)
                && /x-bot-runtime-secret/.test(headers)
                && /mcc\.enabled/.test(query)
                && !/meta_capi_access_token/.test(query);
        },
    },
    {
        id: "§21 el RAG degrada en vez de dejar mudo al bot",
        ambos: true,
        porque: "El RAG solo corre cuando aporta a la consulta. Su bypass y su rama de error convergen en QUALIFICATION_OFFER_GATE antes de BOT_BUILD_REQUEST; un error de embeddings no puede dejar mudo al bot.",
        check: (w) => {
            const embed = nodo(w, "RAG_EMBED_QUERY");
            const search = nodo(w, "RAG_SEARCH");
            const gate = w.connections?.RAG_GATE?.main ?? [];
            return gate?.[0]?.[0]?.node === "RAG_EMBED_QUERY"
                && gate?.[1]?.[0]?.node === "QUALIFICATION_OFFER_GATE"
                && embed.onError === "continueErrorOutput"
                && w.connections?.RAG_EMBED_QUERY?.main?.[1]?.[0]?.node === "QUALIFICATION_OFFER_GATE"
                && search.alwaysOutputData === true
                && alimentadores(w, "QUALIFICATION_OFFER_GATE").every((origen) =>
                    ["RAG_GATE", "RAG_EMBED_QUERY", "RAG_SEARCH"].includes(origen));
        },
        detalle: (w) => `alimentan a QUALIFICATION_OFFER_GATE: ${alimentadores(w, "QUALIFICATION_OFFER_GATE").join(", ") || "nadie"}`,
    },
    {
        id: "§21 el embedding lo paga el negocio, no Simplia",
        ambos: true,
        porque: "El embedding de consulta corre en cada mensaje entrante y va con la clave del propio negocio (openai_api_key_bot). Una clave escrita a mano le cargaría el consumo de todos los clientes a una sola cuenta.",
        check: (w) => {
            const parametros = JSON.stringify(nodo(w, "RAG_EMBED_QUERY").parameters ?? {});
            return /openai_api_key_bot/.test(parametros) && !/sk-[A-Za-z0-9]/.test(parametros);
        },
    },
    {
        id: "§21 la búsqueda va por la función y filtrada por proyecto",
        ambos: true,
        porque: "bre_search_catalog filtra por project_id DENTRO del cuerpo security definer: es la frontera entre inquilinos. Interpolar la consulta con {{ }} en vez de usar parámetros abriría la puerta a leer el catálogo de otro negocio.",
        check: (w) => {
            const search = nodo(w, "RAG_SEARCH").parameters ?? {};
            const sql = search.query ?? "";
            const reemplazo = search.options?.queryReplacement ?? "";
            return /bre_search_catalog/.test(sql)
                && !/\{\{/.test(sql)
                && /project_id/.test(reemplazo)
                // Forma de array: n8n parte queryReplacement por comas y un
                // embedding de 1536 dimensiones ES una lista de comas.
                && /^=\{\{\s*\[/.test(reemplazo);
        },
    },
    {
        id: "§22 citas captura el producto",
        soloEn: "citas",
        porque: "Hasta 2026-08-13 se agendaba una cita sin saber para que: el parser devolvia `product: null` cableado y `save data1` no escribia el atributo. Si vuelve a perderse, el atributo `producto` del contacto y scheduled_appointments.product quedan vacios en TODOS los negocios de citas, en silencio.",
        check: (w) => {
            const parser = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            const cuerpo = nodo(w, "save data1").parameters.jsonBody ?? "";
            const campos = nodo(w, "create new appointment").parameters?.fieldsUi?.fieldValues ?? [];
            return /product:\s*productoInteres/.test(parser)
                && /"producto"/.test(cuerpo)
                // Plano: en citas el extractor emite plano y en reuniones anidado
                // bajo .output. Confundirlos deja el atributo vacio sin avisar.
                && !/output\.product/.test(cuerpo)
                && campos.some((campo) => campo.fieldId === "product");
        },
    },
    {
        id: "§22 reuniones sigue capturando el producto",
        soloEn: "reuniones",
        porque: "Reuniones ya lo hacia, con la forma anidada bajo .output. Se comprueba para que un cambio pensado para citas no lo rompa de rebote.",
        check: (w) => /output\.producto|output\.product/.test(nodo(w, "save data1").parameters.jsonBody ?? ""),
    },
    {
        id: "§30 save data1 escapa lo que mete en el JSON",
        ambos: true,
        porque: "Los 11 campos se interpolaban CRUDOS dentro de una cadena JSON, asi que una comilla en cualquier valor rompia el cuerpo entero y tiraba el nodo: ningun atributo escrito en Chatwoot y alerta de soporte. Paso de verdad (n8n_error_logs 2026-08-16, 'not valid JSON at position 412' = el campo producto). `nombre_completo` lo escribe el cliente, asi que no es un caso de laboratorio.",
        check: (w) => {
            const cuerpo = nodo(w, "save data1").parameters.jsonBody ?? "";
            return !/"[a-z_]+":\s*"\{\{/.test(cuerpo) && /JSON\.stringify/.test(cuerpo);
        },
    },
    {
        id: "§30 la rama de hueco ocupado responde al cliente",
        ambos: true,
        porque: "La rama 'si existe' del IF estaba conectada a NADA: con el hueco ocupado la conversacion se cortaba en silencio. Y el gate no miraba el duplicado del propio solicitante, asi que ese caso llegaba al insert y reventaba contra el indice unico (9 de los 15 errores registrados). Se arreglo en citas el 2026-08-17 y reuniones se quedo fuera; alli ademas es peor, porque los correos van por delante. El combinator tiene que ser OR: con AND, un hueco lleno de OTRA persona no dispararia la rama y acabaria en el insert.",
        check: (w) => {
            const consulta = nodo(w, "Does that appointment already exist?").parameters.query ?? "";
            const cond = nodo(w, "That appointment already exists?").parameters?.conditions ?? {};
            const salida = (w.connections["That appointment already exists?"]?.main?.[0] ?? []).map((s) => s.node);
            const izquierdas = (cond.conditions ?? []).map((c) => String(c.leftValue ?? ""));
            return /ya_tiene_cita/.test(consulta)
                && izquierdas.some((v) => v.includes("exists"))
                && izquierdas.some((v) => v.includes("ya_tiene_cita"))
                && cond.combinator === "or"
                && salida.some((n) => /^Answer .*duplicad/i.test(n));
        },
    },
    {
        id: "§33 en reuniones nada se envia antes de comprobar el hueco",
        soloEn: "reuniones",
        porque: "Reuniones crea el evento de Calendar y manda los DOS correos ANTES de mirar el aforo, asi que un hueco ya ocupado por otro producia: enlace enviado al cliente, aviso al negocio, evento en el calendario, el lead etiquetado 'CITA AGENDADA'... y ninguna fila. Reproducido en vivo (cupos/reuniones-hueco-de-otro): el bot dijo 'su reunion ha sido registrada correctamente' y no existia. El gate tiene que ir DELANTE de 'Create an event'. Citas no necesita esta regla porque alli los correos cuelgan del insert (§24).",
        check: (w) => {
            const alcanza = (desde, hasta, vistos = new Set()) => {
                if (desde === hasta) return true;
                if (vistos.has(desde)) return false;
                vistos.add(desde);
                return (w.connections[desde]?.main ?? []).flat()
                    .some((s) => alcanza(s.node, hasta, vistos));
            };
            return alcanza("Does that appointment already exist?", "Create an event")
                && !alcanza("Create an event", "Does that appointment already exist?");
        },
    },
    {
        id: "§34 el negocio en prueba gratuita tambien recibe los correos",
        soloEn: "citas",
        porque: "Los 4 nodos de correo cuelgan de `create new appointment`, y TRIAL_PERSIST_GATE corta el insert en trial: resultado, un negocio en prueba gratuita no recibia NINGUN correo de confirmacion — ni el cliente ni el negocio—, que es justo la funcion que esta evaluando. La diferencia documentada del trial (SL-PMO-011) es no persistir y no disparar CAPI, nada mas. Los nodos de correo solo referencian EXTRACT_CONFIRMATION_TEMPLATE y Variables, asi que la rama de trial puede alcanzarlos sin tocar su contenido. Actualizado 2026-09-10 (SL-PMO-016 Fase 6): la rama pagada ya no conecta DIRECTO a 'create new appointment' — PAYMENT_GATE se interpone (igual que META_CAPI_GATE en otro punto del flujo), y su propia rama false reconecta a 'create new appointment' sin tocarlo. El check ahora exige alcanzabilidad, como ya hace el §33 analogo, no un salto unico.",
        check: (w) => {
            const alcanza = (desde, hasta, vistos = new Set()) => {
                if (desde === hasta) return true;
                if (vistos.has(desde)) return false;
                vistos.add(desde);
                return (w.connections[desde]?.main ?? []).flat()
                    .some((s) => alcanza(s.node, hasta, vistos));
            };
            const ramas = w.connections.TRIAL_PERSIST_GATE?.main ?? [];
            const trial = (ramas[1] ?? []).map((s) => s.node);
            const pagadoNode = ramas[0]?.[0]?.node;
            return trial.includes("Appointment Email")
                && Boolean(pagadoNode)
                && alcanza(pagadoNode, "create new appointment");
        },
    },
    {
        id: "§36 la confirmacion de reuniones no depende de una linea decorativa",
        soloEn: "reuniones",
        porque: "La deteccion exigia el ancla Y 'google meet' Y 'invitacion enviada a', con un comentario que afirmaba que las tres son texto fijo de la plantilla. No lo son: el 2026-08-17 el modelo omitio 'Plataforma: Google Meet' (ejecucion 11742) y la reunion se perdio ENTERA en silencio — sin evento, sin correos, sin fila, sin error— despues de haberle dicho al cliente que estaba confirmada. Ahora es ancla Y (una de las dos). Citas se deja como esta a proposito: su segunda marca es la linea 'le esperamos el ... a las ... en ...', que SI lleva los datos que hay que extraer, asi que exigirla no es decorativo. La logica esta probada en tests/features/deteccionConfirmacionReuniones.test.mjs.",
        check: (w) => {
            const c = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            // 2026-10-28: sin correo ni calendario (§66) se quitan «Plataforma» e «Invitación enviada a»; la
            // fecha con hora de la plantilla es una tercera marca (MEETING_NO_EMAIL_BLOCK). Sigue siendo "ancla Y
            // (una de las marcas)", nunca las tres a la vez.
            return /hasMeetingAnchor && \(hasMeetPlatform \|\| hasInvitationLabel(?: \|\| hasMeetingDateLine)?\)/.test(c)
                && !/hasMeetingAnchor && hasMeetPlatform && hasInvitationLabel/.test(c);
        },
    },
    {
        id: "§35 la llamada al modelo reintenta",
        ambos: true,
        porque: "BOT_OPENAI_CHAT no tenia reintento: un 5xx de OpenAI devolviendo HTML ('Response body is not valid JSON') deja al cliente SIN respuesta y dispara una alerta de soporte. Paso en produccion el 2026-08-17 (ejecucion 11382). Es la unica llamada del flujo cuyo fallo el cliente nota de inmediato.",
        check: (w) => {
            const n = nodo(w, "BOT_OPENAI_CHAT");
            return n.retryOnFail === true && Number(n.maxTries) >= 2;
        },
    },
    {
        id: "§32 la captura temprana sigue enganchada en los dos flujos",
        ambos: true,
        porque: "Nombre, correo y celular solo se escribian en el contacto al CONFIRMAR (save data1 cuelga de la etiqueta 'CITA AGENDADA'), asi que el lead que conversa y no agenda —la mayoria— llegaba a Seguimiento sin nombre. La cadena cuelga de SCORE UPDATE, que era terminal: si alguien vuelve a colgar algo ahi o desconecta el extractor, la captura desaparece SIN error, porque el nodo de guardado lleva onError continueRegularOutput a proposito (un dato opcional no puede tumbar la conversacion). Probado en vivo en los dos objetivos: memoria/captura-temprana (citas) y memoria/captura-temprana-reuniones (reuniones).",
        check: (w) => {
            const extractor = w.nodes.find((n) => n.name === "EXTRAER_DATOS_TEMPRANO");
            const guardar = w.nodes.find((n) => n.name === "save lead data early");
            if (!extractor || !guardar) return false;
            const desdeScore = (w.connections["SCORE UPDATE"]?.main?.[0] ?? []).map((s) => s.node);
            const desdeExtractor = (w.connections.EXTRAER_DATOS_TEMPRANO?.main?.[0] ?? []).map((s) => s.node);
            const codigo = extractor.parameters?.jsCode ?? "";
            return desdeScore.includes("EXTRAER_DATOS_TEMPRANO")
                && desdeExtractor.includes("save lead data early")
                // Solo rellena huecos: pisar lo que escribio save data1 al
                // confirmar seria cambiar un dato fiable por uno inferido.
                && /vacio\(actuales\[clave\]\)/.test(codigo)
                // "soy X" nunca se acepta ("soy de Quito" daria "de Quito").
                && !/\bsoy\b/.test(codigo.split("function extraerNombre")[1]?.split("function extraerCorreo")[0] ?? "")
                && guardar.onError === "continueRegularOutput"
                // save data1 manda al confirmar; esto es aditivo, no lo sustituye.
                && w.nodes.some((n) => n.name === "save data1");
        },
    },
    {
        id: "§25 el troceo tiene tope de longitud en los dos flujos",
        ambos: true,
        porque: "Ninguno de los dos tenia tope: el troceo era puramente semantico (linea, viñeta, interrogacion), asi que un parrafo largo sin viñetas ni '?' salia como UN mensaje — medidos 659 caracteres en 7 lineas. El tope es un OBJETIVO, no una garantia: la salida solo tiene part_1..part_5 y truncar esta prohibido. La logica esta probada en tests/features/chunkerLongitud.test.mjs.",
        check: (w) => {
            const nodoChunker = w.nodes.find((n) => /CHUNKER/i.test(n.name));
            const codigo = nodoChunker?.parameters?.jsCode ?? "";
            return /repartirHastaElTope/.test(codigo) && /cortarEnFrontera/.test(codigo);
        },
    },
    {
        id: "§25 la confirmacion de reuniones sigue siendo un solo mensaje",
        soloEn: "reuniones",
        porque: "El tope entra SOLO en el camino general. La confirmacion tiene un return temprano (isConfirmationMeeting) y su contrato es que sea exactamente UN mensaje, sin las lineas internas; si el tope la alcanzara, la partiria en varios.",
        check: (w) => {
            const codigo = w.nodes.find((n) => /CHUNKER/i.test(n.name))?.parameters?.jsCode ?? "";
            const early = codigo.indexOf("if (isConfirmationMeeting(text)) {");
            const reparto = codigo.indexOf("repartirHastaElTope(finalBlocks");
            // El reparto tiene que venir DESPUES del return temprano.
            return early !== -1 && reparto !== -1 && reparto > early;
        },
    },
    {
        id: "§38 el cliente entra como invitado del evento",
        soloEn: "reuniones",
        porque: "El evento se creaba con attendees vacio: se guardaba en el Calendar DEL NEGOCIO y al cliente le llegaba solo el enlace por correo, sin que la reunion apareciera en su calendario. Ademas hace falta sendUpdates=all, o Google anade al invitado pero no le avisa. Y la guarda del correo NO puede llevar barras invertidas: la primera version uso un patron que llego degradado ([^@s] en vez de [^@\\s]) y excluia la letra ese, asi que justingomezcoello@gmail.com no casaba y el evento salia sin invitado con la verificacion en verde. La logica esta probada en tests/features/invitadoCalendar.test.mjs.",
        check: (w) => {
            const c = nodo(w, "Create an event").parameters.jsCode ?? "";
            return /attendees: invitados/.test(c)
                && /sendUpdates=all/.test(c)
                && /correoValido/.test(c)
                // El patron degradado no puede volver.
                && !c.includes("[^@s]");
        },
    },
    {
        id: "§37 una viñeta sin valor no llega al cliente",
        ambos: true,
        porque: "El prompt YA lo prohibe ('nunca escribas • Campo: seguido de nada') y el modelo lo incumple igual: medido el 2026-08-18, Ciudaris emitio '• Número celular:' en la confirmacion de un negocio donde el telefono es campo activo y el cliente nunca lo dio. Ahi no se vio porque el camino de la confirmacion de reuniones limpia lineas internas, pero en cualquier OTRA plantilla habria llegado tal cual. Se filtra en el troceador, que es determinista. La logica esta probada en tests/features/vinietaSinValor.test.mjs.",
        check: (w) => {
            const c = w.nodes.find((n) => /CHUNKER/i.test(n.name))?.parameters?.jsCode ?? "";
            return /function esVinietaSinValor/.test(c)
                && /\.filter\(l => !esVinietaSinValor\(l\)\)/.test(c);
        },
    },
    {
        id: "§29 una viñeta que no se sostiene sola viaja pegada",
        ambos: true,
        porque: "Muebles Valencia mando '...necesitamos estos datos iniciales:' y '• Nombre y Apellido' como DOS mensajes. Se escapo a §25 porque aquel unifico el criterio para que una TANDA de viñetas viajara junta, y aqui la tanda es UNA sola: no habia nada que agrupar. `pegarVinietasHuerfanas` pega al bloque anterior todo bloque que sea enteramente viñetas y quepa en 120 caracteres; una lista larga sigue separada, que es lo que §25 buscaba. Sin esta regla, reaplicar el script del troceador lo tumba en silencio. Lo exige tambien la bateria: `sinVinietaHuerfana()` en entrega/citas y entrega/reuniones.",
        check: (w) => /pegarVinietasHuerfanas/.test(
            w.nodes.find((n) => /CHUNKER/i.test(n.name))?.parameters?.jsCode ?? ""),
    },
    {
        id: "§25 citas agrupa las viñetas, como reuniones",
        soloEn: "citas",
        porque: "Citas mandaba cada viñeta como mensaje suelto ('• Nombre y Apellido' solo) porque `groupContiguousByCount` devolvia los bloques sin agrupar cuando cabian en los huecos. Reuniones agrupaba la tanda en uno. Eran dos implementaciones distintas bajo el MISMO nombre de nodo.",
        check: (w) => /groupContiguousByCount\(itemBlocks,\s*1\)/.test(
            w.nodes.find((n) => /CHUNKER/i.test(n.name))?.parameters?.jsCode ?? ""),
    },
    {
        id: "§24 citas avisa por correo al cliente y al negocio",
        soloEn: "citas",
        porque: "Citas no enviaba NINGUN correo al agendar, aunque N8N_WORKFLOW.md afirmaba lo contrario. Los 4 nodos se calcan de reuniones. La condicion vive en el constructor (`to` vacio => el emisor devuelve sent:false sin reventar), asi que no hay ningun IF que comprobar: lo critico es que los 4 sigan existiendo, encadenados, y con la forma PLANA del extractor.",
        check: (w) => {
            const nombres = [
                "Appointment Email",
                "Send appointment confirmation",
                "Business Appointment Email",
                "Send business appointment notification",
            ];
            const existen = nombres.every((n) => w.nodes.some((x) => x.name === n));
            if (!existen) return false;
            const encadenados = nombres.slice(0, 3).every((n, i) =>
                (w.connections[n]?.main?.[0] ?? [])[0]?.node === nombres[i + 1]);
            const desdeElInsert = (w.connections["create new appointment"]?.main?.[0] ?? []).map((s) => s.node);
            const trasConfirmar = (w.connections["QUALIFICATION_CONFIRM_BOOKING"]?.main?.[0] ?? []).map((s) => s.node);
            const ordenCorrecto = desdeElInsert.length === 1
                && desdeElInsert[0] === "QUALIFICATION_CONFIRM_BOOKING"
                && trasConfirmar[0] === "META_CAPI_GATE" && trasConfirmar.includes(nombres[0]);
            // Citas emite plano; copiar `.output.` de reuniones dejaria todos
            // los campos del correo vacios sin ningun error.
            const plano = nombres.slice(0, 3).every((n) =>
                !JSON.stringify(nodo(w, n).parameters).includes(".output."));
            const interruptor = (nodo(w, "Variables").parameters?.assignments?.assignments ?? [])
                .some((a) => a.name === "notify_appointments");
            return encadenados && ordenCorrecto && plano && interruptor;
        },
    },
    {
        id: "§23 reuniones guarda el producto canonico, no la descripcion",
        soloEn: "reuniones",
        porque: "El extractor tenia cableado `product: descripcion`: aliasaba el campo Descripcion/Resumen de la plantilla, que es prosa. Ciudaris guardo 'Reunion virtual para conocer detalles sobre el proyecto Proyecto Vista Alameda - Surco' en una columna que existe para filtrar. Nunca llego a leer la linea 'Producto de interes' que el compilador si emite, y por eso endurecer el prompt no podia arreglarlo. La logica esta probada en tests/features/productoCanonicoReuniones.test.mjs.",
        check: (w) => {
            const parser = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            const consulta = nodo(w, "Resolve Business").parameters.query ?? "";
            const variables = nodo(w, "Variables").parameters?.assignments?.assignments ?? [];
            return /canonicalizeProducto/.test(parser)
                // Lo que no puede volver: cualquier campo de producto leyendo la prosa.
                && !/product(_interest)?:\s*descripcion/.test(parser)
                && !/producto_interes:\s*descripcion/.test(parser)
                && /producto_valores/.test(consulta)
                && variables.some((v) => v.name === "producto_valores");
        },
    },
    {
        id: "39 las capturas del arbol se guardan, no solo se preguntan",
        ambos: true,
        porque: "El arbol podia capturar 5 variables pero solo producto_interes llegaba a algun sitio; necesidad_principal, volumen_o_frecuencia y rango_inversion se configuraban y se evaporaban. Las etiquetas tienen que coincidir EXACTAMENTE con QUALIFYING_PERSISTED_CAPTURES del compilador: si una de las dos cambia sin la otra, el modelo escribe la linea, esto busca otra etiqueta y el dato se pierde sin ningun error. Lo cubre tests/features/qualifyingCapturesParity.test.mjs.",
        check: (w) => {
            const parser = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            const save = nodo(w, "save data1").parameters.jsonBody ?? "";
            const campos = ["necesidad_principal", "volumen_o_frecuencia", "rango_inversion", "qualifying_metadata"];
            return /"Necesidad principal"/.test(parser)
                && /"Presupuesto estimado"/.test(parser)
                && /"Volumen o frecuencia"/.test(parser)
                // Declaradas en la capa EXTERNA: el extractor tiene dos, y armarlas
                // solo en la interna compila y revienta con un ReferenceError.
                && campos.every((c) => parser.includes(`const ${c} = confirmationData.${c};`))
                && /"necesidad_principal"/.test(save)
                && /"rango_inversion"/.test(save);
        },
    },
    {
        id: "39 metadata viaja como objeto, no como string",
        ambos: true,
        porque: "metadata es jsonb. Comprobado contra PostgREST: un valor string se guarda ENTRECOMILLADO y metadata->'qualifying' devuelve NULL, una degradacion silenciosa. Por eso el objeto se arma en el nodo Code y la expresion del nodo Supabase solo lo referencia; envolverlo en JSON.stringify lo rompe sin que falle nada.",
        check: (w) => {
            const campos = nodo(w, "create new appointment").parameters.fieldsUi?.fieldValues ?? [];
            const metadata = campos.find((c) => c.fieldId === "metadata");
            return Boolean(metadata)
                && /qualifying_metadata/.test(metadata.fieldValue ?? "")
                && !/JSON\.stringify/.test(metadata.fieldValue ?? "");
        },
    },
    {
        id: "39 citas tambien canonicaliza el producto",
        soloEn: "citas",
        porque: "Reuniones normaliza contra los valores canonicos desde el 23 y citas no lo hacia: leia la etiqueta con cleanGeneric y guardaba lo que saliera, asi que la columna que existe para filtrar podia acabar con prosa. Medido: con el bot escribiendo 'seguro de vehiculo todo riesgo' el canonicalizador devuelve 'Seguro de Vehiculo Todo Riesgo'. Sin esto, esa fila no casa con ninguna ficha del catalogo.",
        check: (w) => {
            const parser = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            const consulta = nodo(w, "Resolve Business").parameters.query ?? "";
            const variables = nodo(w, "Variables").parameters?.assignments?.assignments ?? [];
            return /canonicalizeProducto/.test(parser)
                && /producto_valores/.test(consulta)
                && variables.some((v) => v.name === "producto_valores");
        },
    },
    {
        id: "3 el buffer de Redis lleva el negocio y un enlace recibe respuesta",
        ambos: true,
        porque: "Chatwoot numera las conversaciones por cuenta: sin project_id en la clave, dos negocios comparten buffer y uno puede responder lo que escribió el cliente del otro. Reuniones estuvo así, y además con Answer 5 apagado.",
        check: (w) => [["Save", "list"], ["Get_Messages", "key"], ["Delete storage", "key"]]
            .every(([name, field]) => (nodo(w, name).parameters[field] ?? "").includes("project_id + '::'"))
            && nodo(w, "Answer 5").disabled !== true,
    },
    {
        id: "79 el asistente no afirma lo que el negocio no dijo, y el emoji no cae en una opción",
        ambos: true,
        porque: "En PRODESEG real dijo «no cuenta con sedes físicas», «pueden incluir coberturas relacionadas con maternidad» y puso «• Quiero asesoría 💡». Ningún fallo técnico: n8n reportaba success.",
        check: (w) => {
            const armado = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const reuniones = armado.includes("LOCATION_FACTS_2026_11_06");
            const lugar = !reuniones || (armado.includes("responde primero con lo que digan el FAQ")
                && armado.includes("calendar_provider === 'microsoft' ? 'Microsoft Teams' : 'Google Meet'")
                && !armado.includes("Las reuniones son virtuales"));
            return lugar
                && armado.includes("FACTS_LINE_2026_11_06")
                && /virtualLine,\s*factsLine,/.test(armado)
                && (nodo(w, "RESPONSE_CHUNKER_FINAL").parameters.jsCode ?? "").includes("EMOJI_NOT_ON_OPTION_2026_11_06");
        },
    },
    {
        id: "79 los avisos del asistente van al negocio, no a Simplia",
        ambos: true,
        porque: "Sin correos configurados, «un lead solicita ayuda» y «una cita fue cancelada» salían del buzón del negocio hacia un Gmail de Simplia, con datos de sus leads. Primero lo que configuró, después su dueño, y Simplia solo si no tuviera ninguno.",
        check: (w) => {
            const lineas = (nodo(w, "Resolve Business").parameters.query ?? "").split("\n");
            const linea = (alias) => lineas.find((texto) => texto.trimEnd().endsWith(`as ${alias},`)) ?? "";
            return ["error_email", "doubts_email", "cancellation_email"].every((alias) => {
                const dueno = linea(alias).indexOf("organization_owner_email");
                return dueno > linea(alias).indexOf(`ons.${alias}`) && dueno < linea(alias).indexOf("gmail.com");
            }) && linea("notification_email").includes("organization_owner_email");
        },
    },
    {
        id: "40 el producto se detecta en cada turno, no solo al confirmar",
        ambos: true,
        porque: "El lead se reparte a su asesor al entrar en seguimiento_humano, mucho antes de confirmar la cita. Sin deteccion temprana no hay producto y TODOS caen en la bandeja del admin, que es como si el reparto no existiera. producto_valores ya viajaba a Variables en cada turno; esto solo lo usa.",
        check: (w) => {
            const temprano = nodo(w, "EXTRAER_DATOS_TEMPRANO").parameters.jsCode ?? "";
            return /extraerProducto/.test(temprano)
                && /producto: extraerProducto\(texto\)/.test(temprano)
                // Solo UNA coincidencia: con dos productos mencionados, adivinar
                // cual quiere el cliente es peor que dejarlo vacio.
                && /encontrados\.length !== 1/.test(temprano);
        },
    },
    {
        id: "40 la confirmacion no borra el producto detectado",
        ambos: true,
        porque: "save data1 escribe producto con `?? ''` de forma incondicional. En cuanto se detecta temprano, una confirmacion sin producto lo BORRARIA, y el lead perderia su asesor al agendar. El extractor de confirmacion tiene que caer al valor actual del contacto.",
        check: (w) => {
            const confirm = nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "";
            return /productoActualDelContacto/.test(confirm)
                && /\|\| productoActualDelContacto\(\)/.test(confirm);
        },
    },
    {
        id: "40 producto_valores incluye tambien el catalogo",
        ambos: true,
        porque: "Antes solo leia qualifying_options. Un negocio con catalogo pero SIN arbol de preguntas filtro no tenia ningun valor canonico contra el que emparejar, asi que su producto no se detectaba nunca. La union cubre los cuatro escenarios de configuracion.",
        check: (w) => {
            const q = nodo(w, "Resolve Business").parameters.query ?? "";
            return /producto_valores/.test(q) && /bre\.catalog_items ci/.test(q);
        },
    },
    {
        id: "el cupo del onboarding se cuenta, no se asume",
        ambos: true,
        porque: "Reuniones tenia un EXISTS pelado por fecha+hora, sin mirar capacity_per_slot, asi que se comportaba SIEMPRE como cupo 1: Muebles Valencia, con cupo 3, rechazaba al segundo solicitante teniendo dos huecos libres. Ciudaris no lo notaba porque su cupo es 1 — que es justo lo que el nodo asumia. Citas ya contaba bien.",
        check: (w) => {
            const node = nodo(w, "Does that appointment already exist?");
            const q = node.parameters.query ?? "";
            // Desde §55 el valor viaja por queryReplacement, no dentro del SQL.
            const replacement = node.parameters.options?.queryReplacement ?? "";
            return /slot_capacity/.test(q)
                && /count\(\*\)/.test(q)
                && /capacity_per_slot/.test(`${q}\n${replacement}`);
        },
    },
    {
        id: "§55 ninguna consulta Postgres interpola valores con {{ }}",
        ambos: true,
        porque: "Fecha, hora y sede salen del texto del modelo: interpolarlas en el SQL deja que un cliente empuje por prompt una comilla hasta la base. Todo valor viaja por queryReplacement en forma de array (incidente 2026-09-24, Fase 3.2).",
        check: (w) => w.nodes
            .filter((n) => /postgres/i.test(n.type))
            .every((n) => !/\{\{/.test(n.parameters?.query ?? "")),
        detalle: (w) => w.nodes
            .filter((n) => /postgres/i.test(n.type) && /\{\{/.test(n.parameters?.query ?? ""))
            .map((n) => n.name)
            .join(", "),
    },
    {
        id: "§55 el cobro ya cumplido se busca dentro del negocio",
        soloEn: "citas",
        porque: "COBROS_CHECK_EXISTING buscaba citas solo por conversation_id: con ids de conversación repetidos entre dos Chatwoot self-hosted, la cita de un negocio le decía al otro que el cliente ya había pagado.",
        check: (w) => /bre_project_id = \$1::text::uuid/.test(nodo(w, "COBROS_CHECK_EXISTING").parameters?.query ?? ""),
    },
    {
        id: "reuniones no filtra por sede, que no tiene",
        soloEn: "reuniones",
        porque: "La consulta del cupo se calco de citas, que si filtra por `agency`. En reuniones no hay sedes fisicas: filtrar por una columna siempre nula haria que el conteo diera 0 y el cupo no aplicara nunca.",
        check: (w) => !/sa\.agency/.test(nodo(w, "Does that appointment already exist?").parameters.query ?? ""),
    },
    {
        id: "§21 la memoria se lee por nombre de nodo, no de $input",
        ambos: true,
        porque: "BOT_BUILD_REQUEST reconstruye la conversacion desde las filas que recibe. Cuando lo hacia con $input.all(), insertar los nodos del RAG entre BOT_LOAD_MEMORY y el dejo al bot SIN MEMORIA: reenviaba la bienvenida a mitad de conversacion, repetia preguntas ya respondidas y reenviaba el aviso legal en cada turno. Solo afectaba a los negocios CON catalogo, porque sin el el gate va por la rama falsa y los items llegan intactos.",
        check: (w) => {
            const codigo = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            return /\$\('BOT_LOAD_MEMORY'\)\.all\(\)/.test(codigo)
                && !/const rows = \$input\.all\(\)/.test(codigo);
        },
    },
    {
        id: "settings intactos (binaryMode)",
        ambos: true,
        porque: "binaryMode:'separate' es crítico para los audios; un PUT que lo incluya en el body lo rompe.",
        check: (w) => w.settings?.binaryMode === "separate",
    },
    {
        id: "manejador de errores conectado",
        ambos: true,
        porque: "Sin errorWorkflow, cuando el bot falla no se entera nadie: ni correo, ni WhatsApp, ni fila en n8n_error_logs. Estuvo así hasta el 2026-08-05.",
        check: (w) => w.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID,
    },
    {
        id: "todos los nodos Code compilan",
        ambos: true,
        porque: "n8n NO valida la sintaxis al guardar: un pegado accidental dentro del editor se guarda tal cual y solo revienta cuando ese nodo se ejecuta. El 2026-08-06 la ejecución 575 de reuniones murió con \"Unexpected identifier 'TZ_FALLBACK'\" porque en 'activation schedule' había quedado \"constTESTTTTTTT TZ_FALLBACK\" en lugar de \"const TZ_FALLBACK\" — y ese nodo corta el flujo en cada mensaje, así que el bot dejó de responder por completo.",
        check: (w) => nodosCodeRotos(w).length === 0,
        detalle: (w) => nodosCodeRotos(w).map(({ nombre, error }) => `${nombre}: ${error}`).join(" | "),
    },
    {
        id: "§83 una sola etiqueta: los nodos mandan una intención a apply_bot_labels, nunca una lista",
        ambos: true,
        porque: "2026-12-08 (docs/operacion/BANDEJAS_Y_APROBACIONES.md): una sola etiqueta por conversación. n8n armaba la lista con las etiquetas del webhook y escribía ~90 s después: sumaba 'interesado' a cita_agendada y tiene_dudas (73 conversaciones con dos etiquetas) y podía pisar lo que una persona acababa de cambiar. Ahora qualification-runtime-api (apply_bot_labels) decide con las etiquetas y en_historial vivos (_shared/label-policy.ts). Un nodo que vuelva a escribir /labels directo rompe las bandejas en silencio.",
        check: (w) => {
            const direct = w.nodes.filter((node) => /\/labels\s*$/.test(String(node.parameters?.url ?? "")));
            const body = (name) => String(nodo(w, name)?.parameters?.jsonBody ?? "");
            const viaRuntime = (name) => /functions\/v1\/qualification-runtime-api$/.test(String(nodo(w, name)?.parameters?.url ?? ""))
                && /action: 'apply_bot_labels'/.test(body(name)) && !/interesado/.test(body(name));
            const matcher = nodo(w, "PIPELINE_STAGE_MATCHER").parameters.jsCode ?? "";
            return direct.length === 0
                && /ONE_LABEL_2026_12_08/.test(matcher) && !/labels_override/.test(matcher) && /label_intent: intent/.test(matcher)
                && viaRuntime("label lead") && /\$json\.label_intent/.test(body("label lead"))
                && ['label "Cita Agendada"1', 'label "CITA AGENDADA"', 'label "CITA AGENDADA" prueba']
                    .every((name) => viaRuntime(name) && /intent: \{ kind: 'booked' \}/.test(body(name)))
                && viaRuntime("label 'solicita_informacion'") && /intent: \{ kind: 'cancelled' \}/.test(body("label 'solicita_informacion'"))
                && viaRuntime('Label "desinteesado"') && viaRuntime('Label "desinteesado"1');
        },
        detalle: (w) => w.nodes.filter((node) => /\/labels\s*$/.test(String(node.parameters?.url ?? ""))).map((node) => node.name).join(" | "),
    },
    {
        id: "§42 auditoria de clasificacion SQL y estado de agendamiento",
        ambos: true,
        porque: "DEFINICION_OPERATIVA_SQL_v3.0.md §5/§8 pide poder explicar y reconstruir cada clasificacion SQL. La compuerta 'sql classification gate' + 'log sql classification' insertan en public.lead_sql_classifications (incluido trigger_message_id, resuelto desde Variables.chatwoot_message_id); 'log appointment status' (scheduled) y 'log appointment status cancelled' insertan en public.lead_appointment_status_events. Sin esta regla, un PUT que pierda alguno de estos nodos deja de auditar en silencio (la conversacion sigue funcionando igual para el cliente, nada avisa).",
        check: (w) => {
            const sqlLog = nodo(w, "log sql classification").parameters.query ?? "";
            const sqlLogReplacement = nodo(w, "log sql classification").parameters.options?.queryReplacement ?? "";
            const apptScheduled = nodo(w, "log appointment status").parameters.query ?? "";
            const apptCancelled = nodo(w, "log appointment status cancelled").parameters.query ?? "";
            const variablesAssignments = nodo(w, "Variables").parameters?.assignments?.assignments ?? [];
            return /lead_sql_classifications/.test(sqlLog)
                && /trigger_message_id/.test(sqlLog)
                && /chatwoot_message_id/.test(sqlLogReplacement)
                && variablesAssignments.some((a) => a.name === "chatwoot_message_id")
                && /lead_appointment_status_events/.test(apptScheduled) && /'scheduled'/.test(apptScheduled)
                && /lead_appointment_status_events/.test(apptCancelled) && /'cancelled'/.test(apptCancelled);
        },
    },
    {
        id: "§43 appointment_status proposed y pending_data",
        ambos: true,
        porque: "DEFINICION_OPERATIVA_SQL_v3.0.md §5 pide 7 estados de cita; scheduled/cancelled ya estaban (§42). 'appointment progress gate' + 'log appointment progress' cubren los otros dos que sí tienen señal automática (proposed = ya propuso fecha/hora, pending_data = ya esta entregando datos). completed/no_show quedan fuera a proposito: no hay forma automatica de saber si el cliente llego, se marcan a mano (migracion 20260825140000).",
        check: (w) => {
            const query = nodo(w, "log appointment progress").parameters.query ?? "";
            return /lead_appointment_status_events/.test(query)
                && /'pending_data'/.test(query)
                && /'proposed'/.test(query);
        },
    },
    {
        id: "§44 eventos granulares por pregunta del arbol de calificacion",
        ambos: true,
        porque: "DEFINICION_OPERATIVA_SQL_v3.0.md §8 pide auditar que pregunta filtro/descalifico a un lead. 'log qualifying answers' registra las 4 variables wired (producto_interes/necesidad_principal/volumen_o_frecuencia/rango_inversion) en public.lead_qualifying_answers, en el mismo punto donde 'save data1' ya confia en ellas (fan-out desde 'label \"CITA AGENDADA\"', sin tocar Resolve Business ni EXTRACT_CONFIRMATION_TEMPLATE). Ver migracion 20260825160000 para el alcance reducido explicito.",
        check: (w) => {
            const query = nodo(w, "log qualifying answers").parameters.query ?? "";
            const feedsBoth = (w.connections['label "CITA AGENDADA"']?.main?.[0] ?? []).map((e) => e.node);
            return /lead_qualifying_answers/.test(query)
                && /coalesce\(v\.captured_value, ''\) <> ''/.test(query)
                && feedsBoth.includes("save data1")
                && feedsBoth.includes("log qualifying answers");
        },
    },
    {
        id: "§52 auditoria SQL tambien registra tiene_dudas y cita_agendada",
        ambos: true,
        porque: "'label lead' agrega interesado tambien para tiene_dudas y cita_agendada (§41/§49), pero 'sql classification gate' solo miraba pipeline_stage==='interesado' directo: un lead facturado como SQL por pedir asesor o confirmar una cita se quedaba SIN ninguna fila de auditoria que explique el motivo. Encontrado 2026-08-25 cruzando public.billing_qualified_leads (lo que se factura) contra lead_sql_classifications (el porque) para conversaciones reales de Test 3.",
        check: (w) => {
            const gate = nodo(w, "sql classification gate");
            const condiciones = JSON.stringify(gate.parameters?.conditions?.conditions ?? []);
            const replacement = nodo(w, "log sql classification").parameters.options?.queryReplacement ?? "";
            return /tiene_dudas/.test(condiciones)
                && /cita_agendada/.test(condiciones)
                && /tiene_dudas/.test(replacement)
                && /cita_agendada/.test(replacement)
                && /Cita o reunion confirmada por el cliente/.test(replacement);
        },
    },
    {
        id: "§58 identidad, bienvenida determinista, etiquetas por el motor y gpt-4.1-mini",
        ambos: true,
        porque: "Prueba real en Prodeseg Test (2026-10-13): el bot se presentaba como 'asistente virtual', cada chat nuevo recibía una bienvenida distinta, el texto de derivación se etiquetaba como cita_agendada y 'label lead' (que REEMPLAZA el conjunto) borraba tiene_dudas segundos después de ponerlo. La regla de identidad vive en BOT_BUILD_REQUEST para TODOS los negocios, el saneador en BOT_PARSE_RESPONSE es la red de seguridad, la etapa sale del motor en PIPELINE_STAGE_MATCHER (solo enforce) y 'have doubts?' no duplica el correo del despachador.",
        check: (w) => {
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const matcher = nodo(w, "PIPELINE_STAGE_MATCHER").parameters.jsCode ?? "";
            const doubts = JSON.stringify(nodo(w, "have doubts?").parameters?.conditions ?? {});
            return /const DEFAULT_MODEL = 'gpt-4\.1-mini';/.test(build)
                && /REGLA DE IDENTIDAD/.test(build) && /const stableSystem = modelPrompt \+ identityRule;/.test(build)
                && /RUNTIME_TREE_BOUNDARY_2026_10_23/.test(build)
                && /sanitizeIdentity/.test(parse)
                && !/asistente virtual de/.test(reply) && /Soy el asistente de/.test(reply)
                && /runtime_override: enforce/.test(matcher) && /label_intent/.test(nodo(w, "label lead").parameters.jsonBody ?? "")
                && /runtime_override/.test(doubts)
                && /firstContact: !priorAssistant/.test(nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "");
        },
    },
    {
        id: "§59 bienvenida del negocio y etiquetas coherentes para todos los negocios",
        ambos: true,
        porque: "2026-10-14: la bienvenida determinista y las etiquetas por estado solo cubrían a los negocios con el motor en enforce. Ahora el primer mensaje de CUALQUIER negocio recibe su propia PLANTILLA_BIENVENIDA (leída del prompt publicado); cita_agendada solo la ponen los nodos que corren tras una reserva real (incluida la de prueba gratuita, que antes quedaba sin etiqueta); cancelar baja la cita (§83); enviar una imagen o un enlace ya no etiqueta 'desinteesado' (con errata) borrando todo lo demás.",
        check: (w) => {
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const matcher = nodo(w, "PIPELINE_STAGE_MATCHER").parameters.jsCode ?? "";
            const trialTargets = (w.connections?.TRIAL_PERSIST_GATE?.main?.[1] ?? []).map((edge) => edge.node);
            const cancelTargets = (w.connections?.["delete scheduled appointment fields"]?.main?.[0] ?? []).map((edge) => edge.node);
            // 2026-10-14: la bienvenida ya no va ante cualquier primer mensaje, solo ante una apertura sin tema.
            return /action: kind === 'about' \? 'welcome_answer' : 'welcome'/.test(advance)
                && /PLANTILLA_BIENVENIDA/.test(reply) && /RENDER_PROMPT_FROM_DB/.test(reply)
                && /matcherStage === 'cita_agendada' \? 'interesado'/.test(matcher)
                && trialTargets.includes('label "CITA AGENDADA" prueba')
                && cancelTargets.includes("label 'solicita_informacion'")
                && !/"desinteesado"/.test(nodo(w, 'Label "desinteesado"').parameters.jsonBody ?? "")
                && !/"desinteesado"/.test(nodo(w, 'Label "desinteesado"1').parameters.jsonBody ?? "");
        },
    },
    {
        id: "§60 caché del prompt, emojis del negocio, calendario y turnos sin repetir",
        ambos: true,
        porque: "2026-10-14 (N8N_WORKFLOW.md §60): el prompt fijo va primero para que OpenAI lo cachee y lo variable del turno al final; los emojis que el negocio escribió en productos y preguntas filtro se conservan salvo con «Sin emojis»; CALENDARIO_OFICIAL se calcula en código porque el renderizador nunca lo resolvía (el modelo decía que el jueves 15/10/2026 era miércoles); los datos ya capturados se pasan al modelo para que no vuelva a pedir la ciudad; la pregunta pendiente la añade el código una sola vez (el modelo la repetía) y, con las preguntas filtro ya respondidas, no se anuncian «preguntas rápidas»; el detector del listado para cancelar reconoce también «sus reuniones agendadas / cancelar o reprogramar» (antes cancelar una reunión nunca borraba nada y el modelo decía que sí).",
        check: (w) => {
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            const chunker = nodo(w, "RESPONSE_CHUNKER_FINAL").parameters.jsCode ?? "";
            const render = nodo(w, "RENDER_PROMPT_FROM_DB").parameters.jsCode ?? "";
            return /stableSystem/.test(build) && /INSTRUCCIONES PARA ESTE TURNO/.test(build)
                && /knownFieldsLine/.test(build) && /QUALIFIED_LINE_2026_10_14/.test(build)
                && /PENDING_QUESTION_2026_10_14/.test(parse) && /PENDING_DEDUPE_2026_10_14/.test(parse)
                && /QUALIFIED_ANNOUNCE_2026_10_14/.test(parse)
                && /businessEmojis/.test(chunker)
                && /2026-10-14: CALENDARIO_OFICIAL/.test(render)
                && /MEETING_ANCHORS_2026_10_14/.test(nodo(w, "EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL").parameters.jsCode ?? "")
                && /CANCEL_INTENT_REGEX_2026_10_14/.test(nodo(w, "EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL").parameters.jsCode ?? "")
                && /FREE_SLOTS_2026_10_14/.test(build)
                && /FIRST_DIRECT_2026_10_14/.test(build) && /FIRST_DIRECT_2026_10_14/.test(parse)
                && /CATALOG_TURN_2026_10_14/.test(build) && /CATALOG_LIST_2026_10_14 start/.test(parse) && /PENDING_TRIM_QUESTIONS_2026_10_14/.test(parse)
                && /as catalog_items/.test(nodo(w, "Bring BRE bot version").parameters.query ?? "")
                && /FIRST_KIND_2026_10_14/.test(nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "")
                && /FIRST_OPENING_2026_10_14/.test(nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "");
        },
    },
    {
        id: "§61 auditoría del 15-oct: explicar la pregunta, LOPD una vez, agenda con resumen y spam",
        ambos: true,
        porque: "2026-10-15 (N8N_WORKFLOW.md §61): no entender una pregunta filtro se explica (nunca «Otro» ni derivación); la LOPD sale una sola vez (tras el nombre o antes de la confirmación); antes de pedir datos hay una transición; la agenda muestra horarios legibles, resume y confirma antes de reservar; la confirmación avisa de revisar spam; cancelar baja la cita del asistente a interesado (apply_bot_labels, §83).",
        check: (w) => {
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            return /LOPD_2026_10_15/.test(reply) && /explain_question/.test(reply) && /transitionLine/.test(reply)
                && /SCHEDULING_RULES_2026_10_15/.test(build) && /confirmedLine/.test(build)
                && /BOOKING_CONFIRMATION_2026_10_15/.test(parse) && /No es spam/.test(parse)
                && /FIELD_ASK_DEDUPE_2026_10_16/.test(parse)
                && /CANCEL_LIST_2026_10_19/.test(parse)
                && /CANCEL_YES_2026_10_19/.test(nodo(w, "Which appointment do you want to delete?").parameters.jsCode ?? "")
                && /SQL_AUDIT_FOLLOWS_LABELS_2026_10_19/.test(String(nodo(w, "log sql classification").parameters.options?.queryReplacement ?? ""))
                && (!/Plataforma de la reunion/.test(nodo(w, "RESPONSE_CHUNKER_FINAL").parameters.jsCode ?? "")
                    || /CONFIRMATION_NOTICES_2026_10_16/.test(nodo(w, "RESPONSE_CHUNKER_FINAL").parameters.jsCode ?? ""))
                && /intent: \{ kind: 'cancelled' \}/.test(String(nodo(w, "label 'solicita_informacion'").parameters.jsonBody ?? ""));
        },
    },
    {
        id: "§62 campos del lead condicionales delegados al runtime",
        ambos: true,
        porque: "2026-10-22: la condición por respuesta filtro vive en qualification-runtime-api y se revalida en Postgres. Citas y reuniones deben pedir literalmente el siguiente campo que devuelve el runtime y consultar authorize_booking antes de ofrecer o persistir la reserva; si n8n vuelve a una lista estática, un dato vehicular podría pedirse en otra rama.",
        check: (w) => {
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const gates = ["QUALIFICATION_OFFER_GATE", "QUALIFICATION_FINAL_BOOKING_GATE"]
                .map((name) => nodo(w, name).parameters.jsCode ?? "");
            return /qualification-runtime-api/.test(advance)
                && /action: 'advance'/.test(advance)
                && /'ask_field'/.test(advance)
                && (/r\.prompt \|\| r\.field\?\.question/.test(reply) || /r\.field\?\.question/.test(reply))
                && /knownFieldsLine/.test(build)
                && gates.every((code) => /qualification-runtime-api/.test(code)
                    && /action: 'authorize_booking'/.test(code));
        },
    },
    {
        id: "§63 el runtime es dueño exclusivo del árbol de preguntas filtro",
        ambos: true,
        porque: "2026-10-23: el modelo conversacional veía P1 y sus opciones dentro del prompt antes de que el runtime iniciara el árbol; podía adelantarlas y luego el runtime las preguntaba de nuevo. En enforce, BOT_BUILD_REQUEST debe retirar ese bloque, impedir CTA/preguntas propias antes de P1 y QUALIFICATION_RUNTIME_ADVANCE no puede reconocer vocabulario comercial fijo.",
        check: (w) => {
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            return /RUNTIME_TREE_BOUNDARY_2026_10_23/.test(build)
                && /withoutRuntimeOwnedTree/.test(build)
                && /const stableSystem = modelPrompt \+ identityRule;/.test(build)
                && /El runtime es el dueño exclusivo de las preguntas filtro/.test(build)
                && /Antes de P1 el modelo solo informa/.test(parse)
                && !/cotiz\|agend\|reserv\|asesor/.test(advance);
        },
    },
    {
        id: "§64 suspensión de cobranza corta toda automatización del negocio",
        ambos: true,
        porque: "2026-10-23: recordatorios, mora y suspensión solo pueden activarse cuando citas/reuniones consultan can_run_organization_automation antes de responder, usar OpenAI, enviar correo, tocar calendario o disparar Meta.",
        check: (w) => {
            const resolve = nodo(w, "Resolve Business");
            const gate = nodo(w, "BILLING_AUTOMATION_ALLOWED");
            const blocked = nodo(w, "SUBSCRIPTION_AUTOMATION_BLOCKED");
            const resolvedTargets = w.connections?.BUSINESS_RESOLVED_GATE?.main?.[0] ?? [];
            const allowedTargets = w.connections?.BILLING_AUTOMATION_ALLOWED?.main ?? [];
            return /can_run_organization_automation/.test(resolve.parameters.query ?? "")
                && /billing_automation_allowed/.test(resolve.parameters.query ?? "")
                && gate.type === "n8n-nodes-base.if"
                && /subscription_suspended/.test(blocked.parameters.jsCode ?? "")
                && resolvedTargets.some((edge) => edge.node === "BILLING_AUTOMATION_ALLOWED")
                && allowedTargets?.[0]?.[0]?.node === "VERIFY_CHATWOOT_SIGNATURE"
                && allowedTargets?.[1]?.[0]?.node === "SUBSCRIPTION_AUTOMATION_BLOCKED"
                && (w.connections?.SUBSCRIPTION_AUTOMATION_BLOCKED?.main?.[0] ?? []).length === 0;
        },
    },
    {
        id: "§65 todo turno no terminal conserva un siguiente paso comercial",
        ambos: true,
        porque: "2026-10-23: no basta corregir consultas informativas. Cualquier respuesta libre, aclaración, objeción o caso no clasificado puede cerrar el turno. BOT_PARSE_RESPONSE debe tratar la continuidad como invariante: conservar la pregunta/dato del runtime, respetar un siguiente paso ya presente o añadir el CTA determinista del objetivo real; nunca insiste después de derivar, descalificar, confirmar, cancelar o ante un rechazo explícito.",
        check: (w) => {
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            return /CONVERSATION_CONTINUITY_INVARIANT_2026_10_23/.test(parse)
                && /conversationalTurn/.test(parse)
                && /runtime\.stage === 'enforce' \|\| runtime\.stage === 'off'/.test(parse)
                && /runtime\.status === 'handoff'/.test(parse)
                && /runtime\.status === 'disqualified'/.test(parse)
                && /runtime\.question \|\| runtime\.field/.test(parse)
                && /outputRequestsReply/.test(parse)
                && /runtime\.action === 'ready_to_book'/.test(parse)
                && /¿Desea que avancemos para coordinar una/.test(parse)
                && /CONTINUITY_PROMPT_2026_10_23/.test(build)
                && /el sistema añadirá automáticamente la siguiente pregunta configurada o el CTA de agendamiento/.test(build);
        },
    },
    {
        id: "§68 el CTA de agendar solo cuando la conversación no tiene otro paso",
        ambos: true,
        porque: "2026-10-27 (VISIT360 Ecuador, en vivo): el CTA salía en cada pregunta filtro porque la pregunta no era lo último de la respuesta («¿…? Esto nos ayudará…»). Cualquier pregunta de la respuesta cuenta como siguiente paso, y con una cita/reunión confirmada en la memoria (más reciente que su cancelación) no se vuelve a ofrecer agendar.",
        check: (w) => {
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            return /CONTINUITY_ONLY_WHEN_IDLE_2026_10_27/.test(parse)
                && /const outputRequestsReply = lastQuestionAt >= 0\n/.test(parse)
                && /\|\| bookingOnRecord/.test(parse)
                && /BOT_LOAD_MEMORY/.test(parse);
        },
    },
    {
        id: "§69 la pregunta filtro se muestra bien y un saludo no la rompe",
        ambos: true,
        porque: "2026-10-27 (VISIT360 Ecuador, motor en enforce): «/start» contaba como intención (sin bienvenida), la pregunta salía tal como la escribió el negocio («A donde quieres viajar», opciones en minúscula) y un «hola» a mitad de la pregunta recibía «no logré identificar su respuesta». Solo cambia la presentación; la configuración y el emparejamiento no.",
        check: (w) => {
            const direct = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            return /QUESTION_POLISH_2026_10_27/.test(direct)
                && /const qText = polishQuestion\(q\.text\)/.test(direct)
                && /incomingIsGreeting \? '¡Hola! 😊 Con gusto seguimos\.'/.test(direct)
                && /polishQuestion\(runtime\.question\.text\)/.test(parse)
                // §78: solo «/start» suelto es una apertura; lo que venga detrás es el mensaje.
                && advance.includes("replace(/^\\/start\\b\\s*/i, '')");
        },
    },
    {
        id: "§78 lo mencionado se conserva, la derivación se retoma y el modelo lo decide el runtime",
        ambos: true,
        porque: "Conversación 8 de PRODESEG (2026-11-04): «/start» + «estoy buscando un seguro» se trató como saludo, nombrar un producto gastaba intentos y, en derivación, el modelo inventaba requisitos y plazos. El flujo es compartido: estas reglas valen para todos los negocios y las prueba tests/conversation/ contra el árbol de cada uno.",
        check: (w) => {
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            return advance.includes("CONVERSATION_REENTRY_2026_11_04")
                && !/return 'greeting';\n  const OPENER_WORDS/.test(advance)
                && /const directActions = \[[^\]]*'booking_unreachable'[^\]]*\]/.test(advance)
                && /r\.action === 'booking_unreachable'/.test(reply) && /notedPrefix/.test(reply) && /route_reopened/.test(reply)
                && /botModel/.test(build) && /isReasoningModel/.test(build) && /no pidas requisitos/.test(build)
                && (nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "").includes("MODEL_QUESTIONS_2026_11_04");
        },
    },
    {
        id: "§78 cambiar de idea sigue al cliente y la reserva guarda el producto elegido",
        ambos: true,
        porque: "2026-11-05 (conversación 8 de PRODESEG): el cliente pasó de vehicular a médico durante los datos y siguió recibiendo la petición de la placa. El producto de la reserva salía de lo que redactó el modelo, que lee todo el historial y podía repetir el anterior.",
        check: (w) => (nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "").includes("ROUTE_CHANGE_2026_11_05")
            && /routeChangedLine, (?:kindPrefix, )?transitionLine/.test(nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "")
            && /productoDelMotor\(\) \|\| canonicalizeProducto\(/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? ""),
    },
    {
        id: "§79 lo que no es una respuesta tiene su propia salida y quien no está interesado queda desinteresado",
        ambos: true,
        porque: "2026-11-05 (mapa de la conversación): el motor decide y n8n redacta. Sin estas acciones en directActions, «no me interesa» volvería al modelo; sin la regla en PIPELINE_STAGE_MATCHER, el lead nunca llegaría a desinteresado; y si la copia de classifyFirstMessage se queda atrás, «quiero cancelar mi cita» volvería a contestarse «Con gusto le ayudo a agendar».",
        check: (w) => {
            const advance = nodo(w, "QUALIFICATION_RUNTIME_ADVANCE").parameters.jsCode ?? "";
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            // Sin anclar en `]`: `directActions` crece (el parche de sede le sumó 'location_info' al final) y
            // lo que esta regla cuida es que las tres acciones esten, no que cierren el arreglo.
            return /'declined_interest', 'postponed', 'no_booking_to_manage'/.test(advance)
                && advance.includes("!(BOOKING_CHANGE.test(value) && !KEEPS_BOOKING.test(value))")
                && reply.includes("PLANTILLA_NO_INTERES") && /r\.action === 'postponed'/.test(reply)
                && /r\.action === 'no_booking_to_manage'/.test(reply) && reply.includes("KIND_PREFIX")
                && /routeChangedLine, kindPrefix, transitionLine/.test(reply)
                && (nodo(w, "PIPELINE_STAGE_MATCHER").parameters.jsCode ?? "").includes("action === 'declined_interest'")
                && (nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "").includes("runtime.reason !== 'manage_booking'")
                && (nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "").includes("runtime.reason === 'manage_booking'");
        },
    },
    {
        id: "§79 quien pidió una persona sabe que puede seguir agendando",
        ambos: true,
        porque: "2026-11-05 (mapa de la conversación): quien pedía una persona quedaba convencido de que solo le quedaba esperar, aunque decir «quiero agendar» lo retoma. El aviso lo dice solo si es cierto, y el modelo no puede contradecirlo.",
        check: (w) => {
            const reply = nodo(w, "QUALIFICATION_DIRECT_REPLY").parameters.jsCode ?? "";
            return /r\.bookingAvailable === true/.test(reply) && /output = (?:handoffLopd \+ )?handoffText \+ resumeLine;/.test(reply)
                && (nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "").includes("runtime.bookingAvailable === true");
        },
    },
    {
        id: "§79 el correo de reserva lleva a los datos del lead",
        ambos: true,
        porque: "2026-11-05 (comentario de PRODESEG): los datos para cotizar se pedían y se guardaban, pero el negocio no los veía. No se agregan correos: el que ya llega abre la ficha en la app.",
        check: (w) => w.nodes.filter((item) => item.name === "Business Meeting Email" || item.name === "Business Appointment Email")
            .some((item) => JSON.stringify(item.parameters).includes("tab=chats&conversation=") && JSON.stringify(item.parameters).includes("Ver datos del lead")),
    },
    {
        id: "§79 ningún cliente se queda sin respuesta si falla el modelo, el audio o está fuera de horario",
        ambos: true,
        porque: "2026-11-05 (mapa de la conversación): con la clave de OpenAI sin saldo, un audio que no se transcribe o un mensaje fuera de horario, el cliente no recibía nada y el negocio no se enteraba. El error debe seguir su curso: si alguien cambia el nodo para que no lance, Simplia deja de recibir el aviso. Única excepción, en la regla siguiente: la cuenta de OpenAI del negocio (2026-12-02).",
        check: (w) => {
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            const conexiones = w.connections ?? {};
            const salidaDeError = (name, target) => nodo(w, name).onError === "continueErrorOutput"
                && (conexiones[name]?.main?.[1] ?? []).some((item) => item.node === target);
            return parse.includes("NO_CUSTOMER_LEFT_2026_11_05")
                && /await assistantFailed\(msg, 'openai'\);[\s\S]{0,700}?\n  throw new Error\('OpenAI rechazó la petición/.test(parse)
                && salidaDeError("BOT_OPENAI_CHAT", "ASSISTANT_FAILURE_NOTICE")
                && salidaDeError("BOT_WHISPER_TRANSCRIBE", "AUDIO_FAILURE_NOTICE")
                && salidaDeError("Download Audio1", "AUDIO_FAILURE_NOTICE")
                && /throw new Error/.test(nodo(w, "ASSISTANT_FAILURE_NOTICE").parameters.jsCode ?? "")
                && /throw new Error/.test(nodo(w, "AUDIO_FAILURE_NOTICE").parameters.jsCode ?? "")
                && (conexiones["Does it meet the schedule?"]?.main?.[1] ?? []).some((item) => item.node === "OUT_OF_HOURS_NOTICE");
        },
    },
    {
        id: "§79 la cuenta de OpenAI del negocio (sin saldo o clave inválida) no alerta a Simplia",
        ambos: true,
        porque: "2026-12-02 (Metrovalores, ejecuciones 231213 y 231237): una cuenta de OpenAI del cliente sin saldo mandaba un WhatsApp + correo a Simplia por cada mensaje, y eso solo lo arregla el negocio (aviso urgente en la app y correo con la causa). Solo se calla si qualification-runtime-api responde alertSimplia: false y la falla vino de OpenAI. Terminar con [] solo es seguro porque esos nodos NO tienen alwaysOutputData: si alguien se lo pone, su salida normal seguiría con datos vacíos.",
        check: (w) => {
            const MARK = "OPENAI_ACCOUNT_FAILURE_2026_12_02";
            const code = (name) => nodo(w, name).parameters.jsCode ?? "";
            return ["ASSISTANT_FAILURE_NOTICE", "BOT_PARSE_RESPONSE", "AUDIO_FAILURE_NOTICE"].every((name) => code(name).includes(MARK)
                    && code(name).includes("source: source || 'other'")
                    && /incident\.alertSimplia === false\) return \[\];/.test(code(name)))
                && code("ASSISTANT_FAILURE_NOTICE").includes("$prevNode.name === 'BOT_OPENAI_CHAT'")
                && code("AUDIO_FAILURE_NOTICE").includes("$prevNode.name === 'BOT_WHISPER_TRANSCRIBE'")
                && ["BOT_OPENAI_CHAT", "BOT_PARSE_RESPONSE", "BOT_WHISPER_TRANSCRIBE"].every((name) => !nodo(w, name).alwaysOutputData);
        },
    },
    {
        id: "§79 todo lo que puede fallar antes de responder avisa al cliente, y el aviso corre primero",
        ambos: true,
        porque: "2026-11-05: si fallaba el motor, la base o un nodo de código, el cliente no recibía nada. Y un nodo con alwaysOutputData activa las dos salidas al fallar: con el aviso abajo del lienzo, el flujo sigue con datos vacíos, responde sin memoria y después se disculpa. Comprobado en el n8n real con flujos desechables.",
        check: (w) => {
            const conexiones = w.connections ?? {};
            const aviso = nodo(w, "ASSISTANT_FAILURE_NOTICE");
            const posicion = (name) => w.nodes.find((item) => item.name === name)?.position?.[1] ?? Number.NEGATIVE_INFINITY;
            return SPINE.every((limpio) => {
                const item = w.nodes.find((candidato) => cleanNodeName(candidato.name) === limpio);
                if (!item || item.onError !== "continueErrorOutput") return false;
                const [normal = [], deError = []] = conexiones[item.name]?.main ?? [];
                return deError.some((destino) => destino.node === aviso.name)
                    && normal.every((destino) => aviso.position[1] < posicion(destino.node));
            });
        },
    },
    {
        id: "§78 una reunión confirmada con la fecha en palabras se guarda",
        soloEn: "reuniones",
        porque: "2026-11-05 (testpayhone, conversación 25): sin correo conectado, el modelo escribió «jueves, 5 de noviembre de 2026 a las 10:30». El cliente recibió «registrada» y no se creó ninguna fila, sin ningún error. La línea «Para el equipo» sigue en ISO y también vale como marca.",
        check: (w) => (nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode ?? "").includes("CONFIRMATION_LONG_DATE_2026_11_05"),
    },
    {
        id: "§71 agendar directo con la hora resuelta en código y LOPDP una vez",
        ambos: true,
        porque: "2026-10-27 (VISIT360 Ecuador, en vivo): el modelo dijo que el viernes 10:00 no estaba libre aunque el sistema la tenía libre, pidió «¿confirmo su reunión?», con «se» volvió a ofrecer horarios desde cero, y el aviso LOPDP nunca salió. El día y la hora se resuelven en código contra los horarios libres reales, la confirmación va directa, y la LOPDP sale una vez tras recibir los datos.",
        check: (w) => {
            const build = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const parse = nodo(w, "BOT_PARSE_RESPONSE").parameters.jsCode ?? "";
            return /BOOKING_DIRECT_2026_10_27/.test(build)
                && /chosenSlotLine,\n  noWaitLine,/.test(build)
                && !/pregunta «¿Confirmo su ' \+ bookingNoun/.test(build)
                && /LOPD_ALWAYS_2026_10_27/.test(parse)
                && /runtime\.action === 'ready_to_book' && runtime\.lopdPending === true/.test(parse);
        },
    },
    {
        id: "§47 guarda determinista para pregunta bloqueante con respuesta ajena",
        ambos: true,
        porque: "N8N_WORKFLOW.md §46/§47: 3 refuerzos de texto en el prompt estatico no mejoraron de forma medible (~20-33% de acierto) el caso de una pregunta BLOQUEANTE con una respuesta que no encaja. El fix real es esta guarda determinista: QUALIFYING_BLOQUEANTE_NODES + QUALIFYING_ENFORCE_GATE, insertados EN SERIE entre BOT_LOAD_MEMORY y RAG_GATE (nunca como rama paralela — la primera version SI lo hizo, disparo BOT_BUILD_REQUEST dos veces por turno y rompio produccion, revertido de inmediato). BOT_BUILD_REQUEST agrega el texto a un `finalSystemContent` nuevo, nunca reasignando el `systemContent` original (`const` — reasignarlo revento con 'Assignment to constant variable' la primera vez, tambien revertido). Medido en vivo tras el fix: 10 de 10 reformularon bien.",
        check: (w) => {
            const gate = nodo(w, "QUALIFYING_ENFORCE_GATE");
            const pg = nodo(w, "QUALIFYING_BLOQUEANTE_NODES");
            const buildRequest = nodo(w, "BOT_BUILD_REQUEST").parameters.jsCode ?? "";
            const loadMemoryTargets = alimentadores(w, "QUALIFYING_BLOQUEANTE_NODES");
            const gateTargets = alimentadores(w, "QUALIFICATION_RUNTIME_ADVANCE");
            const runtimeRoute = w.connections?.QUALIFICATION_RUNTIME_ROUTE?.main ?? [];
            const ragGateStillFeedsBuildRequest = runtimeRoute?.[1]?.[0]?.node === "RAG_GATE"
                && alimentadores(w, "BOT_BUILD_REQUEST").includes("QUALIFICATION_OFFER_GATE");
            return pg.type === "n8n-nodes-base.postgres"
                && gate.type === "n8n-nodes-base.code"
                && /qualifying_reinforcement/.test(gate.parameters.jsCode ?? "")
                && /finalSystemContent/.test(buildRequest)
                && !/systemContent \+=/.test(buildRequest) // nunca reasignar el const original
                && loadMemoryTargets.includes("BOT_LOAD_MEMORY") // cadena unica, no rama paralela
                && !alimentadores(w, "RAG_GATE").includes("BOT_LOAD_MEMORY") // ya no conecta directo
                && gateTargets.includes("QUALIFYING_ENFORCE_GATE")
                && alimentadores(w, "QUALIFICATION_RUNTIME_ROUTE").includes("QUALIFICATION_RUNTIME_ADVANCE")
                && ragGateStillFeedsBuildRequest; // la rama original sigue intacta
        },
    },
];

/**
 * Nodos Code cuyo JavaScript no compila. n8n los evalúa como cuerpo de una
 * función ASYNC, así que hay que compilarlos igual: con `new Function` a secas,
 * todo nodo que use `await` de nivel superior daría un falso positivo.
 */
const nodosCodeRotos = (w) => {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    return (w.nodes ?? [])
        .filter((n) => typeof n.parameters?.jsCode === "string" && n.parameters.jsCode.trim())
        .flatMap((n) => {
            try {
                new AsyncFunction(n.parameters.jsCode);
                return [];
            } catch (error) {
                return [{ nombre: n.name, error: error.message }];
            }
        });
};

/** Reglas del módulo Campañas, que es un workflow aparte y con otra forma. */
const REGLAS_CAMPANAS = [
    {
        id: "la lógica sigue en Postgres",
        porque: "Si alguien mueve la decisión de a quién escribir al lienzo de n8n, se pierde el reclamo atómico y dos ejecuciones solapadas mandarían el mismo mensaje dos veces.",
        check: (w) => /claim_due_followups/.test(nodo(w, "Claim Due Follow-ups").parameters.query),
    },
    {
        id: "sin bucle: procesa todos los items a la vez",
        porque: "Un splitInBatches vuelve el flujo secuencial. Con 500 negocios no termina dentro de su ventana de 5 minutos, las ejecuciones se solapan y se pisan.",
        check: (w) => !w.nodes.some((n) => n.type === "n8n-nodes-base.splitInBatches"),
    },
    {
        id: "el token de Chatwoot sale del item, no de una credencial",
        porque: "Una credencial fija haría que todos los negocios se conectaran a la cuenta de Chatwoot de uno solo. Es el corazón de que esto sea multi-negocio.",
        check: (w) => w.nodes
            .filter((n) => n.type === "n8n-nodes-base.httpRequest")
            .every((n) => JSON.stringify(n.parameters.headerParameters ?? {}).includes("chatwoot_api_token")),
    },
    {
        id: "las expresiones estan entre {{ }} y no como texto plano",
        porque: "Una expresion sin {{ }} NO da error al desplegar: n8n la guarda como texto literal. Paso el 2026-08-05 y las URLs salieron como '...url_chatwootconversations/...' -> 'Invalid URL', sin enviarse nada durante 8 horas.",
        check: (w) => w.nodes
            .filter((n) => n.type === "n8n-nodes-base.httpRequest")
            .every((n) => {
                // Todo valor que empiece por '=' es una expresion; si menciona
                // un campo del reclamo, ese campo tiene que ir dentro de {{ }}.
                const valores = [n.parameters.url, ...(n.parameters.headerParameters?.parameters ?? []).map((p) => p.value)];
                return valores.filter((v) => typeof v === "string" && v.startsWith("="))
                    .every((v) => !v.includes("$(") || /\{\{[^}]*\$\(/.test(v));
            }),
    },
    {
        id: "los datos del reclamo se leen con .item, no con .first()",
        porque: ".first() devuelve SIEMPRE el primer lead del lote: sin bucle, todos los mensajes se mandarían a la misma persona con el texto de otra.",
        check: (w) => {
            const json = JSON.stringify(w.nodes);
            return json.includes("'Claim Due Follow-ups').item") && !json.includes("'Claim Due Follow-ups').first()");
        },
    },
    {
        id: "un 404 no se reintenta: la conversacion borrada tiene salida terminal",
        porque: "Antes el IF mandaba TODO fallo a release_followup_claim(...,'failed'), que BORRA la fila para que el siguiente tick reintente. Para una conversacion que una persona borro en Chatwoot eso no converge: 404 cada 5 minutos hasta agotar la gracia, y otra vez con step_2 y con el traspaso.",
        check: (w) => {
            const trasInalcanzable = w.connections?.["Conversation Reachable?"]?.main?.[1] ?? [];
            const borrada = w.connections?.["Conversation Deleted?"]?.main ?? [];
            const terminal = String(nodo(w, "Close Missing Claim").parameters.query ?? "");
            const transitorio = String(nodo(w, "Release Failed Claim").parameters.query ?? "");
            return trasInalcanzable.some((e) => e.node === "Conversation Deleted?")
                && !trasInalcanzable.some((e) => e.node === "Release Failed Claim")
                && (borrada[0] ?? []).some((e) => e.node === "Mark Conversation Missing")
                && (borrada[1] ?? []).some((e) => e.node === "Release Failed Claim")
                && /'skipped'/.test(terminal) && !/'failed'/.test(terminal)
                && /'failed'/.test(transitorio);
        },
        detalle: (w) => `salida falsa de "Conversation Reachable?": ${(w.connections?.["Conversation Reachable?"]?.main?.[1] ?? []).map((e) => e.node).join(", ") || "nadie"}`,
    },
    {
        id: "el 404 se distingue de una caida de Chatwoot",
        porque: "Sin fullResponse el nodo no expone el codigo HTTP y un 5xx seria indistinguible de un 404. Marcar por 5xx significaria dar por BORRADAS conversaciones vivas de todos los negocios a la vez durante un apagon de Chatwoot: irreversible y silencioso.",
        check: (w) => {
            const r = nodo(w, "Fetch Conversation State").parameters?.options?.response?.response ?? {};
            const cond = JSON.stringify(nodo(w, "Conversation Deleted?").parameters.conditions ?? {});
            return r.fullResponse === true
                && r.neverError === true
                && /statusCode/.test(cond)
                && /404/.test(cond)
                // Nada de rangos abiertos: un >= 400 meteria los 5xx.
                && !/>=?\s*400/.test(cond);
        },
    },
    {
        id: "con fullResponse, la elegibilidad se lee de $json.body",
        porque: "fullResponse mete la respuesta bajo `body`. Si un IF sigue leyendo $json.id o $json.labels, TODA conversacion parece inalcanzable: la campana dejaria de escribir a nadie y marcaria como borradas conversaciones vivas. Falla en VERDE, sin error, igual que el bug de 8 horas del 2026-08-05.",
        check: (w) => {
            const alcanzable = JSON.stringify(nodo(w, "Conversation Reachable?").parameters.conditions ?? {});
            const elegible = JSON.stringify(nodo(w, "Lead Still Eligible?").parameters.conditions ?? {});
            return /\$json\.body\?\.id/.test(alcanzable) && !/\$json\.id\b/.test(alcanzable)
                && /\$json\.body\.meta/.test(elegible) && !/\$json\.meta/.test(elegible)
                && /\$json\.body\.labels/.test(elegible) && !/\$json\.labels/.test(elegible);
        },
    },
    {
        id: "el borrado queda escrito en pipeline_stage, no solo en el reclamo",
        porque: "Cerrar el reclamo solo detiene ESTE paso. Lo que saca la conversacion de la campana para siempre es pipeline_stage='conversation_missing': no esta en el vocabulario de eligible_stages, asi que ningun negocio puede seleccionarlo y claim_due_followups deja de devolverla. Sin esto, step_2 y el traspaso volverian a intentarlo.",
        check: (w) => {
            const q = String(nodo(w, "Mark Conversation Missing").parameters.query ?? "");
            return /update\s+public\.n8n_chat_histories/i.test(q)
                && /pipeline_stage\s*=\s*'conversation_missing'/.test(q)
                && w.connections?.["Mark Conversation Missing"]?.main?.[0]?.[0]?.node === "Close Missing Claim";
        },
    },
];

const nodo = (w, nombre) => {
    const n = w.nodes.find((x) => x.name === nombre);
    if (!n) throw new Error(`falta el nodo "${nombre}"`);
    return n;
};

/**
 * Nombres de los nodos que conectan hacia `destino`. Se recorre `connections` y
 * NUNCA se busca por nombre de nodo vecino: varios llevan espacios de ancho cero
 * (U+200B) en su nombre y no se pueden emparejar por texto (N8N_WORKFLOW.md §17.4).
 */
const alimentadores = (w, destino) => {
    const origenes = [];
    for (const [origen, conn] of Object.entries(w.connections ?? {})) {
        for (const rama of conn.main ?? []) {
            for (const enlace of rama ?? []) {
                if (enlace.node === destino) origenes.push(origen);
            }
        }
    }
    return origenes;
};

let fallos = 0;
for (const [etiqueta, id] of Object.entries(WORKFLOWS)) {
    const r = await fetch(`${BASE}/api/v1/workflows/${id}`, { headers: { "X-N8N-API-KEY": TOKEN } });
    if (!r.ok) {
        console.error(`  No se pudo leer el workflow ${etiqueta}: HTTP ${r.status}`);
        process.exit(2);
    }
    const vivo = await r.json();
    console.log(`\n=== ${etiqueta} (${vivo.nodes.length} nodos, activo: ${vivo.active}, ${ENVIRONMENT.label}) ===`);
    const w = asProductionShape(vivo, etiqueta);
    if (!w) {
        fallos += 1;
        continue;
    }
    for (const regla of REGLAS) {
        if (regla.soloEn && regla.soloEn !== etiqueta) continue;
        let ok = false;
        let detalle = "";
        try {
            ok = regla.check(w);
        } catch (e) {
            detalle = ` (${e.message})`;
        }
        if (ok) {
            console.log(`  OK     ${regla.id}`);
        } else {
            fallos += 1;
            // Una regla puede aportar QUÉ falló (por ejemplo, en qué nodo). Sin
            // eso, un fallo obliga a buscarlo a mano por todo el workflow.
            if (!detalle && regla.detalle) {
                try { detalle = ` (${regla.detalle(w)})`; } catch { /* el detalle nunca debe tapar el fallo */ }
            }
            console.error(`  FALLA  ${regla.id}${detalle}`);
            console.error(`         ${regla.porque}`);
        }
    }
}

// Campañas: workflow aparte, reglas propias.
{
    const r = await fetch(`${BASE}/api/v1/workflows/${CAMPAIGNS_ID}`, { headers: { "X-N8N-API-KEY": TOKEN } });
    if (!r.ok) {
        console.error(`\n  No se pudo leer el workflow de campañas: HTTP ${r.status}`);
        process.exit(2);
    }
    const vivo = await r.json();
    console.log(`\n=== campañas (${vivo.nodes.length} nodos, activo: ${vivo.active}, ${ENVIRONMENT.label}) ===`);
    const w = asProductionShape(vivo, "campanas");
    if (!w) fallos += 1;
    for (const regla of w ? REGLAS_CAMPANAS : []) {
        let ok = false;
        let detalle = "";
        try {
            ok = regla.check(w);
        } catch (e) {
            detalle = ` (${e.message})`;
        }
        if (ok) {
            console.log(`  OK     ${regla.id}`);
        } else {
            fallos += 1;
            // Una regla puede aportar QUÉ falló (por ejemplo, en qué nodo). Sin
            // eso, un fallo obliga a buscarlo a mano por todo el workflow.
            if (!detalle && regla.detalle) {
                try { detalle = ` (${regla.detalle(w)})`; } catch { /* el detalle nunca debe tapar el fallo */ }
            }
            console.error(`  FALLA  ${regla.id}${detalle}`);
            console.error(`         ${regla.porque}`);
        }
    }
}

if (fallos) {
    console.error(`\n${fallos} comprobación(es) fallida(s). Alguien editó los workflows a mano y revirtió un arreglo.`);
    console.error("Cómo repararlo: N8N_WORKFLOW.md, sección 0 (receta de PUT) y la sección del arreglo que falla.");
    process.exit(1);
}
console.log("\nTodos los arreglos críticos siguen aplicados en ambos workflows.");
