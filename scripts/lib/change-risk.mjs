// Qué tan delicado es un cambio y qué pruebas lo tocan (decisión del dueño, 2026-12-29;
// docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md, «Verificar según lo que toca el cambio»).
//
// Puro: recibe rutas y textos, no lee disco ni git. Lo usan scripts/test-afectadas.mjs y su prueba.
//
//   - «nucleo»: datos, dinero, el asistente, permisos, sesión, publicación. Se verifica todo y se espera a Codex.
//   - «pantalla»: lo que se ve (componentes, textos, colores, logos). Tipos, las pruebas que lo nombran y la compilación;
//     no se espera a Codex (sus comentarios se leen al llegar).
//   - «documentacion»: solo documentos. Nada en local; la «Verificación» de GitHub corre igual (hay pruebas que leen docs).

export const CHANGE_KINDS = Object.freeze(["documentacion", "pantalla", "nucleo"]);

const DOC_FILE = /\.md$/i;

/** Rutas cuyo cambio es «núcleo» por dónde viven. */
const CORE_PREFIXES = Object.freeze([
    "supabase/",
    "n8n/",
    "scripts/",
    ".github/",
    "src/domain/",
    "src/application/",
    "src/infrastructure/",
    "src/context/",
    "src/app/",
    "src/services/",
]);

/** Archivos sueltos del núcleo: la sesión, la entrada y las dependencias. */
const CORE_FILES = Object.freeze(new Set([
    "src/lib/supabase.ts",
    "src/components/ProtectedRoute.tsx",
    "package.json",
    "package-lock.json",
    "vite.config.ts",
    "tsconfig.app.json",
    "tsconfig.json",
    ".env.production",
    ".env.staging",
    "public/_headers",
]));

/** Cobros y pagos son núcleo aunque vivan en una pantalla. */
const CORE_FRAGMENTS = Object.freeze(["/payments", "/billing", "payment", "checkout"]);

const normalize = (path) => String(path ?? "").trim().replace(/\\/g, "/").replace(/^\.\//, "");

export const isDocumentationPath = (path) => {
    const clean = normalize(path);
    return clean.startsWith("docs/") || DOC_FILE.test(clean);
};

export const isCorePath = (path) => {
    const clean = normalize(path);
    if (!clean || isDocumentationPath(clean)) return false;
    if (CORE_FILES.has(clean)) return true;
    if (CORE_PREFIXES.some((prefix) => clean.startsWith(prefix))) return true;
    const lower = clean.toLowerCase();
    return lower.startsWith("src/") && CORE_FRAGMENTS.some((fragment) => lower.includes(fragment));
};

/** «nucleo» si alguna ruta lo es; si no, «pantalla» si alguna no es documento; si no, «documentacion». */
export const classifyChange = (paths) => {
    const clean = [...new Set((paths ?? []).map(normalize).filter(Boolean))];
    if (clean.some(isCorePath)) return "nucleo";
    if (clean.some((path) => !isDocumentationPath(path))) return "pantalla";
    return "documentacion";
};

/** Pruebas que corren siempre que cambia código: la regla de capas y que el corredor vea cada prueba una vez. */
export const ALWAYS_WITH_CODE = Object.freeze([
    "tests/features/architectureBoundaries.test.mjs",
    "tests/features/testRunnerCoverage.test.mjs",
]);

/** Las guardas de toda migración: se suman cuando cambia una. */
export const MIGRATION_GUARDS = Object.freeze([
    "tests/features/migrationsReplayGuards.test.mjs",
    "tests/features/schemaConvergence.test.mjs",
    "tests/features/noTruncateGrants.test.mjs",
]);

const baseName = (path) => normalize(path).split("/").pop().replace(/\.[^.]+$/, "");

/**
 * Lo que un texto de prueba tiene que nombrar para contar como «la toca»: la ruta sin `src/` ni la extensión
 * (`features/scoring/components/ScoringLeadsTable`) o, si es distintivo (8 letras o más), el nombre del archivo.
 */
export const mentionsFor = (path) => {
    const clean = normalize(path);
    const withoutExtension = clean.replace(/\.[^./]+$/, "");
    const mentions = new Set([withoutExtension, withoutExtension.replace(/^src\//, "")]);
    const name = baseName(clean);
    if (name.length >= 8 && !/^index$/i.test(name)) mentions.add(name);
    return [...mentions];
};

/**
 * Las pruebas afectadas por `changed`: las que cambiaron, las que nombran un archivo cambiado, las guardas de
 * migraciones si cambió una, y ALWAYS_WITH_CODE si cambió código. `tests` = [{ file, text }] con rutas del repo.
 */
export const selectAffectedTests = ({ changed, tests }) => {
    const clean = [...new Set((changed ?? []).map(normalize).filter(Boolean))];
    const known = new Set(tests.map((test) => normalize(test.file)));
    const selected = new Set();
    for (const path of clean) if (known.has(path)) selected.add(path);
    const code = clean.filter((path) => !isDocumentationPath(path));
    const mentions = code.flatMap(mentionsFor);
    for (const test of tests) {
        if (mentions.some((mention) => test.text.includes(mention))) selected.add(normalize(test.file));
    }
    if (clean.some((path) => path.startsWith("supabase/migrations/"))) MIGRATION_GUARDS.forEach((file) => known.has(file) && selected.add(file));
    if (code.length > 0) ALWAYS_WITH_CODE.forEach((file) => known.has(file) && selected.add(file));
    return [...selected].sort();
};

/** Lo que pide cada tipo de cambio, para imprimirlo al final de test:afectadas. */
export const CHANGE_KIND_ADVICE = Object.freeze({
    documentacion: "Solo documentación: no hace falta correr nada en local. «Verificación» corre igual en el PR, y no se espera a Codex.",
    pantalla: "Pantalla: además de estas pruebas, `npm run typecheck` y `npm run build`. No se espera a Codex: sus comentarios se leen al llegar.",
    nucleo: "Núcleo: además de estas pruebas, `npm run typecheck` (y `npm run typecheck:functions` si cambió una función). Se espera a Codex y se prueba en pruebas.",
});
