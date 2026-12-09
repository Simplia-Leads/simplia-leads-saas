#!/usr/bin/env node
/**
 * Sonda tras desplegar alguna de las funciones que aceptan al cron con verify_jwt = false
 * (docs/operacion/ENTORNO_DE_PRUEBAS.md §9.6):
 *
 * - un token inventado (los claims de la llave del cron con otra firma) debe recibir 401 en cada una;
 * - la llave real del cron (Vault `chatwoot_sync_jwt`, la misma que SUPABASE_SERVICE_ROLE de .env.qa) debe entrar en
 *   un ensayo de meta-capi-sweeper, que no tiene efectos.
 *
 * El proyecto sale del claim `ref` de la llave: no hay ninguna dirección fija. Solo imprime códigos HTTP y el texto de
 * error, nunca llaves ni datos. Si una función aceptara el token por error, su cuerpo haría a lo sumo lo que su cron ya
 * hace solo: facturas y Meta van en ensayo (`dryRun`), y la limpieza solo audita un negocio que no existe.
 * Sale con código 1 si alguna respuesta no es la esperada.
 *
 * Uso: node scripts/ops/probe-service-caller-auth.mjs [--env-file=.env.qa] [--solo=<función>] [--sin-positivo]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const NO_ORG = "00000000-0000-0000-0000-000000000000";

/** Una entrada por cada función de VERIFY_JWT_OFF_SERVICE_PATHS (tests/features/serviceCallerAuth.test.mjs lo exige). */
export const PROBE_TARGETS = [
    ["cleanup-expired-trials", { audit_only: true, organization_id: NO_ORG }],
    ["marketing-api", { action: "sweep_scheduled_campaigns" }],
    ["meta-capi-sweeper", { dryRun: true, organizationId: NO_ORG }],
    ["partners-api", { action: "cron_flag_third_paid_period" }],
    ["payments-onboarding-api", { action: "generate_pending_invoices", dryRun: true, limit: 1 }],
    ["qualification-handoff-dispatcher", { requestId: NO_ORG }],
];

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

const readCronKey = (envFile) => {
    const line = readFileSync(envFile, "utf8").split(/\r?\n/).find((l) => l.startsWith("SUPABASE_SERVICE_ROLE=")) ?? "";
    return line.slice("SUPABASE_SERVICE_ROLE=".length).trim().replace(/^["']|["']$/g, "");
};

const call = async (base, name, token, body) => {
    const response = await fetch(`${base}/${name}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, apikey: token, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    let summary;
    try {
        const json = JSON.parse(text);
        summary = JSON.stringify({ ok: json.ok ?? json.success, error: json.error, skipped: json.skipped, reason: json.reason });
    } catch {
        summary = text.slice(0, 80);
    }
    return { status: response.status, summary };
};

const main = async (args) => {
    const option = (name, fallback) => (args.find((arg) => arg.startsWith(`--${name}=`)) ?? `--${name}=${fallback}`).slice(name.length + 3);
    const only = option("solo", "");
    const cronKey = readCronKey(option("env-file", ".env.qa"));
    const claims = JSON.parse(Buffer.from(cronKey.split(".")[1] ?? "", "base64url").toString("utf8") || "{}");
    if (claims.role !== "service_role" || !/^[a-z0-9]{20}$/.test(String(claims.ref ?? ""))) {
        console.error("SUPABASE_SERVICE_ROLE no es una llave de servicio legacy con ref de proyecto.");
        return 1;
    }
    const base = `https://${claims.ref}.supabase.co/functions/v1`;
    const forged = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ ...claims, iat: Math.floor(Date.now() / 1000) })}.${b64url("firma-inventada")}`;

    let failures = 0;
    const report = (probe, name, expected, result) => {
        if (result.status !== expected) failures += 1;
        console.log(JSON.stringify({ probe, name, expected, ...result, ok: result.status === expected }));
    };
    for (const [name, body] of PROBE_TARGETS.filter(([name]) => !only || name === only)) {
        report("token-inventado", name, 401, await call(base, name, forged, body));
    }
    if (!args.includes("--sin-positivo") && (!only || only === "meta-capi-sweeper")) {
        const body = { dryRun: true, organizationId: NO_ORG };
        report("llave-del-cron-ensayo", "meta-capi-sweeper", 200, await call(base, "meta-capi-sweeper", cronKey, body));
    }
    return failures === 0 ? 0 : 1;
};

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (invokedPath.toLowerCase() === import.meta.url.toLowerCase()) {
    process.exitCode = await main(process.argv.slice(2));
}
