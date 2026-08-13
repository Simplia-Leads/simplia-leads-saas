/**
 * Paridad a CUATRO bandas de las claves de bloque del prompt.
 *
 * La misma lista vive en:
 *   1. el CHECK de `bre.prompt_blocks.block_key` (SQL, en migraciones),
 *   2. `BrePromptBlockKey` (src/features/onboarding-bre/domain/types.ts),
 *   3. `PROMPT_BLOCK_LABELS` (src/features/sales-assistant/domain/botSettings.ts),
 *   4. los `blockKey:` que emite el compilador en onboarding-bre-api.
 *
 * Por qué importa: emitir un bloque que la constraint no admite revienta con un
 * 23514 al generar el bot — exactamente el mismo fallo que ya ocurrió con
 * `bre.ai_runs.purpose` y que nada detectaba antes de producción, porque ni
 * `typecheck` ni `typecheck:functions` leen SQL. Y una clave sin etiqueta sale
 * en el diff de publicación con su nombre técnico crudo delante del cliente.
 *
 * La invariante: todo bloque que el compilador emite está admitido por la
 * constraint, declarado en el tipo del frontend y tiene etiqueta en español.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");

const read = (relative) => readFileSync(path.join(root, relative), "utf8");

/** La constraint vigente es la de la migración más reciente que la declara. */
const readAllowedBlockKeys = () => {
    const declaring = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
        .filter(({ sql }) => /(add\s+constraint\s+prompt_blocks_block_key_check|block_key\s+text\s+not\s+null\s+check)/i.test(sql));

    assert.ok(declaring.length > 0, "Ninguna migración declara las claves de bre.prompt_blocks.");
    const latest = declaring[declaring.length - 1];
    const block = latest.sql.match(/block_key\s+in\s*\(([\s\S]*?)\)/i);
    assert.ok(block, `No se pudo parsear la lista de block_key en ${latest.file}.`);
    const values = [...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
    assert.ok(values.length >= 11, `Solo se leyeron ${values.length} claves en ${latest.file}.`);
    return { file: latest.file, values: new Set(values) };
};

/** Claves que el compilador emite de verdad. */
const readEmittedBlockKeys = () => {
    const source = read("supabase/functions/onboarding-bre-api/index.ts");
    const emitted = new Set([...source.matchAll(/blockKey:\s*"([a-z_]+)"/g)].map((match) => match[1]));
    assert.ok(emitted.size >= 11, `Solo se encontraron ${emitted.size} blockKey emitidos; revisa el anclaje.`);
    return emitted;
};

const readFrontendBlockKeys = () => {
    const source = read("src/features/onboarding-bre/domain/types.ts");
    const block = source.match(/export type BrePromptBlockKey =([\s\S]*?);/);
    assert.ok(block, "No se encontró BrePromptBlockKey.");
    return new Set([...block[1].matchAll(/"([a-z_]+)"/g)].map((match) => match[1]));
};

const readBlockLabels = () => {
    const source = read("src/features/sales-assistant/domain/botSettings.ts");
    const block = source.match(/export const PROMPT_BLOCK_LABELS[\s\S]*?\{([\s\S]*?)\n\};/);
    assert.ok(block, "No se encontró PROMPT_BLOCK_LABELS.");
    return new Set([...block[1].matchAll(/^\s*([a-z_]+):/gm)].map((match) => match[1]));
};

test("todo bloque que emite el compilador está admitido por la constraint", () => {
    const allowed = readAllowedBlockKeys();
    const emitted = readEmittedBlockKeys();

    const orphans = [...emitted].filter((key) => !allowed.values.has(key));
    assert.deepEqual(
        orphans,
        [],
        `onboarding-bre-api emite estos bloques que ${allowed.file} no admite:\n`
        + `${orphans.map((key) => `  - ${key}`).join("\n")}\n`
        + "Añádelos al CHECK en una migración nueva, o el INSERT fallará con 23514 al generar el bot.",
    );
});

test("todo bloque emitido está declarado en el tipo del frontend", () => {
    const emitted = readEmittedBlockKeys();
    const frontend = readFrontendBlockKeys();

    const missing = [...emitted].filter((key) => !frontend.has(key));
    assert.deepEqual(
        missing,
        [],
        `Faltan en BrePromptBlockKey: ${missing.join(", ")}.`,
    );
});

test("todo bloque visible tiene etiqueta en español", () => {
    const emitted = readEmittedBlockKeys();
    const labels = readBlockLabels();

    // `compiled_prompt` se excluye a propósito: es el prompt ya ensamblado y el
    // backend nunca lo manda al navegador (compare_prompt_versions lo filtra).
    const missing = [...emitted].filter((key) => key !== "compiled_prompt" && !labels.has(key));
    assert.deepEqual(
        missing,
        [],
        `Estos bloques saldrían en el diff de publicación con su nombre técnico crudo: ${missing.join(", ")}.`,
    );
});

test("los dos bloques nuevos están en las cuatro listas", () => {
    // Regresión explícita: son los que se añadieron con el catálogo RAG y el
    // árbol de preguntas filtro.
    const allowed = readAllowedBlockKeys();
    const emitted = readEmittedBlockKeys();
    const frontend = readFrontendBlockKeys();
    const labels = readBlockLabels();

    for (const key of ["catalog_block", "qualifying_tree_block"]) {
        assert.ok(allowed.values.has(key), `La constraint no admite ${key}.`);
        assert.ok(emitted.has(key), `El compilador no emite ${key}.`);
        assert.ok(frontend.has(key), `BrePromptBlockKey no declara ${key}.`);
        assert.ok(labels.has(key), `PROMPT_BLOCK_LABELS no etiqueta ${key}.`);
    }
});
