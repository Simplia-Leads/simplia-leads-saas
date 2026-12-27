// Deja en UNA etiqueta de la política cada conversación que hoy trae varias (2026-12-08; el 2026-12-07 eran
// 54 cita_agendada+interesado y 19 interesado+tiene_dudas). Usa la misma política que el asistente
// (_shared/label-policy.ts, intención `ensure`): gana la dominante y se conservan las etiquetas que el
// negocio creó por su cuenta. Lo cerrado por una persona y lo que está en el Historial no se toca.
//
// Candidatas: cw.conversations_current_v2 (la foto). Decide con las etiquetas VIVAS de Chatwoot, leídas
// justo antes de escribir. Quitar `interesado` no borra la historia: el embudo acumulado y la tarjeta
// «Leads calificados» leen cw.conversation_label_events_v2, que conserva que el lead pasó por ella.
//
//   node scripts/migrate_single_label_2026-12-08.mjs --env=pruebas                  ensayo: qué cambiaría, sin escribir
//   node scripts/migrate_single_label_2026-12-08.mjs --env=pruebas --apply          aplica (rama staging)
//   node scripts/migrate_single_label_2026-12-08.mjs --env=pruebas --org=<uuid>     solo un negocio
//   Producción: --env=produccion --confirmar-produccion, solo con «a producción» (rama main).
//
// Se corre DESPUÉS de desplegar el gran cambio (n8n con apply_bot_labels): con el flujo anterior, el
// asistente volvería a sumar `interesado` en el siguiente turno.
// Si no hay nada que cambiar, la última línea es «Nada pendiente.» (scripts/publicar.mjs la lee).
import createJiti from "jiti";
import { chatwoot, organizationsWithChatwoot, requireServiceContext, rest, withChatwootToken } from "./lib/organization-chatwoot.mjs";

const jiti = createJiti(import.meta.url);
const { decideBotLabels, readEnHistorial, POLICY_LABELS } = jiti("../supabase/functions/_shared/label-policy.ts");

const apply = process.argv.includes("--apply");
requireServiceContext({ writes: apply });
const onlyOrg = process.argv.find((arg) => arg.startsWith("--org="))?.slice(6);
const policyCount = (labels) => (labels || []).filter((label) => POLICY_LABELS.includes(String(label).toLowerCase())).length;

const organizations = await organizationsWithChatwoot(onlyOrg);
console.log(apply ? "APLICANDO una sola etiqueta\n" : "ENSAYO (no escribe nada). Usa --apply para aplicar.\n");
let failures = 0;
let total = 0;
for (const organization of organizations) {
    const rows = await rest(
        `conversations_current_v2?select=chatwoot_conversation_id,labels&organization_id=eq.${organization.organizationId}&chatwoot_conversation_id=gt.0`,
        { schema: "cw" },
    );
    const candidates = rows.filter((row) => policyCount(row.labels) > 1);
    if (!candidates.length) continue;
    console.log(`■ ${organization.name}: ${candidates.length} con varias etiquetas`);
    let access;
    try {
        access = await withChatwootToken(organization);
    } catch (error) {
        failures += candidates.length;
        console.log(`  ERROR ${error instanceof Error ? error.message : error}\n`);
        continue;
    }
    const summary = new Map();
    for (const row of candidates) {
        const id = row.chatwoot_conversation_id;
        try {
            const live = await chatwoot(access, `conversations/${id}`);
            const decision = decideBotLabels({
                current: live?.labels,
                enHistorial: readEnHistorial(live?.custom_attributes),
                intent: { kind: "ensure" },
            });
            const key = `${[...(live?.labels || [])].sort().join("+") || "(sin etiquetas)"} → ${decision.changed ? decision.labels.join("+") : `sin cambio (${decision.reason})`}`;
            summary.set(key, (summary.get(key) || 0) + 1);
            if (apply && decision.changed) {
                await chatwoot(access, `conversations/${id}/labels`, { method: "POST", body: JSON.stringify({ labels: decision.labels }) });
            }
            if (decision.changed) total++;
        } catch (error) {
            failures++;
            console.log(`  #${id}: ERROR ${error instanceof Error ? error.message : error}`);
        }
    }
    for (const [key, count] of summary) console.log(`  ${count} × ${key}`);
    console.log("");
}
console.log(`${apply ? "Escritas" : "Se escribirían"}: ${total} conversaciones. Errores: ${failures}.`);
if (!total && !failures) console.log("Nada pendiente.");
// Sin process.exit() después de usar la red: en Windows, Node 24 puede abortar al salir (scripts/sync_history_mirror.mjs).
process.exitCode = failures ? 1 : 0;
