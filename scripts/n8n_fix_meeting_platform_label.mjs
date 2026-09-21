/**
 * Corrige la etiqueta "Plataforma" del correo de confirmación al cliente en
 * `reuniones` (nodo `Meeting Email`).
 *
 * POR QUÉ
 * -------
 * Desde que Microsoft 365/Teams se volvió un proveedor de calendario real
 * (junto a Google Calendar+Meet), el texto de esa etiqueta seguía cayendo a
 * un valor por defecto FIJO: `meeting_platform || 'Google Meet'`. El LINK
 * siempre fue correcto (viene de `Create an event`, normalizado por
 * proveedor), pero si el modelo no lograba extraer `meeting_platform` de la
 * conversación, el correo mostraba el texto "Google Meet" aunque el negocio
 * tuviera activo Microsoft/Teams — inconsistencia cosmética entre el rótulo
 * y el enlace real.
 *
 * QUÉ CAMBIA
 * ----------
 * El *fallback* deja de ser un literal fijo y pasa a derivarse del proveedor
 * de calendario REALMENTE activo (`Variables.calendar_provider`, la misma
 * fuente de verdad que ya usa `Create an event`): 'microsoft' -> "Microsoft
 * Teams", cualquier otro valor -> "Google Meet" (el default histórico se
 * mantiene para negocios en Google, sin cambio de comportamiento para ellos).
 * Si el modelo SÍ logra extraer `meeting_platform`, esa extracción sigue
 * teniendo prioridad — no se toca esa parte.
 *
 * CONSECUENCIAS ACEPTADAS
 * ------------------------
 * Solo se toca el nodo `Meeting Email` (Set) de `reuniones` — el correo al
 * NEGOCIO (`Business Meeting Email`) no tiene esta etiqueta de plataforma,
 * solo el botón "Abrir reunión" con el link, así que no necesita este fix.
 * `citas` no tiene noción de plataforma de reunión (son citas presenciales).
 *
 * USO
 *   N8N_API_TOKEN=... node scripts/n8n_fix_meeting_platform_label.mjs           # dry-run
 *   N8N_API_TOKEN=... node scripts/n8n_fix_meeting_platform_label.mjs --apply   # aplica
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const WORKFLOW_ID = "wPpki2jnvFZNInw3"; // reuniones
const APPLY = process.argv.includes("--apply");

const OLD_FRAGMENT = `output.meeting_platform || 'Google Meet' }}`;
const NEW_FRAGMENT = `output.meeting_platform || ($('Variables').first().json.calendar_provider === 'microsoft' ? 'Microsoft Teams' : 'Google Meet') }}`;

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN. Uso: N8N_API_TOKEN=... node scripts/n8n_fix_meeting_platform_label.mjs [--apply]");
    process.exit(1);
}

const headers = { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", Accept: "application/json" };

const res = await fetch(`${BASE}/api/v1/workflows/${WORKFLOW_ID}`, { headers });
if (!res.ok) {
    console.error(`GET workflow falló: ${res.status} ${await res.text()}`);
    process.exit(1);
}
const wf = await res.json();

const node = wf.nodes.find((n) => n.name === "Meeting Email");
if (!node) {
    console.error('No se encontró el nodo "Meeting Email".');
    process.exit(1);
}
const htmlAssignment = node.parameters?.assignments?.assignments?.find((a) => a.name === "html");
if (!htmlAssignment) {
    console.error('No se encontró el assignment "html" dentro de "Meeting Email".');
    process.exit(1);
}
if (!htmlAssignment.value.includes(OLD_FRAGMENT)) {
    if (htmlAssignment.value.includes(NEW_FRAGMENT)) {
        console.log('Ya aplicado — el fragmento nuevo ya está presente. Nada que hacer.');
        process.exit(0);
    }
    console.error("No se encontró el fragmento esperado dentro de html. Revisa manualmente antes de reintentar.");
    process.exit(1);
}

const occurrences = htmlAssignment.value.split(OLD_FRAGMENT).length - 1;
console.log(`Ocurrencias del fragmento viejo en "Meeting Email".html: ${occurrences}`);

if (!APPLY) {
    console.log("Dry-run (sin --apply). Fragmento viejo encontrado y listo para reemplazar:");
    console.log(`  ANTES: ...${OLD_FRAGMENT}`);
    console.log(`  DESPUÉS: ...${NEW_FRAGMENT}`);
    process.exit(0);
}

const backupDir = path.resolve(process.cwd(), "scripts", ".n8n_backups");
await mkdir(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
await writeFile(path.join(backupDir, `reuniones_pre_meeting_platform_label_${stamp}.json`), JSON.stringify(wf, null, 2));

htmlAssignment.value = htmlAssignment.value.split(OLD_FRAGMENT).join(NEW_FRAGMENT);

const putBody = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: wf.settings };
const putRes = await fetch(`${BASE}/api/v1/workflows/${WORKFLOW_ID}`, {
    method: "PUT",
    headers,
    body: JSON.stringify(putBody),
});
if (!putRes.ok) {
    console.error(`PUT falló: ${putRes.status} ${await putRes.text()}`);
    process.exit(1);
}
console.log("Aplicado. Verificando...");

const verifyRes = await fetch(`${BASE}/api/v1/workflows/${WORKFLOW_ID}`, { headers });
const verifyWf = await verifyRes.json();
const verifyNode = verifyWf.nodes.find((n) => n.name === "Meeting Email");
const verifyHtml = verifyNode.parameters.assignments.assignments.find((a) => a.name === "html").value;
if (verifyHtml.includes(NEW_FRAGMENT) && !verifyHtml.includes(OLD_FRAGMENT)) {
    console.log('OK — "Meeting Email" ahora deriva la etiqueta de plataforma del proveedor activo.');
} else {
    console.error("La verificación post-PUT no encontró el fragmento nuevo (o el viejo sigue presente). Revisar manualmente.");
    process.exit(1);
}
