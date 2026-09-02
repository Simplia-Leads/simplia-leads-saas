/**
 * Exporta los workflows vivos de n8n a `n8n/workflows/*.json`, versionados en git.
 *
 * POR QUÉ EXISTE
 * --------------
 * Los workflows del bot (≈327 nodos entre citas y reuniones) son el único
 * componente del sistema que se edita DIRECTAMENTE contra producción: no hay
 * staging, no hay revisión de cambios y no hay historial. `docs/architecture/
 * CAPACIDAD_Y_RESILIENCIA_N8N.md` lo identifica como el riesgo real de n8n —
 * no el rendimiento, sino que "un edit malo rompe a todos los negocios a la
 * vez" sin forma de ver qué cambió ni de volver atrás.
 *
 * Esto no reemplaza a `scripts/.n8n_backups/` (que sigue gitignorado y guarda
 * el snapshot inmediatamente ANTES de cada cambio, para rollback rápido). Esto
 * es lo complementario: el estado ACTUAL, versionado, para que `git diff`
 * muestre qué cambió entre dos momentos.
 *
 * SEGURIDAD
 * ---------
 * El JSON de un workflow trae REFERENCIAS a credenciales (id + nombre), no sus
 * valores — pero un nodo Code o una sticky note sí pueden contener un secreto
 * pegado a mano (ya pasó una vez: una nota con un token de WhatsApp en texto
 * plano, ver N8N_WORKFLOW.md §19). Por eso este script ESCANEA cada workflow
 * antes de escribirlo y ABORTA si detecta algo con forma de secreto. Nunca
 * escribe primero y revisa después.
 *
 * DETERMINISMO
 * ------------
 * Se eliminan los campos volátiles (`updatedAt`, `versionId`, …) y se ordenan
 * las claves, o cada exportación produciría un diff aunque nada haya cambiado
 * — y un diff que siempre ensucia es un diff que nadie mira.
 *
 * USO
 *   N8N_API_TOKEN=... node scripts/n8n_export_workflows.mjs           # exporta
 *   N8N_API_TOKEN=... node scripts/n8n_export_workflows.mjs --check   # solo verifica que no haya drift
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.N8N_API_TOKEN || "";
const OUT_DIR = path.resolve(process.cwd(), "n8n", "workflows");

const WORKFLOWS = [
    { id: "AxLLw9gXslVlv4Mn", file: "citas.json", label: "citas (Appointment scheduling)" },
    { id: "wPpki2jnvFZNInw3", file: "reuniones.json", label: "reuniones (Meeting scheduling)" },
    { id: "ATNXwyxqaiQCwUWG", file: "campanas.json", label: "campañas (Follow-up Campaigns)" },
    { id: "lwvhKbhFCKEPXJth", file: "soporte-tecnico.json", label: "soporte técnico (Technical Support)" },
];

// Campos que cambian solos en cada lectura y ensuciarían el diff sin aportar nada.
const VOLATILE_KEYS = new Set(["updatedAt", "createdAt", "versionId", "triggerCount", "shared", "homeProject"]);

/**
 * Patrones con forma de secreto real. Deliberadamente NO incluye cosas como
 * "token" a secas: los workflows están llenos de referencias legítimas
 * (`chatwoot_api_token` como NOMBRE de columna, `$json.token`, …) y un patrón
 * demasiado ancho produciría falsos positivos que llevarían a ignorar la
 * alarma — que es exactamente cómo un secreto real termina colándose.
 */
const SECRET_PATTERNS = [
    { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
    { name: "clave de OpenAI", re: /\bsk-[A-Za-z0-9_-]{20,}/ },
    { name: "token de Supabase (sbp_)", re: /\bsbp_[a-f0-9]{40,}/ },
    { name: "token de Cloudflare (cfut_)", re: /\bcfut_[A-Za-z0-9]{30,}/ },
    { name: "token largo de Meta/WhatsApp", re: /\bEAA[A-Za-z0-9]{80,}/ },
    { name: "clave privada PEM", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

const api = async (route) => {
    const response = await fetch(`${BASE}/api/v1${route}`, { headers: { "X-N8N-API-KEY": TOKEN } });
    if (!response.ok) throw new Error(`${route} → HTTP ${response.status}`);
    return response.json();
};

/** Ordena claves recursivamente y quita las volátiles, para que el diff sea real. */
const normalize = (value) => {
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .filter((key) => !VOLATILE_KEYS.has(key))
                .sort()
                .map((key) => [key, normalize(value[key])]),
        );
    }
    return value;
};

const scanForSecrets = (label, serialized) => {
    const found = SECRET_PATTERNS.filter(({ re }) => re.test(serialized)).map(({ name }) => name);
    if (found.length) {
        throw new Error(
            `ABORTADO: "${label}" contiene algo con forma de secreto (${found.join(", ")}).\n` +
                `No se escribió ningún archivo. Quita el valor del workflow (usa una credencial de n8n\n` +
                `o una variable) y vuelve a exportar. Nunca commitees un secreto "temporalmente".`,
        );
    }
};

const main = async () => {
    if (!TOKEN) throw new Error("Falta N8N_API_TOKEN (ojo: .env.qa lo guarda como N8N_API_KEY).");
    const checkOnly = process.argv.includes("--check");

    await mkdir(OUT_DIR, { recursive: true });
    let drift = 0;

    for (const { id, file, label } of WORKFLOWS) {
        const live = await api(`/workflows/${id}`);
        const clean = normalize(live);
        const serialized = `${JSON.stringify(clean, null, 2)}\n`;

        scanForSecrets(label, serialized);

        const target = path.join(OUT_DIR, file);
        const previous = existsSync(target) ? await readFile(target, "utf8") : "";
        const changed = previous !== serialized;

        if (checkOnly) {
            if (changed) drift += 1;
            console.log(`  ${changed ? "DRIFT " : "igual "} ${file}  (${clean.nodes?.length ?? "?"} nodos, activo=${clean.active})`);
            continue;
        }

        await writeFile(target, serialized, "utf8");
        console.log(`  ${changed ? "actualizado" : "sin cambios"}  ${file}  (${clean.nodes?.length ?? "?"} nodos, activo=${clean.active}) — ${label}`);
    }

    if (checkOnly && drift) {
        console.error(`\n${drift} workflow(s) difieren de lo versionado. Corre el export y revisa el diff.`);
        process.exit(1);
    }
};

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
