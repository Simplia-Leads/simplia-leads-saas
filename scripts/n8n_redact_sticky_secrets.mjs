/**
 * Borra secretos en texto plano pegados dentro de sticky notes de n8n.
 *
 * INCIDENTE QUE LO ORIGINA (2026-09-01)
 * -------------------------------------
 * Al construir `n8n_export_workflows.mjs` (que escanea antes de escribir), su
 * verificación abortó el export: las sticky notes de `citas` y `reuniones`
 * contenían **7 secretos distintos, todos válidos en ese momento** — 2 tokens
 * de la Management API de Supabase (control total del proyecto: datos, Auth,
 * secretos) y 5 claves de OpenAI (facturables). Cualquiera con acceso al
 * editor de n8n podía leerlos.
 *
 * No es la primera vez: `N8N_WORKFLOW.md` §19 ya documenta una sticky note con
 * un token de WhatsApp de larga duración en texto plano. El patrón se repite
 * porque las sticky notes se usan como bloc de notas operativo ("cómo correr
 * tal comando"), y ahí es natural pegar el valor real.
 *
 * QUÉ HACE
 * --------
 * Reemplaza cada secreto por un marcador que conserva la utilidad de la nota
 * (se sigue entendiendo qué comando correr) sin exponer el valor. NO toca
 * ningún otro nodo: solo `stickyNote`, y solo el campo `content`.
 *
 * QUÉ NO HACE
 * -----------
 * NO rota los secretos. Quitarlos del workflow evita futuras lecturas, pero
 * cualquiera que ya los haya visto los sigue teniendo. **Rotarlos es
 * obligatorio y le corresponde al dueño de las cuentas.**
 *
 * USO
 *   N8N_API_TOKEN=... node scripts/n8n_redact_sticky_secrets.mjs            # dry-run
 *   N8N_API_TOKEN=... node scripts/n8n_redact_sticky_secrets.mjs --apply
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const BACKUP_DIR = path.resolve(process.cwd(), "scripts", ".n8n_backups");

const WORKFLOWS = [
    { id: "AxLLw9gXslVlv4Mn", label: "citas" },
    { id: "wPpki2jnvFZNInw3", label: "reuniones" },
    { id: "ATNXwyxqaiQCwUWG", label: "campanas" },
    { id: "lwvhKbhFCKEPXJth", label: "soporte" },
];

/**
 * Cada patrón lleva su propio marcador, para que la nota siga explicando QUÉ
 * credencial va ahí. Un `<REDACTADO>` genérico dejaría la nota inservible.
 */
const REDACTIONS = [
    { re: /\bsbp_[a-f0-9]{40,}/g, with: "<SUPABASE_ACCESS_TOKEN — ver gestor de secretos, NO pegar aqui>" },
    { re: /\bsk-[A-Za-z0-9_-]{20,}/g, with: "<OPENAI_API_KEY — ver gestor de secretos, NO pegar aqui>" },
    { re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, with: "<JWT — ver gestor de secretos, NO pegar aqui>" },
    { re: /\bEAA[A-Za-z0-9]{80,}/g, with: "<META_ACCESS_TOKEN — ver gestor de secretos, NO pegar aqui>" },
];

const api = async (route, init) => {
    const response = await fetch(`${BASE}/api/v1${route}`, {
        ...init,
        headers: { "X-N8N-API-KEY": TOKEN, "Content-Type": "application/json", ...(init?.headers || {}) },
    });
    if (!response.ok) throw new Error(`${route} → HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    return response.json();
};

const redact = (text) => {
    let out = text;
    let count = 0;
    for (const { re, with: replacement } of REDACTIONS) {
        out = out.replace(re, () => {
            count += 1;
            return replacement;
        });
    }
    return { out, count };
};

const main = async () => {
    if (!TOKEN) throw new Error("Falta N8N_API_TOKEN (ojo: .env.qa lo guarda como N8N_API_KEY).");
    const apply = process.argv.includes("--apply");

    for (const { id, label } of WORKFLOWS) {
        const live = await api(`/workflows/${id}`);
        const affected = [];
        let total = 0;

        const nodes = live.nodes.map((node) => {
            if (node.type !== "n8n-nodes-base.stickyNote") return node;
            const content = node.parameters?.content;
            if (typeof content !== "string") return node;
            const { out, count } = redact(content);
            if (!count) return node;
            total += count;
            affected.push(`${node.name} (${count})`);
            return { ...node, parameters: { ...node.parameters, content: out } };
        });

        if (!total) {
            console.log(`  ${label}: limpio, sin cambios`);
            continue;
        }

        if (!apply) {
            console.log(`  [dry-run] ${label}: ${total} secreto(s) en ${affected.join(", ")}`);
            continue;
        }

        await mkdir(BACKUP_DIR, { recursive: true });
        const snapshot = path.join(BACKUP_DIR, `${label}_pre_redact_${Date.now()}.json`);
        await writeFile(snapshot, JSON.stringify(live, null, 2), "utf8");

        // El PUT omite binaryMode/availableInMCP a propósito: incluirlos da 400,
        // omitirlos los preserva (CLAUDE.md / N8N_WORKFLOW.md §0).
        await api(`/workflows/${id}`, {
            method: "PUT",
            body: JSON.stringify({
                name: live.name,
                nodes,
                connections: live.connections,
                settings: live.settings,
            }),
        });

        const after = await api(`/workflows/${id}`);
        if (after.nodes.length !== live.nodes.length) throw new Error(`${label}: cambió el número de nodos.`);
        if (after.active !== live.active) throw new Error(`${label}: cambió el estado activo.`);
        const stillThere = REDACTIONS.some(({ re }) => new RegExp(re.source).test(JSON.stringify(after)));
        if (stillThere) throw new Error(`${label}: QUEDAN secretos tras el PUT — revisar a mano.`);

        console.log(`  ${label}: ${total} secreto(s) redactado(s) en ${affected.join(", ")}`);
        console.log(`     snapshot: ${path.relative(process.cwd(), snapshot)} · ${after.nodes.length} nodos, activo=${after.active}`);
    }

    if (apply) {
        console.log("\n  ⚠️  Los secretos ya no están en los workflows, pero SIGUEN SIENDO VÁLIDOS.");
        console.log("     Quien los haya visto los tiene. ROTARLOS es obligatorio:");
        console.log("     · Supabase → Account → Access Tokens → revocar y crear uno nuevo");
        console.log("     · OpenAI  → API keys → revocar y crear una nueva (Owned by: Service account)");
    }
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
