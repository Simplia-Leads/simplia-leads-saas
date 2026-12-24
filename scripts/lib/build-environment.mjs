/**
 * Reglas del build de la app por entorno (docs/operacion/ENTORNO_DE_PRUEBAS.md §13).
 *
 * Vite junta `.env`, `.env.local`, `.env.<modo>`, `.env.<modo>.local` y las
 * variables `VITE_*` del proceso, en ese orden, y gana lo último. En la máquina
 * de quien compila, `.env` tiene los valores de producción: un build de pruebas
 * al que le faltara una variable saldría hablando con producción, sin ningún
 * error. Por eso:
 * - modo `staging`: exige `VITE_APP_ENV=staging` y un Supabase que no sea el de producción;
 * - modo `production`: exige el Supabase de `.env.production` y nunca `VITE_APP_ENV=staging`;
 * - cualquier otro modo (desarrollo): sin reglas.
 *
 * Los valores de producción salen de `.env.production`, que se versiona: aquí
 * no se repite ninguna dirección.
 *
 * Lo usan `vite.config.ts`, `scripts/deploy-staging.mjs`,
 * `scripts/deploy-production.mjs` y `tests/features/stagingApp.test.mjs`.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

export const STAGING_MODE = "staging";
export const PRODUCTION_MODE = "production";
/** Carpeta propia: un build de pruebas nunca queda en `dist/`, que es lo que sube el despliegue de producción. */
export const STAGING_OUT_DIR = "dist-staging";
export const PRODUCTION_OUT_DIR = "dist";
export const STAGING_WRANGLER_CONFIG = "wrangler.staging.jsonc";

export const STAGING_ROBOTS_TXT = "User-agent: *\nDisallow: /\n";
export const STAGING_ROBOTS_META = '<meta name="robots" content="noindex, nofollow" />';
/** Igual a `STAGING_TITLE_PREFIX` de `src/domain/environment/appEnvironment.ts` (lo compara la prueba). */
export const STAGING_TITLE_PREFIX = "[PRUEBAS] ";

const SUPABASE_HOST_SUFFIX = ".supabase.co";

export class BuildEnvironmentError extends Error {
    constructor(message) {
        super(message);
        this.name = "BuildEnvironmentError";
    }
}

const clean = (value) => (typeof value === "string" ? value.trim() : "");

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, (char) => `\\${char}`);

/** Lee un `.env` simple: `CLAVE=valor`, líneas con `#` ignoradas, comillas opcionales alrededor del valor. */
export const parseEnvFile = (text) => {
    const values = {};
    for (const rawLine of String(text).split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
        if (!match) continue;
        const raw = match[2].trim();
        const quoted = /^(["'])(.*)\1$/.exec(raw);
        values[match[1]] = quoted ? quoted[2] : raw.replace(/\s+#.*$/, "");
    }
    return values;
};

/** Host (en minúsculas) de una URL `https`; `null` si está vacía, no es `https` o no es una URL. */
export const supabaseHostOf = (raw) => {
    const value = clean(raw);
    if (!value) return null;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && url.hostname ? url.hostname.toLowerCase() : null;
    } catch {
        return null;
    }
};

/** `ref` del proyecto en un host `<ref>.supabase.co`; `null` con un dominio propio. */
export const projectRefFromHost = (host) => {
    if (!host || !host.endsWith(SUPABASE_HOST_SUFFIX)) return null;
    const ref = host.slice(0, -SUPABASE_HOST_SUFFIX.length);
    return ref && !ref.includes(".") ? ref : null;
};

/** Contenido de una llave JWT de Supabase; `null` si no es un JWT (por ejemplo, una `sb_publishable_…`). */
const jwtPayload = (key) => {
    const parts = clean(key).split(".");
    if (parts.length !== 3) return null;
    try {
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
        return payload && typeof payload === "object" ? payload : null;
    } catch {
        return null;
    }
};

/** `ref` del proyecto dentro de una llave JWT de Supabase; `null` si no es un JWT (por ejemplo, una `sb_publishable_…`). */
export const jwtProjectRef = (key) => {
    const ref = jwtPayload(key)?.ref;
    return typeof ref === "string" && ref ? ref.toLowerCase() : null;
};

/** Una llave que salta la RLS: la secreta nueva (`sb_secret_…`) o la antigua `service_role`. Nunca va al navegador. */
const isSecretKey = (key) => clean(key).startsWith("sb_secret_") || jwtPayload(key)?.role === "service_role";

export const productionReferenceFrom = (env) => {
    const supabaseHost = supabaseHostOf(env.VITE_SUPABASE_URL);
    if (!supabaseHost) {
        throw new BuildEnvironmentError(
            ".env.production no tiene una VITE_SUPABASE_URL https válida: sin ella no se puede distinguir producción de pruebas.",
        );
    }
    const anonKey = clean(env.VITE_SUPABASE_ANON_KEY);
    return { supabaseHost, supabaseRef: jwtProjectRef(anonKey) ?? projectRefFromHost(supabaseHost), anonKey };
};

/** El Supabase de producción, leído de `.env.production` (versionado). */
export const readProductionReference = (root) =>
    productionReferenceFrom(parseEnvFile(readFileSync(path.join(root, ".env.production"), "utf8")));

/**
 * Lanza `BuildEnvironmentError` si las variables con que Vite va a compilar no
 * corresponden al modo. `env` es lo que devuelve `loadEnv(mode, root, "VITE_")`.
 */
export const assertBuildEnvironment = ({ mode, env, production }) => {
    const appEnvironment = clean(env.VITE_APP_ENV).toLowerCase();
    const host = supabaseHostOf(env.VITE_SUPABASE_URL);
    const key = clean(env.VITE_SUPABASE_ANON_KEY);
    const keyRef = jwtProjectRef(key);

    if ((mode === STAGING_MODE || mode === PRODUCTION_MODE) && isSecretKey(key)) {
        throw new BuildEnvironmentError(
            "VITE_SUPABASE_ANON_KEY es una llave secreta (sb_secret_… o service_role): el bundle lo descarga cualquiera. En el navegador va solo la pública (sb_publishable_… o anon).",
        );
    }

    if (mode === STAGING_MODE) {
        if (appEnvironment !== "staging") {
            throw new BuildEnvironmentError(
                `El build de pruebas necesita VITE_APP_ENV=staging y llegó «${appEnvironment || "vacío"}». Revisa .env.staging.`,
            );
        }
        if (!host) {
            throw new BuildEnvironmentError(
                "Falta VITE_SUPABASE_URL del proyecto de pruebas, o no es https. Se llena en .env.staging al crear el proyecto (Fase 3): sin ella, la app saldría hablando con producción.",
            );
        }
        if (host === production.supabaseHost) {
            throw new BuildEnvironmentError(
                `El build de pruebas apunta al Supabase de producción (${host}). Revisa .env.staging, .env.staging.local y las variables VITE_* del proceso.`,
            );
        }
        if (!key) {
            throw new BuildEnvironmentError("Falta VITE_SUPABASE_ANON_KEY del proyecto de pruebas en .env.staging.");
        }
        if (key === production.anonKey || (keyRef && keyRef === production.supabaseRef)) {
            throw new BuildEnvironmentError("VITE_SUPABASE_ANON_KEY es la llave de producción: usa la del proyecto de pruebas.");
        }
        const urlRef = projectRefFromHost(host);
        if (keyRef && urlRef && keyRef !== urlRef) {
            throw new BuildEnvironmentError(
                `La llave es del proyecto ${keyRef} y la URL del proyecto ${urlRef}: las dos deben ser del mismo proyecto.`,
            );
        }
        return;
    }

    if (mode === PRODUCTION_MODE) {
        if (appEnvironment && appEnvironment !== "production") {
            throw new BuildEnvironmentError(
                `El build de producción no puede llevar VITE_APP_ENV=${appEnvironment}. Para pruebas: npm run build:staging.`,
            );
        }
        if (host !== production.supabaseHost) {
            throw new BuildEnvironmentError(
                `El build de producción debe hablar con el Supabase de .env.production (${production.supabaseHost}) y llegó ${host ?? "ninguno"}. Algo lo cambió: .env.production.local o una variable VITE_* del proceso.`,
            );
        }
        if (keyRef && production.supabaseRef && keyRef !== production.supabaseRef) {
            throw new BuildEnvironmentError(`La llave del build de producción es de otro proyecto (${keyRef}).`);
        }
        // Una «publishable» no dice de qué proyecto es: la única forma de saber que es la de producción es compararla.
        if (key !== production.anonKey) {
            throw new BuildEnvironmentError(
                "La llave del build de producción no es la de .env.production. Algo la cambió: .env.production.local o una variable VITE_* del proceso.",
            );
        }
    }
};

/**
 * `index.html` de pruebas: fuera de los buscadores y con «[PRUEBAS]» en la
 * pestaña, en el HTML mismo, donde un buscador los ve sin correr JavaScript.
 * Aplicarlo dos veces no cambia nada.
 */
export const stagingIndexHtml = (html) => {
    let result = String(html);
    if (!/<meta\s+name=["']robots["']/i.test(result)) {
        result = result.replace(/<head>/i, (head) => `${head}\n  ${STAGING_ROBOTS_META}`);
    }
    const untitled = new RegExp(`<title>(?!${escapeRegExp(STAGING_TITLE_PREFIX)})`, "i");
    return result.replace(untitled, (open) => `${open}${STAGING_TITLE_PREFIX}`);
};

/** Plugin de Vite del build de pruebas: el HTML de arriba y un `robots.txt` que reemplaza al de `public/`. */
export const stagingAppPlugin = () => ({
    name: "simplia:staging-app",
    transformIndexHtml: (html) => stagingIndexHtml(html),
    generateBundle() {
        this.emitFile({ type: "asset", fileName: "robots.txt", source: STAGING_ROBOTS_TXT });
    },
});

/** Lo que se revisa de un build ya compilado: el HTML, el `robots.txt` y todo el JavaScript junto. */
export const readBuiltBundle = (root, outDir) => {
    const directory = path.join(root, outDir);
    const assets = path.join(directory, "assets");
    const javascript = readdirSync(assets)
        .filter((name) => name.endsWith(".js"))
        .map((name) => readFileSync(path.join(assets, name), "utf8"))
        .join("\n");
    return {
        indexHtml: readFileSync(path.join(directory, "index.html"), "utf8"),
        robotsTxt: readFileSync(path.join(directory, "robots.txt"), "utf8"),
        javascript,
    };
};

/** Problemas de un build de pruebas antes de publicarlo; vacío si está bien. */
export const stagingBundleProblems = ({ indexHtml, robotsTxt, javascript, stagingHost, production }) => {
    const problems = [];
    if (!indexHtml.includes(STAGING_ROBOTS_META)) problems.push("index.html no lleva la etiqueta noindex.");
    if (!indexHtml.includes(`<title>${STAGING_TITLE_PREFIX}`)) problems.push("index.html no lleva «[PRUEBAS]» en el título.");
    if (robotsTxt !== STAGING_ROBOTS_TXT) problems.push("robots.txt no es el de pruebas (Disallow: /).");
    if (!stagingHost || !javascript.includes(stagingHost)) {
        problems.push(`El JavaScript no lleva el Supabase de pruebas (${stagingHost ?? "sin definir"}).`);
    }
    if (javascript.includes(production.supabaseHost)) {
        problems.push(`El JavaScript lleva el Supabase de producción (${production.supabaseHost}).`);
    }
    return problems;
};

/** Problemas de un build de producción antes de publicarlo; vacío si está bien. */
export const productionBundleProblems = ({ indexHtml, robotsTxt, javascript, production }) => {
    const problems = [];
    if (/<meta\s+name=["']robots["']/i.test(indexHtml)) problems.push("index.html lleva una etiqueta robots: parece un build de pruebas.");
    if (indexHtml.includes(`<title>${STAGING_TITLE_PREFIX}`)) problems.push("index.html lleva «[PRUEBAS]» en el título.");
    if (robotsTxt === STAGING_ROBOTS_TXT) problems.push("robots.txt es el de pruebas.");
    if (!javascript.includes(production.supabaseHost)) {
        problems.push(`El JavaScript no lleva el Supabase de producción (${production.supabaseHost}).`);
    }
    return problems;
};

/**
 * JSON con comentarios `//` y `/* … *\/`, el formato de `wrangler.jsonc`. Respeta
 * las cadenas: una URL con `//` no es un comentario. No admite comas finales.
 */
export const parseJsonc = (text) => {
    let output = "";
    let inString = false;
    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (inString) {
            output += char;
            if (char === "\\") {
                output += text[index + 1] ?? "";
                index += 1;
            } else if (char === '"') {
                inString = false;
            }
            continue;
        }
        if (char === '"') {
            inString = true;
            output += char;
            continue;
        }
        if (char === "/" && text[index + 1] === "/") {
            while (index < text.length && text[index] !== "\n") index += 1;
            output += "\n";
            continue;
        }
        if (char === "/" && text[index + 1] === "*") {
            index += 2;
            while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) index += 1;
            index += 1;
            continue;
        }
        output += char;
    }
    return JSON.parse(output);
};

/** URL pública de la app de pruebas, leída del dominio propio de `wrangler.staging.jsonc` (única fuente). */
export const stagingAppUrlFromWrangler = (config) => {
    const route = (config.routes ?? []).find((entry) => entry && typeof entry === "object" && entry.custom_domain === true);
    if (!route?.pattern) {
        throw new BuildEnvironmentError(`${STAGING_WRANGLER_CONFIG} no tiene un dominio propio (routes con custom_domain).`);
    }
    return `https://${route.pattern}`;
};

/**
 * Pide `url` hasta que `accept(text)` dé true. La primera publicación crea el dominio propio, y durante unos
 * minutos el DNS no lo resuelve (`ENOTFOUND`, 2026-12-12) o el certificado no está listo: un error de red o una
 * respuesta que no se acepta se reintentan. Devuelve `{ ok, text, error, attempts }`; nunca lanza.
 */
export const waitForServed = async ({ url, accept, fetchText, sleep, attempts = 18, delayMs = 10_000 }) => {
    let last = { ok: false, text: "", error: null };
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        try {
            const response = await fetchText(url);
            last = { ok: response.ok && accept(response.text), text: response.text, error: null };
        } catch (error) {
            last = { ok: false, text: "", error };
        }
        if (last.ok) return { ...last, attempts: attempt };
        if (attempt < attempts) await sleep(delayMs);
    }
    return { ...last, attempts };
};
