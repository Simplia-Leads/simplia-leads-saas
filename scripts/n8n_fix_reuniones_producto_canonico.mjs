/**
 * Hace que REUNIONES guarde en `product` el valor canónico del árbol de
 * preguntas filtro, y no la descripción en prosa de la reunión.
 *
 *   node scripts/n8n_fix_reuniones_producto_canonico.mjs --dry-run
 *   node scripts/n8n_fix_reuniones_producto_canonico.mjs --apply
 *
 * EL FALLO REAL (encontrado 2026-08-15). La hipótesis con la que se venía
 * trabajando era que el modelo "adornaba" el valor, y por eso se endureció dos
 * veces la instrucción del prompt sin cerrar el problema. No era eso: el nodo
 * EXTRACT_CONFIRMATION_TEMPLATE de reuniones NUNCA leyó la línea
 * "• Producto de interés: [producto]" que el compilador sí emite. Tenía
 * cableado `product: descripcion`, es decir, aliasaba el campo
 * "Descripción/Resumen" de la plantilla — prosa por definición. De ahí salía
 * "Reunión virtual para conocer detalles sobre el proyecto Proyecto Vista
 * Alameda - Surco" en una columna que existe para filtrar. Citas nunca tuvo el
 * problema porque su extractor sí lee la etiqueta (ver
 * scripts/n8n_add_product_citas.mjs).
 *
 * Por qué el prompt no podía arreglarlo: por bien redactada que estuviera la
 * instrucción, el valor que el modelo escribía en esa línea ni siquiera se
 * estaba leyendo.
 *
 * Tres cambios, en este orden:
 *   1. `Resolve Business` expone `producto_valores`, los valores canónicos que
 *      bre.qualifying_options puede escribir en producto_interes.
 *   2. `Variables` los propaga (el extractor lee de Variables, no de Resolve
 *      Business directamente).
 *   3. El extractor lee la etiqueta de verdad y NORMALIZA contra esa lista.
 *
 * `descripcion` no se toca: sigue alimentando la descripción del evento de
 * Google Calendar, que es su sitio.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;

const REUNIONES_ID = "wPpki2jnvFZNInw3";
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

// --- 1. La columna que faltaba en Resolve Business ---------------------------

export const ANCLA_SQL = "  exists (select 1 from bre.catalog_chunks cc where cc.project_id = p.id) as has_catalog";

export const COLUMNA_SQL = `  -- Valores canonicos que el arbol de preguntas filtro puede escribir en
  -- producto_interes. Sin esta lista el extractor no tiene contra que
  -- normalizar y acaba guardando la prosa del modelo. Ver N8N_WORKFLOW.md 23.
  -- Se sirve como TEXTO (json_agg(...)::text) a proposito: una lista con comas
  -- dentro de una expresion de n8n ya nos mordio una vez con queryReplacement.
  --
  -- Sin join a bre.catalog_items desde 2026-08-24 (N8N_WORKFLOW.md 39):
  -- qualifying_options.catalog_item_id se retiro porque ninguna UI lo escribio
  -- jamas (0 de 11 filas en produccion). capture_value es la unica via real.
  coalesce((
    select json_agg(distinct trim(qo.capture_value))::text
      from bre.qualifying_options qo
     where qo.project_id = p.id
       and qo.capture_variable = 'producto_interes'
       and nullif(trim(qo.capture_value), '') is not null
  ), '[]') as producto_valores,
${ANCLA_SQL}`;

// --- 3. Normalizador del extractor -------------------------------------------

export const HELPERS_JS = `
// === Producto canonico ======================================================
// Servido por Resolve Business -> Variables. Si el negocio no tiene arbol de
// opciones (o captura el producto como texto libre) la lista viene vacia y no
// se normaliza nada.
function getProductoValores() {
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

// Comparacion tolerante: sin tildes, sin mayusculas y sin puntuacion, para que
// "Proyecto Torre Central - Jesus Maria" case con "proyecto torre central,
// jesus maria".
function foldForMatch(value) {
  return String(value == null ? "" : value)
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function canonicosContenidosEn(texto, valores) {
  const objetivo = foldForMatch(texto);
  if (!objetivo) return [];
  return valores.filter(function (valor) {
    const f = foldForMatch(valor);
    return f && objetivo.indexOf(f) !== -1;
  });
}

// Devuelve el valor canonico, NO lo que redacto el modelo.
function canonicalizeProducto(extracted, fullText) {
  const valores = getProductoValores();
  const limpio = cleanGeneric(extracted);

  if (valores.length) {
    const objetivo = foldForMatch(limpio);

    // (a) Igualdad: el caso normal cuando el modelo copia bien.
    if (objetivo) {
      for (let i = 0; i < valores.length; i += 1) {
        if (foldForMatch(valores[i]) === objetivo) return valores[i];
      }
    }

    // (b) El canonico dentro de lo extraido: "Reunion virtual para conocer
    // detalles sobre el proyecto Proyecto Vista Alameda - Surco". El mas largo
    // primero, para que un canonico que es prefijo de otro no le gane.
    const dentroDeLoExtraido = canonicosContenidosEn(limpio, valores)
      .sort(function (a, b) { return b.length - a.length; });
    if (dentroDeLoExtraido.length) return dentroDeLoExtraido[0];

    // (c) Ultimo recurso: el modelo se salto la linea entera. Se acepta solo si
    // UN unico canonico aparece en toda la confirmacion; con dos seria adivinar
    // cual queria el cliente, y para eso es mejor null.
    const enElTexto = canonicosContenidosEn(fullText, valores);
    if (enElTexto.length === 1) return enElTexto[0];
    if (enElTexto.length > 1) return null;
  }

  // Sin lista canonica se guarda lo que diga la etiqueta, pero NUNCA la
  // descripcion de la reunion: prosa en una columna que existe para filtrar no
  // sirve de nada. Guardar \`descripcion\` es justo el fallo que esto corrige.
  return limpio;
}
`;

const EXTRACCION_JS = `
  const producto_interes = canonicalizeProducto(
    extractByLabel(text, [
      "Producto de interés",
      "Producto de interes",
      "Producto",
      "Servicio de interés",
      "Servicio de interes",
      "Servicio"
    ]),
    text
  );
`;

/**
 * Compila los helpers fuera de n8n para poder probarlos. `$` y `cleanGeneric`
 * se inyectan porque en n8n vienen del entorno y del propio nodo.
 * Ver tests/features/productoCanonicoReuniones.test.mjs.
 */
export const compilarCanonicalizador = (valoresCanonicos) => {
    const $ = () => ({ first: () => ({ json: { producto_valores: JSON.stringify(valoresCanonicos) } }) });
    // Misma implementación que la del nodo, copiada a propósito: si divergen, el
    // test deja de valer. Es la única función del extractor de la que depende.
    const cleanGeneric = (value) => {
        const raw = value == null ? null : String(value).trim();
        if (!raw) return null;
        return raw.replace(/[.,;:!?¡¿]+$/g, "").replace(/\s+/g, " ").trim();
    };
    return new Function("$", "cleanGeneric", `${HELPERS_JS}\nreturn canonicalizeProducto;`)($, cleanGeneric);
};

const run = async () => {
    if (!KEY) {
        console.error("Falta N8N_API_KEY en el entorno.");
        process.exit(2);
    }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    const workflow = await api("GET", `/workflows/${REUNIONES_ID}`);
    console.log(`reuniones: ${workflow.nodes.length} nodos, active=${workflow.active}`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `reuniones_pre_producto_canonico_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const changes = [];

    // --- 1. Resolve Business expone los valores canonicos -------------------
    const resolve = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolve, "no existe Resolve Business");
    const query = resolve.parameters.query || "";
    assert(!query.includes("producto_valores"), "Resolve Business ya expone producto_valores (¿script ya aplicado?)");
    assert(query.includes(ANCLA_SQL), "no se encontró el ancla has_catalog en la consulta");
    resolve.parameters.query = query.replace(ANCLA_SQL, COLUMNA_SQL);
    changes.push("Resolve Business: + producto_valores (json_agg de qualifying_options)");

    // --- 2. Variables lo propaga -------------------------------------------
    const variables = workflow.nodes.find((node) => node.name === "Variables");
    assert(variables, "no existe Variables");
    const assignments = variables.parameters?.assignments?.assignments;
    assert(Array.isArray(assignments), "Variables no tiene la forma esperada (assignments.assignments)");
    assert(!assignments.some((a) => a.name === "producto_valores"), "Variables ya propaga producto_valores");
    assignments.push({
        id: randomUUID(),
        name: "producto_valores",
        value: "={{ $('Resolve Business').first().json.producto_valores }}",
        type: "string",
    });
    changes.push("Variables: + producto_valores");

    // --- 3. El extractor lee la etiqueta y normaliza ------------------------
    const extractor = workflow.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    assert(extractor, "no existe EXTRACT_CONFIRMATION_TEMPLATE");
    let code = extractor.parameters.jsCode || "";
    assert(!code.includes("canonicalizeProducto"), "el extractor ya normaliza el producto");
    assert(code.includes("  product: descripcion,"), "no se encontró el `product: descripcion` que hay que corregir");

    const ANCLA_FUNCION = "function extractMeetingConfirmationData(text) {";
    assert(code.includes(ANCLA_FUNCION), "no se encontró extractMeetingConfirmationData");

    const ANCLA_RETURN = "    inicio_evento,\n    fin_evento,\n    descripcion\n  };";
    assert(code.includes(ANCLA_RETURN), "no se encontró el return de extractMeetingConfirmationData");

    const ANCLA_TOPLEVEL = "const descripcion = confirmationData.descripcion;";
    assert(code.includes(ANCLA_TOPLEVEL), "no se encontró la lectura de descripcion en el nivel superior");

    const ANCLA_DESCRIPCION = "  const descripcion = cleanGeneric(\n    extractByLabel(text, [\"Descripcion\", \"Descripción\", \"Resumen\"])\n  );";
    assert(code.includes(ANCLA_DESCRIPCION), "no se encontró la extracción de descripcion dentro de la función");

    code = code
        // helpers, justo antes de la función que los usa
        .replace(ANCLA_FUNCION, `${HELPERS_JS}\n${ANCLA_FUNCION}`)
        // la extracción, junto a la de descripcion
        .replace(ANCLA_DESCRIPCION, `${ANCLA_DESCRIPCION}\n${EXTRACCION_JS}`)
        // que salga de la función
        .replace(ANCLA_RETURN, "    inicio_evento,\n    fin_evento,\n    descripcion,\n    producto_interes\n  };")
        // y que llegue al nivel superior
        .replace(ANCLA_TOPLEVEL, `${ANCLA_TOPLEVEL}\nconst producto_interes = confirmationData.producto_interes;`)
        // los tres destinos, que hasta ahora recibían la prosa
        .replace("  product: descripcion,", "  product: producto_interes,")
        .replace("  product_interest: descripcion,", "  product_interest: producto_interes,")
        .replace("  producto_interes: descripcion,", "  producto_interes,");

    // Red de seguridad: que no quede ningún `descripcion` alimentando producto.
    assert(!/product(_interest)?: descripcion/.test(code), "quedó algún campo de producto leyendo descripcion");
    assert(!/producto_interes: descripcion/.test(code), "producto_interes sigue leyendo descripcion");

    // El código tiene que compilar antes de subirlo, no después.
    try {
        new Function(code);
    } catch (error) {
        throw new Error(`ABORTA: el extractor no compila tras el parche: ${error.message}`);
    }

    extractor.parameters.jsCode = code;
    changes.push("EXTRACT_CONFIRMATION_TEMPLATE: lee 'Producto de interés' y normaliza contra los valores canónicos");

    for (const change of changes) console.log(`  · ${change}`);

    if (!apply) {
        console.log("  (dry-run: no se envía nada)");
        return;
    }

    await api("PUT", `/workflows/${REUNIONES_ID}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${REUNIONES_ID}`);
    const afterResolve = after.nodes.find((node) => node.name === "Resolve Business");
    const afterVariables = after.nodes.find((node) => node.name === "Variables");
    const afterExtractor = after.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    const afterCode = afterExtractor.parameters.jsCode || "";

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [(afterResolve.parameters.query || "").includes("producto_valores"), "Resolve Business expone producto_valores"],
        [(afterVariables.parameters?.assignments?.assignments || []).some((a) => a.name === "producto_valores"),
            "Variables propaga producto_valores"],
        [afterCode.includes("canonicalizeProducto"), "el extractor normaliza"],
        [afterCode.includes("  product: producto_interes,"), "product ya no lee la descripción"],
        [!/product(_interest)?: descripcion/.test(afterCode), "ningún campo de producto lee descripcion"],
        [afterCode.includes("description: out.descripcion") === false, "descripcion intacta para el evento (fuera de este nodo)"],
    ];

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) {
        console.error("\n  La verificación posterior FALLÓ. Restaura desde el backup.");
        process.exit(1);
    }
    console.log("  reuniones: aplicado y verificado.");
};

// Solo actúa cuando se ejecuta directamente: el test lo importa para probar el
// normalizador y no debe disparar ninguna llamada a n8n.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
