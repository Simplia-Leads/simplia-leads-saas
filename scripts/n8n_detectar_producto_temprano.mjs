/**
 * Detecta el producto del lead EN CADA TURNO, no solo al confirmar la cita.
 *
 *   node scripts/n8n_detectar_producto_temprano.mjs --dry-run
 *   node scripts/n8n_detectar_producto_temprano.mjs --apply
 *
 * ## Qué arregla
 *
 * Hasta ahora `producto` solo se escribía al CONFIRMAR (§39). Pero el lead se
 * reparte a su asesor mucho antes, al entrar en `seguimiento_humano`, y sin
 * producto no hay a quién repartirlo: todos caían en la bandeja del admin.
 *
 * ## Por qué esto es barato
 *
 * `producto_valores` (los valores canónicos del negocio) YA viaja a `Variables`
 * en cada mensaje entrante, en los dos workflows — se calcula por turno y hasta
 * hoy solo se usaba una vez, al final. Y `EXTRAER_DATOS_TEMPRANO` ya corre en
 * cada turno con la guarda de "solo rellena huecos". Juntar las dos cosas no
 * añade ni una llamada.
 *
 * ## Lo que SÍ resuelve y lo que NO
 *
 * Resuelve el caso de texto: «quiero el de vehículo» → «Seguro de Vehículo Todo
 * Riesgo», con el mismo `fold` sin tildes ni mayúsculas que ya usa
 * `canonicalizeProducto`. Medido en producción con ese valor exacto.
 *
 * NO resuelve «2» a secas: sin saber qué pregunta del árbol estaba activa, un
 * número no se puede mapear. Se acepta perder ese subconjunto, igual que
 * `extraerNombre` acepta perder «Juan» a secas. Cuando el lead confirme la cita,
 * la plantilla lo recupera.
 *
 * ## Tres reglas que este parche respeta
 *
 * 1. **Solo si hay UNA coincidencia.** Si el mensaje menciona dos productos, se
 *    deja vacío: adivinar cuál quiere el cliente es peor que no saberlo.
 * 2. **Solo rellena huecos.** Nunca pisa un `producto` ya escrito.
 * 3. **La confirmación no puede borrarlo.** `save data1` escribía `producto` con
 *    `?? ''` incondicionalmente: en cuanto capturamos temprano, una confirmación
 *    sin producto lo BORRARÍA. El extractor pasa a emitir
 *    `producto || el actual`, así la confirmación sigue mandando cuando trae
 *    valor y no destruye cuando no.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
if (!KEY) {
    console.error("Falta N8N_API_KEY en el entorno.");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
        throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`);
    }
    return response.json();
};

const assert = (condition, message) => {
    if (!condition) throw new Error(`ABORTA (no se toca nada): ${message}`);
};

// --- 1. `producto_valores` pasa a incluir el catálogo ------------------------
// Hasta ahora solo leía `qualifying_options`. Un negocio con catálogo pero SIN
// árbol de preguntas filtro no tenía ningún valor canónico, así que no había
// nada contra lo que emparejar. Con la unión, los cuatro escenarios de
// configuración quedan cubiertos por el mismo mecanismo.
const ANCLA_VALORES = `  coalesce((
    select json_agg(distinct trim(qo.capture_value))::text
      from bre.qualifying_options qo
     where qo.project_id = p.id
       and qo.capture_variable = 'producto_interes'
       and nullif(trim(qo.capture_value), '') is not null
  ), '[]') as producto_valores,`;

const COLUMNA_VALORES = `  -- Valores canonicos del negocio: los que captura el arbol de preguntas
  -- filtro Y los nombres de las fichas activas del catalogo. La union cubre
  -- los cuatro escenarios (catalogo+arbol, solo catalogo, solo arbol, ninguno):
  -- sin ella, un negocio con catalogo pero sin arbol no tenia contra que
  -- emparejar y su producto nunca se detectaba. Se sirve como TEXTO a
  -- proposito: una lista con comas dentro de una expresion de n8n ya nos
  -- mordio con queryReplacement.
  coalesce((
    select json_agg(distinct valor)::text from (
      select trim(qo.capture_value) as valor
        from bre.qualifying_options qo
       where qo.project_id = p.id
         and qo.capture_variable = 'producto_interes'
         and nullif(trim(qo.capture_value), '') is not null
      union
      select trim(ci.name) as valor
        from bre.catalog_items ci
       where ci.project_id = p.id
         and ci.is_active
         and nullif(trim(ci.name), '') is not null
    ) valores
  ), '[]') as producto_valores,`;

// --- 2. Deteccion en EXTRAER_DATOS_TEMPRANO ---------------------------------
// `fold` es identico al de canonicalizeProducto y al del dominio
// (src/domain/products/assignableProducts.ts). Si divergen, el bot guarda un
// valor que la cola no sabe filtrar y el lead queda asignado a nadie.
const DETECTOR_JS = `
// === Producto detectado temprano ============================================
// Empareja el mensaje del usuario contra los valores canonicos del negocio, que
// Resolve Business ya sirve en cada turno. Solo acepta UNA coincidencia: si el
// mensaje menciona dos productos, adivinar cual quiere es peor que no saberlo.
function foldProducto(value) {
  return String(value == null ? "" : value)
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function valoresCanonicos() {
  try {
    const raw = $("Variables").first().json.producto_valores;
    if (!raw) return [];
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(function (v) { return String(v == null ? "" : v).trim(); }).filter(Boolean);
  } catch (e) {
    return [];
  }
}

function extraerProducto(texto) {
  const valores = valoresCanonicos();
  if (!valores.length) return null;
  const objetivo = foldProducto(texto);
  if (!objetivo) return null;

  const encontrados = valores.filter(function (valor) {
    const f = foldProducto(valor);
    // Se exige al menos 4 caracteres utiles: un canonico como "A" casaria con
    // cualquier frase y llenaria el atributo de basura.
    return f && f.length >= 4 && objetivo.indexOf(f) !== -1;
  });

  // Mas de uno: el cliente nombro varios productos. Se deja vacio; la
  // confirmacion de la cita lo resolvera cuando de verdad elija.
  if (encontrados.length !== 1) return null;
  return encontrados[0];
}
`;

const parchearExtractorTemprano = (nodo) => {
    const code = nodo.parameters.jsCode || "";
    assert(!code.includes("extraerProducto"), "el extractor temprano ya detecta producto (script ya aplicado?)");
    assert(code.includes("function extraerCelular(texto) {"), "el extractor temprano no tiene la forma esperada");

    const anclaCandidatos = `const candidatos = {
  nombre_completo: extraerNombre(texto),
  correo: extraerCorreo(texto),
  celular: extraerCelular(texto),
};`;
    assert(code.includes(anclaCandidatos), "no se encontro el bloque de candidatos");

    const nuevosCandidatos = `const candidatos = {
  nombre_completo: extraerNombre(texto),
  correo: extraerCorreo(texto),
  celular: extraerCelular(texto),
  producto: extraerProducto(texto),
};`;

    nodo.parameters.jsCode = code
        .replace("const cuerpo = $('Webhook').first().json.body || {};", `${DETECTOR_JS}\nconst cuerpo = $('Webhook').first().json.body || {};`)
        .replace(anclaCandidatos, nuevosCandidatos);

    assert(nodo.parameters.jsCode.includes("producto: extraerProducto(texto)"), "la sustitucion de candidatos no cuajo");
};

// --- 3. La confirmacion ya no puede BORRAR el producto ----------------------
const parchearExtractorConfirmacion = (nodo, workflow) => {
    const code = nodo.parameters.jsCode || "";
    assert(!code.includes("productoActualDelContacto"), "la confirmacion ya conserva el producto (script ya aplicado?)");

    const helper = `
// El producto detectado temprano NO se puede perder: save data1 escribe este
// valor con ?? '' de forma incondicional, asi que una confirmacion sin producto
// borraria lo que ya sabiamos. Se usa el actual como respaldo.
function productoActualDelContacto() {
  try {
    const cuerpo = $('Webhook').first().json.body || {};
    const mensajes = cuerpo.conversation && cuerpo.conversation.messages;
    const actuales =
      (cuerpo.sender && cuerpo.sender.custom_attributes) ||
      (mensajes && mensajes[0] && mensajes[0].sender && mensajes[0].sender.custom_attributes) ||
      {};
    const valor = String(actuales.producto == null ? "" : actuales.producto).trim();
    return valor || null;
  } catch (e) {
    return null;
  }
}
`;

    // El nombre de la variable de producto difiere entre workflows.
    const variable = workflow === "reuniones" ? "producto_interes" : "productoInteres";
    const anclaLlamada = `  const ${variable} = canonicalizeProducto(`;
    assert(code.includes(anclaLlamada), `no se encontro la llamada a canonicalizeProducto (${variable})`);

    // Se envuelve el resultado: canonico || el que ya tenia el contacto.
    const anclaCierre = `      "Servicio"\n    ]),\n    text\n  );`;
    assert(code.includes(anclaCierre), "no se encontro el cierre del bloque de producto");

    nodo.parameters.jsCode = code
        .replace("function cleanAgency(value) {", `${helper}\nfunction cleanAgency(value) {`)
        .replace(anclaCierre, `      "Servicio"\n    ]),\n    text\n  ) || productoActualDelContacto();`);

    assert(nodo.parameters.jsCode.includes("|| productoActualDelContacto()"), "el respaldo del producto no cuajo");
};

const procesar = async (nombre, id, apply) => {
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_producto_temprano_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const changes = [];

    const resolve = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolve, "no existe Resolve Business");
    const query = resolve.parameters.query || "";
    assert(query.includes("producto_valores"), "Resolve Business no expone producto_valores todavia");
    if (query.includes("from bre.catalog_items ci")) {
        console.log("  - Resolve Business: ya incluye el catalogo, se deja igual");
    } else {
        assert(query.includes(ANCLA_VALORES), "no se encontro el bloque actual de producto_valores");
        resolve.parameters.query = query.replace(ANCLA_VALORES, COLUMNA_VALORES);
        changes.push("Resolve Business: producto_valores ahora une arbol + catalogo");
    }

    const temprano = workflow.nodes.find((node) => node.name === "EXTRAER_DATOS_TEMPRANO");
    assert(temprano, "no existe EXTRAER_DATOS_TEMPRANO");
    parchearExtractorTemprano(temprano);
    changes.push("EXTRAER_DATOS_TEMPRANO: detecta producto en cada turno");

    const confirmacion = workflow.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    assert(confirmacion, "no existe EXTRACT_CONFIRMATION_TEMPLATE");
    parchearExtractorConfirmacion(confirmacion, nombre);
    changes.push("EXTRACT_CONFIRMATION_TEMPLATE: la confirmacion ya no borra el producto detectado");

    // `save lead data early` tiene que poder escribir el atributo nuevo.
    const saveEarly = workflow.nodes.find((node) => node.name === "save lead data early");
    assert(saveEarly, "no existe save lead data early");
    // Ese nodo reenvia el objeto ENTERO que arma el Code (`JSON.stringify($json)`),
    // asi que no hay que tocarlo: al anadir `producto` a `candidatos`, viaja
    // solo. Se comprueba justamente eso, porque si alguien cambiara el nodo por
    // un cuerpo con campos fijos, el atributo nuevo se perderia sin ningun error.
    const earlyBody = String(saveEarly.parameters?.jsonBody || "");
    assert(
        earlyBody.replace(/\s+/g, "").includes("JSON.stringify($json)"),
        "save lead data early ya no reenvia el objeto entero; el producto no llegaria",
    );

    for (const change of changes) console.log(`  - ${change}`);

    if (!apply) {
        console.log("  (dry-run: no se envia nada)");
        return true;
    }

    await api("PUT", `/workflows/${id}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${id}`);
    const afterTemprano = after.nodes.find((n) => n.name === "EXTRAER_DATOS_TEMPRANO").parameters.jsCode || "";
    const afterConfirm = after.nodes.find((n) => n.name === "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode || "";
    const afterQuery = after.nodes.find((n) => n.name === "Resolve Business").parameters.query || "";

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterQuery.includes("bre.catalog_items ci"), "producto_valores incluye el catalogo"],
        [afterTemprano.includes("producto: extraerProducto(texto)"), "el extractor temprano detecta producto"],
        [afterTemprano.includes("encontrados.length !== 1"), "solo acepta una coincidencia"],
        [afterConfirm.includes("|| productoActualDelContacto()"), "la confirmacion conserva el producto"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: verificacion FALLO. Restaura desde ${path.relative(root, backupPath)}.`);
    return ok;
};

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    let ok = true;
    for (const [nombre, id] of Object.entries(WORKFLOWS)) {
        if (!(await procesar(nombre, id, apply))) ok = false;
    }
    if (!ok) process.exit(1);
    console.log(apply ? "\nAplicado y verificado en los dos workflows." : "\nDry-run completo: nada enviado.");
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
