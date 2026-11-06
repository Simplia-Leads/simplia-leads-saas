/**
 * Guardas del incidente 2026-09-24 (docs/operacion/INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md).
 *
 * Dos Chatwoot self-hosted numeran sus cuentas desde 1, así que un
 * `chatwoot_account_id` NO identifica a un negocio. Estas pruebas estáticas
 * fallan si algún lector vuelve a:
 *  - resolver facturación/auditoría sobre las tablas cw.* legacy (clave
 *    chatwoot_conversation_id a secas, se pisan entre negocios),
 *  - leer por account_id tablas que son únicas por negocio,
 *  - desalinear los dos contadores de WhatsApp facturables.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const migrationsDir = path.join(root, "supabase", "migrations");
const functionsDir = path.join(root, "supabase", "functions");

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

/** Cuerpo de la ÚLTIMA migración que define la función (la vigente). */
const latestFunctionBody = (signaturePrefix) => {
    const files = readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();
    let body = null;
    for (const file of files) {
        const sql = readFileSync(path.join(migrationsDir, file), "utf8");
        const start = sql.indexOf(`create or replace function ${signaturePrefix}`);
        if (start < 0) continue;
        const bodyStart = sql.indexOf("$$", start);
        const bodyEnd = sql.indexOf("$$", bodyStart + 2);
        body = { file, text: sql.slice(bodyStart + 2, bodyEnd) };
    }
    assert.ok(body, `no hay migración que defina ${signaturePrefix}`);
    return body;
};

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith(".ts") && entry.name !== "database.types.ts" ? [full] : [];
});
const sources = [...walk(functionsDir), ...walk(path.join(root, "src"))]
    .map((file) => ({ file: path.relative(root, file), text: readFileSync(file, "utf8") }));

const LEGACY_TABLE = /\bcw\.(messages|conversations_current|conversation_label_events)\b(?!_v2)/;

test("los contadores de WhatsApp y la medición de SQLs leen tablas _v2", () => {
    for (const fn of [
        "public.count_whatsapp_messages(",
        "public.count_whatsapp_messages_for_subscriptions(",
        "public.run_qualified_leads_metering(",
    ]) {
        const { file, text } = latestFunctionBody(fn);
        assert.ok(!LEGACY_TABLE.test(text), `${fn} (${file}) vuelve a leer una tabla cw.* legacy`);
        assert.match(text, /_v2/, `${fn} (${file}) no lee ninguna tabla _v2`);
    }
});

test("la medición de SQLs une por negocio, no por account_id", () => {
    const { file, text } = latestFunctionBody("public.run_qualified_leads_metering(");
    assert.match(text, /dts\.organization_id = oca\.organization_id/, `${file}: dashboard_tag_settings debe unirse por negocio`);
    assert.ok(!/dts\.account_id\s*=/.test(text), `${file}: dashboard_tag_settings unido por account_id`);
    assert.ok(!/ot\.chatwoot_account_id\s*=\s*c\.chatwoot_account_id/.test(text), `${file}: etiquetas del negocio unidas por account_id`);
});

test("los dos contadores de WhatsApp comparten exactamente join y filtros", () => {
    const normalize = (text) => text
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => /^(from|join|on|and|where)\b/.test(line))
        .map((line) => line
            .replace(/\bp_organization_id\b|\bs\.organization_id\b/g, "<ORG>")
            .replace(/\bp_from\b|\bs\.current_period_start\b/g, "<FROM>")
            .replace(/\bp_to\b|\bs\.next_renewal_at\b/g, "<TO>"))
        .filter((line) => !/^from public\.organization_subscriptions/.test(line));
    const single = normalize(latestFunctionBody("public.count_whatsapp_messages(").text);
    const batch = normalize(latestFunctionBody("public.count_whatsapp_messages_for_subscriptions(").text);
    assert.deepEqual(batch, single);
});

test("organization_id_for_chatwoot_account no adivina con una cuenta compartida", () => {
    const { file, text } = latestFunctionBody("public.organization_id_for_chatwoot_account(");
    assert.match(text, /raise exception/i, `${file}: debe fallar si la cuenta pertenece a más de un negocio`);
});

test("ningún código lee por account_id tablas únicas por negocio", () => {
    const offenders = [];
    for (const { file, text } of sources) {
        const re = /\.from\("(meta_capi_configs|meta_ads_configs|dashboard_tag_settings)"\)([\s\S]{0,400}?)(;|\)\s*\n\s*\n)/g;
        let match;
        while ((match = re.exec(text))) {
            if (/\.eq\("account_id"/.test(match[2])) offenders.push(`${file}: ${match[1]}`);
        }
    }
    assert.deepEqual(offenders, []);
});

test("nadie lee la vista legacy cw.commercial_audit_events", () => {
    const offenders = sources
        .filter(({ text }) => /\.from\("commercial_audit_events"\)/.test(text))
        .map(({ file }) => file);
    assert.deepEqual(offenders, []);
});

for (const flow of ["citas", "reuniones"]) {
    const workflow = JSON.parse(readFileSync(new URL(`../../n8n/workflows/${flow}.json`, import.meta.url), "utf8"));
    const node = (name) => workflow.nodes.find((item) => item.name === name);

    // Chatwoot numera las conversaciones por cuenta: sin el negocio en la clave, dos negocios comparten el buffer de mensajes.
    test(`${flow}: la clave de Redis lleva el negocio`, () => {
        for (const [name, field] of [["Save", "list"], ["Get_Messages", "key"], ["Delete storage", "key"]]) {
            assert.match(node(name).parameters[field], /project_id \+ '::' \+ .*conversation_id/, name);
        }
    });

    test(`${flow}: quien manda un enlace o menciona en una historia recibe respuesta`, () => {
        assert.notEqual(node("Answer 5").disabled, true);
        assert.doesNotMatch(node("Answer 5").parameters.jsonBody, /Hasta pronto/, "un enlace a mitad de conversación no es una despedida");
        assert.match(node("Answer 5").parameters.jsonBody, /Cuénteme en un mensaje qué necesita/);
    });
}
