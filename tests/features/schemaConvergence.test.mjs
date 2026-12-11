/**
 * Una base nueva sale igual que producción (docs/operacion/ENTORNO_DE_PRUEBAS.md §12, «Comparación de esquemas»).
 *
 * El 2026-12-11 se armó el proyecto de pruebas aplicando todas las migraciones sobre una base vacía y se comparó
 * su catálogo con el de producción. Salieron cuatro clases de diferencias, y cada una tiene aquí su guarda:
 *   1. Fin de línea: con core.autocrlf=true, las migraciones salían con CRLF y `supabase db push` metió "\r" en
 *      214 de 214 funciones, en los comandos de cron y en el texto legal sembrado.
 *   2. Tablas sin RLS: producción la enciende sola con el disparador `ensure_rls` (opción del panel de Supabase);
 *      una base nueva no lo tenía y public.n8n_lead_payments_sent quedó sin RLS.
 *   3. El espejo cw.* del archivo diario: `archive-onboarding-live-data` copia `select *` de cada tabla de public a
 *      su espejo. Una columna nueva en public que no llega a cw rompe el archivo (PGRST204). Pasó con
 *      scheduled_appointments.lead_payment_intent_id: 2922 corridas fallidas en 30 días.
 *   4. Ese fallo no avisó porque el latido daba «éxito» si al menos un negocio archivaba.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const CONVERGENCE = "20261211130000_converge_schema_with_production.sql";

const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, raw: readFileSync(join(MIGRATIONS_DIR, name), "utf8") }));

// Sin comentarios: un aviso en un comentario no es código.
const code = (text) => text.replace(/--[^\n]*/g, "");

const IDENT = `"?[a-z_][a-z0-9_]*"?`;
const unquote = (name) => name.replace(/"/g, "").toLowerCase();

/** Corta una lista por las comas de primer nivel (fuera de paréntesis). */
const splitTopLevel = (body) => {
    const items = [];
    let depth = 0;
    let current = "";
    for (const char of body) {
        if (char === "(") depth += 1;
        if (char === ")") depth -= 1;
        if (char === "," && depth === 0) {
            items.push(current);
            current = "";
        } else {
            current += char;
        }
    }
    if (current.trim()) items.push(current);
    return items.map((item) => item.trim()).filter(Boolean);
};

/** Devuelve el texto entre el paréntesis que abre en `openIndex` y el que lo cierra. */
const balanced = (text, openIndex) => {
    let depth = 0;
    for (let index = openIndex; index < text.length; index += 1) {
        if (text[index] === "(") depth += 1;
        if (text[index] === ")") {
            depth -= 1;
            if (depth === 0) return text.slice(openIndex + 1, index);
        }
    }
    return text.slice(openIndex + 1);
};

const literals = (expression) => new Set([...expression.matchAll(/'([^']*)'/g)].map((match) => match[1]));

const TABLE_ITEM_KEYWORDS = new Set(["constraint", "primary", "unique", "check", "foreign", "exclude", "like"]);

/**
 * Modelo de las tablas que dejan las migraciones en una base vacía: columnas y CHECK por nombre.
 * Lee `create table`, `drop table` y `alter table … add/drop column|constraint`, también dentro de bloques `do`.
 * No resuelve SQL dinámico con `%I`: lo que una migración agrega así a public y a cw a la vez (archive_changed_at)
 * queda fuera de los dos lados por igual.
 */
const buildSchemaModel = (files) => {
    const tables = new Map();
    for (const { raw } of files) {
        for (const statement of code(raw).split(";")) {
            const text = statement.toLowerCase();

            const create = text.match(
                new RegExp(`create\\s+(?:unlogged\\s+)?table\\s+(if\\s+not\\s+exists\\s+)?(?:(${IDENT})\\.)?(${IDENT})\\s*\\(`),
            );
            if (create && !/create\s+(?:global\s+|local\s+)?temp(?:orary)?\s/.test(text)) {
                const key = `${unquote(create[2] ?? "public")}.${unquote(create[3])}`;
                if (create[1] && tables.has(key)) continue;
                const body = balanced(text, create.index + create[0].length - 1);
                const columns = new Set();
                const checks = new Map();
                const table = unquote(create[3]);
                for (const item of splitTopLevel(body)) {
                    const first = item.split(/\s+/)[0];
                    if (TABLE_ITEM_KEYWORDS.has(first)) {
                        const named = item.match(new RegExp(`^constraint\\s+(${IDENT})\\s+check\\s*\\(`));
                        if (named) checks.set(unquote(named[1]), literals(balanced(item, named[0].length - 1)));
                        continue;
                    }
                    const column = unquote(first);
                    columns.add(column);
                    const inline = item.match(/\scheck\s*\(/);
                    if (inline) checks.set(`${table}_${column}_check`, literals(balanced(item, inline.index + inline[0].length - 1)));
                }
                tables.set(key, { columns, checks });
                continue;
            }

            const drop = text.match(new RegExp(`drop\\s+table\\s+(?:if\\s+exists\\s+)?(?:(${IDENT})\\.)?(${IDENT})`));
            if (drop) {
                tables.delete(`${unquote(drop[1] ?? "public")}.${unquote(drop[2])}`);
                continue;
            }

            const alter = text.match(
                new RegExp(`alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(?:(${IDENT})\\.)?(${IDENT})\\s`),
            );
            if (!alter) continue;
            const model = tables.get(`${unquote(alter[1] ?? "public")}.${unquote(alter[2])}`);
            if (!model) continue;
            const actions = text.slice(alter.index + alter[0].length);
            for (const action of splitTopLevel(actions)) {
                const addColumn = action.match(new RegExp(`^add\\s+column\\s+(?:if\\s+not\\s+exists\\s+)?(${IDENT})`));
                if (addColumn) model.columns.add(unquote(addColumn[1]));
                const dropColumn = action.match(new RegExp(`^drop\\s+column\\s+(?:if\\s+exists\\s+)?(${IDENT})`));
                if (dropColumn) model.columns.delete(unquote(dropColumn[1]));
                const dropConstraint = action.match(new RegExp(`^drop\\s+constraint\\s+(?:if\\s+exists\\s+)?(${IDENT})`));
                if (dropConstraint) model.checks.delete(unquote(dropConstraint[1]));
                const addCheck = action.match(new RegExp(`^add\\s+constraint\\s+(${IDENT})\\s+check\\s*\\(`));
                if (addCheck) model.checks.set(unquote(addCheck[1]), literals(balanced(action, addCheck[0].length - 1)));
            }
        }
    }
    return tables;
};

const archiveSource = readFileSync(join(ROOT, "supabase/functions/archive-onboarding-live-data/index.ts"), "utf8");
const ARCHIVED_TABLES = [...archiveSource.match(/const SOURCE_TABLES = \[([^\]]+)\]/)[1].matchAll(/"([a-z0-9_]+)"/g)]
    .map((match) => match[1]);

const mirrorGaps = (files) => {
    const model = buildSchemaModel(files);
    const gaps = [];
    for (const table of ARCHIVED_TABLES) {
        const source = model.get(`public.${table}`);
        const mirror = model.get(`cw.${table}`);
        assert.ok(source && mirror, `el modelo no encontró public.${table} o cw.${table}`);
        for (const column of source.columns) {
            if (!mirror.columns.has(column)) gaps.push(`cw.${table} no tiene la columna ${column}`);
        }
        for (const [name, values] of source.checks) {
            const mirrored = mirror.checks.get(name);
            if (!mirrored) continue;
            const missing = [...values].filter((value) => !mirrored.has(value));
            if (missing.length > 0) gaps.push(`cw.${table}.${name} no acepta ${missing.join(", ")}`);
        }
    }
    return gaps;
};

test("las migraciones se sacan con LF: .gitattributes lo fija y el disco lo cumple", () => {
    const attributes = readFileSync(join(ROOT, ".gitattributes"), "utf8");
    assert.match(attributes, /^supabase\/migrations\/\*\.sql\s+text\s+eol=lf\s*$/m);

    const withCrlf = migrations.filter(({ raw }) => raw.includes("\r")).map(({ name }) => name);
    assert.deepEqual(
        withCrlf,
        [],
        "Estas migraciones están con CRLF en tu copia y `db push` metería \"\\r\" en la base. Sin cambios pendientes en "
            + "supabase/migrations, reescríbelas con: git ls-files -z supabase/migrations | xargs -0 rm -f && "
            + "git checkout -- supabase/migrations",
    );
});

const tablesWithoutRls = (files) => {
    const model = buildSchemaModel(files);
    const sources = files.map(({ raw }) => code(raw).toLowerCase());
    const direct = (schema, table) => new RegExp(
        `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?"?${schema}"?\\.\\"?${table}"?\\s+enable\\s+row\\s+level\\s+security`,
    );
    const viaLoop = (schema, table) => (source) =>
        new RegExp(`${schema}\\.%i\\s+enable\\s+row\\s+level\\s+security`).test(source) && source.includes(`'${table}'`);

    const tables = [...model.keys()].filter((key) => /^(public|cw|bre)\./.test(key));
    const missing = tables.filter((key) => {
        const [schema, table] = key.split(".");
        return !sources.some((source) => direct(schema, table).test(source) || viaLoop(schema, table)(source));
    });
    return { tables, missing };
};

test("toda tabla que dejan las migraciones tiene RLS encendida por una migración", () => {
    const { tables, missing } = tablesWithoutRls(migrations);
    assert.ok(tables.length > 150, `el modelo vio solo ${tables.length} tablas: revisa el lector de migraciones`);
    assert.deepEqual(missing, [], "Cada tabla nueva lleva `alter table … enable row level security` en su migración.");
});

test("sin la migración de convergencia, la guarda de RLS encuentra la tabla que producción cubría con ensure_rls", () => {
    const { missing } = tablesWithoutRls(migrations.filter(({ name }) => name < CONVERGENCE));
    assert.deepEqual(missing, ["public.n8n_lead_payments_sent"]);
});

test("el espejo cw.* tiene toda columna y todo valor de CHECK de su tabla de public", () => {
    assert.deepEqual(ARCHIVED_TABLES, ["n8n_error_logs", "n8n_chat_histories", "n8n_followups_sent", "scheduled_appointments"]);
    assert.deepEqual(mirrorGaps(migrations), []);
});

test("sin la migración de convergencia, la guarda del espejo encuentra los huecos que tuvo producción", () => {
    const before = migrations.filter(({ name }) => name < CONVERGENCE);
    const gaps = mirrorGaps(before);
    for (const expected of [
        "cw.scheduled_appointments no tiene la columna lead_payment_intent_id",
        "cw.scheduled_appointments.scheduled_appointments_status_check no acepta pending_payment",
        "cw.n8n_followups_sent no tiene la columna status",
        "cw.n8n_followups_sent no tiene la columna skip_reason",
        "cw.n8n_followups_sent no tiene la columna error_message",
    ]) {
        assert.ok(gaps.includes(expected), `falta el hueco esperado: ${expected}\n${gaps.join("\n")}`);
    }
});

test("la migración de convergencia no cambia nada de producción fuera del espejo cw.*", () => {
    const sql = code(migrations.find(({ name }) => name === CONVERGENCE).raw).toLowerCase();

    // public.n8n_chat_histories solo se reconstruye en una base nueva: producción ya tiene session_id.
    const reshape = sql.slice(sql.indexOf("do $$"), sql.indexOf("end\n$$;"));
    assert.match(reshape, /column_name = 'session_id'\s*\)\s*then\s*return;/);
    assert.ok(reshape.indexOf("return;") < reshape.indexOf("drop column id"), "el retorno va antes de soltar id");

    // Lo demás de public es idempotente.
    assert.match(sql, /drop column if exists location_name/);
    for (const match of sql.matchAll(/add column (?!if not exists)([a-z_]+)/g)) {
        assert.ok(reshape.includes(match[0]), `«${match[0]}» fuera del bloque guardado necesita if not exists`);
    }
    assert.match(sql, /if not exists \(select 1 from pg_event_trigger where evtname = 'ensure_rls'\)/);
    assert.match(sql, /p\.proname = 'rls_auto_enable'/);
    assert.match(sql, /revoke all on function public\.rls_auto_enable\(\) from public, anon, authenticated/);
    assert.doesNotMatch(sql, /create or replace function public\.rls_auto_enable/);
});

test("el latido del archivo falla si falla cualquier negocio", () => {
    assert.match(archiveSource, /const failures = results\.filter\(\(result\) => result\.status === "error"\);/);
    assert.match(archiveSource, /const heartbeatSuccess = failures\.length === 0;/);
    assert.doesNotMatch(archiveSource, /results\.some\(\(result\) => result\.status !== "error"\)/);
});

test("ningún job da su latido por bueno con que un solo elemento salga bien", () => {
    const functionsDir = join(ROOT, "supabase", "functions");
    const offenders = readdirSync(functionsDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
        .flatMap((entry) => {
            let source = "";
            try {
                source = readFileSync(join(functionsDir, entry.name, "index.ts"), "utf8");
            } catch {
                return [];
            }
            return /heartbeat\w*\s*=[^;]*\.some\(/i.test(source) ? [entry.name] : [];
        });
    assert.deepEqual(offenders, []);
});
