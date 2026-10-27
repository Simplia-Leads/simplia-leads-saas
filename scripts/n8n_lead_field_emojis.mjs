#!/usr/bin/env node
/**
 * Emoji por cada dato pedido al lead (2026-10-26, N8N_WORKFLOW.md §67).
 *
 * Con «Moderado», RESPONSE_CHUNKER_FINAL añade un emoji a las viñetas que no
 * tienen, pero su tabla (`bulletPool`) solo conocía temas de productos: en la
 * lista de datos («• Nombre y apellido • Correo… • Placa o RAMV del vehículo»)
 * solo la placa recibía 🚗 —por decir «vehículo»— y el resto ninguno. Se añaden
 * patrones para los datos del lead ANTES de los de productos, así cada dato
 * recibe su propio emoji y la placa deja de llevar el del auto.
 * «Sin emojis» y «Solo comercial» no cambian: el filtro de modo sigue igual.
 *
 * Uso: N8N_API_TOKEN=... node scripts/n8n_lead_field_emojis.mjs [--apply] [citas|reuniones]
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.N8N_BASE_URL || "https://n8n-padre.simpliaconsulting.com";
const TOKEN = process.env.N8N_API_TOKEN;
const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const TECHNICAL_SUPPORT_ID = "lwvhKbhFCKEPXJth";
const BACKUP_DIR = path.join(import.meta.dirname, ".n8n_backups");
const MARK = "LEAD_FIELD_EMOJIS_2026_10_26";

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN.");
    process.exit(2);
}
const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const only = args.find((a) => Object.keys(WORKFLOWS).includes(a));

const api = async (method, route, body) => {
    const response = await fetch(`${BASE}/api/v1${route}`, {
        method,
        headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${route} -> HTTP ${response.status}: ${text.slice(0, 400)}`);
    return text ? JSON.parse(text) : null;
};

const ANCHOR = "const bulletPool = [\n";
// Orden: lo más específico primero («Edades y géneros» antes que «Edad»,
// «Cédula del propietario» antes que «propietario»).
const FIELD_PATTERNS = String.raw`  // ${MARK}: datos del lead, antes que los temas de productos.
  [/edades|g[eé]neros/i, '👨‍👩‍👧'], [/nombre|apellido/i, '👤'], [/correo|e-?mail/i, '✉️'],
  [/n[uú]mero de contacto|tel[eé]fono|celular|whatsapp/i, '📱'], [/c[eé]dula|identificaci[oó]n|\bruc\b|documento/i, '🪪'],
  [/ciudad|direcci[oó]n|ubicaci[oó]n/i, '📍'], [/\bedad\b/i, '🎂'], [/placa|ramv|matr[ií]cula/i, '🔢'],
  [/valor|monto|presupuesto|precio/i, '💵'], [/fecha de nacimiento/i, '📅'],
`;

const run = async (label) => {
    const id = WORKFLOWS[label];
    const before = await api("GET", `/workflows/${id}`);
    const nodes = structuredClone(before.nodes);
    const chunker = nodes.find((n) => n.name === "RESPONSE_CHUNKER_FINAL");
    if (!chunker) throw new Error(`${label}: no existe RESPONSE_CHUNKER_FINAL`);
    if (chunker.parameters.jsCode.includes(MARK)) {
        console.log(`sin cambios: ${label}`);
        return;
    }
    if (chunker.parameters.jsCode.split(ANCHOR).length !== 2) throw new Error(`${label}: bulletPool cambió.`);
    chunker.parameters.jsCode = chunker.parameters.jsCode.replace(ANCHOR, ANCHOR + FIELD_PATTERNS);
    console.log(`${label}: RESPONSE_CHUNKER_FINAL con emoji por dato del lead`);
    if (!APPLY) return;
    await mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15) + "Z";
    await writeFile(path.join(BACKUP_DIR, `${label}_pre_lead_field_emojis_${stamp}.json`), JSON.stringify(before, null, 2), "utf8");
    // PUT sin binaryMode/availableInMCP (incluirlos da 400; omitirlos los preserva, N8N_WORKFLOW.md §0).
    await api("PUT", `/workflows/${id}`, {
        name: before.name,
        nodes,
        connections: before.connections,
        settings: {
            ...(before.settings?.timezone ? { timezone: before.settings.timezone } : {}),
            executionOrder: "v1",
            errorWorkflow: before.settings?.errorWorkflow ?? TECHNICAL_SUPPORT_ID,
        },
    });
    let after = await api("GET", `/workflows/${id}`);
    const activeHasMark = (wf) => JSON.stringify((wf.activeVersion?.nodes) ?? wf.nodes).includes(MARK);
    if (after.active && !activeHasMark(after)) {
        await api("POST", `/workflows/${id}/activate`);
        after = await api("GET", `/workflows/${id}`);
    }
    const ok = JSON.stringify(after.nodes).includes(MARK) && activeHasMark(after) && after.active === before.active;
    console.log(ok ? `OK ${label}: aplicado y activo` : `FALLA ${label}: revisa el respaldo en ${BACKUP_DIR}`);
    if (!ok) process.exitCode = 1;
};

for (const label of only ? [only] : Object.keys(WORKFLOWS)) {
    await run(label);
}
