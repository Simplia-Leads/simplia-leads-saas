/**
 * «Avisarle por correo» al enviar un lead a un asesor (pedido del dueño, 2026-12-26; Fase 8 del plan de bandejas).
 *
 * Lo que fija:
 *   · El correo (TEAM-LEAD-ASSIGNED): un lead con «Abrir conversación» a Leads por atender; varios en un correo con
 *     un enlace por lead y tope de 15; el nombre se escapa; nunca menciona Chatwoot.
 *   · La línea de la ventana de respuesta (también en el recordatorio): abierta, cerrada en WhatsApp (plantilla),
 *     cerrada en Instagram/Facebook (esperar al cliente), y nada para Telegram, el sitio web o sin mensaje del cliente.
 *   · La decisión: la casilla manda; sin casilla, el ajuste del negocio; nunca a uno mismo; prueba silenciosa no avisa;
 *     un fallo nunca lanza.
 *   · Las funciones: la casilla solo se lee si es booleana, el correo va después de mover el lead y no lo deshace, y
 *     el reparto no le avisa al que se va.
 *   · La pantalla: la casilla en los cuatro diálogos que envían a otra persona, y nunca en una solicitud de un asesor.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import createJiti from "jiti";

const jiti = createJiti(import.meta.url);
const read = (relative) => readFileSync(new URL(`../../${relative}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const { buildLeadAssignedEmail, LEAD_ASSIGNED_EMAIL_MAX_LISTED } = jiti("../../supabase/functions/_shared/lead-assigned-email.ts");
const notice = jiti("../../supabase/functions/_shared/lead-assigned-notice.ts");
const domain = jiti("../../src/domain/lead/leadAssignmentNotice.ts");

let pending = Promise.resolve();
const test = (name, fn) => {
    pending = pending.then(async () => {
        try {
            await fn();
            console.log(`ok - ${name}`);
        } catch (error) {
            console.error(`not ok - ${name}`);
            console.error(error);
            process.exitCode = 1;
        }
    });
};

const code = (text) => text.split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
const DASHBOARD = "https://pruebas.simplialeads.com";
const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-26T15:00:00Z");

// ── El correo ─────────────────────────────────────────────────────────────────────────────────────────────

test("un lead: quién lo envió, el cliente, el producto, la ventana y «Abrir conversación» a Leads por atender", () => {
    const email = buildLeadAssignedEmail({
        businessName: "Prodeseg Test",
        advisorName: "Ana",
        senderName: "Luis",
        reason: "sent",
        dashboardUrl: `${DASHBOARD}/`,
        leads: [{ conversationId: "115", leadName: "Pepe Pérez", product: "Seguro vehicular", windowLine: "La ventana de WhatsApp cierra en 5 h: respóndale antes para no necesitar una plantilla." }],
    });
    assert.equal(email.subject, "Tiene un lead nuevo: Pepe Pérez – Prodeseg Test");
    assert.equal(email.link, `${DASHBOARD}/?tab=chats&view=atender&conversation=115`);
    assert.match(email.html, /Luis le envió este lead/);
    assert.match(email.html, /Seguro vehicular/);
    assert.match(email.html, /Para responder:/);
    assert.match(email.html, /Abrir conversación/);
    assert.match(email.text, /Pepe Pérez/);
    assert.match(email.html, /TEAM-LEAD-ASSIGNED/);
    assert.doesNotMatch(`${email.html}\n${email.text}`, /chatwoot/i);
});

test("sin quien envía dice «Un administrador»; el reparto lo explica; el nombre del lead se escapa", () => {
    const email = buildLeadAssignedEmail({
        businessName: "Negocio",
        reason: "redistributed",
        dashboardUrl: DASHBOARD,
        leads: [{ conversationId: "7", leadName: "<img src=x onerror=alert(1)>" }],
    });
    assert.match(email.html, /Un administrador repartió los leads de un compañero que estará ausente/);
    assert.doesNotMatch(email.html, /<img src=x/);
    assert.match(email.html, /&lt;img src=x/);
});

test("varios leads: un correo, un enlace por lead, tope de 15 y el botón a la bandeja", () => {
    const leads = Array.from({ length: 18 }, (_, index) => ({ conversationId: String(100 + index), leadName: `Lead ${index}` }));
    const email = buildLeadAssignedEmail({ businessName: "Negocio", senderName: "Luis", reason: "redistributed", dashboardUrl: DASHBOARD, leads });
    assert.equal(LEAD_ASSIGNED_EMAIL_MAX_LISTED, 15);
    assert.equal(email.subject, "Tiene 18 leads nuevos en su bandeja – Negocio");
    assert.equal(email.link, `${DASHBOARD}/?tab=chats&view=atender`);
    assert.equal((email.html.match(/conversation=1\d\d/g) ?? []).length, 15);
    assert.match(email.html, /Y 3 más en su bandeja\./);
    assert.match(email.html, /estos quedaron en su bandeja/);
});

// ── La ventana de respuesta ───────────────────────────────────────────────────────────────────────────────

test("ventana abierta: cuánto queda, en horas o minutos", () => {
    const at = (hoursAgo) => new Date(NOW - hoursAgo * HOUR).toISOString();
    assert.equal(
        notice.replyWindowLine({ channelKind: "whatsapp", lastIncomingAt: at(19), windowHours: 24 }, NOW),
        "La ventana de WhatsApp cierra en 5 h: respóndale antes para no necesitar una plantilla.",
    );
    assert.equal(
        notice.replyWindowLine({ channelKind: "instagram", lastIncomingAt: at(23.5), windowHours: 24 }, NOW),
        "La ventana de Instagram cierra en 30 min: respóndale antes para no necesitar una plantilla.",
    );
    assert.match(notice.replyWindowLine({ channelKind: "tiktok", lastIncomingAt: at(30), windowHours: 48 }, NOW), /de TikTok cierra en 18 h/);
});

test("ventana cerrada: WhatsApp pide plantilla; Instagram y Facebook esperan al cliente", () => {
    const old = new Date(NOW - 30 * HOUR).toISOString();
    assert.equal(
        notice.replyWindowLine({ channelKind: "whatsapp", lastIncomingAt: old, windowHours: 24 }, NOW),
        "La ventana de WhatsApp ya cerró: solo se le puede escribir con una plantilla aprobada.",
    );
    assert.equal(
        notice.replyWindowLine({ channelKind: "facebook", lastIncomingAt: old, windowHours: 24 }, NOW),
        "La ventana de Facebook ya cerró: Meta no permite escribirle hasta que el cliente vuelva a escribir.",
    );
});

test("sin ventana no hay línea: Telegram, el sitio web, sin mensaje del cliente o una fecha rota", () => {
    const recent = new Date(NOW - HOUR).toISOString();
    assert.equal(notice.replyWindowLine({ channelKind: "other", lastIncomingAt: recent, windowHours: null }, NOW), null);
    assert.equal(notice.replyWindowLine({ channelKind: "whatsapp", lastIncomingAt: null, windowHours: 24 }, NOW), null);
    assert.equal(notice.replyWindowLine({ channelKind: "whatsapp", lastIncomingAt: "no-es-fecha", windowHours: 24 }, NOW), null);
});

// ── La decisión ───────────────────────────────────────────────────────────────────────────────────────────

test("la casilla manda; sin casilla, el ajuste del negocio; nunca a uno mismo", () => {
    const base = { senderUserId: "admin", advisorUserId: "asesor" };
    assert.equal(notice.decideLeadNotice({ ...base, notifyByEmail: true, notifyDefault: false }), "send");
    assert.equal(notice.decideLeadNotice({ ...base, notifyByEmail: false, notifyDefault: true }), "off");
    assert.equal(notice.decideLeadNotice({ ...base, notifyByEmail: null, notifyDefault: true }), "send");
    assert.equal(notice.decideLeadNotice({ ...base, notifyByEmail: undefined, notifyDefault: false }), "off");
    assert.equal(notice.decideLeadNotice({ senderUserId: "asesor", advisorUserId: "asesor", notifyByEmail: true, notifyDefault: true }), "self");
});

test("el contexto de la base se lee sin confiar en su forma", () => {
    const parsed = notice.parseLeadNoticeContext({
        notifyDefault: false,
        organizationName: "  Negocio  ",
        advisor: { userId: "u1", email: "sin-arroba", name: "Ana" },
        leads: [
            { conversationId: "115", leadName: "", product: null, channelKind: "whatsapp", lastIncomingAt: "2026-12-26T10:00:00Z", windowHours: 24 },
            { conversationId: "abc" },
            "basura",
        ],
    });
    assert.equal(parsed.notifyDefault, false);
    assert.equal(parsed.organizationName, "Negocio");
    assert.equal(parsed.advisor, null, "sin un correo válido no hay a quién avisar");
    assert.equal(parsed.leads.length, 1);
    assert.deepEqual(
        { leadName: parsed.leads[0].leadName, windowHours: parsed.leads[0].windowHours, channelKind: parsed.leads[0].channelKind },
        { leadName: null, windowHours: 24, channelKind: "whatsapp" },
    );
    const empty = notice.parseLeadNoticeContext(null);
    assert.equal(empty.notifyDefault, true, "sin dato, encendido: es el valor por defecto");
    assert.deepEqual(empty.leads, []);
});

const fakeDb = (data, error = null) => {
    const calls = [];
    return { calls, rpc: async (name, args) => { calls.push({ name, args }); return { data, error }; } };
};
const sendInput = (db, extra = {}) => ({
    db,
    organizationId: "org",
    advisorUserId: "asesor",
    senderUserId: "admin",
    senderName: "Luis",
    conversationIds: ["115"],
    notifyByEmail: null,
    reason: "sent",
    dashboardUrl: DASHBOARD,
    nowMs: NOW,
    ...extra,
});
const ADVISOR = { userId: "asesor", email: "ana@example.com", name: "Ana" };

test("sin correo cuando: se lo envía a sí mismo, la casilla está desmarcada (sin leer la base) o el ajuste está apagado", async () => {
    const untouched = fakeDb(null);
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(untouched, { senderUserId: "asesor" })), "self");
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(untouched, { notifyByEmail: false })), "off");
    assert.equal(untouched.calls.length, 0);
    const off = fakeDb({ notifyDefault: false, organizationName: "N", advisor: ADVISOR, leads: [{ conversationId: "115" }] });
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(off)), "off");
    assert.deepEqual(off.calls[0], {
        name: "lead_notice_context",
        args: { p_organization_id: "org", p_advisor_user_id: "asesor", p_conversation_ids: ["115"] },
    });
});

test("asesor inactivo o sin correo → no_email; todo de prueba silenciosa → silent; un error → failed, sin lanzar", async () => {
    const noAdvisor = fakeDb({ notifyDefault: true, organizationName: "N", advisor: null, leads: [{ conversationId: "115" }] });
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(noAdvisor, { notifyByEmail: true })), "no_email");
    const silent = fakeDb({
        notifyDefault: true,
        organizationName: "N",
        advisor: ADVISOR,
        leads: [{ conversationId: "115", contactAttributes: { simplia_prueba: "silenciosa" } }],
    });
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(silent)), "silent");
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(fakeDb(null, { message: "boom" }))), "failed");
    const throwing = { rpc: async () => { throw new Error("red caída"); } };
    assert.equal(await notice.sendLeadAssignedNotice(sendInput(throwing)), "failed");
});

test("el correo sale por sendSimpliaEmail, solo al asesor, y nunca a otro", () => {
    const source = code(read("supabase/functions/_shared/lead-assigned-notice.ts"));
    const sends = [...source.matchAll(/sendSimpliaEmail\(\{([^}]*)\}\)/g)].map((match) => match[1]);
    assert.equal(sends.length, 1);
    assert.match(sends[0], /role: "operations"/);
    assert.match(sends[0], /to: \[context\.advisor\.email\]/);
    assert.doesNotMatch(source, /sendSesSmtpEmail|nodemailer|doubts_email|organization_owner_email/);
});

// ── Lo que ve quien envía ─────────────────────────────────────────────────────────────────────────────────

test("la pantalla dice qué pasó con el correo, y calla cuando no se pidió", () => {
    assert.equal(domain.describeLeadNoticeOutcome("sent").tone, "success");
    assert.equal(domain.describeLeadNoticeOutcome("failed").tone, "error");
    assert.match(domain.describeLeadNoticeOutcome("failed").text, /El lead sí quedó en su bandeja/);
    assert.equal(domain.describeLeadNoticeOutcome("no_email").tone, "info");
    for (const quiet of ["off", "self", "silent", null, undefined]) assert.equal(domain.describeLeadNoticeOutcome(quiet), null);
    assert.equal(domain.readLeadNoticeOutcome("enviado"), null);
    assert.deepEqual(domain.readLeadNoticeSummary({ sent: 2, failed: 1, raro: 4, off: 0 }), { sent: 2, failed: 1 });
    assert.equal(domain.describeLeadNoticeSummary({ sent: 2 }).text, "Avisamos por correo a 2 asesores.");
    assert.equal(
        domain.describeLeadNoticeSummary({ sent: 1, no_email: 1 }).text,
        "Avisamos por correo a 1 asesor; a 1 asesor no le llegó el aviso. Los leads sí quedaron en sus bandejas.",
    );
    assert.equal(domain.describeLeadNoticeSummary({ off: 3 }), null);
});

// ── Las funciones ─────────────────────────────────────────────────────────────────────────────────────────

test("lead-workflow-api: la casilla solo si es booleana, el aviso después de mover el lead, y en la respuesta y Actividad", () => {
    const api = read("supabase/functions/lead-workflow-api/index.ts");
    assert.match(api, /notifyByEmail: typeof body\.notifyByEmail === "boolean" \? body\.notifyByEmail : null,/);
    const direct = api.slice(api.indexOf("let emailNotice: LeadNoticeOutcome | null = null;"));
    assert.match(direct.slice(0, 200), /if \(TARGETED\.includes\(action\) && isUuid\(targetUserId\)\)/);
    assert.match(api, /\.\.\.\(emailNotice \? \{ emailNotice \} : \{\}\)/);
    assert.match(api, /\.\.\.\(emailNotice \? \{ aviso_por_correo: emailNotice \} : \{\}\)/);
    // Al aprobar una solicitud de envío no hay casilla: manda el ajuste del negocio.
    const approval = api.slice(api.indexOf('const emailNotice = (type === "send_to_advisor" || type === "history_send_to_advisor")'));
    assert.match(approval.slice(0, 900), /notifyByEmail: null,/);
});

test("lead-availability-api: lee los leads antes de repartir, avisa después, y nunca al que se va", () => {
    const api = read("supabase/functions/lead-availability-api/index.ts");
    const approve = api.slice(api.indexOf("const notifyByEmail = typeof body.notifyByEmail"));
    const readAt = approve.indexOf("attendConversationIds(");
    const rpcAt = approve.indexOf('supabase.rpc("approve_lead_availability_request"');
    const notifyAt = approve.indexOf("notifyRedistribution(supabase");
    assert.ok(readAt > 0 && readAt < rpcAt && rpcAt < notifyAt, "leer → repartir → avisar");
    assert.match(approve, /departingUserId: target\.userId,/);
    assert.match(api, /row\.assigned_user_id === input\.departingUserId\) continue;/);
    assert.match(api, /reason: "redistributed",/);
    assert.match(api, /response: jsonResponse\(\{ ok: true, result: data as Json, emailNotices \}\)/);
});

test("el recordatorio suma la línea de la ventana sin poder bloquearse", () => {
    const sweep = read("supabase/functions/lead-attend-reminder-sweep/index.ts");
    assert.match(sweep, /import \{ loadLeadNoticeContext, replyWindowLine \} from "\.\.\/_shared\/lead-assigned-notice\.ts";/);
    assert.match(sweep, /windowLine:/);
    const reminder = read("supabase/functions/_shared/attend-reminder-email.ts");
    assert.match(reminder, /windowLine\?: string \| null;/);
    assert.match(reminder, /Para responder:/);
});

// ── La pantalla ───────────────────────────────────────────────────────────────────────────────────────────

test("la casilla está en los diálogos que envían a otra persona, nunca en la solicitud de un asesor", () => {
    const checkbox = read("src/shared/ui/team/NotifyByEmailCheckbox.tsx");
    assert.match(checkbox, /Avisarle por correo/);
    assert.match(checkbox, /Avisarles por correo/);
    assert.doesNotMatch(checkbox, /@\/domain|@\/features/, "shared/ui sin dominio ni features");

    const dialogs = read("src/features/conversations/components/LeadActionDialogs.tsx");
    assert.match(dialogs, /\{notifyDefault !== undefined && \(\s*<NotifyByEmailCheckbox id="advisor-picker-notify"/);
    assert.match(dialogs, /onSubmit\(target, notifyDefault === undefined \? undefined : notify\)/);

    const panel = read("src/features/conversations/components/LeadWorkflowActionsPanel.tsx");
    assert.match(panel, /const notifyDefault = useAdvisorAssignmentNoticeDefault\(\);/);
    assert.match(panel, /notifyDefault=\{toAdvisor\?\.mode === "approval" \? undefined : notifyDefault\}/);
    assert.equal((panel.match(/\.\.\.\(notifyByEmail === undefined \? \{\} : \{ notifyByEmail \}\)/g) ?? []).length, 2);

    const followup = read("src/features/followup/components/FollowupActionDialogs.tsx");
    assert.match(followup, /<NotifyByEmailCheckbox id="assign-follow-up-notify"/);
    const queue = read("src/features/followup/components/LeadActionQueue.tsx");
    assert.match(queue, /input: \{ conversationId: String\(assignLead\.id\), targetUserId, notifyByEmail \}/);
    assert.match(queue, /notifyDefault=\{notifyDefault\}/);

    const redistribute = read("src/shared/ui/lead-redistribution/RedistributeLeadsDialog.tsx");
    assert.match(redistribute, /<NotifyByEmailCheckbox id="redistribute-notify"[^>]*plural/);
    assert.match(redistribute, /onApprove\(plan, note\.trim\(\), notify\)/);
    const hook = read("src/hooks/useLeadAvailabilityRequests.ts");
    assert.match(hook, /approveAvailabilityRequest\(\{ requestId: target\.requestId, userId: target\.userId \}, plan, note, notifyByEmail\)/);
    assert.match(hook, /showToastNotice\(describeLeadNoticeSummary\(result\.emailNotices\)\)/);
});

test("Ajustes → Notificaciones: el ajuste se lee y se guarda en organization_notification_settings, y refresca los diálogos", () => {
    const section = read("src/features/settings/ui/sections/NotificationsSection.tsx");
    assert.match(section, /<AdvisorAssignmentNoticeCard \/>/);
    const card = read("src/features/settings/ui/sections/AdvisorAssignmentNoticeCard.tsx");
    assert.match(card, /saveAdvisorAssignmentNotice\(organizationId, next\)/);
    assert.match(card, /invalidateQueries\(\{ queryKey: \[ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY\] \}\)/);
    assert.match(card, /setChecked\(previous\)/, "si falla, vuelve a como estaba");
    const client = read("src/infrastructure/supabase/OrganizationSettingsClient.ts");
    assert.match(client, /notify_advisor_on_assignment/);
    const hook = read("src/hooks/useAdvisorAssignmentNotice.ts");
    assert.match(hook, /return query\.data \?\? true;/);
    assert.match(read("src/domain/audit/organizationActionLabels.ts"), /set_advisor_assignment_notice:/);
});

await pending;
