/**
 * `x-acting-for-user` (a nombre de qué miembro registra Simplia en «Entrar como administrador», 2026-12-01) solo
 * puede ir a destinos que lo admitan en su CORS. Si el navegador lo manda a una Edge Function que no lo tiene en
 * `Access-Control-Allow-Headers`, el preflight falla y TODA llamada a esa función desde view-as se rompe, sin
 * ningún error en el código. Este test compara la lista del frontend con el CORS de cada función.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import createJiti from "jiti";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const jiti = createJiti(import.meta.url, { alias: { "@": path.join(root, "src") } });
const {
    ACTING_FOR_EDGE_FUNCTIONS,
    ACTING_FOR_HEADER,
    ACTING_FOR_RPCS,
    shouldAttachActingForHeader,
} = jiti("../../src/lib/adminViewContext.ts");
const deno = jiti("../../supabase/functions/_shared/lead-actor.ts");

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

test("el frontend y las funciones usan el mismo nombre de encabezado", () => {
    assert.equal(ACTING_FOR_HEADER, deno.ACTING_FOR_HEADER);
});

test("cada función que recibe el encabezado lo admite en su CORS", () => {
    for (const fn of ACTING_FOR_EDGE_FUNCTIONS) {
        const source = fs.readFileSync(path.join(root, "supabase", "functions", fn, "index.ts"), "utf8");
        const allowHeaders = source.match(/"Access-Control-Allow-Headers":\s*[`"]([^`"]+)[`"]/)?.[1] ?? "";
        assert.ok(
            allowHeaders.includes(ACTING_FOR_HEADER) || allowHeaders.includes("${ACTING_FOR_HEADER}"),
            `${fn}: falta ${ACTING_FOR_HEADER} en Access-Control-Allow-Headers`,
        );
        assert.match(source, /decideLeadActor(ForLead)?\(/, `${fn}: recibe el encabezado pero no decide el actor`);
    }
});

test("solo esos destinos lo reciben", () => {
    const base = "https://x.supabase.co";
    assert.equal(shouldAttachActingForHeader(`${base}/functions/v1/chatwoot-proxy`), true);
    assert.equal(shouldAttachActingForHeader(`${base}/functions/v1/onboarding-bre-api`), true);
    assert.equal(shouldAttachActingForHeader(`${base}/rest/v1/rpc/${ACTING_FOR_RPCS[0]}`), true);
    // Funciones que NO lo admiten: mandárselo rompería su preflight.
    assert.equal(shouldAttachActingForHeader(`${base}/functions/v1/campaigns-api`), false);
    assert.equal(shouldAttachActingForHeader(`${base}/functions/v1/organization-integrations-api`), false);
    assert.equal(shouldAttachActingForHeader(`${base}/rest/v1/rpc/leads_to_attend`), false);
    assert.equal(shouldAttachActingForHeader(`${base}/rest/v1/organization_action_log`), false);
});

test("la RPC que lo recibe lo lee y valida en la base", () => {
    const dir = path.join(root, "supabase", "migrations");
    const latest = fs.readdirSync(dir).sort()
        .filter((file) => fs.readFileSync(path.join(dir, file), "utf8").includes("create or replace function cw.save_manual_sale_v2("))
        .pop();
    const sql = fs.readFileSync(path.join(dir, latest), "utf8");
    assert.match(sql, /lead_acting_for_member\(p_organization_id\)/, `${latest}: la venta manual no resuelve el miembro`);
});

// Módulo Aprobaciones, fase 8 (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): se registra aquí porque package.json no se toca.
await import("./approvalsModule.test.mjs");
