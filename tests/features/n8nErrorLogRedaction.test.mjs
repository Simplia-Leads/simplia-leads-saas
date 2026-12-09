/**
 * Ningún error de n8n se guarda con credenciales en claro.
 *
 * Por qué existe: «Technical Support Simplia Leads» guarda en `public.n8n_error_logs.error_payload` el payload entero
 * del Error Trigger, y cuando falla un nodo HTTP n8n incluye el pedido con sus encabezados. Hasta el 2026-12-09 había 4
 * filas con `execution.error.context.request.headers.api_access_token` (el token de Chatwoot del negocio) en claro.
 * `20261209140000_n8n_error_logs_redact_secrets.sql` pone un disparador que limpia todo lo que entra a la tabla y a su
 * archivo `cw.n8n_error_logs` (docs/operacion/INCIDENTE_CREDENCIALES_EN_ERRORES_N8N_2026-12-09.md).
 *
 * El comportamiento se probó en Postgres 17 (cada caso, la limpieza de filas viejas, el camino de falla, los permisos).
 * Esta prueba vigila lo que puede romperse sin que nadie lo note:
 * - que el disparador siga cubriendo inserción y actualización en las dos tablas, sin poder bloquear el insert;
 * - que cada encabezado que mandan los flujos versionados lo reconozca la regla de claves sensibles. Un flujo que
 *   empiece a mandar `x-algo-nuevo` con una credencial hace fallar esta prueba hasta que la regla lo cubra.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MIGRATION = path.join(root, "supabase", "migrations", "20261209140000_n8n_error_logs_redact_secrets.sql");
const WORKFLOWS_DIR = path.join(root, "n8n", "workflows");
const sql = readFileSync(MIGRATION, "utf8");
const normalized = sql.replace(/\s+/g, " ").toLowerCase();

/** Encabezados que nunca llevan una credencial. Todo otro encabezado de un flujo debe ser «sensible». */
const NON_SECRET_HEADERS = new Set(["content-type", "accept"]);

const sensitiveKeyRegex = () => {
    const match = sql.match(/p_key ~\* '([^']+)'/);
    assert.ok(match, "is_sensitive_log_key debe comparar con una sola expresión regular literal");
    return new RegExp(match[1], "i");
};

/** Nombres de encabezado que mandan los flujos versionados: parámetros, jsonHeaders y nodos Code. */
const workflowHeaderNames = () => {
    const names = new Map();
    const add = (name, where) => {
        const clean = String(name ?? "").replace(/^=/, "").trim();
        if (!clean || clean.includes("{{")) return;
        names.set(clean, where);
    };
    for (const file of readdirSync(WORKFLOWS_DIR).filter((name) => name.endsWith(".json"))) {
        const workflow = JSON.parse(readFileSync(path.join(WORKFLOWS_DIR, file), "utf8"));
        for (const node of workflow.nodes ?? []) {
            const where = `${file} → ${node.name}`;
            const parameters = node.parameters ?? {};
            for (const item of parameters.headerParameters?.parameters ?? []) add(item.name, where);
            if (typeof parameters.jsonHeaders === "string") {
                for (const match of parameters.jsonHeaders.matchAll(/"([A-Za-z0-9_-]+)"\s*:/g)) add(match[1], where);
            }
            const code = parameters.jsCode ?? parameters.functionCode ?? "";
            for (const match of code.matchAll(/['"]((?:x-[a-z0-9-]+)|authorization|apikey|api_access_token|api[_-]key)['"]\s*:/gi)) {
                add(match[1], where);
            }
        }
    }
    return names;
};

test("el disparador cubre inserción y actualización en la tabla viva y en su archivo", () => {
    for (const table of ["public.n8n_error_logs", "cw.n8n_error_logs"]) {
        assert.ok(
            normalized.includes(
                `create trigger redact_secrets before insert or update of error_payload, error_message on ${table} ` +
                    "for each row execute function public.redact_n8n_error_log_secrets();",
            ),
            `falta el disparador en ${table}`,
        );
        assert.ok(normalized.includes(`drop trigger if exists redact_secrets on ${table};`), `falta el drop previo en ${table}`);
    }
});

test("el disparador nunca bloquea el insert ni guarda un payload sin limpiar", () => {
    const body = normalized.slice(normalized.indexOf("create or replace function public.redact_n8n_error_log_secrets()"));
    assert.match(body, /security definer set search_path = pg_catalog/, "debe correr como su dueño, con search_path fijo");
    assert.match(
        body,
        /new\.error_payload := public\.redact_sensitive_jsonb\(new\.error_payload\); exception when others then .*?new\.error_payload := jsonb_build_object\('redaction_failed', true\);/,
        "si limpiar el payload falla, se guarda un marcador, nunca el original",
    );
    assert.match(
        body,
        /new\.error_message := public\.redact_sensitive_text\(new\.error_message\); exception when others then new\.error_message := '/,
        "si limpiar el mensaje falla, se guarda un texto fijo, nunca el original",
    );
});

test("las filas ya guardadas se limpian en la misma migración, en las dos tablas", () => {
    for (const table of ["public.n8n_error_logs", "cw.n8n_error_logs"]) {
        assert.ok(
            normalized.includes(
                `update ${table} set error_payload = public.redact_sensitive_jsonb(error_payload), ` +
                    "error_message = public.redact_sensitive_text(error_message) " +
                    "where error_payload is distinct from public.redact_sensitive_jsonb(error_payload) " +
                    "or error_message is distinct from public.redact_sensitive_text(error_message);",
            ),
            `falta la limpieza de ${table}`,
        );
    }
});

test("nadie fuera de la base puede llamar a las funciones de limpieza", () => {
    for (const signature of [
        "public.is_sensitive_log_key(text)",
        "public.redact_sensitive_text(text)",
        "public.redact_sensitive_jsonb(jsonb, boolean)",
        "public.redact_n8n_error_log_secrets()",
    ]) {
        assert.ok(
            normalized.includes(`revoke all on function ${signature} from public, anon, authenticated;`),
            `falta revocar ${signature}`,
        );
    }
    assert.ok(!/grant[^;]*\bto\b[^;]*\b(anon|authenticated)\b/.test(normalized), "ninguna función se concede a anon ni a authenticated");
});

test("la regla de claves sensibles reconoce las credenciales y deja pasar lo demás", () => {
    const sensitive = sensitiveKeyRegex();
    for (const key of [
        "api_access_token", "Authorization", "x-bot-runtime-secret", "apikey", "X-Api-Key", "access_token",
        "refresh_token", "client_secret", "password", "set-cookie", "x-simplia-signature", "private_key",
        "x-simplia-key", "key", "pass", "auth", "x-custom-auth", "basic_auth", "=api_access_token",
    ]) {
        assert.ok(sensitive.test(key), `${key} debería ser sensible`);
    }
    for (const key of [
        "content-type", "accept", "uri", "method", "name", "value", "id", "monkey", "keyboard", "body", "url",
        "message", "httpCode", "credentials", "httpHeaderAuth", "description", "stack", "workflow_name",
    ]) {
        assert.ok(!sensitive.test(key), `${key} no debería ser sensible`);
    }
});

test("cada encabezado que mandan los flujos versionados lo cubre la regla", () => {
    const sensitive = sensitiveKeyRegex();
    const headers = workflowHeaderNames();
    assert.ok(headers.has("api_access_token"), "los flujos mandan api_access_token: si ya no, revisa cómo se lee el encabezado");
    const uncovered = [...headers.entries()]
        .filter(([name]) => !NON_SECRET_HEADERS.has(name.toLowerCase()) && !sensitive.test(name))
        .map(([name, where]) => `${name} (${where})`);
    assert.deepEqual(
        uncovered,
        [],
        "encabezados que la limpieza no reconocería como credencial: agrégalos a is_sensitive_log_key o, si de verdad no " +
            "llevan una credencial, a NON_SECRET_HEADERS",
    );
});

test("el flujo de errores escribe en la tabla que tiene el disparador", () => {
    const writers = [];
    for (const file of readdirSync(WORKFLOWS_DIR).filter((name) => name.endsWith(".json"))) {
        const workflow = JSON.parse(readFileSync(path.join(WORKFLOWS_DIR, file), "utf8"));
        for (const node of workflow.nodes ?? []) {
            const query = String(node.parameters?.query ?? "");
            if (/n8n_error_logs/i.test(query)) writers.push({ file, node: node.name, query });
        }
    }
    assert.ok(writers.length > 0, "algún flujo debe guardar los errores");
    for (const writer of writers) {
        assert.match(writer.query, /insert into public\.n8n_error_logs\b/i, `${writer.file} → ${writer.node} escribe fuera de la tabla vigilada`);
    }
});
