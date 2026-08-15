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
// Uso:  N8N_API_TOKEN=... npm run verify:n8n

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN. Uso: N8N_API_TOKEN=... npm run verify:n8n");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };

/** Manejador de errores común al que apuntan todos los workflows. */
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
/** Módulo Campañas → seguimiento automático (docs/campaigns/). */
const CAMPAIGNS_ID = "ATNXwyxqaiQCwUWG";

/** Cada regla dice qué debe cumplirse y por qué, para que un fallo se entienda sin buscar. */
const REGLAS = [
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
        porque: "Meta CAPI es OPCIONAL (SL-PMO-014). Sin este IF, 'CAPI meta' se dispara igual para un negocio sin configurar: la URL sale '.../v20.0/null/events', Meta responde 400, el nodo revienta y salta una alerta falsa de soporte en CADA cita.",
        check: (w) => {
            const gate = nodo(w, "META_CAPI_GATE");
            const expresiones = JSON.stringify(gate.parameters?.conditions?.conditions ?? []);
            // El gate mira los dos campos, y es el único que alimenta al payload.
            return /meta_capi_dataset_id/.test(expresiones)
                && /meta_capi_access_token/.test(expresiones)
                && w.connections?.META_CAPI_GATE?.main?.[0]?.[0]?.node === "payload Meta CAPI"
                && (w.connections?.META_CAPI_GATE?.main?.[1] ?? []).length === 0
                && alimentadores(w, "payload Meta CAPI").every((origen) => origen === "META_CAPI_GATE");
        },
        detalle: (w) => `alimentan a payload Meta CAPI: ${alimentadores(w, "payload Meta CAPI").join(", ") || "nadie"}`,
    },
    {
        id: "§5 el evento Meta sale de Variables, no de literales",
        ambos: true,
        porque: "Si el dataset o el token vuelven a quedar escritos a mano en el nodo, TODOS los negocios mandarían sus conversiones a la cuenta de Meta de uno solo.",
        check: (w) => {
            const url = nodo(w, "CAPI meta").parameters.url ?? "";
            const payload = nodo(w, "payload Meta CAPI").parameters.jsCode ?? "";
            return /meta_capi_dataset_id/.test(url)
                && /meta_event_source_url/.test(payload)
                && /meta_system_name/.test(payload);
        },
    },
    {
        id: "§21 el RAG degrada en vez de dejar mudo al bot",
        ambos: true,
        porque: "La consulta del catálogo está en el camino de CADA mensaje. Si un fallo de embeddings o cero resultados cortaran el flujo, el bot dejaría de responder a todo el mundo. Por eso el gate salta el RAG sin catálogo, la rama de error del embedding va directa a BOT_BUILD_REQUEST y RAG_SEARCH tiene alwaysOutputData.",
        check: (w) => {
            const embed = nodo(w, "RAG_EMBED_QUERY");
            const search = nodo(w, "RAG_SEARCH");
            const gate = w.connections?.RAG_GATE?.main ?? [];
            return gate?.[0]?.[0]?.node === "RAG_EMBED_QUERY"
                && gate?.[1]?.[0]?.node === "BOT_BUILD_REQUEST"
                && embed.onError === "continueErrorOutput"
                && w.connections?.RAG_EMBED_QUERY?.main?.[1]?.[0]?.node === "BOT_BUILD_REQUEST"
                && search.alwaysOutputData === true
                && alimentadores(w, "BOT_BUILD_REQUEST").every((origen) =>
                    ["RAG_GATE", "RAG_EMBED_QUERY", "RAG_SEARCH"].includes(origen));
        },
        detalle: (w) => `alimentan a BOT_BUILD_REQUEST: ${alimentadores(w, "BOT_BUILD_REQUEST").join(", ") || "nadie"}`,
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
    const w = await r.json();
    console.log(`\n=== ${etiqueta} (${w.nodes.length} nodos, activo: ${w.active}) ===`);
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
    const w = await r.json();
    console.log(`\n=== campañas (${w.nodes.length} nodos, activo: ${w.active}) ===`);
    for (const regla of REGLAS_CAMPANAS) {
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
