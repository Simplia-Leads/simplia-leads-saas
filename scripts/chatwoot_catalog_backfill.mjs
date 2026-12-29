// Pone al día el catálogo de Chatwoot (etiquetas, atributos de contacto y de conversación, y sus
// descripciones) en TODOS los negocios conectados: lo mismo que hace organization-integrations-api al
// conectar un Chatwoot, para los que ya estaban conectados. Catálogo único:
// supabase/functions/_shared/chatwoot-provisioning.ts.
//
// Escribe en el Chatwoot de cada negocio: primero SIEMPRE el ensayo, y se revisa antes de aplicar.
// Informa además los inboxes con «lock_to_single_conversation»: en ellos una conversación resuelta se
// REABRE al recibir otro mensaje y no nace el «lead extra» (docs/operacion/BANDEJAS_Y_APROBACIONES.md).
//
//   node scripts/chatwoot_catalog_backfill.mjs --env=pruebas                 ensayo: qué cambiaría, sin escribir
//   node scripts/chatwoot_catalog_backfill.mjs --env=pruebas --apply         aplica (rama staging)
//   node scripts/chatwoot_catalog_backfill.mjs --env=pruebas --org=<uuid>    solo un negocio
//   Producción: --env=produccion --confirmar-produccion, solo con «a producción» (rama main).
// Si el catálogo ya está al día en todos, la última línea es «Nada pendiente.» (scripts/publicar.mjs la lee).
import createJiti from "jiti";
import { chatwoot, organizationsWithChatwoot, requireServiceContext, withChatwootToken } from "./lib/organization-chatwoot.mjs";

const jiti = createJiti(import.meta.url);
const catalog = jiti("../supabase/functions/_shared/chatwoot-provisioning.ts");

const apply = process.argv.includes("--apply");
requireServiceContext({ writes: apply });
const onlyOrg = process.argv.find((arg) => arg.startsWith("--org="))?.slice(6);
const list = (items) => (items.length ? items.join(", ") : "—");

const organizations = await organizationsWithChatwoot(onlyOrg);
console.log(apply ? "APLICANDO el catálogo en cada negocio\n" : "ENSAYO (no escribe nada). Usa --apply para aplicar.\n");
let failures = 0;
let planned = 0;
for (const organization of organizations) {
    try {
        const access = await withChatwootToken(organization);
        const labels = catalog.planLabelChanges(catalog.toExistingLabels(await chatwoot(access, "labels")));
        const existingAttributes = [];
        for (const model of ["contact_attribute", "conversation_attribute"]) {
            existingAttributes.push(...catalog.toExistingAttributes(await chatwoot(access, `custom_attribute_definitions?attribute_model=${model}`)));
        }
        const attributes = catalog.planAttributeChanges(existingAttributes);
        planned += labels.create.length + labels.update.length + attributes.create.length + attributes.update.length;
        const locked = catalog.extractArray(await chatwoot(access, "inboxes"))
            .filter((inbox) => inbox.lock_to_single_conversation !== false)
            .map((inbox) => `${inbox.name} (${inbox.channel_type}: ${"lock_to_single_conversation" in inbox ? "sí" : "sin dato"})`);

        console.log(`■ ${organization.name} — ${new URL(access.baseUrl).host}, cuenta ${access.accountId}`);
        console.log(`  etiquetas  crear: ${list(labels.create.map((item) => item.title))}`);
        console.log(`             descripción: ${list(labels.update.map((item) => item.spec.title))}`);
        console.log(`  atributos  crear: ${list(attributes.create.map((item) => `${item.key}${item.model === "conversation_attribute" ? " (conversación)" : ""}`))}`);
        console.log(`             descripción: ${list(attributes.update.map((item) => item.spec.key))}`);
        console.log(`  inboxes que reabren la conversación resuelta (no nace el lead extra): ${list(locked)}`);

        if (apply) {
            const labelResult = await catalog.ensureChatwootLabels(access.baseUrl, access.accountId, access.apiToken);
            const attributeResult = await catalog.ensureChatwootCustomAttributes(access.baseUrl, access.accountId, access.apiToken);
            for (const [kind, result] of [["etiquetas", labelResult], ["atributos", attributeResult]]) {
                console.log(`  → ${kind}: ${result.created.length} creadas, ${result.updated.length} actualizadas${result.errors.length ? `, errores: ${result.errors.join("; ")}` : ""}`);
                failures += result.errors.length;
            }
        }
    } catch (error) {
        failures++;
        console.log(`■ ${organization.name}: ERROR ${error instanceof Error ? error.message : error}`);
    }
    console.log("");
}
// Los inboxes que reabren la conversación resuelta son un aviso, no un cambio pendiente.
if (!planned && !failures) console.log("Nada pendiente.");
// Sin process.exit() después de usar la red: en Windows, Node 24 puede abortar al salir (scripts/sync_history_mirror.mjs).
process.exitCode = failures ? 1 : 0;
