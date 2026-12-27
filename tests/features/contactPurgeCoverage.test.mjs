/**
 * Cobertura del borrado integral de un contacto (`public.purge_contact_data`).
 *
 * Por qué existe: la función se escribió el 2026-10-22 y nadie la tocó cuando nacieron tablas nuevas con
 * datos de cada conversación. Al borrar un contacto quedaban, entre otras, `bot_event_deliveries` (el
 * mensaje completo del cliente), `lead_human_replies` y `lead_attend_outcomes`. Se encontró el 2026-12-23,
 * al preparar el borrado de todos los contactos de un negocio real: una prueba con rollback en la base de
 * pruebas dejó 14 filas de un lead en 10 tablas con la función vieja, y cero con la migración
 * `20261223180000`.
 *
 * La invariante: toda tabla viva de `public`/`cw` con una columna de conversación o de contacto está, o bien
 * borrada por la versión vigente de `purge_contact_data`, o bien borrada en cascada por una tabla que la
 * función borra, o bien en la lista de conservadas a propósito CON su motivo. Crear una tabla así sin decidir
 * qué pasa al borrar un contacto rompe este test.
 *
 * Doc: docs/operacion/BORRADO_INTEGRAL_DE_CONTACTOS.md
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");

const COLUMN_NAMES = [
    "conversation_id",
    "chatwoot_conversation_id",
    "chatwoot_contact_id",
    "contact_id",
    "previous_conversation_id",
    "reply_conversation_id",
    "original_chatwoot_conversation_id",
];
const COLUMN_RE = new RegExp(
    `^\\s*"?(${COLUMN_NAMES.join("|")})"?\\s+(text|bigint|integer|int8|varchar|character varying)\\b`,
    "i",
);

/** Borradas por la cascada de una tabla que la función sí borra (FK `on delete cascade`). */
const CASCADES_FROM = {
    "cw.messages_v2": "cw.conversations_current_v2",
    "cw.conversation_label_events_v2": "cw.conversations_current_v2",
    "cw.conversation_attribute_history_v2": "cw.conversations_current_v2",
    "cw.contact_inboxes_v2": "cw.contacts_current_v2",
    "public.qualification_handoff_notifications": "public.qualification_requests",
    "public.qualification_billing_events": "public.qualification_requests",
    // Recordatorio al asesor (2026-12-24): cuelga de su asignación con ON DELETE CASCADE.
    "public.lead_attend_reminders": "public.lead_assignments",
    // Bandejas, parte 2 (2026-12-26): quién abrió cada conversación (punto verde) y de qué anuncio vino. Las dos
    // cuelgan de la conversación con ON DELETE CASCADE (migración 20261226130000).
    "public.lead_inbox_reads": "cw.conversations_current_v2",
    "public.lead_ad_attributions": "cw.conversations_current_v2",
};

/**
 * Conservadas a propósito. No es olvido: es la decisión, y el motivo viaja con ella para que la próxima
 * persona no las "arregle" borrándolas. Algunas solo existen todavía en `staging`.
 */
const DELIBERATELY_PRESERVED = {
    "cw.contact_purge_tombstones":
        "es la propia marca del borrado: solo IDs técnicos, impide que una sincronización atrasada reviva el contacto",
    "public.billing_qualified_leads":
        "evidencia de cobro (SQLs facturados): la función solo suelta su enlace al evento de calificación borrado",
    "public.billing_appointment_decisions":
        "evidencia de cobro de SQL v2: la decisión de cobrar o no cada cita, una sola vez",
    "public.billing_sql_decisions":
        "evidencia de cobro de SQL v3",
    "public.qualification_sql_events":
        "evidencia de cobro de SQL v3; su enlace a la solicitud borrada queda en null (FK `on delete set null`)",
    "public.qualified_sql_objections":
        "objeción del negocio a un cobro: evidencia de facturación",
    "public.campaign_recipients":
        "audiencia de una campaña, no un lead (CLAUDE.md «Campañas puntuales»), con el costo de cada envío congelado",
    "cw.qa_conversation_fixtures":
        "fixtures del simulador de conversación, regenerados por scripts/qa/export-conversation-fixtures.mjs",
};

const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");
const qualify = (schema, name) => `${(schema || "public").toLowerCase()}.${name.toLowerCase()}`;

/** Recorre las migraciones en orden y devuelve las tablas vivas que guardan un id de conversación o contacto. */
const liveTablesWithConversationColumns = () => {
    const hasColumn = new Map();
    for (const file of migrationFiles) {
        const sql = stripComments(readFileSync(path.join(migrationsDir, file), "utf8"));
        const events = [];
        const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?(public|cw|bre)"?\.)?"?(\w+)"?\s*\(/gi;
        for (let m; (m = createRe.exec(sql));) {
            let depth = 1;
            let i = createRe.lastIndex;
            while (i < sql.length && depth) {
                if (sql[i] === "(") depth += 1;
                else if (sql[i] === ")") depth -= 1;
                i += 1;
            }
            events.push({ at: m.index, kind: "create", table: qualify(m[1], m[2]), body: sql.slice(createRe.lastIndex, i - 1) });
        }
        const addRe = new RegExp(
            `alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(?:"?(public|cw)"?\\.)?"?(\\w+)"?\\s+add\\s+column\\s+(?:if\\s+not\\s+exists\\s+)?"?(${COLUMN_NAMES.join("|")})"?\\s`,
            "gi",
        );
        for (let m; (m = addRe.exec(sql));) events.push({ at: m.index, kind: "add", table: qualify(m[1], m[2]) });
        const dropRe = /drop\s+table\s+(?:if\s+exists\s+)?(?:"?(public|cw|bre)"?\.)?"?(\w+)"?/gi;
        for (let m; (m = dropRe.exec(sql));) events.push({ at: m.index, kind: "drop", table: qualify(m[1], m[2]) });

        for (const event of events.sort((a, b) => a.at - b.at)) {
            if (event.kind === "drop") {
                hasColumn.delete(event.table);
            } else if (event.kind === "add") {
                hasColumn.set(event.table, true);
            } else {
                const like = event.body.match(/^\s*like\s+(?:"?(public|cw|bre)"?\.)?"?(\w+)"?/i);
                const fromColumns = event.body.split(/,\s*\n/).some((line) => COLUMN_RE.test(line));
                const inherited = like ? hasColumn.get(qualify(like[1], like[2])) === true : false;
                if (!hasColumn.get(event.table)) hasColumn.set(event.table, fromColumns || inherited);
            }
        }
    }
    return [...hasColumn].filter(([table, has]) => has && !table.startsWith("bre.")).map(([table]) => table).sort();
};

/** Cuerpo de la versión vigente (la última migración que la define) de una función. */
const latestFunctionBody = (name) => {
    const re = new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, "i");
    const file = [...migrationFiles].reverse().find((f) => re.test(readFileSync(path.join(migrationsDir, f), "utf8")));
    assert.ok(file, `no hay migración que defina public.${name}`);
    const sql = readFileSync(path.join(migrationsDir, file), "utf8");
    const start = sql.search(re);
    const bodyStart = sql.indexOf("$$", start);
    const bodyEnd = sql.indexOf("$$", bodyStart + 2);
    return { file, body: stripComments(sql.slice(bodyStart + 2, bodyEnd)) };
};

const deletedBy = (body) =>
    new Set([...body.matchAll(/delete\s+from\s+(public|cw)\.(\w+)/gi)].map((m) => qualify(m[1], m[2])));

/**
 * Lo que borra el borrado de un contacto: `purge_contact_data` delega en `purge_lead_rows`, el único lugar con
 * la lista (también lo usa `purge_orphan_lead_data`).
 */
const purgeBodies = () => {
    const contact = latestFunctionBody("purge_contact_data");
    const core = latestFunctionBody("purge_lead_rows");
    assert.match(contact.body, /public\.purge_lead_rows\s*\(/i, "purge_contact_data debe delegar en purge_lead_rows");
    assert.match(latestFunctionBody("purge_orphan_lead_data").body, /public\.purge_lead_rows\s*\(/i, "purge_orphan_lead_data debe delegar en purge_lead_rows");
    return { file: core.file, body: `${contact.body}\n${core.body}` };
};

test("toda tabla con datos de una conversación se borra con el contacto o se conserva con su motivo", () => {
    const { file, body } = purgeBodies();
    const deleted = deletedBy(body);
    const missing = liveTablesWithConversationColumns().filter((table) => {
        if (deleted.has(table)) return false;
        if (CASCADES_FROM[table]) return false;
        return !(table in DELIBERATELY_PRESERVED);
    });
    assert.deepEqual(
        missing,
        [],
        `purge_contact_data (${file}) no decide qué pasa con: ${missing.join(", ")}. `
            + "Bórrala en la función o, si debe sobrevivir al contacto, ponla en DELIBERATELY_PRESERVED con su motivo.",
    );
});

test("lo que cae en cascada depende de una tabla que la función sí borra", () => {
    const { body } = purgeBodies();
    const deleted = deletedBy(body);
    for (const [child, parent] of Object.entries(CASCADES_FROM)) {
        assert.ok(deleted.has(parent), `${child} cae en cascada desde ${parent}, pero la función ya no borra ${parent}`);
    }
});

test("una tabla conservada no se borra a escondidas, y su motivo no está vacío", () => {
    const { body } = purgeBodies();
    const deleted = deletedBy(body);
    for (const [table, reason] of Object.entries(DELIBERATELY_PRESERVED)) {
        assert.ok(!deleted.has(table), `${table} figura como conservada y la función la borra`);
        assert.ok(reason.trim().length > 20, `${table} necesita un motivo`);
    }
});

test("la vista previa cuenta lo mismo que borra la función en las tablas nuevas", () => {
    const { body: purge } = purgeBodies();
    const { body: preview } = latestFunctionBody("preview_contact_purge");
    for (const table of [
        "public.bot_event_deliveries",
        "public.lead_human_replies",
        "public.lead_attend_outcomes",
        "public.lead_team_notices",
        "public.assistant_incidents",
        "public.channel_off_notices",
        "public.followup_enrollments",
        "public.lead_history_entries",
        "public.lead_approval_requests",
        "public.website_whatsapp_invites",
    ]) {
        assert.ok(deletedBy(purge).has(table), `purge_contact_data no borra ${table}`);
        assert.match(preview, new RegExp(`from\\s+${table.replace(".", "\\.")}\\b`, "i"), `preview_contact_purge no cuenta ${table}`);
    }
});

test("las tablas que todavía solo existen en pruebas se tocan solo si existen", () => {
    const { body } = purgeBodies();
    for (const table of ["followup_enrollments", "lead_history_entries", "lead_approval_requests", "website_whatsapp_invites"]) {
        assert.match(body, new RegExp(`to_regclass\\('public\\.${table}'\\)\\s+is\\s+not\\s+null`, "i"), table);
        assert.doesNotMatch(body, new RegExp(`^\\s*delete\\s+from\\s+public\\.${table}\\b`, "im"), `${table} debe ir en un execute protegido`);
    }
});

test("los restos dejan su marca y su guarda financiera mira también el contact_id del cobro", () => {
    const orphan = latestFunctionBody("purge_orphan_lead_data").body;
    // Sin marca, una sincronización que leyó el contacto antes del DELETE en Chatwoot lo reinsertaría.
    assert.match(orphan, /insert\s+into\s+cw\.contact_purge_tombstones/i, "purge_orphan_lead_data no deja tombstone");
    assert.match(orphan, /where\s+value\s*>\s*0/i, "la marca es solo para ids de Chatwoot (las ventas manuales no)");
    // Un resto de solo conversación no tiene contacto conocido: va a la fila centinela del contacto 0, que
    // cw.block_purged_contact_reingest ya lee por chatwoot_conversation_ids.
    assert.match(orphan, /values\s*\(\s*p_organization_id\s*,\s*v_account_id\s*,\s*0\s*,\s*v_marked_conversation_ids/i, "las conversaciones de restos no dejan marca");
    // Las de venta manual (id negativo) no: la app reutiliza ese id al registrar la misma venta otra vez.
    assert.match(orphan, /v_marked_conversation_ids\s*:=\s*array\(\s*select\s+value\s+from\s+unnest\(v_conversation_ids\)\s+value\s+where\s+value\s*>\s*0/i, "la centinela guardaría conversaciones de venta manual");
    // lead_payment_intents guarda su propio contact_id, sin llave hacia la copia local.
    assert.match(orphan, /contact_id\s*=\s*any\(v_contact_text_ids\)/i, "la guarda financiera no mira lead_payment_intents.contact_id");
});
