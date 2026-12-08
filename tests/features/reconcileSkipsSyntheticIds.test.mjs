/**
 * La reconciliación de inventario nunca borra leads que no vienen de Chatwoot (migración 20261208100000).
 *
 * La venta manual y la importación de leads guardan filas en cw.* con ids NEGATIVOS. Hasta 2026-12-08,
 * cw.reconcile_conversation_inventory() las marcaba como «faltantes» en cada barrido completo (no aparecen en
 * Chatwoot) y a los dos barridos las borraba: un lead importado o una venta manual desaparecía del dashboard a los
 * ~10 minutos. Esta prueba lee la ÚLTIMA definición de la función en supabase/migrations y falla si alguno de los
 * pasos que marcan o borran deja de exigir id > 0.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const SIGNATURE = "create or replace function cw.reconcile_conversation_inventory(";

const test = (name, fn) => {
    try {
        fn();
        console.log(`ok - ${name}`);
    } catch (error) {
        console.error(`not ok - ${name}`);
        console.error(error);
        process.exitCode = 1;
    }
};

const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");

const latestReconcileBody = () => {
    const latest = fs.readdirSync(migrationsDir).sort()
        .filter((file) => fs.readFileSync(path.join(migrationsDir, file), "utf8").includes(SIGNATURE))
        .pop();
    assert.ok(latest, "ninguna migración define cw.reconcile_conversation_inventory");
    const sql = stripComments(fs.readFileSync(path.join(migrationsDir, latest), "utf8"));
    const start = sql.indexOf(SIGNATURE);
    return { file: latest, body: sql.slice(start, sql.indexOf("$$;", start)) };
};

/** Cada sentencia que marca, entierra o borra, con el guarda que debe llevar. */
const assertSyntheticIdsSurvive = (body) => {
    const statement = (marker) => {
        const start = body.indexOf(marker);
        assert.ok(start >= 0, `falta la sentencia «${marker}»`);
        return body.slice(start, body.indexOf(";", start));
    };
    assert.match(statement("consecutive_missing_scans, last_missing_at"), /c\.chatwoot_conversation_id > 0/,
        "un id negativo no puede ser candidato a «faltante»");
    assert.match(statement("insert into cw.conversation_source_tombstones"), /s\.chatwoot_conversation_id > 0/,
        "un id negativo no puede dejar tombstone");
    assert.match(statement("delete from cw.conversations_current_v2"), /s\.chatwoot_conversation_id > 0/,
        "un id negativo no se borra de conversations_current_v2");
    assert.match(statement("delete from cw.contacts_current_v2"), /contact\.chatwoot_contact_id > 0/,
        "un contacto sintético no se purga por quedarse sin conversación");
};

test("la última definición protege los ids negativos en cada paso que borra", () => {
    const { file, body } = latestReconcileBody();
    assert.ok(file >= "20261208100000", `la definición vigente debería ser la de 20261208100000 o posterior, es ${file}`);
    assertSyntheticIdsSurvive(body);
});

test("la definición anterior (20260820130000) sí los borraba: la prueba detecta el error", () => {
    const old = stripComments(fs.readFileSync(path.join(migrationsDir, "20260820130000_chatwoot_tenant_safe_v2.sql"), "utf8"));
    const start = old.indexOf(SIGNATURE);
    const body = old.slice(start, old.indexOf("$$;", start));
    assert.throws(() => assertSyntheticIdsSurvive(body));
});
