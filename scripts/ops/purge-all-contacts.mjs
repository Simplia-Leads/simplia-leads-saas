#!/usr/bin/env node
// Borra TODOS los contactos de un negocio, uno por uno, igual que «Herramientas de Simplia → Borrado de
// contactos» (docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md §10). Por cada contacto, en este orden:
//   1. preview_contact_purge: si tiene pagos finalizados o documentos emitidos, no se toca NADA del negocio;
//   2. DELETE del contacto en Chatwoot (se lleva sus conversaciones; un 404 cuenta como ya borrado);
//   3. purge_contact_data: la misma transacción local de la pantalla (deja la marca que impide revivirlo);
//   4. archivos privados del contacto en Storage;
//   5. evento `contact.purged` en audit_events, sin nombre, correo, teléfono ni mensajes.
// Una venta manual (id negativo) nunca existió en Chatwoot: se salta el paso 2.
//
// Al final borra los RESTOS: filas de conversaciones o contactos que ya no están en la copia (se borraron
// antes en Chatwoot y dejaron memoria, solicitudes, entregas o webhooks). Cada uno se confirma con Chatwoot
// (404) antes de borrarlo con purge_orphan_lead_data, así nunca toca una conversación nueva que aún no se
// sincronizó.
//
// Los contactos salen de tres lugares, para no dejar ninguno: la copia local (cw.contacts_current_v2), la
// lista de contactos de Chatwoot (que omite a los visitantes anónimos del widget) y los remitentes de todas
// las conversaciones de Chatwoot.
//
// Uso:
//   node scripts/ops/purge-all-contacts.mjs --organizacion=<uuid>                      ensayo, solo lectura
//   node scripts/ops/purge-all-contacts.mjs --organizacion=<uuid> --env=pruebas --apply --confirmar-negocio="<nombre>" --motivo="..."
//   node scripts/ops/purge-all-contacts.mjs --organizacion=<uuid> --env=produccion --confirmar-produccion --apply \
//       --confirmar-negocio="<nombre exacto del negocio>" --motivo="<por qué, 10 caracteres o más>"
//
// Escribir sigue las reglas de scripts/lib/environment.mjs: --env, en producción --confirmar-produccion, y
// estar en la rama del entorno. Imprime solo IDs y conteos.
import { readFileSync } from "node:fs";
import path from "node:path";

import { parseEnvFile } from "../lib/build-environment.mjs";
import {
    PRODUCTION,
    REPO_ROOT,
    ScriptEnvironmentError,
    resolveScriptEnvironment,
    supabaseKeyHeaders,
} from "../lib/environment.mjs";

const argv = process.argv.slice(2);
const flag = (name) => {
    const hit = argv.find((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`));
    if (!hit) return null;
    return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHATWOOT_PAUSE_MS = 300;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Tablas que se cuentan antes y después, a nivel de negocio. Las que no existen en un entorno se omiten. */
const TOTALS = [
    ["cw", "contacts_current_v2", "organization_id"],
    ["cw", "conversations_current_v2", "organization_id"],
    ["cw", "messages_v2", "organization_id"],
    ["cw", "conversation_label_events_v2", "organization_id"],
    ["cw", "conversation_attribute_history_v2", "organization_id"],
    ["cw", "conversation_inventory_state", "organization_id"],
    ["cw", "conversation_source_tombstones", "organization_id"],
    ["cw", "raw_ingest_v2", "organization_id"],
    ["cw", "reporting_events_v2", "organization_id"],
    ["cw", "n8n_chat_histories", "organization_id"],
    ["cw", "scheduled_appointments", "organization_id"],
    ["cw", "meta_capi_events", "organization_id"],
    ["public", "n8n_chat_histories", "organization_id"],
    ["public", "n8n_followups_sent", "organization_id"],
    ["public", "n8n_error_logs", "organization_id"],
    ["public", "scheduled_appointments", "organization_id"],
    ["public", "qualification_requests", "organization_id"],
    ["public", "lead_assignments", "organization_id"],
    ["public", "lead_qualifying_answers", "organization_id"],
    ["public", "lead_sql_classifications", "organization_id"],
    ["public", "lead_appointment_status_events", "organization_id"],
    ["public", "bot_event_deliveries", "organization_id"],
    ["public", "lead_human_replies", "organization_id"],
    ["public", "lead_attend_outcomes", "organization_id"],
    ["public", "lead_team_notices", "organization_id"],
    ["public", "assistant_incidents", "organization_id"],
    ["public", "channel_off_notices", "organization_id"],
    ["public", "lead_payment_intents", "organization_id"],
    ["public", "followup_enrollments", "organization_id"],
    ["public", "lead_history_entries", "organization_id"],
    ["public", "lead_approval_requests", "organization_id"],
    ["public", "website_whatsapp_invites", "organization_id"],
    ["public", "billing_qualified_leads", "organization_id"],
];

const main = async () => {
    const apply = flag("apply") === true;
    const organizationId = String(flag("organizacion") || "").trim();
    if (!UUID_RE.test(organizationId)) throw new ScriptEnvironmentError("Indica --organizacion=<uuid del negocio>.");

    const environment = resolveScriptEnvironment({ argv, writes: apply });
    const baseUrl = environment.supabaseUrl;
    if (!baseUrl) throw new ScriptEnvironmentError(environment.supabaseMissing || "Falta la URL de Supabase.");
    const key = environment.serviceRoleKey();
    const headers = (schema = "public", extra = {}) => ({
        ...supabaseKeyHeaders(key),
        "Accept-Profile": schema,
        "Content-Profile": schema,
        "Content-Type": "application/json",
        ...extra,
    });

    const rest = async (method, schema, pathAndQuery, body, extra) => {
        const response = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, {
            method,
            headers: headers(schema, extra),
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const text = await response.text();
        if (!response.ok) {
            const error = new Error(`${method} ${schema}.${pathAndQuery.split("?")[0]} → ${response.status}: ${text.slice(0, 300)}`);
            error.status = response.status;
            throw error;
        }
        return text ? JSON.parse(text) : null;
    };
    const rpc = (name, args) => rest("POST", "public", `rpc/${name}`, args);
    const count = async (schema, table, column) => {
        const response = await fetch(`${baseUrl}/rest/v1/${table}?select=${column}&${column}=eq.${organizationId}`, {
            headers: headers(schema, { Prefer: "count=exact", Range: "0-0" }),
        });
        if (response.status === 404 || response.status === 400) return null;
        if (!response.ok) throw new Error(`conteo ${schema}.${table} → ${response.status}`);
        return Number((response.headers.get("content-range") || "*/0").split("/")[1]);
    };
    const totals = async () => {
        const result = {};
        for (const [schema, table, column] of TOTALS) {
            const value = await count(schema, table, column);
            if (value !== null) result[`${schema}.${table}`] = value;
        }
        return result;
    };

    const distinctValues = async (schema, table, select, filter = "") => {
        const values = new Set();
        for (let offset = 0; ; offset += 1000) {
            const response = await fetch(
                `${baseUrl}/rest/v1/${table}?select=${select}&organization_id=eq.${organizationId}${filter}&limit=1000&offset=${offset}`,
                { headers: headers(schema) },
            );
            if (response.status === 404 || response.status === 400) return values;
            if (!response.ok) throw new Error(`lectura ${schema}.${table} → ${response.status}`);
            const rows = await response.json();
            for (const row of rows) {
                const value = Object.values(row)[0];
                if (value !== null && value !== undefined && /^-?\d+$/.test(String(value))) values.add(Number(value));
            }
            if (rows.length < 1000) return values;
        }
    };
    const removeStorage = async (storageTargets, label, warnings) => {
        let removedCount = 0;
        for (const [bucket, paths] of Object.entries(storageTargets ?? {})) {
            const list = Array.isArray(paths) ? paths.filter((p) => typeof p === "string" && p) : [];
            for (let i = 0; i < list.length; i += 100) {
                const chunk = list.slice(i, i + 100);
                const removed = await fetch(`${baseUrl}/storage/v1/object/${bucket}`, {
                    method: "DELETE",
                    headers: { ...supabaseKeyHeaders(key), "Content-Type": "application/json" },
                    body: JSON.stringify({ prefixes: chunk }),
                });
                if (!removed.ok) {
                    warnings.push(`${label}, ${bucket}: ${removed.status}`);
                    break;
                }
                removedCount += chunk.length;
                if (bucket === "lead-request-private") {
                    const inList = chunk.map((p) => `"${p.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`).join(",");
                    await rest("PATCH", "public", `lead_file_deletion_queue?storage_path=in.(${encodeURIComponent(inList)})`, {
                        deleted_at: new Date().toISOString(),
                    }, { Prefer: "return=minimal" }).catch((error) => warnings.push(`cola de archivos: ${error.message}`));
                }
            }
        }
        return removedCount;
    };

    // Negocio y Chatwoot.
    const [organization] = await rest("GET", "public", `organizations?select=id,name&id=eq.${organizationId}`);
    if (!organization) throw new ScriptEnvironmentError(`No existe el negocio ${organizationId}.`);
    const [mapping] = await rest(
        "GET",
        "public",
        `organization_chatwoot_accounts?select=chatwoot_account_id,chatwoot_base_url&organization_id=eq.${organizationId}`,
    );
    if (!mapping?.chatwoot_account_id) throw new ScriptEnvironmentError("El negocio no tiene cuenta de Chatwoot.");
    const token = String((await rpc("get_organization_secret", {
        p_organization_id: organizationId,
        p_secret_key: "chatwoot_api_token",
    })) ?? "").trim();
    if (!token) throw new ScriptEnvironmentError("El negocio no tiene el token de Chatwoot en Vault.");
    const publicEnvFile = environment.name === PRODUCTION ? ".env.production" : ".env.staging";
    const defaultChatwoot = parseEnvFile(readFileSync(path.join(REPO_ROOT, publicEnvFile), "utf8")).VITE_CHATWOOT_BASE_URL;
    const chatwootOrigin = [mapping.chatwoot_base_url, defaultChatwoot].map((value) => {
        try {
            return value ? new URL(String(value)).origin : null;
        } catch {
            return null;
        }
    }).find(Boolean);
    if (!chatwootOrigin) throw new ScriptEnvironmentError("No se pudo resolver la dirección de Chatwoot.");
    const account = mapping.chatwoot_account_id;
    const chatwoot = (method, pathAndQuery) => fetch(`${chatwootOrigin}/api/v1/accounts/${account}/${pathAndQuery}`, {
        method,
        headers: { api_access_token: token, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    // Recorre todas las páginas: corta con una página vacía o si Chatwoot devuelve la misma página otra vez
    // (cuando ignora `page`). No corta porque una página no traiga ids nuevos: en conversaciones el id que se
    // junta es el del remitente, y una página puede repetir remitentes con más páginas detrás.
    const chatwootPages = async (pathAndQuery, rowsOf, pick) => {
        const ids = new Set();
        let previous = null;
        for (let page = 1; page < 5000; page += 1) {
            const response = await chatwoot("GET", `${pathAndQuery}${pathAndQuery.includes("?") ? "&" : "?"}page=${page}`);
            if (!response.ok) throw new Error(`Chatwoot GET ${pathAndQuery} → ${response.status}`);
            const rows = rowsOf(await response.json());
            if (!rows.length) break;
            const signature = rows.map((row) => row?.id).join(",");
            if (signature === previous) break;
            previous = signature;
            for (const row of rows) {
                const value = Number(pick(row));
                if (Number.isSafeInteger(value) && value !== 0) ids.add(value);
            }
            await sleep(CHATWOOT_PAUSE_MS);
        }
        return ids;
    };
    const contactRows = (json) => json?.payload ?? [];
    const conversationRows = (json) => json?.data?.payload ?? [];
    // Cobros finalizados y documentos emitidos de cualquier lead del negocio (misma regla que la vista previa).
    const financialEvidence = async () => {
        let finalizedPayments = 0;
        let issuedDocuments = 0;
        const intentIds = [];
        for (let offset = 0; ; offset += 1000) {
            const rows = await rest(
                "GET",
                "public",
                `lead_payment_intents?select=id,status&organization_id=eq.${organizationId}&order=id&limit=1000&offset=${offset}`,
            );
            for (const row of rows) {
                intentIds.push(row.id);
                if (["paid", "partially_paid", "refunded"].includes(row.status)) finalizedPayments += 1;
            }
            if (rows.length < 1000) break;
        }
        for (let index = 0; index < intentIds.length; index += 100) {
            const docs = await rest(
                "GET",
                "public",
                `lead_sales_documents?select=issued_at,document_number&lead_payment_intent_id=in.(${intentIds.slice(index, index + 100).join(",")})`,
            );
            issuedDocuments += docs.filter((doc) => doc.issued_at || String(doc.document_number ?? "").trim()).length;
        }
        return { finalizedPayments, issuedDocuments };
    };
    const listContacts = () => chatwootPages("contacts?sort=-last_activity_at", contactRows, (contact) => contact?.id);
    const listSenders = () => chatwootPages("conversations?status=all&assignee_type=all", conversationRows, (conversation) => conversation?.meta?.sender?.id);

    console.log(`Negocio: ${organization.name} (${organizationId}) · Chatwoot ${new URL(chatwootOrigin).host}, cuenta ${account}`);
    const startedAt = new Date().toISOString();

    /**
     * Restos: ids de conversación o de contacto que aparecen en las tablas del negocio pero ya no en la copia
     * viva. Solo cuenta lo que Chatwoot confirma que no existe (404); lo negativo nunca estuvo allá.
     */
    const ORPHAN_CONVERSATION_SOURCES = [
        ["cw", "raw_ingest_v2", "chatwoot_entity_id", "&entity_type=eq.conversation"],
        ["cw", "conversation_source_tombstones", "chatwoot_conversation_id"],
        ["cw", "conversation_inventory_state", "chatwoot_conversation_id"],
        ["cw", "reporting_events_v2", "chatwoot_conversation_id"],
        ["cw", "n8n_chat_histories", "conversation_id"],
        ["cw", "n8n_followups_sent", "conversation_id"],
        ["cw", "n8n_error_logs", "conversation_id"],
        ["cw", "scheduled_appointments", "conversation_id"],
        ["cw", "meta_capi_events", "conversation_id"],
        ["public", "n8n_chat_histories", "conversation_id"],
        ["public", "n8n_followups_sent", "conversation_id"],
        ["public", "n8n_error_logs", "conversation_id"],
        ["public", "scheduled_appointments", "conversation_id"],
        ["public", "qualification_requests", "conversation_id"],
        ["public", "qualification_runtime_alerts", "conversation_id"],
        ["public", "qualification_handoff_offers", "conversation_id"],
        ["public", "lead_assignments", "conversation_id"],
        ["public", "lead_qualifying_answers", "conversation_id"],
        ["public", "lead_sql_classifications", "conversation_id"],
        ["public", "lead_appointment_status_events", "conversation_id"],
        ["public", "bot_event_deliveries", "chatwoot_conversation_id"],
        ["public", "lead_human_replies", "conversation_id"],
        ["public", "lead_attend_outcomes", "conversation_id"],
        ["public", "lead_team_notices", "conversation_id"],
        ["public", "assistant_incidents", "conversation_id"],
        ["public", "channel_off_notices", "chatwoot_conversation_id"],
        ["public", "lead_payment_intents", "conversation_id"],
        ["public", "followup_enrollments", "conversation_id"],
        ["public", "lead_history_entries", "conversation_id"],
        ["public", "lead_approval_requests", "conversation_id"],
        ["public", "website_whatsapp_invites", "chatwoot_conversation_id"],
    ];
    const ORPHAN_CONTACT_SOURCES = [
        ["cw", "raw_ingest_v2", "contact:payload->>id", "&event_name=like.contact*"],
        ["cw", "n8n_chat_histories", "contact_id"],
        ["public", "n8n_chat_histories", "contact_id"],
        ["cw", "scheduled_appointments", "contact_id"],
        ["public", "scheduled_appointments", "contact_id"],
    ];
    const findOrphans = async () => {
        const liveConversations = await distinctValues("cw", "conversations_current_v2", "chatwoot_conversation_id");
        const liveContacts = await distinctValues("cw", "contacts_current_v2", "chatwoot_contact_id");
        const candidates = { conversations: new Set(), contacts: new Set() };
        for (const [schema, table, select, filter] of ORPHAN_CONVERSATION_SOURCES) {
            for (const id of await distinctValues(schema, table, select, filter)) if (!liveConversations.has(id)) candidates.conversations.add(id);
        }
        for (const [schema, table, select, filter] of ORPHAN_CONTACT_SOURCES) {
            for (const id of await distinctValues(schema, table, select, filter)) if (!liveContacts.has(id)) candidates.contacts.add(id);
        }
        const confirmed = { conversations: [], contacts: [], alive: [] };
        for (const [kind, path] of [["conversations", "conversations"], ["contacts", "contacts"]]) {
            for (const id of [...candidates[kind]].sort((a, b) => a - b)) {
                if (id === 0) continue;
                if (id < 0) {
                    confirmed[kind].push(id);
                    continue;
                }
                const response = await chatwoot("GET", `${path}/${id}`);
                if (response.status === 404) confirmed[kind].push(id);
                else if (response.ok) confirmed.alive.push(`${kind === "contacts" ? "contacto" : "conversación"} ${id}`);
                else throw new Error(`Chatwoot GET ${path}/${id} → ${response.status}`);
                await sleep(CHATWOOT_PAUSE_MS);
            }
        }
        return confirmed;
    };

    // Inventario: tres fuentes.
    const local = new Set();
    for (let offset = 0; ; offset += 1000) {
        const rows = await rest(
            "GET",
            "cw",
            `contacts_current_v2?select=chatwoot_contact_id&organization_id=eq.${organizationId}&order=chatwoot_contact_id&limit=1000&offset=${offset}`,
        );
        for (const row of rows) local.add(Number(row.chatwoot_contact_id));
        if (rows.length < 1000) break;
    }
    const listed = await listContacts();
    const senders = await listSenders();
    // La lista de Chatwoot omite a quien no tiene teléfono, correo ni identificador; si además no tiene
    // conversación, solo aparece en los webhooks de contacto. Un id de ahí que ya no exista da 404 al borrar.
    const webhooks = await distinctValues("cw", "raw_ingest_v2", "contact:payload->>id", "&event_name=like.contact*");
    const all = [...new Set([...local, ...listed, ...senders, ...webhooks])]
        .filter((id) => Number.isSafeInteger(id) && id !== 0)
        .sort((a, b) => a - b);
    console.log(`Contactos: ${local.size} en la copia local, ${listed.size} en la lista de Chatwoot, ${senders.size} remitentes de conversaciones, ${webhooks.size} en los webhooks de contacto → ${all.length} distintos.`);

    // Guarda financiera de TODOS antes de tocar el primero.
    const summary = { conversations: 0, messages: 0, memoryRows: 0, appointments: 0, qualificationRequests: 0, operationalRows: 0, privateFiles: 0, paymentIntents: 0 };
    const blocked = [];
    for (const id of all) {
        if (!local.has(id)) continue;
        const preview = await rpc("preview_contact_purge", { p_organization_id: organizationId, p_chatwoot_contact_id: id });
        if (preview?.blockedByFinancialRecords === true) blocked.push(id);
        for (const field of Object.keys(summary)) summary[field] += Number(preview?.[field] ?? 0);
    }
    console.log(`Alcance según la vista previa: ${JSON.stringify(summary)}`);
    const before = await totals();
    console.log(`Filas del negocio antes: ${JSON.stringify(before)}`);
    if (blocked.length) {
        throw new ScriptEnvironmentError(
            `${blocked.length} contacto(s) tienen pagos finalizados o documentos emitidos (${blocked.join(", ")}). No se borró nada: `
                + "esos necesitan el proceso legal/contable de anonimización.",
        );
    }
    // La vista previa solo ve los contactos de la copia local. Un contacto que solo está en Chatwoot puede
    // tener cobros: lead_payment_intents guarda su propio contact_id, sin llave hacia la copia. Como aquí se
    // borra el negocio entero, la evidencia financiera de cualquier lead del negocio detiene todo.
    const financial = await financialEvidence();
    if (financial.finalizedPayments || financial.issuedDocuments) {
        throw new ScriptEnvironmentError(
            `El negocio tiene ${financial.finalizedPayments} cobro(s) finalizado(s) y ${financial.issuedDocuments} documento(s) emitido(s) `
                + "de sus leads. No se borró nada: necesitan el proceso legal/contable de anonimización.",
        );
    }

    if (!apply) {
        const orphans = await findOrphans();
        console.log(`Restos (conversaciones o contactos que ya no existen, confirmados con Chatwoot): ${orphans.conversations.length} conversaciones, ${orphans.contacts.length} contactos.${orphans.alive.length ? ` Siguen en Chatwoot: ${orphans.alive.join(", ")}.` : ""}`);
        console.log("Ensayo: no se borró nada. Para ejecutar, agrega --apply con --env, --confirmar-negocio y --motivo.");
        return;
    }
    const confirmation = String(flag("confirmar-negocio") || "");
    if (confirmation !== organization.name) {
        throw new ScriptEnvironmentError(`--confirmar-negocio debe ser exactamente «${organization.name}».`);
    }
    const reason = String(flag("motivo") || "").trim();
    if (reason.length < 10) throw new ScriptEnvironmentError("--motivo debe explicar el borrado con 10 caracteres o más.");

    let remoteDeleted = 0;
    let remoteMissing = 0;
    let remoteSkipped = 0;
    let localPurged = 0;
    let storageObjects = 0;
    const warnings = [];
    for (const [index, id] of all.entries()) {
        // 1. Guarda financiera otra vez, justo antes del DELETE remoto (igual que executeContactPurge).
        if (local.has(id)) {
            const current = await rpc("preview_contact_purge", { p_organization_id: organizationId, p_chatwoot_contact_id: id });
            if (current?.blockedByFinancialRecords === true) {
                throw new Error(`El contacto ${id} adquirió pagos o documentos durante el borrado. Se detuvo antes de tocarlo.`);
            }
        }
        // 2. Chatwoot primero: si falla, no se toca la copia local. Una venta manual (id negativo) no está allá.
        const response = id > 0 ? await chatwoot("DELETE", `contacts/${id}`) : { status: 404, ok: false, text: async () => "" };
        if (id < 0) {
            remoteSkipped += 1;
        } else if (response.status === 404) {
            remoteMissing += 1;
        } else if (!response.ok) {
            const detail = (await response.text().catch(() => "")).slice(0, 300);
            throw new Error(`Chatwoot rechazó el borrado del contacto ${id} (${response.status}) ${detail}. Se detuvo aquí.`);
        } else {
            remoteDeleted += 1;
        }
        // 3. Transacción local.
        let result = null;
        if (local.has(id)) {
            result = await rpc("purge_contact_data", {
                p_organization_id: organizationId,
                p_chatwoot_contact_id: id,
                p_requested_by: null,
            });
            if (!result?.alreadyPurged) localPurged += 1;
            // 4. Archivos privados.
            storageObjects += await removeStorage(result?.storageTargets, `contacto ${id}`, warnings);
        } else if (id > 0) {
            // Solo estaba en Chatwoot (o en restos): su marca y lo que quede de él, en seguida y no al final,
            // para que una sincronización atrasada no alcance a reinsertarlo.
            result = await rpc("purge_orphan_lead_data", {
                p_organization_id: organizationId,
                p_conversation_ids: [],
                p_contact_ids: [id],
            });
            storageObjects += await removeStorage(result?.storageTargets, `contacto ${id}`, warnings);
        }
        // 5. Auditoría, sin PII. Un id que ya no existía en ningún lado no borró nada aquí: sus restos los
        // registra el paso de restos.
        const nothingDeleted = id > 0 && response.status === 404 && !local.has(id);
        if (!nothingDeleted) await rest("POST", "public", "audit_events", {
            actor_user_id: null,
            action: "contact.purged",
            resource_type: "chatwoot_contact",
            resource_id: `${organizationId}:${id}`,
            organization_id: organizationId,
            reason,
            new_value: {
                chatwootContactId: id,
                conversations: result?.conversations ?? 0,
                messages: result?.messages ?? 0,
                memoryRows: result?.memoryRows ?? 0,
                remoteAlreadyMissing: id > 0 && response.status === 404,
                manualSale: id < 0,
                localCopy: local.has(id),
                via: "scripts/ops/purge-all-contacts.mjs",
                batchStartedAt: startedAt,
            },
            risk_level: "N3",
            result: "success",
        }, { Prefer: "return=minimal" }).catch((error) => warnings.push(`auditoría del contacto ${id}: ${error.message}`));
        if ((index + 1) % 10 === 0 || index + 1 === all.length) console.log(`… ${index + 1}/${all.length}`);
        if (id > 0) await sleep(CHATWOOT_PAUSE_MS);
    }

    console.log(`Chatwoot: ${remoteDeleted} borrados, ${remoteMissing} ya no existían, ${remoteSkipped} ventas manuales (sin Chatwoot). Copia local: ${localPurged} purgados. Archivos: ${storageObjects}.`);

    // Restos de conversaciones y contactos que ya no existen.
    const orphans = await findOrphans();
    console.log(`Restos confirmados con Chatwoot (404): ${orphans.conversations.length} conversaciones, ${orphans.contacts.length} contactos.${orphans.alive.length ? ` Siguen en Chatwoot y no se tocan: ${orphans.alive.join(", ")}.` : ""}`);
    if (orphans.conversations.length || orphans.contacts.length) {
        const orphanResult = await rpc("purge_orphan_lead_data", {
            p_organization_id: organizationId,
            p_conversation_ids: orphans.conversations,
            p_contact_ids: orphans.contacts,
        });
        const orphanFiles = await removeStorage(orphanResult?.storageTargets, "restos", warnings);
        await rest("POST", "public", "audit_events", {
            actor_user_id: null,
            action: "contact.orphans_purged",
            resource_type: "organization",
            resource_id: organizationId,
            organization_id: organizationId,
            reason,
            new_value: {
                conversations: orphans.conversations.length,
                contacts: orphans.contacts.length,
                deletedStorageObjects: orphanFiles,
                via: "scripts/ops/purge-all-contacts.mjs",
                batchStartedAt: startedAt,
            },
            risk_level: "N3",
            result: "success",
        }, { Prefer: "return=minimal" }).catch((error) => warnings.push(`auditoría de los restos: ${error.message}`));
        console.log(`Restos borrados. Archivos: ${orphanFiles}.`);
    }
    if (warnings.length) console.log(`Avisos: ${warnings.join(" | ")}`);

    // Comprobación final: Chatwoot contacto por contacto (espera 404) y lo que llegó nuevo mientras tanto.
    const survivors = [];
    for (const id of all.filter((value) => value > 0)) {
        const response = await chatwoot("GET", `contacts/${id}`);
        if (response.status !== 404) survivors.push(`${id} (${response.status})`);
        await sleep(CHATWOOT_PAUSE_MS);
    }
    const leftListed = await listContacts();
    const leftSenders = await listSenders();
    const newcomers = [...new Set([...leftListed, ...leftSenders])].filter((id) => !all.includes(id));
    console.log(`Chatwoot después: ${survivors.length} de los borrados siguen ahí${survivors.length ? ` (${survivors.join(", ")})` : ""}; ${newcomers.length} contacto(s) nuevos llegaron durante el borrado${newcomers.length ? ` (${newcomers.join(", ")})` : ""}.`);
    const after = await totals();
    console.log(`Filas del negocio después: ${JSON.stringify(after)}`);
};

main().catch((error) => {
    console.error(error instanceof ScriptEnvironmentError ? error.message : `ERROR: ${error.message}`);
    process.exit(1);
});
