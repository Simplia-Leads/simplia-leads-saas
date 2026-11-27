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
                "1. Haga clic en el botón <strong>Ver datos del lead</strong>. Se abrirá SimpliaLeads en esa conversación, con su ficha a la derecha: lo que respondió, sus datos y lo que pasó.",
                `2. Si no se abre sola, entre al Dashboard y vaya a la pestaña <strong>Conversaciones</strong>. En el buscador (<em>«Buscar por ID, nombre, número…»</em>) escriba <strong>${esc(input.conversationId)}</strong>. Si no aparece, amplíe el rango de fechas de arriba.`,
                "3. En la fila de la conversación, columna <strong>Historial de mensajes</strong>, haga clic en <strong>Ver historial</strong>.",
                "4. En el panel de la derecha active la casilla <strong>Seguimiento manual</strong>. Desde ese momento el asistente deja de responder y usted continúa la conversación escribiendo ahí mismo.",
                "5. Cuando termine, puede desactivar <strong>Seguimiento manual</strong> si quiere que el asistente vuelva a responder.",
            ].join("<br>"),
        ],
        cta: { label: "Ver datos del lead", url: link },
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

/** Labels a human sets from the dashboard; the bot never removes them. */
const HUMAN_FLOW_LABELS = new Set(["seguimiento_humano", "cita_agendada_humano", "venta_exitosa"]);

/**
 * Who hears about a handoff: the business's notification emails, otherwise its owner. Silence is
 * still possible, on purpose, with notify_doubts = false (the caller checks that).
 */
export const resolveHandoffRecipient = (
    settings: { doubts_email?: string | null; bot_events_email?: string | null } | null | undefined,
    ownerEmail: string | null | undefined,
): string => String(settings?.doubts_email || settings?.bot_events_email || ownerEmail || "").trim();

const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Quién se entera de una derivación: el ASESOR asignado —la persona que tiene que actuar— y, además,
 * los correos que configuró el negocio, o su dueño si no configuró ninguno.
 *
 * Hasta 2026-11-26 el asesor no se consultaba en ningún punto del envío: el aviso iba solo a
 * `doubts_email → bot_events_email → dueño`, así que a quien le tocaba el lead no le llegaba nada.
 *
 * Decisión del dueño: los dos, no solo el asesor, para que nadie pierda visibilidad de lo que entra.
 *
 * El asesor va PRIMERO porque es quien debe actuar, y la lista se deduplica: un asesor que además es
 * el dueño recibe un solo correo. **Sin asesor asignado devuelve exactamente la lista de antes**, así
 * que un negocio sin reparto no cambia de comportamiento.
 */
export const resolveHandoffRecipients = (
    settings: { doubts_email?: string | null; bot_events_email?: string | null } | null | undefined,
    ownerEmail: string | null | undefined,
    advisorEmail: string | null | undefined,
): string[] => {
    const seen = new Set<string>();
    return [advisorEmail, resolveHandoffRecipient(settings, ownerEmail)]
        .map((value) => String(value ?? "").trim().toLowerCase())
        .filter((value) => value.length <= 254 && VALID_EMAIL.test(value))
        .filter((value) => (seen.has(value) ? false : (seen.add(value), true)));
};

/** Requests handed off before 2026-11-04 have no recorded reason: the queue's text tells. */
export const handoffAskedForPerson = (handoffReason: unknown, queueReason: unknown): boolean =>
    handoffReason ? handoffReason === "human_request" : !/filtro/i.test(String(queueReason ?? ""));

/**
 * Same rule as n8n's PIPELINE_STAGE_MATCHER (HANDOFF_SQL_2026_10_19), so the two writers never
 * fight: a handoff is SQL ("interesado", which bills) only if the visitor asked for a person or
 * had already qualified (docs/ajustes/DEFINICION_OPERATIVA_SQL_v1.0.md). This used to add it to
 * every handoff whose email went out, undoing that rule. Human-flow labels are kept.
 */
export const handoffLabels = (currentLabels: string[], handoffReason: unknown, queueReason: unknown): string[] => {
    const labels = new Set(currentLabels.filter((label) => HUMAN_FLOW_LABELS.has(label)));
    labels.add("tiene_dudas");
    if (currentLabels.includes("interesado") || handoffAskedForPerson(handoffReason, queueReason)) labels.add("interesado");
    return [...labels];
};
