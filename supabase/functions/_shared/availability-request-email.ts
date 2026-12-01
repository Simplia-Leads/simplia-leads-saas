/**
 * Correo a los administradores cuando un asesor pide dejar de recibir leads (decisión del dueño, 2026-12-01).
 *
 * El asesor ya no se marca Ausente solo: envía una solicitud, y mientras nadie la apruebe sigue recibiendo leads.
 * El correo lleva a Conversaciones, donde la solicitud aparece arriba con el botón «Revisar». Puro (sin red) para
 * poder probarlo; lo envía `lead-availability-api`.
 */
import { renderSimpliaEmailV2 } from "./ses-email.ts";

export interface AvailabilityRequestEmailInput {
    businessName: string;
    advisorName: string;
    note: string | null;
    pendingLeads: number;
    dashboardUrl: string;
}

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/** A dónde lleva el botón: Conversaciones, donde los administradores ven las solicitudes pendientes. */
export const availabilityRequestLink = (dashboardUrl: string): string =>
    `${dashboardUrl.replace(/\/$/, "")}/?tab=chats&view=atender`;

export const buildAvailabilityRequestEmail = (input: AvailabilityRequestEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const advisor = input.advisorName.trim() || "Un asesor";
    const link = availabilityRequestLink(input.dashboardUrl);
    const leads = Math.max(0, Math.floor(input.pendingLeads));
    const leadsText = leads === 0
        ? "No tiene leads por atender en este momento."
        : `Tiene <strong>${leads} ${leads === 1 ? "lead" : "leads"} por atender</strong>, que hay que pasar a otros asesores.`;
    const rendered = renderSimpliaEmailV2({
        templateId: "TEAM-AVAILABILITY-REQUEST",
        audience: "customer",
        senderRole: "operations",
        eyebrow: business.toUpperCase(),
        preheader: `${advisor} pidió dejar de recibir leads en ${business}.`,
        title: `${advisor} pidió dejar de recibir leads`,
        paragraphsHtml: [
            `Hola, equipo de ${esc(business)}. <strong>${esc(advisor)}</strong> pidió marcarse como Ausente para dejar de recibir leads nuevos.`,
            input.note?.trim() ? `<strong>Motivo:</strong> ${esc(input.note.trim())}` : "",
            leadsText,
            "Mientras nadie apruebe la solicitud, sigue disponible y le siguen llegando leads.",
            "Para revisarla, entre a <strong>Conversaciones</strong>: la solicitud aparece arriba con el botón <strong>Revisar</strong>. Ahí elige a quién pasan sus leads: todo a un asesor, parejo entre varios, cantidades a mano o al azar. La app le recomienda primero a quienes atienden los mismos productos.",
        ].filter(Boolean),
        cta: { label: "Revisar la solicitud", url: link },
        footnote: "Le avisamos porque administra el equipo de este negocio en SimpliaLeads.",
        businessName: business,
        brandMode: "cobrand",
    });
    return {
        subject: `${advisor} pidió dejar de recibir leads – ${business}`,
        html: rendered.html,
        text: rendered.text,
        link,
    };
};
