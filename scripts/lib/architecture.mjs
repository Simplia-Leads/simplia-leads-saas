// La regla de capas de src/ y el tope de tamaño de los archivos, en un solo lugar: los usa
// tests/features/architectureBoundaries.test.mjs, que es la ley. La explicación de cada regla está en
// docs/architecture/Manual_Arquitectura_Contrato.md y en CLAUDE.md («Golden rule»); la revisión que la armó, en
// docs/architecture/REVISION_ARQUITECTURA_2026-12-27.md.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const toPosix = (value) => value.split(path.sep).join("/");

/** Todos los archivos bajo `dir` que acepta `accept(nombre)`, sin entrar en node_modules ni respaldos. */
export const listFiles = (dir, accept) => {
    const found = [];
    const walk = (current) => {
        for (const name of readdirSync(current)) {
            if (name === "node_modules" || name === ".n8n_backups") continue;
            const full = path.join(current, name);
            if (statSync(full).isDirectory()) walk(full);
            else if (accept(name)) found.push(full);
        }
    };
    if (existsSync(dir)) walk(dir);
    return found;
};

// import/export ... from "x", import "x", import("x"). Un `import type` también cuenta: un tipo también es una
// dependencia, y una capa de abajo no puede conocer los tipos de una de arriba.
const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\sfrom\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** Lo que importa un archivo, en orden: `from "x"`, `import "x"` e `import("x")`. Nunca lo que dice un comentario o un texto. */
export const importSpecifiers = (text) => [...text.matchAll(IMPORT)].map((match) => match[1] ?? match[2]);

const resolveInSource = (src, fromFile, spec) => {
    let base;
    if (spec.startsWith("@/")) base = path.join(src, spec.slice(2));
    else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
    else return null;
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
        if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return null;
};

/**
 * Las dependencias de src/: `{ from, to }` entre archivos (rutas relativas a src/) y `{ from, pkg }` hacia un
 * paquete. Un import relativo o `@/` que no resuelve no cuenta: lo atrapa `npm run typecheck`.
 */
export const importGraph = (root) => {
    const src = path.join(root, "src");
    const edges = [];
    for (const file of listFiles(src, (name) => /\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts"))) {
        const from = toPosix(path.relative(src, file));
        for (const spec of importSpecifiers(readFileSync(file, "utf8"))) {
            if (!spec.startsWith(".") && !spec.startsWith("@/")) {
                edges.push({ from, pkg: spec });
                continue;
            }
            const target = resolveInSource(src, file, spec);
            if (target) edges.push({ from, to: toPosix(path.relative(src, target)) });
        }
    }
    return edges;
};

/** La capa de un archivo de src/. `components/ui` es el kit de componentes base (shadcn); `config.ts`, la configuración. */
export const layerOf = (file) => {
    if (file === "config.ts") return "config";
    if (file.startsWith("components/ui/")) return "ui-kit";
    return file.includes("/") ? file.split("/")[0] : "(raíz)";
};

const featureOf = (file) => (file.startsWith("features/") ? file.split("/")[1] : null);

const UPWARD = ["features", "pages", "app"];

/**
 * Qué puede importar cada capa. `allowed`: solo esas capas (y `allowedFiles`, archivos sueltos). `denied`: todo
 * menos esas. Las capas sin regla (`app`, `pages`, `components` fuera de `ui`, la raíz) componen: pueden usar todo.
 */
export const LAYER_RULES = Object.freeze({
    domain: {
        allowed: ["domain"],
        why: "las reglas del negocio no dependen de pantallas, de la base ni de React",
    },
    application: {
        allowed: ["domain", "application"],
        why: "puertos (interfaces) y casos de uso puros; quien elige el adaptador es la pantalla o `app`",
    },
    infrastructure: {
        allowed: ["domain", "application", "infrastructure", "lib", "services", "config"],
        why: "los adaptadores traducen Supabase, Chatwoot e IndexedDB a tipos del dominio; nunca conocen una pantalla",
    },
    shared: {
        allowed: ["domain", "shared", "ui-kit", "lib", "config"],
        why: "lo que comparten varios módulos recibe el dato o el cliente por props: no llama a la infraestructura ni lee un contexto",
    },
    "ui-kit": {
        allowed: ["ui-kit"],
        allowedFiles: ["lib/utils.ts", "hooks/use-toast.ts", "hooks/use-mobile.tsx"],
        why: "el kit base no sabe nada del producto",
    },
    lib: { denied: UPWARD, why: "las capas de transición no importan hacia arriba" },
    hooks: { denied: UPWARD, why: "las capas de transición no importan hacia arriba" },
    context: { denied: UPWARD, why: "las capas de transición no importan hacia arriba" },
    services: { denied: UPWARD, why: "las capas de transición no importan hacia arriba" },
    features: {
        denied: ["pages", "app"],
        crossFeature: true,
        why: "un módulo no importa otro: lo común sube a `shared` o a `domain`, y la composición va en `app`, `pages` o `components`",
    },
});

/**
 * El cliente de Supabase solo lo usan los adaptadores: la capa `infrastructure/` (o la carpeta `infrastructure/` de un
 * módulo), `lib/`, `services/` y `context/` (la sesión). Una pantalla o un hook llama a un cliente, nunca a la base.
 */
export const SUPABASE_CLIENT = "lib/supabase.ts";
const SUPABASE_CLIENT_LAYERS = ["infrastructure", "lib", "services", "context"];

export const mayUseSupabaseClient = (file) =>
    SUPABASE_CLIENT_LAYERS.includes(layerOf(file)) || /^features\/[^/]+\/infrastructure\//.test(file);

/** Los archivos que usan el cliente de Supabase sin ser adaptadores, ordenados. */
export const supabaseClientViolations = (edges) => [...new Set(edges
    .filter((edge) => edge.to === SUPABASE_CLIENT && !mayUseSupabaseClient(edge.from))
    .map((edge) => edge.from))].sort();

/** Las capas que no importan ningún paquete (ni React ni Supabase): son TypeScript puro. */
export const PACKAGE_FREE_LAYERS = Object.freeze(["domain", "application"]);

const breaksRule = (from, to) => {
    const rule = LAYER_RULES[layerOf(from)];
    if (!rule) return false;
    const target = layerOf(to);
    if (rule.crossFeature && target === "features" && featureOf(from) !== featureOf(to)) return true;
    if (rule.allowed) return !rule.allowed.includes(target) && !(rule.allowedFiles ?? []).includes(to);
    return rule.denied.includes(target);
};

/** Las dependencias que rompen una regla, como «origen -> destino», ordenadas y sin repetir. */
export const layerViolations = (edges) => [...new Set(edges
    .filter((edge) => edge.to && breaksRule(edge.from, edge.to))
    .map((edge) => `${edge.from} -> ${edge.to}`))].sort();

/** Los paquetes que importa una capa que debe ser TypeScript puro, como «archivo -> paquete». */
export const packageViolations = (edges) => [...new Set(edges
    .filter((edge) => edge.pkg && PACKAGE_FREE_LAYERS.includes(layerOf(edge.from)))
    .map((edge) => `${edge.from} -> ${edge.pkg}`))].sort();

// ---------------------------------------------------------------------------------------------------------------
// Tamaño de los archivos
// ---------------------------------------------------------------------------------------------------------------

/** Ningún archivo nuevo pasa de aquí; los que ya pasaban tienen su tope y solo pueden achicarse. */
export const MAX_FILE_LINES = 1000;
export const SIZE_ROOTS = Object.freeze(["src", "supabase/functions", "scripts"]);
// Los generados no se escriben a mano: su tamaño lo decide su generador.
const GENERATED_HEADER = /generated by|generado (?:por|con|desde)|do not edit|no editar|no se edita/i;
export const GENERATED_FILES = Object.freeze(["supabase/functions/_shared/database.types.ts"]);

export const lineCount = (text) => {
    if (!text) return 0;
    const lines = text.split(/\r?\n/).length;
    return text.endsWith("\n") ? lines - 1 : lines;
};

/** Los archivos de código (a mano) de más de MAX_FILE_LINES líneas: `{ file, lines }`, del más grande al más chico. */
export const oversizedFiles = (root) => {
    const found = [];
    for (const dir of SIZE_ROOTS) {
        for (const full of listFiles(path.join(root, dir), (name) => /\.(ts|tsx|mjs|js)$/.test(name))) {
            const file = toPosix(path.relative(root, full));
            if (GENERATED_FILES.includes(file)) continue;
            const text = readFileSync(full, "utf8");
            const lines = lineCount(text);
            if (lines <= MAX_FILE_LINES) continue;
            if (GENERATED_HEADER.test(text.split(/\r?\n/).slice(0, 5).join("\n"))) continue;
            found.push({ file, lines });
        }
    }
    return found.sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
};
