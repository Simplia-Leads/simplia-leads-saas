// SOLO PRODUCCIÓN, NO REUTILIZAR: cambio de una sola vez, escrito contra producción (2026-10-27). No resuelve el entorno
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §14): para algo parecido, escribe un script nuevo con scripts/lib/environment.mjs.
// La confirmación de CITA que lee el cliente, más amigable (2026-10-27).
//
// Visto en vivo (Test 100): la confirmación decía «Zona horaria: America/Guayaquil» y
// «Por favor, no olvide llevar los requisitos o documentos indicados para su cita.»,
// aunque el negocio no pida requisitos (invita a preguntar «¿qué requisitos?»), y la
// fecha salía como 2026-10-28.
//
// Solo cambia lo que se ENVÍA (RESPONSE_CHUNKER_FINAL de citas). La memoria guarda la
// plantilla completa y EXTRACT_CONFIRMATION_TEMPLATE sigue leyendo «Zona horaria» de ahí
// para guardar la reserva, así que la plantilla no se toca en ese punto.
//
// Uso: node scripts/n8n_cita_confirmation_clean_2026-10-27.mjs [--write-local] [--apply]
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const apply = process.argv.includes("--apply");
const writeLocal = process.argv.includes("--write-local");
const token = process.env.N8N_API_KEY || process.env.N8N_API_TOKEN;
if (apply) assert(token, "N8N_API_KEY or N8N_API_TOKEN is required");

const target = { name: "citas", id: "AxLLw9gXslVlv4Mn" };
const MARKER = "CITA_CONFIRMATION_CLEAN_2026_10_27";
const ANCHOR = "const lines = text\n";
const BLOCK = String.raw`// ${MARKER}: la confirmación de cita que lee el cliente no lleva la zona horaria
// (el extractor la sigue leyendo de la memoria) ni el aviso genérico de requisitos, que
// no aplica a todo negocio. La fecha va legible: «miércoles 28/10/2026».
if (/su cita ha sido agendada/i.test(String(text).normalize('NFD').replace(/[̀-ͯ]/g, ''))) {
  const CITA_WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  text = String(text)
    .replace(/(?:\\n|\n)?[ \t]*Zona horaria[ \t]*:[^\n\\]*/gi, '')
    .replace(/(?:\\n|\n)?[^\n\\]*no olvide llevar los requisitos[^\n\\]*/gi, '')
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (match, y, mo, d) =>
      CITA_WEEKDAYS[new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), 12)).getUTCDay()] + ' ' + d + '/' + mo + '/' + y);
}

`;

const api = async (method, id, payload) => {
    const response = await fetch(`https://n8n-padre.simpliaconsulting.com/api/v1/workflows/${id}`, {
        method,
        headers: { "X-N8N-API-KEY": token, ...(payload ? { "Content-Type": "application/json" } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`${method} ${id}: HTTP ${response.status} ${body.slice(0, 200)}`);
    return JSON.parse(body);
};

const patchWorkflow = (workflow) => {
    const chunker = workflow.nodes.find((n) => n.name === "RESPONSE_CHUNKER_FINAL");
    assert(chunker?.parameters?.jsCode, "RESPONSE_CHUNKER_FINAL missing");
    const code = chunker.parameters.jsCode;
    if (code.includes(MARKER)) return workflow;
    assert.equal(code.split(ANCHOR).length, 2, "ancla no encontrada exactamente una vez");
    chunker.parameters.jsCode = code.replace(ANCHOR, () => BLOCK + ANCHOR);
    return workflow;
};

const file = `n8n/workflows/${target.name}.json`;
if (writeLocal) {
    await writeFile(file, `${JSON.stringify(patchWorkflow(JSON.parse(await readFile(file, "utf8"))), null, 2)}\n`);
    console.log("citas: inventario local actualizado");
}
if (apply) {
    const remote = await api("GET", target.id);
    assert(remote.active, "citas: workflow inactive");
    await mkdir("scripts/.n8n_backups", { recursive: true });
    await writeFile(join("scripts/.n8n_backups", `citas_pre_cita_confirmation_clean_${Date.now()}.json`), JSON.stringify(remote, null, 2));
    patchWorkflow(remote);
    const settings = { ...remote.settings };
    delete settings.binaryMode;
    delete settings.availableInMCP;
    await api("PUT", target.id, { name: remote.name, nodes: remote.nodes, connections: remote.connections, settings });
    const verified = await api("GET", target.id);
    assert(verified.active && verified.nodes.find((n) => n.name === "RESPONSE_CHUNKER_FINAL")?.parameters?.jsCode?.includes(MARKER));
    console.log("citas: confirmación de cita limpia, desplegada y activa");
}
