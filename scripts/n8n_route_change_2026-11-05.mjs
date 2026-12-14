// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-11-05). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// Cambiar de idea sobre una respuesta ya dada (citas y reuniones). La decisión es del motor
// (planRouteChange, _shared/qualification-turn-policy.ts); aquí solo:
//
//   QUALIFICATION_DIRECT_REPLY     dice «Perfecto, cambiamos a …» cuando el motor cambió la ruta.
//   EXTRACT_CONFIRMATION_TEMPLATE  el producto de la reserva es el que el cliente eligió en las preguntas.
//                                  Hasta hoy salía de lo que redactó el modelo, que lee todo el historial y
//                                  podía repetir el producto anterior. Sin preguntas filtro no cambia nada.
//
// Uso: node scripts/n8n_route_change_2026-11-05.mjs --write-local
//      node scripts/n8n_guarded_deploy.mjs --patch=scripts/n8n_route_change_2026-11-05.mjs --apply
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

export const MARKER = "ROUTE_CHANGE_2026_11_05";
const REPLY_NODE = "QUALIFICATION_DIRECT_REPLY";
const EXTRACT_NODE = "EXTRACT_CONFIRMATION_TEMPLATE";

const OLD_TRANSITION = "const handoffText = 'Gracias por contarnos.";
const NEW_TRANSITION = `// ${MARKER}: el cliente cambió una respuesta ya dada.
const routeChangedLine = r.routeChangedTo ? 'Perfecto, cambiamos a ' + polishOption(r.routeChangedTo) + '.' : '';
` + OLD_TRANSITION;
const OLD_FIELD = "greet, lopdLine, r.notice || '', transitionLine,";
const NEW_FIELD = "greet, lopdLine, r.notice || '', routeChangedLine, transitionLine,";
const OLD_ASK = "output = [r.firstContact === true && !greet ? firstOpening : '', greet, lopdLine, prefix, qText, options.join('\\n')]";
const NEW_ASK = "output = [r.firstContact === true && !greet ? firstOpening : '', greet, lopdLine, routeChangedLine, prefix, qText, options.join('\\n')]";

const OLD_CONTACT = "function productoActualDelContacto() {";
const NEW_CONTACT = `// ${MARKER}: lo que el cliente eligió en las preguntas manda sobre lo que redactó el modelo.
function productoDelMotor() {
  try {
    return canonicalizeProducto(String($("QUALIFICATION_RUNTIME_ADVANCE").first().json.product || ""), "") || "";
  } catch (error) {
    return "";
  }
}

` + OLD_CONTACT;
const PRODUCT_LINES = {
  reuniones: ["const producto_interes = canonicalizeProducto(", "const producto_interes = productoDelMotor() || canonicalizeProducto("],
  citas: ["const productoInteres = canonicalizeProducto(", "const productoInteres = productoDelMotor() || canonicalizeProducto("],
};

const replaceOnce = (node, oldText, newText) => {
    assert.equal(node.parameters.jsCode.split(oldText).length, 2, `${node.name}: el ancla no aparece exactamente una vez: ${oldText}`);
    node.parameters.jsCode = node.parameters.jsCode.replace(oldText, () => newText);
};

export const patchWorkflow = (workflow) => {
    const node = (name) => {
        const found = workflow.nodes.find((item) => item.name === name);
        assert(found?.parameters?.jsCode, `${name} no encontrado`);
        return found;
    };
    const reply = node(REPLY_NODE);
    if (!reply.parameters.jsCode.includes(MARKER)) {
        replaceOnce(reply, OLD_TRANSITION, NEW_TRANSITION);
        replaceOnce(reply, OLD_FIELD, NEW_FIELD);
        replaceOnce(reply, OLD_ASK, NEW_ASK);
    }
    const extract = node(EXTRACT_NODE);
    if (!extract.parameters.jsCode.includes(MARKER)) {
        const line = Object.values(PRODUCT_LINES).find(([oldLine]) => extract.parameters.jsCode.includes(oldLine));
        assert(line, `${EXTRACT_NODE}: no se encontró la línea del producto`);
        replaceOnce(extract, OLD_CONTACT, NEW_CONTACT);
        replaceOnce(extract, line[0], line[1]);
    }
    return workflow;
};

if (process.argv[1]?.endsWith("n8n_route_change_2026-11-05.mjs") && process.argv.includes("--write-local")) {
    for (const name of ["citas", "reuniones"]) {
        const file = `n8n/workflows/${name}.json`;
        const workflow = JSON.parse(await readFile(file, "utf8"));
        patchWorkflow(workflow);
        await writeFile(file, `${JSON.stringify(workflow, null, 2)}\n`);
        console.log(`${name}: inventario local actualizado`);
    }
}
