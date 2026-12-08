import { renderSimpliaEmailV2 } from "./ses-email.ts";
import type { OpenAiAccountFailure } from "./openai-account-failure.ts";
import { decideBotLabels, HANDOFF_REASONS, type HandoffReason, type LabelDecision } from "./label-policy.ts";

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

/**
 * Los dos correos abren «Conversaciones → Leads por atender» con la conversación ya abierta: ahí vive el
 * trabajo del asesor desde el 2026-12-01. Es el mismo enlace que arma `leadsToAttendHref`
 * (`src/shared/conversation/conversationsView.ts`); `tests/features/conversationsView.test.mjs` los compara.
 */
export const leadsToAttendLink = (dashboardUrl: string, conversationId: string): string =>
    `${dashboardUrl.replace(/\/$/, "")}/?tab=chats&view=atender&conversation=${encodeURIComponent(conversationId)}`;

export const buildHandoffEmail = (input: HandoffEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const who = input.leadName?.trim() || "Un cliente";
    const link = leadsToAttendLink(input.dashboardUrl, input.conversationId);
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
                "1. Haga clic en el botón <strong>Ver datos del lead</strong>. Se abrirá SimpliaLeads en <strong>Conversaciones → Leads por atender</strong>, con la conversación abierta y su ficha a la derecha: lo que respondió, sus datos y lo que pasó.",
                `2. Si no se abre sola, entre al Dashboard, vaya a la pestaña <strong>Conversaciones</strong> y elija <strong>Leads por atender</strong>. En el buscador escriba <strong>${esc(input.conversationId)}</strong> y haga clic en <strong>Ver historial de conversación</strong>.`,
                "3. Revise lo que pidió el cliente. En el panel de la derecha active la casilla <strong>Seguimiento manual</strong>: desde ese momento el asistente deja de responder y usted continúa la conversación escribiendo ahí mismo.",
                "4. Resuelva sus dudas. Cuando termine, marque cómo salió: <strong>Cita agendada</strong>, <strong>Venta exitosa</strong> o <strong>Enviar al historial</strong>. Con cualquiera de los tres sale de su bandeja y queda en el Historial de leads.",
                "5. Si quiere que el asistente vuelva a responder, desactive <strong>Seguimiento manual</strong>.",
            ].join("<br>"),
        ],
        cta: { label: "Ver datos del lead", url: link },
        // Ya no es «una sola vez»: si el cliente retoma la conversación y vuelve a pedir una persona, se
        // avisa de nuevo (hasta 3 veces por solicitud, `queue_qualification_handoff_on_status`).
        footnote: "Este aviso se envía cada vez que el cliente pide atención de una persona. Puede cambiar quién lo recibe en Ajustes → Notificaciones.",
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

export type TeamNoticeKind = "handoff_no_engine" | "booking_failed" | "model_failed";

export interface TeamNoticeEmailInput {
    kind: TeamNoticeKind;
    businessName: string;
    conversationId: string;
    dashboardUrl: string;
    leadName?: string | null;
    contact?: string | null;
    product?: string | null;
    /** model_failed por la cuenta de OpenAI del negocio (`lead_team_notices.detail`): el correo dice la causa. */
    accountFailure?: OpenAiAccountFailure | null;
}

/**
 * Sin saldo o clave inválida (2026-12-02): no le pasa a un cliente, le pasa a todos hasta que el negocio lo arregle,
 * y Simplia ya no recibe esa alerta. Por eso el correo lo dice primero y con el paso exacto.
 */
const ACCOUNT_FAILURE_COPY: Record<OpenAiAccountFailure, { title: (who: string) => string; cause: string; fix: string }> = {
    no_credit: {
        title: (who) => `Urgente: su asistente no puede responder (${who} está esperando)`,
        cause: "La cuenta de OpenAI del negocio se quedó sin saldo. Mientras no la recarguen, el asistente no podrá responder a ningún cliente: cada uno recibe un mensaje de disculpa.",
        fix: "Quien administra la cuenta de OpenAI debe cargar saldo en platform.openai.com → Settings → Billing. No hace falta cambiar nada en SimpliaLeads: en cuanto haya saldo, el asistente vuelve a responder.",
    },
    invalid_key: {
        title: (who) => `Urgente: su asistente no puede responder (${who} está esperando)`,
        cause: "OpenAI rechazó la clave del asistente: fue revocada, se borró o la cuenta está desactivada. Mientras no la cambien, el asistente no podrá responder a ningún cliente.",
        fix: "Cree una clave nueva en platform.openai.com/api-keys y péguela en SimpliaLeads → Asistente de Ventas → Cuenta y objetivo.",
    },
};

const TEAM_NOTICE_COPY: Record<TeamNoticeKind, { title: (who: string) => string; lead: string; action: string }> = {
    handoff_no_engine: {
        title: (who) => `${who} espera que una persona de su equipo lo contacte`,
        lead: "El asistente le dijo al cliente que una persona del equipo se pondrá en contacto.",
        action: "Escríbale lo antes posible: ya le prometimos que alguien lo atendería.",
    },
    booking_failed: {
        title: (who) => `No se pudo guardar la reserva de ${who}`,
        lead: "El cliente pidió una reserva y no se pudo guardar. El asistente le dijo que un asesor revisaría su solicitud.",
        action: "Revise la conversación, confirme la fecha con el cliente y regístrela a mano.",
    },
    model_failed: {
        title: (who) => `${who} escribió y el asistente no pudo responder`,
        lead: "El asistente falló al responder y le dijo al cliente que le responderían por este mismo chat.",
        action: "Respóndale desde la conversación: el cliente está esperando.",
    },
};

/**
 * Avisos al equipo que no son una derivación del motor (`public.lead_team_notices`). Mismo formato y
 * mismos pasos que el de derivación, porque lo recibe la misma persona; cambia el porqué.
 */
export const buildTeamNoticeEmail = (input: TeamNoticeEmailInput) => {
    const business = input.businessName.trim() || "su negocio";
    const who = input.leadName?.trim() || "Un cliente";
    const copy = TEAM_NOTICE_COPY[input.kind];
    const link = leadsToAttendLink(input.dashboardUrl, input.conversationId);
    const details = [
        `<strong>Cliente:</strong> ${esc(input.leadName?.trim() || "Aún no nos dio su nombre")}`,
        `<strong>Contacto:</strong> ${esc(input.contact?.trim() || "Disponible dentro de la conversación")}`,
        input.product?.trim() ? `<strong>Le interesa:</strong> ${esc(input.product.trim())}` : "",
        `<strong>ID de la conversación:</strong> ${esc(input.conversationId)}`,
    ].filter(Boolean).join("<br>");
    const account = input.kind === "model_failed" && input.accountFailure ? ACCOUNT_FAILURE_COPY[input.accountFailure] : null;
    const title = account ? account.title(who) : copy.title(who);
    const rendered = renderSimpliaEmailV2({
        templateId: "BOT-TEAM-NOTICE",
        audience: "customer",
        senderRole: "operations",
        eyebrow: business.toUpperCase(),
        preheader: `${title}. Conversación ${input.conversationId}.`,
        title,
        paragraphsHtml: [
            `Hola, equipo de ${esc(business)}. ${esc(copy.lead)}`,
            ...(account ? [`<strong>Por qué:</strong> ${esc(account.cause)}`, `<strong>Cómo se arregla:</strong> ${esc(account.fix)}`] : []),
            details,
            `<strong>Qué hacer${account ? " con este cliente" : ""}:</strong> ${esc(copy.action)}`,
            "Haga clic en <strong>Abrir la conversación</strong>: SimpliaLeads se abre en <strong>Conversaciones → Leads por atender</strong>, en ese cliente, con su ficha a la derecha.",
        ],
        cta: { label: "Abrir la conversación", url: link },
        footnote: "Solo le avisamos de lo que necesita que alguien actúe. Puede cambiar quién lo recibe en Ajustes → Notificaciones.",
        businessName: business,
        brandMode: "cobrand",
    });
    return { subject: `${title} – ${business} (conversación ${input.conversationId})`, html: rendered.html, text: rendered.text, link };
};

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
const normalizeEmail = (value: unknown): string => String(value ?? "").trim().toLowerCase();
const isDeliverable = (value: string): boolean => value.length <= 254 && VALID_EMAIL.test(value);

export interface HandoffRecipientOptions {
    /**
     * «Enviar copia al negocio» (`organization_notification_settings.copy_business_on_handoff`).
     * Apagada, quita al negocio SOLO cuando hay un asesor con correo válido: sin asesor, el negocio
     * lo recibe siempre, porque un «ya avisé al equipo» sin nadie avisado es lo peor que puede pasar.
     */
    copyBusiness?: boolean;
}

export const resolveHandoffRecipients = (
    settings: { doubts_email?: string | null; bot_events_email?: string | null } | null | undefined,
    ownerEmail: string | null | undefined,
    advisorEmail: string | null | undefined,
    options: HandoffRecipientOptions = {},
): string[] => {
    const advisor = normalizeEmail(advisorEmail);
    const hasAdvisor = isDeliverable(advisor);
    const business = options.copyBusiness === false && hasAdvisor ? null : resolveHandoffRecipient(settings, ownerEmail);
    const seen = new Set<string>();
    return [advisor, business]
        .map(normalizeEmail)
        .filter(isDeliverable)
        .filter((value) => (seen.has(value) ? false : (seen.add(value), true)));
};

export interface HandoffSendPlan {
    /** A quién se envía primero. */
    primary: string[];
    /**
     * Si ese envío falla y el asesor estaba en la lista, a quién se reenvía SIN él: siempre el negocio,
     * aunque la copia esté apagada. Vacío = no hay a quién reenviar (el error se propaga y se reintenta).
     */
    fallback: string[];
}

/**
 * Si el correo del asesor rebota (dirección suprimida, buzón lleno), SES rechaza el envío entero y el
 * negocio dejaría de recibir un aviso que antes sí recibía. Una regresión silenciosa sobre un cliente
 * que paga es peor que perder la copia del asesor, así que se reenvía al negocio.
 */
export const handoffSendPlan = (
    settings: { doubts_email?: string | null; bot_events_email?: string | null } | null | undefined,
    ownerEmail: string | null | undefined,
    advisorEmail: string | null | undefined,
    options: HandoffRecipientOptions = {},
): HandoffSendPlan => {
    const primary = resolveHandoffRecipients(settings, ownerEmail, advisorEmail, options);
    const advisor = normalizeEmail(advisorEmail);
    if (!isDeliverable(advisor) || !primary.includes(advisor)) return { primary, fallback: [] };
    const fallback = resolveHandoffRecipients(settings, ownerEmail, null).filter((email) => email !== advisor);
    return { primary, fallback };
};

/** Requests handed off before 2026-11-04 have no recorded reason: the queue's text tells. */
export const handoffAskedForPerson = (handoffReason: unknown, queueReason: unknown): boolean =>
    handoffReason ? handoffReason === "human_request" : !/filtro/i.test(String(queueReason ?? ""));

/** Requests handed off before 2026-11-04 have no recorded reason: the queue's text tells which one. */
export const resolveHandoffReason = (handoffReason: unknown, queueReason: unknown): HandoffReason =>
    HANDOFF_REASONS.includes(handoffReason as HandoffReason) ? handoffReason as HandoffReason
        : handoffAskedForPerson(handoffReason, queueReason) ? "human_request" : "configured_option";

/**
 * One label per conversation (2026-12-08), same policy as n8n's PIPELINE_STAGE_MATCHER
 * (_shared/label-policy.ts): the visitor asked for a person → tiene_dudas; the business's tree sent
 * it to the team → gestion_humana. Neither bills (SQL v2 bills the assistant's bookings), so the
 * old «+interesado» is gone. A lead a person already closed, or in the Historial, is left alone.
 */
export const handoffLabels = (
    currentLabels: readonly unknown[], handoffReason: unknown, queueReason: unknown, enHistorial = false,
): LabelDecision => decideBotLabels({
    current: currentLabels, enHistorial,
    intent: { kind: "handoff", reason: resolveHandoffReason(handoffReason, queueReason) },
});
