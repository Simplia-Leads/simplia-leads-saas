/**
 * Guardas del recordatorio al asesor por leads sin respuesta en «Leads por atender» (2026-12-24).
 *
 * Lo que fija:
 *   · `lead-attend-reminder-sweep` solo deja entrar al cron con la llave de servicio verificada, antes de hacer nada.
 *   · El correo sale por `sendSimpliaEmail` (que pasa por `guardOutgoingEmail`: en pruebas solo a la lista blanca),
 *     SOLO al asesor asignado, con la marca del negocio y el enlace a «Leads por atender»; nunca menciona Chatwoot.
 *   · Deja latido, y el latido falla si falla cualquier recordatorio.
 *   · La migración cierra la tabla a anon/authenticated, la deja solo de inserción y agenda el cron con
 *     `public.cron_service_headers()` y la URL de Vault.
 *   · El origen se marca en cada camino que asigna sin decir de dónde viene.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const { buildAttendReminderEmail, leadsToAttendTrayLink } = jiti("../../supabase/functions/_shared/attend-reminder-email.ts");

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

const sweep = read("supabase/functions/lead-attend-reminder-sweep/index.ts");
const migration = read("supabase/migrations/20261225100000_recordatorio_asesor_leads_por_atender.sql");
const code = (text) => text.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");

// ── La función ────────────────────────────────────────────────────────────────────────────────────────────

test("solo entra el cron: verifyServiceCaller antes de cualquier trabajo", () => {
    assert.match(sweep, /import \{ verifyServiceCaller \} from "\.\.\/_shared\/service-caller\.ts";/);
    const serveAt = sweep.indexOf("serve(async (req)");
    const checkAt = sweep.indexOf("(await verifyServiceCaller(req)).trusted", serveAt);
    const workAt = sweep.indexOf("try {", serveAt);
    const clientAt = sweep.indexOf("createClient<Database>(", serveAt);
    assert.ok(serveAt >= 0 && checkAt > serveAt && checkAt < workAt && checkAt < clientAt, "la comprobación va primero");
    assert.match(sweep, /supabaseServiceKey\(\)/);
    assert.doesNotMatch(sweep, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("el correo sale por sendSimpliaEmail, solo al asesor asignado", () => {
    assert.match(sweep, /import \{ sendSimpliaEmail \} from "\.\.\/_shared\/ses-email\.ts";/);
    assert.doesNotMatch(code(sweep), /sendSesSmtpEmail|guardOutgoingEmail\(|nodemailer/);
    const sends = [...code(sweep).matchAll(/sendSimpliaEmail\(\{([^}]*)\}\)/g)].map((match) => match[1]);
    assert.equal(sends.length, 1, "un solo envío");
    assert.match(sends[0], /role: "operations"/);
    assert.match(sends[0], /to: \[advisorEmail\]/, "el único destinatario es el asesor");
    assert.doesNotMatch(code(sweep), /doubts_email|bot_events_email|error_email|organization_owner_email|resolveAdminNotificationEmails/);
});

test("deja latido con su nombre y falla si falla cualquier recordatorio", () => {
    assert.match(sweep, /const JOB_NAME = "lead-attend-reminder-sweep";/);
    assert.match(sweep, /recordCronHeartbeat\(\s*db,\s*JOB_NAME,\s*EXPECTED_INTERVAL_MINUTES,\s*healthy,/);
    assert.match(sweep, /const healthy = result\.failed === 0;/);
    assert.doesNotMatch(sweep, /\.some\(/);
    // La sonda (dryRun) no deja latido ni manda nada.
    assert.match(sweep, /if \(dryRun\) return result;/);
    assert.match(sweep, /if \(!dryRun\) \{\s*await recordCronHeartbeat/);
});

test("un recordatorio nunca rompe el lote: cada grupo y cada registro tienen su try", () => {
    const loop = sweep.slice(sweep.indexOf("for (const leads of groups.values())"));
    assert.match(loop.slice(0, 200), /try \{/);
    assert.match(sweep, /catch \(groupError\)/);
    assert.match(sweep, /catch \(evaluationError\)/);
    assert.match(sweep, /insertError\?\.code === "23505"/);
});

test("reclama antes de enviar: el correo solo lleva lo que este barrido reclamó, y dos barridos no mandan dos veces", () => {
    // Revisión de Codex en el PR #146: antes se enviaba y después se registraba, así que dos barridos a la vez
    // mandaban el mismo correo antes de que el índice único rechazara el segundo registro.
    const loop = code(sweep.slice(sweep.indexOf("for (const leads of groups.values())")));
    const claimAt = loop.indexOf('insertReminders(db, real, "sending", null)');
    const sendAt = loop.indexOf("sendSimpliaEmail(");
    assert.ok(claimAt > 0 && sendAt > claimAt, "el reclamo va antes del envío");
    assert.match(loop, /if \(!claim\.inserted\.length\) continue;/);
    assert.match(loop, /leads: claimed\.map\(/);
    assert.doesNotMatch(loop, /leads: real\.map\(/);
    assert.match(loop, /settleReminders\(db, claimIds, "failed", sendError\)/);
    assert.match(loop, /settleReminders\(db, claimIds, "sent", null\)/);
    // Cerrar un reclamo solo toca filas que siguen en `sending`.
    assert.match(sweep, /\.in\("id", ids\)\s*\.eq\("status", "sending"\)/);
    // El índice único cubre el reclamo, y el candidato no vuelve a ofrecer una asignación reclamada.
    assert.match(migration, /on public\.lead_attend_reminders \(assignment_id, assigned_at\)\s+where status in \('sending', 'sent', 'skipped'\);/);
    assert.match(migration, /check \(status in \('sending', 'sent', 'failed', 'skipped'\)\)/);
});

test("lo que aún no vence se aparta hasta su próxima revisión y no tapa a los que sí vencieron", () => {
    // Revisión de Codex en el PR #146: los 300 más viejos sin vencer por turno se leían en cada barrido y nunca
    // dejaban lugar a los más nuevos que sí vencieron, también de otros negocios.
    assert.match(sweep, /check_after: nextAttendReminderCheckAt\(evaluation, now\)\.toISOString\(\)/);
    assert.match(sweep, /upsert\(chunk, \{ onConflict: "assignment_id" \}\)/);
    const afterDryRun = sweep.slice(sweep.indexOf("if (dryRun) return result;"));
    assert.match(afterDryRun.slice(0, 120), /result\.failed \+= await saveChecks\(db, checks\);/, "la sonda no escribe");
    const body = migration.slice(migration.indexOf("create or replace function public.attend_reminder_candidates"));
    assert.ok(body.includes("c.assignment_id = o.a_id and c.assigned_at = o.a_at"));
    assert.ok(body.includes("c.threshold_hours = o.a_hours and c.check_after > now()"));
    assert.match(migration, /assignment_id uuid primary key references public\.lead_assignments\(id\) on delete cascade/);
    assert.match(migration, /alter table public\.lead_attend_reminder_checks enable row level security;/);
    assert.match(migration, /revoke all on public\.lead_attend_reminder_checks from anon, authenticated;/);
    assert.match(migration, /grant select, insert, update on public\.lead_attend_reminder_checks to service_role;/);
});

test("respeta la prueba silenciosa y al asesor sin correo", () => {
    assert.match(sweep, /isSilentTestContact\(lead\.candidate\.contact_attributes\)/);
    assert.match(sweep, /"El asesor no tiene correo\."/);
});

// ── El correo ─────────────────────────────────────────────────────────────────────────────────────────────

const lead = (overrides = {}) => ({
    conversationId: "115",
    leadName: "María Pérez",
    originLabel: "Derivado por el asistente",
    waited: "2 h 10 min",
    schedulePhrase: "de su turno",
    product: "Seguro vehicular",
    ...overrides,
});

test("un lead: nombre, origen, horas de turno, producto y «Abrir conversación» a Leads por atender", () => {
    const email = buildAttendReminderEmail({
        businessName: "Prodeseg Test",
        advisorName: "Lukas",
        dashboardUrl: "https://simplialeads.com/",
        thresholdHours: 2,
        leads: [lead()],
    });
    assert.equal(email.link, "https://simplialeads.com/?tab=chats&view=atender&conversation=115");
    assert.match(email.subject, /María Pérez lleva 2 h 10 min de su turno sin respuesta – Prodeseg Test/);
    for (const piece of ["María Pérez", "Derivado por el asistente", "2 h 10 min de su turno", "Seguro vehicular", "Abrir conversación", "Hola, Lukas.", "Leads por atender"]) {
        assert.ok(email.html.includes(piece), piece);
    }
    assert.ok(email.html.includes('href="https://simplialeads.com/?tab=chats&amp;view=atender&amp;conversation=115"'));
    assert.ok(email.text.includes("María Pérez"));
    assert.doesNotMatch(`${email.subject}\n${email.html}\n${email.text}`, /chatwoot/i);
    assert.match(email.html, /Llega un solo recordatorio por lead/);
});

test("el nombre del lead se escapa", () => {
    const email = buildAttendReminderEmail({
        businessName: "Negocio",
        dashboardUrl: "https://simplialeads.com",
        thresholdHours: 1,
        leads: [lead({ leadName: "<script>x</script>" })],
    });
    assert.doesNotMatch(email.html, /<script>x<\/script>/);
    assert.match(email.html, /&lt;script&gt;/);
});

test("varios leads del mismo asesor van en un correo, con un enlace por lead", () => {
    const leads = Array.from({ length: 18 }, (_, index) => lead({ conversationId: String(200 + index), leadName: `Lead ${index}` }));
    const email = buildAttendReminderEmail({
        businessName: "Prodeseg Test",
        advisorName: null,
        dashboardUrl: "https://simplialeads.com",
        thresholdHours: 3,
        leads,
    });
    assert.equal(email.link, leadsToAttendTrayLink("https://simplialeads.com"));
    assert.equal(email.link, "https://simplialeads.com/?tab=chats&view=atender");
    assert.match(email.subject, /18 leads siguen sin respuesta en su bandeja/);
    assert.ok(email.html.includes("conversation=200"));
    assert.ok(email.html.includes("conversation=214"));
    assert.ok(!email.html.includes("conversation=215"), "se listan 15");
    assert.match(email.html, /Y 3 más en su bandeja/);
    assert.match(email.html, /Abrir Leads por atender/);
    assert.doesNotMatch(email.html, /chatwoot/i);
});

// ── La migración ──────────────────────────────────────────────────────────────────────────────────────────

test("la tabla de recordatorios queda cerrada al navegador; el servicio inserta y solo cierra sus reclamos", () => {
    assert.match(migration, /alter table public\.lead_attend_reminders enable row level security;/);
    assert.match(migration, /revoke all on public\.lead_attend_reminders from anon, authenticated;/);
    assert.match(migration, /grant select, insert, update on public\.lead_attend_reminders to service_role;/);
    assert.doesNotMatch(migration, /grant[^;]*(delete|truncate|all)[^;]*lead_attend_reminders/i);
    assert.match(migration, /organization_id uuid not null references public\.organizations\(id\) on delete cascade/);
    assert.match(migration, /assignment_id uuid not null references public\.lead_assignments\(id\) on delete cascade/);
});

test("las funciones nuevas son solo de servicio", () => {
    for (const signature of ["attend_reminder_candidates(integer)", "lead_assignment_effective_origin(text, text)"]) {
        const escaped = signature.replace(/[()]/g, "\\$&");
        assert.match(migration, new RegExp(`revoke all on function public\\.${escaped} from public, anon, authenticated;`), signature);
        assert.match(migration, new RegExp(`grant execute on function public\\.${escaped} to service_role;`), signature);
    }
    assert.match(migration, /create or replace function public\.attend_reminder_candidates[\s\S]*?security definer\s+set search_path = public/);
});

test("el cron usa cron_service_headers, la URL de Vault y está protegido para una base vacía", () => {
    assert.match(migration, /if exists \(select 1 from cron\.job where jobname = 'lead-attend-reminder-sweep'\) then\s+perform cron\.unschedule\('lead-attend-reminder-sweep'\);/);
    assert.match(migration, /cron\.schedule\(\s*'lead-attend-reminder-sweep',\s*'11-59\/15 \* \* \* \*'/);
    assert.match(migration, /headers := public\.cron_service_headers\(\)/);
    assert.match(migration, /where name = 'chatwoot_sync_project_url'\) \|\| '\/functions\/v1\/lead-attend-reminder-sweep'/);
    assert.doesNotMatch(migration, /'Bearer '/);
    assert.doesNotMatch(migration, /https:\/\/[a-z0-9]+\.supabase\.co/);
});

test("el candidato repite las condiciones de «Leads por atender» y la respuesta humana desde la asignación", () => {
    const body = migration.slice(migration.indexOf("create or replace function public.attend_reminder_candidates"));
    for (const piece of [
        "cv.labels && array['tiene_dudas', 'gestion_humana']",
        "e.returned_at is null",
        "oc.created_at >= o.a_at",
        "h.replied_at >= o.a_at",
        "coalesce(ms.available, true)",
        "m.status = 'active'",
        "r.status in ('sending', 'sent', 'skipped')",
        "failed.attempts < 3",
    ]) {
        assert.ok(body.includes(piece), piece);
    }
});

test("guardar el recordatorio queda en Actividad", () => {
    assert.match(migration, /insert into public\.organization_action_log/);
    assert.match(migration, /'dashboard', 'set_attend_reminder'/);
    assert.match(migration, /after insert or update on public\.organization_notification_settings/);
});

// ── El origen ─────────────────────────────────────────────────────────────────────────────────────────────

test("cada camino que asigna sin decir de dónde viene marca su origen", () => {
    assert.match(read("supabase/functions/_shared/lead-assignment.ts"), /markAssignmentOrigin\(supabase, organizationId, conversationId, "assistant_handoff", \{\s*onlyIfUnset: true,/);
    assert.match(read("supabase/functions/_shared/campaign-advisor-routing.ts"), /assignmentOrigin: "followup_queue"/);
    assert.match(read("supabase/functions/_shared/lead-import-merge.ts"), /assignmentOrigin: "followup_queue"/);
    const bulk = read("supabase/functions/_shared/lead-bulk-executor.ts");
    assert.equal((bulk.match(/"followup_queue"/g) ?? []).length, 3, "las tres entradas de la importación");
    const api = read("supabase/functions/lead-workflow-api/index.ts");
    assert.match(api, /assignmentOrigin: assignmentOriginForLeadAction\(action\)/);
    assert.match(api, /assignmentOrigin: assignmentOriginForLeadAction\(approvalAction\)/);
    const executor = read("supabase/functions/_shared/lead-workflow-executor.ts");
    assert.match(executor, /if \(assignedUserId && input\.assignmentOrigin\) \{\s*await markAssignmentOrigin/);
    assert.match(executor.slice(executor.indexOf("export const returnHistoryLeadOnCustomerMessage")), /effectiveAssignmentOrigin\(previous\.origin, previous\.assigned_by\)/);
    // El disparador llena admin/transfer/claim desde assigned_by y limpia el origen de una asignación nueva.
    assert.match(migration, /before insert or update on public\.lead_assignments/);
    assert.match(migration, /when 'admin' then 'admin'\s+when 'transfer' then 'transfer'\s+when 'claim' then 'claim'/);
});
