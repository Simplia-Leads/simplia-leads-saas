/**
 * Todo job de pg_cron debe dejar latido: net.http_post sale «succeeded» aunque la
 * función falle, así que sin latido un cron puede estar muerto sin que nadie lo sepa.
 * Ver docs/operacion/CONFIABILIDAD_CRON_Y_SOPORTE.md.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith(".ts") && entry.name !== "database.types.ts" ? [full] : [];
});
const migrations = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort()
    .map((file) => readFileSync(path.join(migrationsDir, file), "utf8"));
const functionsSource = walk(path.join(root, "supabase", "functions")).map((file) => readFileSync(file, "utf8")).join("\n");
const sql = migrations.join("\n");

const scheduled = new Set();
for (const text of migrations) {
    for (const match of text.matchAll(/cron\.schedule\(\s*'([^']+)'/g)) scheduled.add(match[1]);
    for (const match of text.matchAll(/cron\.unschedule\(\s*'([^']+)'/g)) {
        const after = text.slice(match.index);
        if (!new RegExp("cron\\.schedule\\(\\s*'" + match[1] + "'").test(after)) scheduled.delete(match[1]);
    }
}
// Se vigila a sí mismo desde fuera (healthchecks.io), no puede reportar su propia caída.
scheduled.delete("cron-heartbeat-monitor");
// Sigue en una migración antigua, pero ya no existe en cron.job (comprobado en vivo el 2026-11-06).
scheduled.delete("cleanup-stale-checkout-requests");

const missing = [...scheduled].filter((name) => {
    const quoted = new RegExp("[\"']" + name + "[\"']");
    return !quoted.test(functionsSource.replaceAll("/functions/v1/" + name, "")) && !new RegExp("record_cron_heartbeat\\([^)]*'" + name + "'").test(sql);
});
assert.deepEqual(missing, [], "crons sin latido: " + missing.join(", "));
assert.ok(scheduled.size >= 20, "la prueba no encontró los crons");
console.log("ok - los " + scheduled.size + " crons dejan latido");
