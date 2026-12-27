import { renderSimpliaEmailV2 } from "./ses-email.ts";
import { leadsToAttendLink } from "./handoff-email.ts";

/**
 * The advisor reminder email (lead-attend-reminder-sweep). ONLY the assigned advisor receives it: never admins or
 * other advisors (owner's decision, 2026-12-24). Same sender and shared branding as the handoff notice
 * (`buildHandoffEmail`), and the same link to «Conversaciones → Leads por atender».
 *
 * One per lead. If several come due for the same advisor in the same sweep (a 30-lead transfer, for example), they
 * all go in a single email with one link per lead: each lead still gets a single reminder.
 *
 * Pure, so it can be tested without SES. Never mentions Chatwoot.
 */
export interface AttendReminderEmailLead {
    conversationId: string;
    leadName?: string | null;
    /** «Derivado por el asistente», «Traspaso»… (the origin label). */
    originLabel: string;
    /** «2 h 10 min». */
    waited: string;
    /** «de su turno», «del horario de atención del negocio» or «corridas». */
    schedulePhrase: string;
    product?: string | null;
    /** «La ventana de WhatsApp cierra en 5 h…» (`replyWindowLine`, 2026-12-26), o null si el canal no tiene ventana. */
    windowLine?: string | null;
}

export interface AttendReminderEmailInput {
    businessName: string;
    advisorName?: string | null;
    dashboardUrl: string;
    thresholdHours: number;
    leads: AttendReminderEmailLead[];
}

/** An email with several leads lists up to this many; the rest are visible in the tray. */
export const ATTEND_REMINDER_EMAIL_MAX_LISTED = 15;

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** The advisor's tray, without an open conversation. */
export const leadsToAttendTrayLink = (dashboardUrl: string): string =>
    `${dashboardUrl.replace(/\/$/, "")}/?tab=chats&view=atender`;

const leadNameOf = (lead: AttendReminderEmailLead) => lead.leadName?.trim() || "Un cliente sin nombre";

const hoursText = (hours: number) => (hours === 1 ? "1 hora" : `${hours} horas`);

export const buildAttendReminderEmail = (input: AttendReminderEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const greeting = input.advisorName?.trim() ? `Hola, ${esc(input.advisorName.trim())}.` : "Hola.";
    const footnote = `Llega un solo recordatorio por lead. Lo configura un administrador de ${business} en Ajustes → Notificaciones: hoy avisa después de ${hoursText(input.thresholdHours)} sin respuesta.`;
    const closing = "Si ya lo atendió por teléfono o en persona, márquelo como <strong>Cita agendada</strong>, <strong>Venta exitosa</strong> o <strong>Enviar al historial</strong> para que salga de su bandeja.";

    if (input.leads.length === 1) {
        const lead = input.leads[0];
        const who = leadNameOf(lead);
        const link = leadsToAttendLink(input.dashboardUrl, lead.conversationId);
        const details = [
            `<strong>Cliente:</strong> ${esc(who)}`,
            `<strong>De dónde vino:</strong> ${esc(lead.originLabel)}`,
            `<strong>Esperando:</strong> ${esc(lead.waited)} ${esc(lead.schedulePhrase)}`,
            lead.product?.trim() ? `<strong>Le interesa:</strong> ${esc(lead.product.trim())}` : "",
            lead.windowLine?.trim() ? `<strong>Para responder:</strong> ${esc(lead.windowLine.trim())}` : "",
            `<strong>ID de la conversación:</strong> ${esc(lead.conversationId)}`,
        ].filter(Boolean).join("<br>");
        const rendered = renderSimpliaEmailV2({
            templateId: "BOT-ATTEND-REMINDER",
            audience: "customer",
            senderRole: "operations",
            eyebrow: business.toUpperCase(),
            preheader: `${who} lleva ${lead.waited} ${lead.schedulePhrase} esperando su respuesta.`,
            title: `${who} sigue esperando su respuesta`,
            paragraphsHtml: [
                `${greeting} Este lead está en su bandeja de <strong>Leads por atender</strong> y nadie le ha escrito desde SimpliaLeads desde que se lo asignaron.`,
                details,
                `Haga clic en <strong>Abrir conversación</strong>: se abre SimpliaLeads en <strong>Conversaciones → Leads por atender</strong> con la conversación lista para responder. ${closing}`,
            ],
            cta: { label: "Abrir conversación", url: link },
            footnote,
            businessName: business,
            brandMode: "cobrand",
        });
        return {
            subject: `Recordatorio: ${who} lleva ${lead.waited} ${lead.schedulePhrase} sin respuesta – ${business}`,
            html: rendered.html,
            text: rendered.text,
            link,
        };
    }

    const listed = input.leads.slice(0, ATTEND_REMINDER_EMAIL_MAX_LISTED);
    const hidden = input.leads.length - listed.length;
    const lines = listed.map((lead) => {
        const parts = [
            `<strong>${esc(leadNameOf(lead))}</strong>`,
            esc(lead.originLabel),
            `${esc(lead.waited)} ${esc(lead.schedulePhrase)}`,
            lead.product?.trim() ? `le interesa ${esc(lead.product.trim())}` : "",
            lead.windowLine?.trim() ? esc(lead.windowLine.trim()) : "",
        ].filter(Boolean).join(" · ");
        const link = leadsToAttendLink(input.dashboardUrl, lead.conversationId);
        return `• ${parts} — <a href="${esc(link)}" style="color:#773AFB;font-weight:700;">Abrir conversación</a>`;
    });
    if (hidden > 0) lines.push(`• Y ${hidden} más en su bandeja.`);
    const trayLink = leadsToAttendTrayLink(input.dashboardUrl);
    const count = input.leads.length;
    const rendered = renderSimpliaEmailV2({
        templateId: "BOT-ATTEND-REMINDER",
        audience: "customer",
        senderRole: "operations",
        eyebrow: business.toUpperCase(),
        preheader: `${count} leads de su bandeja llevan más de ${hoursText(input.thresholdHours)} sin respuesta.`,
        title: `${count} leads siguen esperando su respuesta`,
        paragraphsHtml: [
            `${greeting} Estos leads están en su bandeja de <strong>Leads por atender</strong> y nadie les ha escrito desde SimpliaLeads desde que se los asignaron.`,
            lines.join("<br>"),
            `Cada enlace abre SimpliaLeads en <strong>Conversaciones → Leads por atender</strong> con esa conversación lista para responder. ${closing}`,
        ],
        cta: { label: "Abrir Leads por atender", url: trayLink },
        footnote,
        businessName: business,
        brandMode: "cobrand",
    });
    return {
        subject: `Recordatorio: ${count} leads siguen sin respuesta en su bandeja – ${business}`,
        html: rendered.html,
        text: rendered.text,
        link: trayLink,
    };
};
