#!/usr/bin/env node
// Refleja en Chatwoot las entradas del Historial que nacieron sin espejo: las que movió la migración de datos
// (20261216110000_lead_history_data_migration.sql, `chatwoot_synced_at` nulo). A cada una le pone su etiqueta de
// salida, `en_historial` y «Seguimiento manual» apagado; la conversación se resuelve solo si salió con una venta.
// No envía mensajes. Es el mismo código que la acción `sync_history_mirror` de lead-workflow-api
// (`_shared/lead-history-mirror.ts`), con la llave de servicio del entorno: la subida no depende de que alguien
// entre a cada negocio. Repetible: lo ya reflejado no se vuelve a tocar (docs/operacion/BANDEJAS_Y_APROBACIONES.md §7).
//
//   node scripts/sync_history_mirror.mjs --env=pruebas                ensayo: cuántas faltan, por negocio y etiqueta
//   node scripts/sync_history_mirror.mjs --env=pruebas --apply        las refleja, en lotes de 50, hasta terminar
//   node scripts/sync_history_mirror.mjs --env=pruebas --org=<uuid>   solo un negocio
//   Producción: --env=produccion --confirmar-produccion, solo con «a producción» (rama main).
// Si no queda ninguna, la última línea es «Nada pendiente.» (scripts/publicar.mjs la lee).
import { createClient } from "@supabase/supabase-js";
import createJiti from "jiti";
import { organizationsWithChatwoot, requireServiceContext, rest, withChatwootToken } from "./lib/organization-chatwoot.mjs";

const jiti = createJiti(import.meta.url);
const { MIRROR_BATCH_MAX, mirrorPendingHistory } = jiti("../supabase/functions/_shared/lead-history-mirror.ts");
const { resolvesConversation } = jiti("../supabase/functions/_shared/lead-workflow-rules.ts");

export const NOTHING_PENDING = "Nada pendiente.";
const PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const apply = process.argv.includes("--apply");
const onlyOrg = process.argv.find((arg) => arg.startsWith("--org="))?.slice(6);
if (onlyOrg && !UUID.test(onlyOrg)) {
    console.error("--org= debe ser el id (uuid) de un negocio.");
    process.exit(2);
}
const environment = requireServiceContext({ writes: apply });

/** Todo lo pendiente (PostgREST devuelve a lo sumo 1000 filas por llamada). */
const readPending = async () => {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
        const page = await rest(
            `lead_history_entries?select=id,organization_id,exit_label,conversation_id&returned_at=is.null&chatwoot_synced_at=is.null`
            + `${onlyOrg ? `&organization_id=eq.${onlyOrg}` : ""}&order=id&limit=${PAGE}&offset=${offset}`,
        );
        rows.push(...page);
        if (page.length < PAGE) return rows;
    }
};

const pending = await readPending();
const byOrganization = new Map();
for (const row of pending) {
    const summary = byOrganization.get(row.organization_id) ?? { total: 0, labels: new Map(), resolves: 0, withoutConversation: 0 };
    summary.total += 1;
    summary.labels.set(row.exit_label, (summary.labels.get(row.exit_label) ?? 0) + 1);
    if (!/^\d+$/.test(String(row.conversation_id))) summary.withoutConversation += 1;
    else if (resolvesConversation(row.exit_label)) summary.resolves += 1;
    byOrganization.set(row.organization_id, summary);
}

console.log(apply ? "REFLEJANDO el Historial en Chatwoot\n" : "ENSAYO (no escribe nada). Usa --apply para reflejar.\n");

/** Refleja (o ensaya) negocio por negocio. Devuelve el código de salida. */
const mirror = async () => {
    const connected = new Map((await organizationsWithChatwoot(onlyOrg)).map((organization) => [organization.organizationId, organization]));
    const names = new Map((await rest(`organizations?select=id,name&id=in.(${[...byOrganization.keys()].join(",")})`)).map((row) => [row.id, row.name]));
    const supabase = apply
        ? createClient(environment.requireSupabaseUrl(), environment.serviceRoleKey(), { auth: { persistSession: false, autoRefreshToken: false } })
        : null;

    let left = 0;
    let synced = 0;
    const failed = new Map();
    for (const [organizationId, summary] of byOrganization) {
        const name = names.get(organizationId) || organizationId;
        const labels = [...summary.labels].map(([label, count]) => `${count} × ${label}`).join(", ");
        console.log(`■ ${name}: ${summary.total} pendientes (${labels}). Conversaciones que se resolverían: ${summary.resolves}. Sin conversación en Chatwoot (solo se marcan): ${summary.withoutConversation}.`);
        const organization = connected.get(organizationId);
        if (!organization) {
            console.log("  SIN Chatwoot conectado: no se pueden reflejar hasta conectarlo.\n");
            left += summary.total;
            continue;
        }
        if (!apply) {
            left += summary.total;
            console.log("");
            continue;
        }
        try {
            const access = await withChatwootToken(organization);
            let remaining = summary.total;
            // Una entrada que falla sigue pendiente y se reintenta en el lote siguiente: cuentan los errores del último.
            let lastFailures = [];
            while (remaining > 0) {
                const batch = await mirrorPendingHistory({ supabase, access, organizationId, limit: MIRROR_BATCH_MAX, actorUserId: null });
                synced += batch.synced;
                lastFailures = batch.failures;
                console.log(`  → lote: ${batch.synced} reflejadas, ${batch.failed} con error, quedan ${batch.remaining}`);
                remaining = batch.remaining;
                // Lo que queda falla siempre: se informa y se sigue con el siguiente negocio.
                if (batch.synced === 0) break;
            }
            for (const failure of lastFailures) failed.set(`${name} #${failure.conversationId}`, failure.message);
            left += remaining;
        } catch (error) {
            left += summary.total;
            failed.set(name, error instanceof Error ? error.message : String(error));
        }
        console.log("");
    }

    for (const [where, message] of failed) console.log(`ERROR ${where}: ${message}`);
    console.log(apply
        ? `Reflejadas: ${synced}. Con error: ${failed.size}. Quedan: ${left}.`
        : `Pendientes: ${left} en ${byOrganization.size} negocio(s).`);
    if (apply && left === 0 && !failed.size) console.log(NOTHING_PENDING);
    // El ensayo sale bien aunque haya pendientes; al aplicar, lo que queda es un problema.
    return failed.size || (apply && left > 0) ? 1 : 0;
};

// Sin process.exit(): en Windows, Node 24 aborta («Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)») si se
// llama mientras se cierra una conexión de fetch, y publicar leía ese aborto como un fallo (2026-12-27).
if (byOrganization.size) process.exitCode = await mirror();
else console.log(NOTHING_PENDING);
