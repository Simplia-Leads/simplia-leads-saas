/**
 * Paridad entre el CHECK de `bre.ai_runs.purpose` (SQL, en migraciones) y los
 * `purpose` que realmente escribe `onboarding-bre-api` (Deno).
 *
 * Por qué existe: la constraint se definió una sola vez en
 * 20260616174635_onboarding_bre_operational_mvp.sql con 5 valores, y el código
 * fue creciendo hasta escribir 7. Los dos huérfanos
 * (`geo_enricher_refresh_on_generate`, `geo_enricher_settings_update`) hacían
 * fallar el paso "Generar" de la configuración inicial y el guardado de sedes
 * en Ajustes → Bot con un 23514 crudo en pantalla. Nada lo detectaba antes de
 * producción: `npm run typecheck`/`typecheck:functions` no leen SQL, y el
 * INSERT solo corre en un camino condicional.
 *
 * La invariante que se protege: TODO purpose que el código escriba debe estar
 * admitido por la constraint. Al revés no: un valor admitido que nadie escribe
 * todavía es inofensivo.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");
const apiSourcePath = path.join(root, "supabase", "functions", "onboarding-bre-api", "index.ts");

/**
 * La constraint vigente es la que define la migración MÁS RECIENTE que la
 * declara: cada una hace `drop constraint if exists` + `add constraint`, así
 * que gana la última en orden de versión (los nombres de archivo empiezan por
 * el timestamp, por eso basta con ordenarlos como texto).
 */
const readAllowedPurposes = () => {
    const declaring = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
        .filter(({ sql }) => /add\s+constraint\s+ai_runs_purpose_check/i.test(sql));

    assert.ok(declaring.length > 0, "Ninguna migración declara ai_runs_purpose_check.");

    const latest = declaring[declaring.length - 1];
    const block = latest.sql.match(
        /add\s+constraint\s+ai_runs_purpose_check\s+check\s*\(\s*purpose\s+in\s*\(([\s\S]*?)\)\s*\)/i,
    );
    assert.ok(block, `No se pudo parsear la lista de ai_runs_purpose_check en ${latest.file}.`);

    const values = [...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
    assert.ok(values.length > 0, `La lista de ai_runs_purpose_check en ${latest.file} salió vacía.`);
    return { file: latest.file, values: new Set(values) };
};

/**
 * Ancla en cualquier escritura a ai_runs — el insert directo o el helper
 * logAiRun() — y lee el literal `purpose:` de ese mismo objeto.
 */
const readWrittenPurposes = () => {
    const source = readFileSync(apiSourcePath, "utf8");
    const anchor = /(?:from\("ai_runs"\)\.insert|logAiRun)\s*\(\s*\{/g;
    const written = new Map();

    for (const match of source.matchAll(anchor)) {
        const window = source.slice(match.index, match.index + 800);
        const purpose = window.match(/purpose:\s*"([^"]+)"/);
        assert.ok(
            purpose,
            `Escritura a ai_runs sin literal purpose reconocible cerca del offset ${match.index}. `
            + "Si se pasó a variable, actualiza este test para seguir cubriendo la paridad.",
        );
        const line = source.slice(0, match.index).split("\n").length;
        if (!written.has(purpose[1])) written.set(purpose[1], line);
    }

    return written;
};

test("todo purpose escrito a bre.ai_runs está admitido por la constraint", () => {
    const allowed = readAllowedPurposes();
    const written = readWrittenPurposes();

    // Guarda anti-vacío: si el anclaje deja de encontrar los call sites, el
    // test pasaría trivialmente y volvería a dejar pasar el bug original.
    assert.ok(
        written.size >= 7,
        `Solo se encontraron ${written.size} purposes en onboarding-bre-api; se esperaban al menos 7. `
        + "El patrón de escritura a ai_runs cambió: revisa el anclaje de este test.",
    );

    const orphans = [...written.entries()]
        .filter(([purpose]) => !allowed.values.has(purpose))
        .map(([purpose, line]) => `  - "${purpose}" (index.ts:${line})`);

    assert.equal(
        orphans.length,
        0,
        `Estos purpose los escribe onboarding-bre-api pero ${allowed.file} no los admite:\n`
        + `${orphans.join("\n")}\n`
        + "Añádelos al CHECK en una migración nueva, o el INSERT fallará con 23514 en producción.",
    );
});

test("los purpose de los dos geo enrichers condicionales siguen cubiertos", () => {
    // Regresión explícita del bug: son los dos que solo corren en caminos
    // condicionales (refresco de referencias al generar, y edición de sedes
    // desde Ajustes), así que son los que más fácil se escapan a la prueba
    // manual — justamente por eso llegaron rotos a producción.
    const allowed = readAllowedPurposes();
    for (const purpose of ["geo_enricher_refresh_on_generate", "geo_enricher_settings_update"]) {
        assert.ok(allowed.values.has(purpose), `ai_runs_purpose_check dejó de admitir "${purpose}".`);
    }
});

test("Generar no repite el Geo Enricher por campos opcionales ausentes", () => {
    const source = readFileSync(
        path.join(root, "supabase/functions/onboarding-bre-api/index.ts"),
        "utf8",
    );

    assert.match(
        source,
        /\.in\("purpose", \["geo_enricher", "geo_enricher_refresh_on_generate", "geo_enricher_settings_update"\]\)/,
        "generate_bot_version debe decidir con evidencia de corridas del Geo Enricher.",
    );
    assert.match(
        source,
        /\^Resumen geográfico:/,
        "Debe reconocer la evidencia legacy de corridas que no pudieron registrar ai_runs.",
    );
    assert.doesNotMatch(
        source,
        /const shouldRefreshReferences = [^;]*Parroquia o barrio:/,
        "No debe decidir el refresco por campos geográficos opcionales que pueden quedar vacíos.",
    );
});
