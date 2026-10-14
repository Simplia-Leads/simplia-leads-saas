import { renderSimpliaEmailV2 } from "./ses-email.ts";

/**
 * Email sent to the business when a conversation is handed to a person
 * (qualification-handoff-dispatcher). Pure so it can be tested without SES.
 * Written for a sales advisor who may never have used the dashboard: plain
 * language, the conversation id to search, and the exact clicks to take over.
 */
export interface HandoffEmailInput {
    businessName: string;
    conversationId: string;
    dashboardUrl: string;
    leadName?: string | null;
    contact?: string | null;
    product?: string | null;
    reason: string;
    /** Question → answer pairs already filtered of sensitive data. */
    answers: Array<{ question: string; answer: string }>;
}

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export const buildHandoffEmail = (input: HandoffEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const who = input.leadName?.trim() || "Un cliente";
    const link = `${input.dashboardUrl.replace(/\/$/, "")}/?tab=chats&conversation=${encodeURIComponent(input.conversationId)}`;
    const details = [
        `<strong>Cliente:</strong> ${esc(input.leadName?.trim() || "Aún no nos dio su nombre")}`,
        `<strong>Contacto:</strong> ${esc(input.contact?.trim() || "Disponible dentro de la conversación")}`,
        input.product?.trim() ? `<strong>Le interesa:</strong> ${esc(input.product.trim())}` : "",
        `<strong>ID de la conversación:</strong> ${esc(input.conversationId)}`,
    ].filter(Boolean).join("<br>");
    const answers = input.answers.length
        ? input.answers.map((item) => `• ${esc(item.question)} — <strong>${esc(item.answer)}</strong>`).join("<br>")
        : "";
    const rendered = renderSimpliaEmailV2({
        templateId: "BOT-HANDOFF-HUMAN",
        audience: "customer",
        senderRole: "operations",
        eyebrow: business.toUpperCase(),
        preheader: `${who} quiere hablar con una persona de ${business}. Conversación ${input.conversationId}.`,
        title: `${who} quiere hablar con una persona de su equipo`,
        paragraphsHtml: [
            `Hola, equipo de ${esc(business)}. Un cliente que está escribiendo por el chat necesita que una persona lo atienda. ${esc(input.reason)}`,
            details,
            answers ? `<strong>Lo que respondió hasta ahora:</strong><br>${answers}` : "",
            "Mientras nadie tome la conversación, el asistente le sigue respondiendo dudas generales, pero no agenda nada. Le recomendamos escribirle lo antes posible.",
            "<strong>Cómo continuar la conversación:</strong>",
            [
                "1. Haga clic en el botón <strong>Abrir la conversación</strong>. Se abrirá SimpliaLeads directamente en esa conversación.",
                `2. Si no se abre sola, entre al Dashboard y vaya a la pestaña <strong>Conversaciones</strong>. En el buscador (<em>«Buscar por ID, nombre, número…»</em>) escriba <strong>${esc(input.conversationId)}</strong>. Si no aparece, amplíe el rango de fechas de arriba.`,
                "3. En la fila de la conversación, columna <strong>Historial de mensajes</strong>, haga clic en <strong>Ver historial</strong>.",
                "4. En el panel de la derecha active la casilla <strong>Seguimiento manual</strong>. Desde ese momento el asistente deja de responder y usted continúa la conversación escribiendo ahí mismo.",
                "5. Cuando termine, puede desactivar <strong>Seguimiento manual</strong> si quiere que el asistente vuelva a responder.",
            ].join("<br>"),
        ],
        cta: { label: "Abrir la conversación", url: link },
        footnote: "Este aviso se envía una sola vez por cada solicitud de atención. Puede cambiar el correo que lo recibe en Ajustes → Notificaciones.",
        businessName: business,
        brandMode: "cobrand",
    });
    return {
        subject: `${who} quiere hablar con una persona – ${business} (conversación ${input.conversationId})`,
        html: rendered.html,
        text: rendered.text,
        link,
    };
};
