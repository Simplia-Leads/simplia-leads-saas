/**
 * Persiste las capturas del árbol de preguntas filtro, y de paso canonicaliza el
 * producto en CITAS.
 *
 *   node scripts/n8n_persist_qualifying_captures.mjs --dry-run
 *   node scripts/n8n_persist_qualifying_captures.mjs --apply
 *
 * ## Qué arregla
 *
 * El árbol podía capturar cinco variables pero solo `producto_interes` llegaba a
 * algún sitio. `necesidad_principal`, `volumen_o_frecuencia` y `rango_inversion`
 * se configuraban, viajaban al prompt y se evaporaban: el negocio creía haber
 * guardado algo que no existía en ninguna parte.
 *
 * El compilador ya emite su línea en PLANTILLA_CONFIRMACION (una por variable
 * que el árbol usa de verdad, ver QUALIFYING_PERSISTED_CAPTURES). Aquí se cierra
 * el otro extremo, en LOS DOS workflows:
 *
 *   1. EXTRACT_CONFIRMATION_TEMPLATE lee las tres etiquetas nuevas.
 *   2. `save data1` escribe los tres atributos del contacto de Chatwoot.
 *   3. `create new appointment` guarda todo junto en `metadata.qualifying`.
 *
 * ## Y además, SOLO EN CITAS: el producto canónico (N8N_WORKFLOW.md 23)
 *
 * Reuniones normaliza `producto` contra los valores canónicos de
 * `bre.qualifying_options` desde el 23; citas nunca lo hizo y guarda lo que
 * salga. Hoy suele salir bien porque la instrucción del prompt es fuerte, pero
 * la lección del 23 es justo que la instrucción no sustituye a normalizar al
 * leer. Con tres variables más entrando por el mismo camino, la probabilidad de
 * que algo entre como prosa sube. Se portan los tres saltos:
 * `Resolve Business` -> `Variables` -> normalización en el extractor,
 * REUTILIZANDO el SQL y los helpers del script de reuniones para que no puedan
 * divergir.
 *
 * ## Tres trampas que este script respeta
 *
 * - **El extractor tiene DOS capas.** Una función interna arma un objeto y una
 *   externa lo lee y construye el retorno final. Insertar las capturas solo en
 *   la interna compila igual y revienta en producción con un ReferenceError.
 *   Por eso se parchean las dos y hay una comprobación de ámbito antes del PUT.
 * - **citas emite PLANO (`json.X`) y reuniones ANIDADO (`json.output.X`)**. No
 *   se comparte una sola transformación: confundirlas deja el atributo vacío sin
 *   ningún error (22).
 * - **`metadata` es jsonb**. Comprobado contra PostgREST real: si el valor llega
 *   como STRING se guarda entrecomillado (`metadata->'qualifying'` daría NULL,
 *   degradación silenciosa); como OBJETO se guarda bien. Por eso el objeto se
 *   construye en el nodo Code y la expresión del nodo Supabase solo lo
 *   referencia. Ninguna de las dos formas rompe el insert, así que esto no puede
 *   dejar a un negocio sin cita.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ANCLA_SQL, COLUMNA_SQL, HELPERS_JS } from "./n8n_fix_reuniones_producto_canonico.mjs";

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

/**
 * Extracción de las tres capturas nuevas + el objeto para `metadata`.
 *
 * Las etiquetas son EXACTAMENTE las de QUALIFYING_PERSISTED_CAPTURES en
 * _shared/qualifying-tree.ts. Si una de las dos cambia sin la otra, el modelo
 * escribe la línea, esto busca otra etiqueta y el dato se pierde sin error:
 * tests/features/qualifyingCapturesParity.test.mjs existe para eso.
 *
 * Se aceptan variantes sin tilde porque el modelo a veces las omite.
 */
const CAPTURAS_JS = [
    "",
    "  // === Capturas del arbol de preguntas filtro ==============================",
    "  const necesidadPrincipal = cleanGeneric(",
    '    extractByLabel(text, ["Necesidad principal", "Necesidad"])',
    "  );",
    "  const volumenOFrecuencia = cleanGeneric(",
    '    extractByLabel(text, ["Volumen o frecuencia", "Volumen", "Frecuencia"])',
    "  );",
    "  const rangoInversion = cleanGeneric(",
    '    extractByLabel(text, ["Presupuesto estimado", "Presupuesto", "Rango de inversion", "Rango de inversion"])',
    "  );",
    "",
    "  // El objeto se arma AQUI, no en la expresion del nodo Supabase: 'metadata'",
    "  // es jsonb y un valor string se guardaria entrecomillado, con lo que",
    "  // metadata->'qualifying' devolveria NULL sin avisar de nada.",
    "  const qualifying_metadata = (function () {",
    "    const capturas = {};",
    "    if (necesidadPrincipal) capturas.necesidad_principal = necesidadPrincipal;",
    "    if (volumenOFrecuencia) capturas.volumen_o_frecuencia = volumenOFrecuencia;",
    "    if (rangoInversion) capturas.rango_inversion = rangoInversion;",
    "    return Object.keys(capturas).length ? { qualifying: capturas } : {};",
    "  })();",
    "",
].join("\n");

/** Los mismos campos, en null, para el retorno de "no hay confirmacion". */
const RETORNO_VACIO_JS = [
    "    necesidad_principal: null,",
    "    volumen_o_frecuencia: null,",
    "    rango_inversion: null,",
    "    qualifying_metadata: {},",
].join("\n");

/**
 * Anclas por workflow. NO se comparten: el extractor tiene DOS capas (una
 * funcion interna que devuelve un objeto y una externa que lo lee), y cada
 * workflow las escribe con indentacion y nombres distintos.
 */
const ANCLAS = {
    citas: {
        // Dentro de extractAppointmentConfirmationData.
        extraccion: "  const productoInteres = canonicalizeProducto(",
        retornoInterno: "    product: productoInteres,",
        sangriaInterna: "    ",
        // Capa externa: lee del objeto que devolvio la interna.
        lecturaExterna: "const product = confirmationData.product;",
        retornoExterno: "      product,",
        sangriaExterna: "      ",
    },
    reuniones: {
        extraccion: "  const producto_interes = canonicalizeProducto(",
        // Ultima propiedad del objeto interno: no lleva coma final.
        retornoInterno: "    producto_interes\n  };",
        sangriaInterna: "    ",
        lecturaExterna: "const producto_interes = confirmationData.producto_interes;",
        retornoExterno: "  product: producto_interes,",
        sangriaExterna: "  ",
    },
};

/** Nombres que viajan entre las dos capas. Uno por captura + el objeto jsonb. */
const CAMPOS = ["necesidad_principal", "volumen_o_frecuencia", "rango_inversion", "qualifying_metadata"];

const conSangria = (sangria, lineas) => lineas.map((linea) => `${sangria}${linea}`).join("\n");

const parchearExtractor = (nodo, workflow) => {
    const anclas = ANCLAS[workflow];
    const code = nodo.parameters.jsCode || "";
    assert(!code.includes("qualifying_metadata"), "el extractor ya persiste las capturas (script ya aplicado?)");
    assert(code.includes("function cleanGeneric("), "no existe cleanGeneric: el extractor no tiene la forma esperada");
    assert(code.includes("function extractByLabel("), "no existe extractByLabel");
    for (const [nombre, ancla] of Object.entries(anclas)) {
        if (nombre.startsWith("sangria")) continue;
        assert(code.includes(ancla), `no se encontro el ancla "${nombre}": ${JSON.stringify(ancla.slice(0, 60))}`);
    }

    let siguiente = code;

    // 1) Capa INTERNA: extraer las tres etiquetas y armar el objeto jsonb.
    siguiente = siguiente.replace(anclas.extraccion, `${CAPTURAS_JS}${anclas.extraccion}`);

    // 2) Capa INTERNA: devolverlas, o la externa no puede verlas.
    const camposInternos = conSangria(anclas.sangriaInterna, [
        "necesidad_principal: necesidadPrincipal,",
        "volumen_o_frecuencia: volumenOFrecuencia,",
        "rango_inversion: rangoInversion,",
        "qualifying_metadata,",
    ]);
    siguiente = workflow === "reuniones"
        // La ultima propiedad no lleva coma: hay que anadirsela al insertar.
        ? siguiente.replace(anclas.retornoInterno, `    producto_interes,\n${camposInternos}\n  };`)
        : siguiente.replace(anclas.retornoInterno, `${anclas.retornoInterno}\n${camposInternos}`);

    // 3) Capa EXTERNA: leerlas del objeto que devolvio la interna.
    const lecturas = CAMPOS.map((campo) => `const ${campo} = confirmationData.${campo};`).join("\n");
    siguiente = siguiente.replace(anclas.lecturaExterna, `${anclas.lecturaExterna}\n${lecturas}`);

    // 4) Capa EXTERNA: exponerlas en el objeto final que leen save data1 y el insert.
    const camposExternos = conSangria(anclas.sangriaExterna, CAMPOS.map((campo) => `${campo},`));
    siguiente = siguiente.replace(anclas.retornoExterno, `${anclas.retornoExterno}\n${camposExternos}`);

    // 5) Retorno vacio: sin esto, un turno sin confirmacion devolveria undefined
    //    y el nodo Supabase mandaria metadata: null, que es NOT NULL.
    const anclaVacio = "    product: null,";
    assert(siguiente.includes(anclaVacio), "no se encontro `product: null` en el retorno vacio");
    siguiente = siguiente.replace(anclaVacio, `${anclaVacio}\n${RETORNO_VACIO_JS}`);

    // --- Red de seguridad: ambito ------------------------------------------
    // Cada campo del retorno externo tiene que estar declarado en esa misma capa.
    // Si no, el codigo compila y revienta en produccion con un ReferenceError.
    for (const campo of CAMPOS) {
        assert(
            siguiente.includes(`const ${campo} = confirmationData.${campo};`),
            `${campo} se expone en el retorno externo pero no se declara en esa capa`,
        );
    }
    try {
        // eslint-disable-next-line no-new-func
        new Function(siguiente);
    } catch (error) {
        assert(false, `el codigo resultante no compila: ${error.message}`);
    }

    nodo.parameters.jsCode = siguiente;
};

const parchearSaveData = (nodo, { anidado }) => {
    const jsonBody = nodo.parameters.jsonBody || "";
    assert(!jsonBody.includes('"necesidad_principal"'), "save data1 ya escribe las capturas nuevas");
    assert(jsonBody.includes('"producto"'), "no se encontro el atributo producto en save data1");

    const ref = anidado
        ? "$('EXTRACT_CONFIRMATION_TEMPLATE').item.json.output"
        : "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json";

    // Se ancla en la linea de producto, que existe en los dos workflows.
    const lineaProducto = jsonBody.split("\n").find((linea) => linea.includes('"producto"'));
    assert(lineaProducto, "no se pudo aislar la linea de producto");
    const terminaEnComa = lineaProducto.trimEnd().endsWith(",");
    const sinComa = lineaProducto.replace(/,\s*$/, "");
    const nuevas = [
        `    "necesidad_principal": {{ JSON.stringify(${ref}.necesidad_principal ?? '') }}`,
        `    "volumen_o_frecuencia": {{ JSON.stringify(${ref}.volumen_o_frecuencia ?? '') }}`,
        `    "rango_inversion": {{ JSON.stringify(${ref}.rango_inversion ?? '') }}`,
    ].join(",\n");
    nodo.parameters.jsonBody = jsonBody.replace(
        lineaProducto,
        `${sinComa},\n${nuevas}${terminaEnComa ? "," : ""}`,
    );
};

const parchearInsert = (nodo, { anidado }) => {
    const fields = nodo.parameters.fieldsUi?.fieldValues || [];
    assert(!fields.some((field) => field.fieldId === "metadata"), "el insert ya guarda metadata");
    const ref = anidado
        ? "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json.output"
        : "$('EXTRACT_CONFIRMATION_TEMPLATE').first().json";
    fields.push({
        fieldId: "metadata",
        fieldValue: `={{ ${ref}.qualifying_metadata }}`,
    });
};

/** Los tres saltos del 23, portados a citas. */
const canonicalizarProductoEnCitas = (workflow, changes) => {
    const resolve = workflow.nodes.find((node) => node.name === "Resolve Business");
    assert(resolve, "no existe Resolve Business");
    const query = resolve.parameters.query || "";
    assert(!query.includes("producto_valores"), "Resolve Business de citas ya expone producto_valores");
    assert(query.includes(ANCLA_SQL), "no se encontro el ancla SQL has_catalog");
    resolve.parameters.query = query.replace(ANCLA_SQL, COLUMNA_SQL);
    changes.push("Resolve Business: + producto_valores (mismo SQL que reuniones)");

    const variables = workflow.nodes.find((node) => node.name === "Variables");
    assert(variables, "no existe Variables");
    const assignments = variables.parameters?.assignments?.assignments || [];
    assert(!assignments.some((a) => a.name === "producto_valores"), "Variables ya propaga producto_valores");
    assignments.push({
        id: "producto-valores-citas",
        name: "producto_valores",
        // El extractor lee de Variables, no de Resolve Business.
        value: "={{ $('Resolve Business').first().json.producto_valores }}",
        type: "string",
    });
    changes.push("Variables: + producto_valores");

    const extractor = workflow.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    const code = extractor.parameters.jsCode || "";
    assert(!code.includes("canonicalizeProducto"), "el extractor de citas ya normaliza");
    const anclaLlamada = "  const productoInteres = cleanGeneric(\n    extractByLabel(text, [";
    assert(code.includes(anclaLlamada), "no se encontro el bloque de extraccion de producto de citas");
    const anclaCierre = '      "Servicio"\n    ])\n  );';
    assert(code.includes(anclaCierre), "no se encontro el cierre del bloque de producto");
    // Los helpers van antes de cleanAgency (una funcion del propio nodo), no al
    // principio: asi quedan en el mismo ambito que cleanGeneric, del que dependen.
    assert(code.includes("function cleanAgency(value) {"), "no se encontro cleanAgency como punto de insercion");

    extractor.parameters.jsCode = code
        .replace("function cleanAgency(value) {", `${HELPERS_JS}\nfunction cleanAgency(value) {`)
        .replace(anclaLlamada, "  const productoInteres = canonicalizeProducto(\n    extractByLabel(text, [")
        .replace(anclaCierre, '      "Servicio"\n    ]),\n    text\n  );');
    assert(extractor.parameters.jsCode.includes("canonicalizeProducto(\n    extractByLabel"),
        "la sustitucion del canonicalizador no cuajo");
    changes.push("EXTRACT_CONFIRMATION_TEMPLATE: normaliza producto contra los valores canonicos (23 portado)");
};

const procesar = async (nombre, id, apply) => {
    const anidado = nombre === "reuniones";
    const workflow = await api("GET", `/workflows/${id}`);
    console.log(`\n=== ${nombre}: ${workflow.nodes.length} nodos, active=${workflow.active} ===`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `${nombre}_pre_capturas_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const changes = [];

    const extractor = workflow.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    assert(extractor, "no existe EXTRACT_CONFIRMATION_TEMPLATE");
    const saveData = workflow.nodes.find((node) => node.name === "save data1");
    assert(saveData, "no existe save data1");
    const insert = workflow.nodes.find((node) => node.name === "create new appointment");
    assert(insert, "no existe create new appointment");

    // El canonicalizador va PRIMERO en citas: cambia el mismo bloque de
    // extraccion sobre el que despues se ancla la insercion de capturas.
    if (nombre === "citas") canonicalizarProductoEnCitas(workflow, changes);

    parchearExtractor(extractor, nombre);
    changes.push("EXTRACT_CONFIRMATION_TEMPLATE: lee las 3 capturas nuevas y arma qualifying_metadata (las dos capas)");
    parchearSaveData(saveData, { anidado });
    changes.push(`save data1: + 3 atributos de contacto (forma ${anidado ? "ANIDADA" : "PLANA"})`);
    parchearInsert(insert, { anidado });
    changes.push("create new appointment: + metadata (objeto, no string)");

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
    const afterExtractor = after.nodes.find((n) => n.name === "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode || "";
    const afterSave = after.nodes.find((n) => n.name === "save data1").parameters.jsonBody || "";
    const afterInsert = after.nodes.find((n) => n.name === "create new appointment").parameters.fieldsUi?.fieldValues || [];
    const refEsperada = anidado ? "output.necesidad_principal" : "json.necesidad_principal";
    const refProhibida = anidado ? "first().json.necesidad_principal" : "output.necesidad_principal";

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === TECHNICAL_SUPPORT_ID, "errorWorkflow preservado"],
        [afterExtractor.includes("qualifying_metadata"), "el extractor arma qualifying_metadata"],
        [afterExtractor.includes('"Necesidad principal"'), "lee la etiqueta Necesidad principal"],
        [afterExtractor.includes('"Presupuesto estimado"'), "lee la etiqueta Presupuesto estimado"],
        [CAMPOS.every((c) => afterExtractor.includes(`const ${c} = confirmationData.${c};`)),
            "las 4 se declaran en la capa externa"],
        [afterSave.includes('"necesidad_principal"'), "save data1 escribe necesidad_principal"],
        [afterSave.includes(refEsperada), `save data1 usa la forma ${anidado ? "ANIDADA" : "PLANA"}`],
        [!afterSave.includes(refProhibida), "no usa la forma del otro workflow"],
        [afterInsert.some((f) => f.fieldId === "metadata"), "el insert guarda metadata"],
        [!afterInsert.some((f) => f.fieldId === "metadata" && /JSON\.stringify/.test(f.fieldValue)),
            "metadata va como objeto, no como string"],
    ];
    if (nombre === "citas") {
        const afterResolve = after.nodes.find((n) => n.name === "Resolve Business").parameters.query || "";
        const afterVars = after.nodes.find((n) => n.name === "Variables").parameters?.assignments?.assignments || [];
        checks.push(
            [afterResolve.includes("producto_valores"), "Resolve Business expone producto_valores"],
            [afterVars.some((a) => a.name === "producto_valores"), "Variables propaga producto_valores"],
            [afterExtractor.includes("canonicalizeProducto"), "el extractor normaliza el producto"],
        );
    }

    let ok = true;
    for (const [passed, description] of checks) {
        console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
        if (!passed) ok = false;
    }
    if (!ok) console.error(`\n  ${nombre}: la verificacion posterior FALLO. Restaura desde ${path.relative(root, backupPath)}.`);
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
