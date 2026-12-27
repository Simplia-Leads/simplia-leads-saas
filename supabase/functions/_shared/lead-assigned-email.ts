import { renderSimpliaEmailV2 } from "./ses-email.ts";
import { leadsToAttendLink } from "./handoff-email.ts";
import { leadsToAttendTrayLink } from "./attend-reminder-email.ts";

/**
 * «Tiene un lead nuevo» (TEAM-LEAD-ASSIGNED, pedido del dueño 2026-12-26): el correo al asesor cuando un administrador
 * le envía un lead y deja marcada «Avisarle por correo». Solo al asesor que lo recibe, nunca al negocio ni a otros
 * asesores. Mismo remitente y marca compartida que el aviso de derivación y el recordatorio.
 *
 * Varios leads van en un solo correo (el reparto al aprobar una ausencia), con un enlace por lead.
 *
 * Puro, para probarlo sin SES. Nunca menciona Chatwoot.
 */
export interface LeadAssignedEmailLead {
    conversationId: string;
    leadName?: string | null;
    product?: string | null;
    /** «La ventana de WhatsApp cierra en 5 h…» (`replyWindowLine`), o null si el canal no tiene ventana. */
    windowLine?: string | null;
}

export interface LeadAssignedEmailInput {
    businessName: string;
    advisorName?: string | null;
    /** Quien lo envió; vacío = «Un administrador». */
    senderName?: string | null;
    /** Un envío directo, o el reparto de los leads de alguien que estará ausente. */
    reason: "sent" | "redistributed";
    dashboardUrl: string;
    leads: LeadAssignedEmailLead[];
}

/** Un correo con varios leads lista hasta estos; el resto se ve en la bandeja. */
export const LEAD_ASSIGNED_EMAIL_MAX_LISTED = 15;

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

const leadNameOf = (lead: LeadAssignedEmailLead) => lead.leadName?.trim() || "Un cliente sin nombre";

const introOf = (input: LeadAssignedEmailInput, greeting: string, sender: string, single: boolean) => {
    const tray = "su bandeja de <strong>Leads por atender</strong>";
    if (input.reason === "redistributed") {
        return single
            ? `${greeting} ${sender} repartió los leads de un compañero que estará ausente, y este quedó en ${tray}.`
            : `${greeting} ${sender} repartió los leads de un compañero que estará ausente, y estos quedaron en ${tray}.`;
    }
    return single
        ? `${greeting} ${sender} le envió este lead: ya está en ${tray}.`
        : `${greeting} ${sender} le envió estos leads: ya están en ${tray}.`;
};

export const buildLeadAssignedEmail = (input: LeadAssignedEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const greeting = input.advisorName?.trim() ? `Hola, ${esc(input.advisorName.trim())}.` : "Hola.";
    const sender = esc(input.senderName?.trim() || "Un administrador");
    const footnote = `Este aviso lo eligió quien envió el lead. Si «Avisarle por correo» viene marcada lo decide un administrador de ${business} en Ajustes → Notificaciones.`;

    if (input.leads.length === 1) {
        const lead = input.leads[0];
        const who = leadNameOf(lead);
        const link = leadsToAttendLink(input.dashboardUrl, lead.conversationId);
        const details = [
            `<strong>Cliente:</strong> ${esc(who)}`,
            lead.product?.trim() ? `<strong>Le interesa:</strong> ${esc(lead.product.trim())}` : "",
            lead.windowLine?.trim() ? `<strong>Para responder:</strong> ${esc(lead.windowLine.trim())}` : "",
            `<strong>ID de la conversación:</strong> ${esc(lead.conversationId)}`,
        ].filter(Boolean).join("<br>");
        const rendered = renderSimpliaEmailV2({
            templateId: "TEAM-LEAD-ASSIGNED",
            audience: "customer",
            senderRole: "operations",
            eyebrow: business.toUpperCase(),
            preheader: `${who} está en su bandeja de Leads por atender.`,
            title: `Tiene un lead nuevo: ${who}`,
            paragraphsHtml: [
                introOf(input, greeting, sender, true),
                details,
                "Haga clic en <strong>Abrir conversación</strong>: se abre SimpliaLeads en <strong>Conversaciones → Leads por atender</strong> con la conversación lista para responder.",
            ],
            cta: { label: "Abrir conversación", url: link },
            footnote,
            businessName: business,
            brandMode: "cobrand",
        });
        return {
            subject: `Tiene un lead nuevo: ${who} – ${business}`,
            html: rendered.html,
            text: rendered.text,
            link,
        };
    }

    const listed = input.leads.slice(0, LEAD_ASSIGNED_EMAIL_MAX_LISTED);
    const hidden = input.leads.length - listed.length;
    const lines = listed.map((lead) => {
        const parts = [
            `<strong>${esc(leadNameOf(lead))}</strong>`,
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
        templateId: "TEAM-LEAD-ASSIGNED",
        audience: "customer",
        senderRole: "operations",
        eyebrow: business.toUpperCase(),
        preheader: `${count} leads nuevos en su bandeja de Leads por atender.`,
        title: `Tiene ${count} leads nuevos`,
        paragraphsHtml: [
            introOf(input, greeting, sender, false),
            lines.join("<br>"),
            "Cada enlace abre SimpliaLeads en <strong>Conversaciones → Leads por atender</strong> con esa conversación lista para responder.",
        ],
        cta: { label: "Abrir Leads por atender", url: trayLink },
        footnote,
        businessName: business,
        brandMode: "cobrand",
    });
    return {
        subject: `Tiene ${count} leads nuevos en su bandeja – ${business}`,
        html: rendered.html,
        text: rendered.text,
        link: trayLink,
    };
};
