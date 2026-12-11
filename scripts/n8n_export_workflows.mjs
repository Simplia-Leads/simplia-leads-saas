/**
 * Exporta los workflows vivos de n8n a `n8n/workflows/*.json`, versionados en git.
 *
 * POR QUÉ EXISTE
 * --------------
 * Los workflows del bot (≈390 nodos entre citas y reuniones) viven fuera del
 * repo, en la instancia de n8n, y cada edición llega a todos los negocios a la
 * vez. `docs/architecture/CAPACIDAD_Y_RESILIENCIA_N8N.md` lo identifica como el
 * riesgo real de n8n — no el rendimiento, sino que "un edit malo rompe a todos
 * los negocios a la vez" sin forma de ver qué cambió ni de volver atrás.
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
 * ENTORNOS
 * --------
 * Los archivos versionados tienen la forma de PRODUCCIÓN y solo se escriben desde producción. En
 * pruebas solo existe --check: compara lo vivo de los flujos de pruebas (en n8n-padre) con la variante de lo versionado
 * (scripts/n8n/environment-variant.mjs; nodos, conexiones y flujo de errores) y avisa si trae algo
 * de producción. Detalle: docs/operacion/ENTORNO_DE_PRUEBAS.md §14.
 *
 * USO (la llave: N8N_API_KEY o N8N_API_TOKEN del proceso, o N8N_API_KEY de .env.qa)
 *   node scripts/n8n_export_workflows.mjs                          # exporta producción
 *   node scripts/n8n_export_workflows.mjs --check                  # solo verifica que no haya drift
 *   node scripts/n8n_export_workflows.mjs --env=pruebas --check    # pruebas contra la variante
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveScriptEnvironment } from "./lib/environment.mjs";
import {
    environmentWorkflowId,
    loadVariant,
    productionLeftovers,
    readVersionedWorkflow,
    toEnvironment,
} from "./n8n/environment-variant.mjs";

const OUT_DIR = path.resolve(process.cwd(), "n8n", "workflows");

const WORKFLOWS = [
    { key: "citas", file: "citas.json", label: "citas (Appointment scheduling)" },
    { key: "reuniones", file: "reuniones.json", label: "reuniones (Meeting scheduling)" },
    { key: "campanas", file: "campanas.json", label: "campañas (Follow-up Campaigns)" },
    { key: "soporte-tecnico", file: "soporte-tecnico.json", label: "soporte técnico (Technical Support)" },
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

const makeApi = (environment) => {
    const token = environment.n8nApiKey();
    return async (route) => {
        const response = await fetch(`${environment.n8nBaseUrl}/api/v1${route}`, { headers: { "X-N8N-API-KEY": token } });
        if (!response.ok) throw new Error(`${route} → HTTP ${response.status}`);
        return response.json();
    };
};

/** Lo que tiene que coincidir entre lo vivo de pruebas y la variante: comportamiento, no metadatos de n8n. */
const behavior = (workflow) => JSON.stringify(normalize({
    nodes: [...(workflow.nodes ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    connections: workflow.connections ?? {},
    errorWorkflow: workflow.settings?.errorWorkflow ?? null,
}));

/**
 * ¿El archivo versionado ya tiene exactamente lo exportado? Con core.autocrlf=true (Windows), git deja el
 * archivo con CRLF al hacer checkout: el contenido es el mismo, así que se compara sin los \r. Sin esto,
 * --check daba DRIFT con flujos idénticos (2026-12-09, citas y reuniones).
 */
export const sameAsVersioned = (previous, serialized) => previous.replace(/\r\n/g, "\n") === serialized;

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

/** Pruebas: lo vivo contra la variante de lo versionado. Nunca escribe los archivos versionados. */
const checkEnvironment = async (environment, variant, api) => {
    let drift = 0;
    for (const { key, file, label } of WORKFLOWS) {
        const live = await api(`/workflows/${environmentWorkflowId(variant, key)}`);
        scanForSecrets(`${label} de ${environment.label}`, JSON.stringify(normalize(live), null, 2));
        const expected = toEnvironment(readVersionedWorkflow(key), variant, key);
        const leftovers = productionLeftovers(live, variant);
        const same = behavior(live) === behavior(expected);
        if (!same || leftovers.length) drift += 1;
        console.log(`  ${same ? "igual " : "DRIFT "} ${file}  (${live.nodes?.length ?? "?"} nodos, activo=${live.active})`);
        for (const item of leftovers) console.log(`         trae de producción: ${item}`);
    }
    if (drift) {
        console.error(`\n${drift} flujo(s) de ${environment.label} difieren de la variante de lo versionado. `
            + `Despliega con n8n_guarded_deploy.mjs --env=${environment.name} o revisa qué se cambió a mano.`);
        process.exit(1);
    }
};

const main = async () => {
    const checkOnly = process.argv.includes("--check");
    // Exportar escribe archivos de este repo, no en n8n: para el entorno cuenta como lectura.
    const environment = resolveScriptEnvironment({ writes: false });
    const variant = loadVariant(environment);
    const api = makeApi(environment);

    if (!environment.isProduction) {
        if (!checkOnly) {
            throw new Error(`En ${environment.label} solo existe --check: los archivos versionados tienen la forma de producción.`);
        }
        await checkEnvironment(environment, variant, api);
        return;
    }

    await mkdir(OUT_DIR, { recursive: true });
    let drift = 0;

    for (const { key, file, label } of WORKFLOWS) {
        // En producción, el id es el del propio archivo versionado.
        const live = await api(`/workflows/${environmentWorkflowId(variant, key)}`);
        const clean = normalize(live);
        const serialized = `${JSON.stringify(clean, null, 2)}\n`;

        scanForSecrets(label, serialized);

        const target = path.join(OUT_DIR, file);
        const previous = existsSync(target) ? await readFile(target, "utf8") : "";
        const changed = !sameAsVersioned(previous, serialized);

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

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
