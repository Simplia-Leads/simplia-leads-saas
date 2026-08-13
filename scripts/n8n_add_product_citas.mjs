/**
 * Hace que el flujo de CITAS capture el producto de interés, como ya hacía el de
 * reuniones.
 *
 *   node scripts/n8n_add_product_citas.mjs --dry-run
 *   node scripts/n8n_add_product_citas.mjs --apply
 *
 * Contexto: hasta ahora se agendaba una cita sin saber para qué. `reuniones`
 * capturaba `producto` y `citas` no, así que el atributo `producto` del contacto
 * de Chatwoot quedaba siempre vacío en los negocios de citas y la columna
 * `scheduled_appointments.product` también.
 *
 * Con el árbol de preguntas filtro esa captura ya existe: el compilador añade la
 * línea "Producto de interés: [producto]" a PLANTILLA_CONFIRMACION cuando el
 * árbol llena `producto_interes`. Aquí se cierra el otro extremo:
 *   1. el parser lee esa línea (hoy devuelve `product: null` cableado),
 *   2. `save data1` escribe el atributo `producto` en Chatwoot,
 *   3. el insert guarda `product` en scheduled_appointments.
 *
 * Solo toca CITAS: en reuniones los tres puntos ya existen, y su
 * EXTRACT_CONFIRMATION_TEMPLATE emite anidado bajo `.output` mientras que el de
 * citas emite plano — por eso NO se comparte una sola transformación.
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

const CITAS_ID = "AxLLw9gXslVlv4Mn";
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

/** Extractor con las mismas variantes de etiqueta que usa el resto del parser. */
const PRODUCT_EXTRACTOR = `
  const productoInteres = cleanGeneric(
    extractByLabel(text, [
      "Producto de interés",
      "Producto de interes",
      "Producto",
      "Servicio de interés",
      "Servicio de interes",
      "Servicio"
    ])
  );
`;

const run = async () => {
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });

    const workflow = await api("GET", `/workflows/${CITAS_ID}`);
    console.log(`citas: ${workflow.nodes.length} nodos, active=${workflow.active}`);

    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
    const backupPath = path.join(backupDir, `citas_pre_producto_${stamp}Z.json`);
    writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
    console.log(`backup: ${path.relative(root, backupPath)}`);

    const changes = [];

    // --- 1. El parser lee la línea de producto ------------------------------
    const extractor = workflow.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    assert(extractor, "no existe EXTRACT_CONFIRMATION_TEMPLATE");
    const code = extractor.parameters.jsCode || "";
    assert(!code.includes("productoInteres"), "el parser ya extrae producto (¿script ya aplicado?)");
    assert(code.includes("    product: null,"), "no se encontró el `product: null` cableado en el objeto de retorno");
    assert(code.includes("const NombreCompleto = extractNameFromAppointmentConfirmation(text);"),
        "no se encontró el ancla donde insertar el extractor");

    extractor.parameters.jsCode = code
        .replace(
            "const NombreCompleto = extractNameFromAppointmentConfirmation(text);",
            `const NombreCompleto = extractNameFromAppointmentConfirmation(text);\n${PRODUCT_EXTRACTOR}`,
        )
        .replace("    product: null,", "    product: productoInteres,");
    changes.push("EXTRACT_CONFIRMATION_TEMPLATE: lee 'Producto de interés' en vez de devolver null");

    // --- 2. Chatwoot recibe el atributo ------------------------------------
    const saveData = workflow.nodes.find((node) => node.name === "save data1");
    assert(saveData, "no existe save data1");
    const jsonBody = saveData.parameters.jsonBody || "";
    assert(!jsonBody.includes('"producto"'), "save data1 ya escribe producto");
    const ANCHOR = '"zona_horaria": "{{ $(\'EXTRACT_CONFIRMATION_TEMPLATE\').first().json.appointment_timezone }}"';
    assert(jsonBody.includes(ANCHOR), "no se encontró el último atributo de save data1");
    // Plano (`.json.product`), NO `.json.output.product`: en citas el extractor
    // emite plano y en reuniones anidado.
    saveData.parameters.jsonBody = jsonBody.replace(
        ANCHOR,
        `${ANCHOR},\n    "producto": "{{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.product }}"`,
    );
    changes.push("save data1: + atributo producto (plano, como emite citas)");

    // --- 3. scheduled_appointments guarda el producto ----------------------
    const insert = workflow.nodes.find((node) => node.name === "create new appointment");
    assert(insert, "no existe create new appointment");
    const fields = insert.parameters.fieldsUi?.fieldValues || [];
    assert(!fields.some((field) => field.fieldId === "product"), "el insert ya guarda product");
    fields.push({
        fieldId: "product",
        fieldValue: "={{ $('EXTRACT_CONFIRMATION_TEMPLATE').first().json.product }}",
    });
    changes.push("create new appointment: + columna product");

    for (const change of changes) console.log(`  · ${change}`);

    if (!apply) {
        console.log("  (dry-run: no se envía nada)");
        return;
    }

    await api("PUT", `/workflows/${CITAS_ID}`, {
        name: workflow.name,
        nodes: workflow.nodes,
        connections: workflow.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${CITAS_ID}`);
    const afterExtractor = after.nodes.find((node) => node.name === "EXTRACT_CONFIRMATION_TEMPLATE");
    const afterSave = after.nodes.find((node) => node.name === "save data1");
    const afterInsert = after.nodes.find((node) => node.name === "create new appointment");

    const checks = [
        [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [(afterExtractor.parameters.jsCode || "").includes("product: productoInteres"), "el parser extrae producto"],
        [(afterSave.parameters.jsonBody || "").includes('"producto"'), "save data1 escribe producto"],
        [!(afterSave.parameters.jsonBody || "").includes("output.product"), "usa la forma PLANA, no la de reuniones"],
        [(afterInsert.parameters.fieldsUi?.fieldValues || []).some((field) => field.fieldId === "product"),
            "el insert guarda product"],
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
    console.log("  citas: aplicado y verificado.");
};

run().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
