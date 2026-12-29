/**
 * Política de retención de logs (`public.run_log_retention` +
 * `public.cleanup_provider_status_sync_runs`).
 *
 * Por qué existe: el barrido diario borra filas de producción sin que nadie lo
 * mire. Lo que protege este test es que ese borrado se quede en la telemetría
 * operativa y nunca alcance evidencia de facturación, legal o de auditoría, ni
 * tablas que parecen log pero el código lee para decidir (memoria del bot,
 * anti-duplicado de follow-ups, guardas de la prueba gratuita). Un error ahí no
 * lo detecta ningún otro gate: `typecheck` no lee SQL y el job corre solo, de
 * madrugada. Política completa: docs/operacion/RETENCION_DE_DATOS_Y_CAPACIDAD_BD.md.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = path.join(root, "supabase", "migrations");

const ALLOWED_PURGE_TARGETS = [
    "cron.job_run_details",
    "cw.sync_runs_v2",
    "cw.raw_ingest_v2",
    "public.provider_status_sync_runs",
];

/** Clases C (auditoría), D (facturación/legal) y E (estado vivo). Nunca por antigüedad. */
const NEVER_PURGED_BY_AGE = [
    "public.billing_qualified_leads",
    // SQL v2 (2026-12-08): la decisión de cada cita del asistente (cobró, reagendó, ya contada). Es evidencia de cobro.
    "public.billing_appointment_decisions",
    // SQL v3 (2026-12-20): la salida de las preguntas y el dato que produjeron cada SQL calificado. Evidencia de cobro.
    "public.qualification_sql_events",
    // SQL v3 (2026-12-21): por qué cada SQL calificado cobró o no (prueba gratuita, mismo caso ya cobrado). Evidencia
    // de cobro y, además, lo que evita que un SQL se vuelva a evaluar al cambiar de período.
    "public.billing_sql_decisions",
    "public.lead_sql_classifications",
    "public.lead_appointment_status_events",
    "public.lead_qualifying_answers",
    // Es la fuente del tiempo de respuesta por asesor: purgarla por antigüedad vaciaría las
    // tarjetas de Seguimiento en silencio, y no hay forma de reconstruirla (los mensajes de
    // Chatwoot no dicen quién respondió).
    "public.lead_human_replies",
    // Bandeja de avisos al equipo (2026-11-30). `enqueue_lead_team_notice` lee sus filas recientes para no
    // repetir un aviso: purgarla por antigüedad reabriría ese límite y llenaría la bandeja del asesor.
    "public.lead_team_notices",
    // Historial de leads (2026-12-01): cómo salió cada lead de «Leads por atender» y quién lo gestionó. Es lo único
    // que alimenta esa vista; purgarla vaciaría el historial de cada asesor sin que nadie lo notara.
    "public.lead_attend_outcomes",
    // Bandejas y aprobaciones (2026-12-15): `lead_history_entries` es el Historial de leads (quién lo cerró, con qué
    // etiqueta, monto y fecha) y `lead_approval_requests` la evidencia de lo que un administrador aprobó o rechazó.
    "public.lead_history_entries",
    "public.lead_approval_requests",
    // Fase 9 (2026-12-17): inscripciones de leads del Historial en el seguimiento automático. Evidencia de a quién se le
    // escribió y hasta cuándo valía; la vigente (`active`) además bloquea una segunda inscripción.
    "public.followup_enrollments",
    // Recordatorio al asesor (2026-12-24): un renglón por recordatorio. Es lo que impide un segundo correo de la misma
    // asignación: purgarlo por antigüedad le volvería a escribir al asesor por un lead que sigue en su bandeja.
    "public.lead_attend_reminders",
    // Bandejas, parte 2 (2026-12-26): `lead_inbox_reads` es estado vivo (purgarla volvería a encender el punto verde
    // de conversaciones ya leídas) y `lead_ad_attributions` el origen de cada lead, que alimenta el cruce con Meta Ads.
    "public.lead_inbox_reads",
    "public.lead_ad_attributions",
    // Solicitudes para dejar de recibir leads (2026-12-01): la pendiente es estado vivo (bloquea otra) y la resuelta
    // es la evidencia de a quién pasaron los leads de un asesor.
    "public.lead_availability_requests",
    "cw.conversation_label_events_v2",
    "public.billing_notification_deliveries",
    "public.provider_webhook_events",
    "public.lead_payment_events",
    "public.lead_payment_webhook_events",
    "public.lead_payment_intents",
    "public.tax_documents",
    "public.terms_acceptances",
    "public.legal_acceptances",
    "public.organization_billing_periods",
    "public.audit_events",
    "public.organization_action_log",
    "bre.audit_logs",
    "public.approval_requests",
    "public.break_glass_grants",
    "public.step_up_challenges",
    "public.n8n_chat_histories",
    "public.n8n_followups_sent",
    "public.campaign_recipients",
    "public.campaigns",
    "public.campaign_suppressions",
    "public.email_templates",
    "public.campaign_email_assets",
    "public.campaign_email_test_sends",
    "public.organization_email_sending_state",
    "public.whatsapp_templates",
    "public.whatsapp_message_prices",
    "public.whatsapp_pricing_countries",
    "public.trial_lifecycle_events",
    "bre.ai_runs",
    "bre.scrape_runs",
    "cw.archive_runs",
    "public.cron_job_heartbeats",
];

const readLatestFunction = (name) => {
    const declaring = readdirSync(migrationsDir)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => ({ file, sql: readFileSync(path.join(migrationsDir, file), "utf8") }))
        .filter(({ sql }) => new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\(`, "i").test(sql));

    assert.ok(declaring.length > 0, `Ninguna migración declara public.${name}.`);
    const { file, sql } = declaring[declaring.length - 1];
    const match = sql.match(
        new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${name}\\s*\\([\\s\\S]*?\\$function\\$([\\s\\S]*?)\\$function\\$`, "i"),
    );
    assert.ok(match, `No se pudo extraer el cuerpo de public.${name} en ${file}.`);
    return { file, sql, body: match[1] };
};

const deleteStatements = (body) =>
    [...body.matchAll(/delete\s+from\s+([a-z_]+\.[a-z0-9_]+)([\s\S]*?);/gi)].map((m) => ({
        table: m[1].toLowerCase(),
        text: m[0],
    }));

const retention = () => readLatestFunction("run_log_retention");
const providerCleanup = () => readLatestFunction("cleanup_provider_status_sync_runs");

test("el barrido solo borra tablas de telemetría operativa permitidas", () => {
    for (const { file, body } of [retention(), providerCleanup()]) {
        const outside = deleteStatements(body)
            .map((statement) => statement.table)
            .filter((table) => !ALLOWED_PURGE_TARGETS.includes(table));
        assert.deepEqual(outside, [], `${file} borra tablas fuera de la política de retención.`);
        assert.doesNotMatch(body, /\btruncate\b/i, `${file} no puede usar TRUNCATE en la retención.`);
    }
});

test("ninguna tabla de auditoría, facturación o estado vivo se purga por antigüedad", () => {
    for (const { file, body } of [retention(), providerCleanup()]) {
        const touched = deleteStatements(body).map((statement) => statement.table);
        const violations = NEVER_PURGED_BY_AGE.filter((table) => touched.includes(table));
        assert.deepEqual(violations, [], `${file} purga tablas que la política marca como "nunca por antigüedad".`);
    }
});

test("cada tabla de la política está cubierta", () => {
    const touched = [...deleteStatements(retention().body), ...deleteStatements(providerCleanup().body)].map(
        (statement) => statement.table,
    );
    for (const table of ALLOWED_PURGE_TARGETS) {
        assert.ok(touched.includes(table), `La política incluye ${table} pero nada la purga.`);
    }
    assert.match(retention().body, /public\.cleanup_provider_status_sync_runs\(\)/, "El barrido diario debe incluir provider_status_sync_runs.");
});

test("toda ventana configurable tiene un piso fijo en código", () => {
    for (const { file, body } of [retention(), providerCleanup()]) {
        const windowReads = body.split("\n").filter((line) => /v_cfg\s*(#>>|->>)\s*'[^']*(days|keep_last|batch)[^']*'/.test(line));
        assert.ok(windowReads.length > 0, `${file}: no se encontraron lecturas de ventanas.`);
        const withoutFloor = windowReads.filter((line) => !/greatest\(/.test(line));
        assert.deepEqual(withoutFloor, [], `${file}: una ventana sin greatest(...) permite borrar todo con un 0 en billing_settings.`);
    }
});

test("se conservan los últimos registros por clave en las tablas que lo necesitan", () => {
    const statements = [...deleteStatements(retention().body), ...deleteStatements(providerCleanup().body)];
    for (const table of ["cw.sync_runs_v2", "cw.raw_ingest_v2", "public.provider_status_sync_runs"]) {
        const statement = statements.find((candidate) => candidate.table === table);
        assert.ok(statement, `No hay DELETE para ${table}.`);
        assert.match(statement.text, /row_number\(\)\s+over\s*\(\s*partition\s+by/i, `${table} debe rankear por clave.`);
        assert.match(statement.text, /\.rn\s*>\s*/i, `${table} debe conservar los últimos registros por clave.`);
    }
});

test("sin SQL dinámico: la configuración nunca aporta nombres de tabla", () => {
    for (const { file, body } of [retention(), providerCleanup()]) {
        assert.doesNotMatch(body, /\bexecute\b/i, `${file} no debe usar EXECUTE en la retención.`);
    }
});

test("el modo de prueba revierte los DELETE y el fallo no se relanza", () => {
    const { body } = retention();
    assert.match(body, /if\s+p_dry_run\s+then\s+raise\s+exception\s+using\s+errcode\s*=\s*'SL001'/i, "El dry run debe revertir con SL001.");
    assert.match(body, /when\s+sqlstate\s+'SL001'\s+then/i, "Falta el handler que absorbe el SL001 del dry run.");

    const handlerStart = body.search(/exception\s+when\s+others\s+then/i);
    assert.ok(handlerStart >= 0, "Falta el handler de errores que registra el latido de fallo.");
    const outerHandler = body.slice(handlerStart);
    assert.doesNotMatch(
        outerHandler,
        /\braise\s*;/i,
        "Relanzar el error revierte también el latido de fallo: pg_cron aborta la transacción entera.",
    );
    assert.match(outerHandler, /record_cron_heartbeat\('log-retention-sweep'/, "El fallo debe registrarse en cron_job_heartbeats.");
});

test("la migración de retención no confunde al test de cobertura del borrado de negocio", () => {
    for (const { file, sql } of [retention(), providerCleanup()]) {
        assert.doesNotMatch(sql, /purge_organization_data/i, `${file} no debe mencionar esa función (organizationPurgeCoverage la busca por regex).`);
    }
});
