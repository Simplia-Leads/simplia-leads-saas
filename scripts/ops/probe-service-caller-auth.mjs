#!/usr/bin/env node
/**
 * Sonda tras desplegar las funciones que llaman los cron (SERVICE_CALLER_FUNCTIONS de
 * scripts/pruebas/project-setup-plan.mjs; docs/operacion/ENTORNO_DE_PRUEBAS.md §9.6 y «Fase 4»):
 *
 * - token-inventado: un JWT con los claims de `service_role` del proyecto y otra firma → 401 en cada una;
 * - llave-publica: la llave pública del navegador (`anon` o `sb_publishable_…`), que cualquiera saca del sitio → 401
 *   en cada una. Hasta el 2026-12-11 cuatro funciones de cron la aceptaban (send-scheduled-reports con
 *   `{"force": true}` reenviaba los reportes de todos los negocios);
 * - llave-de-servicio: la llave de servicio del entorno entra en un ensayo de meta-capi-sweeper, que no tiene efectos.
 *
 * Sin --env lee producción; con --env=pruebas, el proyecto de pruebas (scripts/lib/environment.mjs). Las llaves van
 * como las manda cada quien: una `sb_…` solo en `apikey`, un JWT en `apikey` y `Authorization`. Solo imprime códigos
 * HTTP y el texto de error, nunca llaves ni datos. Cada cuerpo es seguro aunque una función lo aceptara por error: a lo
 * sumo hace lo que su cron ya hace solo, en ensayo (`dryRun`) o sobre un id que no existe.
 * Sale con código 1 si alguna respuesta no es la esperada. Su última línea, `{"done":true,"checks":N,"failed":M}`, solo
 * sale si corrió todas las pruebas: scripts/publicar.mjs la exige.
 *
 * Uso: node scripts/ops/probe-service-caller-auth.mjs [--env=pruebas] [--solo=<función>] [--sin-positivo]
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { resolveScriptEnvironment, supabaseKeyHeaders } from "../lib/environment.mjs";

const NO_ORG = "00000000-0000-0000-0000-000000000000";

/** Una entrada por cada función de SERVICE_CALLER_FUNCTIONS (tests/features/serviceCallerAuth.test.mjs lo exige). */
export const PROBE_TARGETS = [
    ["archive-onboarding-live-data", {}],
    ["bot-delivery-worker", { deliveryId: NO_ORG }],
    ["campaign-dispatch-worker", {}],
    ["chatwoot-sync", { organization_id: NO_ORG }],
    ["cleanup-expired-trials", { audit_only: true, organization_id: NO_ORG }],
    ["cron-heartbeat-monitor", {}],
    ["lead-attend-reminder-sweep", { dryRun: true }],
    ["lead-file-maintenance-api", {}],
    ["marketing-api", { action: "sweep_scheduled_campaigns" }],
    ["meta-capi-sweeper", { dryRun: true, organizationId: NO_ORG }],
    ["operational-reminders-sweep", {}],
    ["partners-api", { action: "cron_flag_third_paid_period" }],
    ["payments-onboarding-api", { action: "generate_pending_invoices", dryRun: true, limit: 1 }],
    ["provider-status-api", { action: "sync" }],
    ["qualification-handoff-dispatcher", { requestId: NO_ORG }],
    ["send-billing-reminders", { dryRun: true }],
    ["send-scheduled-reports", { ids: [NO_ORG] }],
    ["support-api", { action: "support_sla_sweep", dryRun: true }],
];

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/** Un JWT que dice ser la `service_role` del proyecto, con una firma inventada. */
export const forgedServiceToken = (supabaseRef, now = Date.now()) => {
    const iat = Math.floor(now / 1000);
    const claims = { iss: "supabase", ref: supabaseRef, role: "service_role", iat, exp: iat + 3600 };
    return `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url(claims)}.${b64url("firma-inventada")}`;
};

const call = async (base, name, headers, body) => {
    const response = await fetch(`${base}/${name}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    let summary;
    try {
        const json = JSON.parse(text);
        summary = JSON.stringify({ ok: json.ok ?? json.success, error: json.error ?? json.message ?? json.msg, skipped: json.skipped, reason: json.reason });
    } catch {
        summary = text.slice(0, 80);
    }
    return { status: response.status, summary };
};

const main = async (args) => {
    const option = (name, fallback) => (args.find((arg) => arg.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).slice(name.length + 3);
    const only = option("solo", "");
    if (only && !PROBE_TARGETS.some(([name]) => name === only)) {
        console.error(`--solo=${only} no es una de las funciones que llaman los cron.`);
        return 1;
    }
    const environment = resolveScriptEnvironment({ argv: args, writes: false });
    const base = `${environment.requireSupabaseUrl()}/functions/v1`;
    const forged = forgedServiceToken(environment.supabaseRef);
    const publicKey = environment.publicKey();

    let failures = 0;
    let checks = 0;
    const report = (probe, name, expected, result) => {
        checks += 1;
        if (result.status !== expected) failures += 1;
        console.log(JSON.stringify({ probe, name, expected, ...result, ok: result.status === expected }));
    };
    for (const [name, body] of PROBE_TARGETS.filter(([name]) => !only || name === only)) {
        report("token-inventado", name, 401, await call(base, name, { Authorization: `Bearer ${forged}`, apikey: forged }, body));
        report("llave-publica", name, 401, await call(base, name, supabaseKeyHeaders(publicKey), body));
    }
    if (!args.includes("--sin-positivo") && (!only || only === "meta-capi-sweeper")) {
        const body = { dryRun: true, organizationId: NO_ORG };
        const headers = supabaseKeyHeaders(environment.serviceRoleKey());
        report("llave-de-servicio-ensayo", "meta-capi-sweeper", 200, await call(base, "meta-capi-sweeper", headers, body));
    }
    // La última línea dice que la sonda terminó todas sus pruebas. Si se cae a mitad de camino (un tiempo agotado, una
    // llave que no se pudo leer), no la imprime, y quien la lee no puede dar por buenas las que no corrieron.
    console.log(JSON.stringify({ done: true, checks, failed: failures }));
    return failures === 0 ? 0 : 1;
};

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (invokedPath.toLowerCase() === import.meta.url.toLowerCase()) {
    process.exitCode = await main(process.argv.slice(2));
}
