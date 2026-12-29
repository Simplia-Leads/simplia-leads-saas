import { asUntypedRpcClient } from "./chatwoot-test-instances.ts";
import { isSilentTestContact } from "./silent-test-conversation.ts";
import { sendSimpliaEmail } from "./ses-email.ts";
import { buildLeadAssignedEmail } from "./lead-assigned-email.ts";

/**
 * El aviso por correo al asesor cuando le envían un lead (pedido del dueño, 2026-12-26;
 * docs/operacion/BANDEJAS_Y_APROBACIONES.md §5 «Avisarle por correo»).
 *
 * - Quien envía decide con la casilla «Avisarle por correo»; sin casilla (una aprobación), manda el ajuste del negocio
 *   (`organization_notification_settings.notify_advisor_on_assignment`, encendido por defecto).
 * - Nunca a uno mismo: el asesor que pide un lead o un administrador que se lo asigna a sí mismo no recibe correo.
 * - Un fallo del correo nunca deshace el envío del lead: se devuelve el resultado y quien envía lo ve.
 * - Una conversación de prueba silenciosa (`simplia_prueba = silenciosa`) no avisa.
 *
 * Los datos salen de `public.lead_notice_context` (migración 20261226140000), que también usa el recordatorio para la
 * línea de la ventana de respuesta. Esa función aún no está en database.types.ts: frontera `asUntypedRpcClient`.
 */

export type LeadNoticeOutcome =
    | "sent"
    /** La casilla desmarcada, o el ajuste apagado en una aprobación. */
    | "off"
    /** Se lo envió a sí mismo. */
    | "self"
    /** El asesor no está activo o no tiene correo. */
    | "no_email"
    /** Todas sus conversaciones eran de prueba silenciosa. */
    | "silent"
    | "failed";

export interface LeadNoticeLead {
    conversationId: string;
    leadName: string | null;
    product: string | null;
    contactAttributes: unknown;
    channelKind: string;
    lastIncomingAt: string | null;
    windowHours: number | null;
}

export interface LeadNoticeContext {
    notifyDefault: boolean;
    organizationName: string;
    advisor: { userId: string; email: string; name: string } | null;
    leads: LeadNoticeLead[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const text = (value: unknown, max = 200): string =>
    typeof value === "string" ? value.trim().slice(0, max) : typeof value === "number" ? String(value) : "";

/** Lee el jsonb de `lead_notice_context` sin confiar en su forma. */
export const parseLeadNoticeContext = (raw: unknown): LeadNoticeContext => {
    const root = asRecord(raw);
    const advisor = asRecord(root.advisor);
    const email = text(advisor.email, 320);
    return {
        notifyDefault: root.notifyDefault !== false,
        organizationName: text(root.organizationName, 160),
        advisor: text(advisor.userId) && email.includes("@")
            ? { userId: text(advisor.userId), email, name: text(advisor.name, 120) || email }
            : null,
        leads: (Array.isArray(root.leads) ? root.leads : []).map((entry) => {
            const lead = asRecord(entry);
            const hours = Number(lead.windowHours);
            return {
                conversationId: text(lead.conversationId, 32),
                leadName: text(lead.leadName, 120) || null,
                product: text(lead.product, 120) || null,
                contactAttributes: lead.contactAttributes ?? null,
                channelKind: text(lead.channelKind, 32) || "other",
                lastIncomingAt: text(lead.lastIncomingAt, 40) || null,
                windowHours: lead.windowHours !== null && Number.isFinite(hours) && hours > 0 ? hours : null,
            };
        }).filter((lead) => /^\d{1,18}$/.test(lead.conversationId)),
    };
};

const CHANNEL_NAME: Record<string, string> = {
    whatsapp: "WhatsApp",
    instagram: "Instagram",
    facebook: "Facebook",
    tiktok: "TikTok",
};

const timeLeftText = (ms: number) => {
    const minutes = Math.max(1, Math.floor(ms / 60_000));
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h`;
};

/**
 * La línea de la ventana de respuesta para un correo: cuánto queda para escribirle sin plantilla, o qué hacer si ya
 * cerró. La regla de canales es la de Campañas (`campaign_channel_window_hours`, la trae la base); null si el canal no
 * cierra (Telegram), no aplica (sitio web) o el cliente nunca escribió.
 */
export const replyWindowLine = (
    lead: Pick<LeadNoticeLead, "channelKind" | "lastIncomingAt" | "windowHours">,
    nowMs: number,
): string | null => {
    if (!lead.windowHours || !lead.lastIncomingAt) return null;
    const since = Date.parse(lead.lastIncomingAt);
    if (!Number.isFinite(since)) return null;
    const name = CHANNEL_NAME[lead.channelKind];
    const of = name ? `de ${name}` : "del canal";
    const remaining = since + lead.windowHours * 3_600_000 - nowMs;
    if (remaining > 0) return `La ventana ${of} cierra en ${timeLeftText(remaining)}: respóndale antes para no necesitar una plantilla.`;
    if (lead.channelKind === "whatsapp") return "La ventana de WhatsApp ya cerró: solo se le puede escribir con una plantilla aprobada.";
    return `La ventana ${of} ya cerró: Meta no permite escribirle hasta que el cliente vuelva a escribir.`;
};

/** Lee el contexto de la base. Lanza si la función falla: el llamador decide que eso sea «failed». */
export const loadLeadNoticeContext = async (
    db: unknown,
    organizationId: string,
    advisorUserId: string,
    conversationIds: string[],
): Promise<LeadNoticeContext> => {
    const { data, error } = await asUntypedRpcClient(db).rpc("lead_notice_context", {
        p_organization_id: organizationId,
        p_advisor_user_id: advisorUserId,
        p_conversation_ids: conversationIds,
    });
    if (error) throw new Error(`lead_notice_context: ${error.message}`);
    return parseLeadNoticeContext(data);
};

/** La casilla manda; sin casilla, el ajuste del negocio. Nunca a uno mismo. */
export const decideLeadNotice = (input: {
    notifyByEmail: boolean | null | undefined;
    notifyDefault: boolean;
    senderUserId: string;
    advisorUserId: string;
}): "send" | "off" | "self" => {
    if (input.senderUserId && input.senderUserId === input.advisorUserId) return "self";
    const wanted = typeof input.notifyByEmail === "boolean" ? input.notifyByEmail : input.notifyDefault;
    return wanted ? "send" : "off";
};

/**
 * Arma y manda el aviso a UN asesor, con uno o varios leads. Nunca lanza: devuelve el resultado.
 */
export const sendLeadAssignedNotice = async (input: {
    db: unknown;
    organizationId: string;
    advisorUserId: string;
    senderUserId: string;
    senderName: string | null;
    conversationIds: string[];
    notifyByEmail: boolean | null | undefined;
    reason: "sent" | "redistributed";
    dashboardUrl: string;
    nowMs?: number;
}): Promise<LeadNoticeOutcome> => {
    if (input.senderUserId && input.senderUserId === input.advisorUserId) return "self";
    // Con la casilla desmarcada no hace falta leer nada.
    if (input.notifyByEmail === false) return "off";
    try {
        const context = await loadLeadNoticeContext(input.db, input.organizationId, input.advisorUserId, input.conversationIds);
        const decision = decideLeadNotice({
            notifyByEmail: input.notifyByEmail,
            notifyDefault: context.notifyDefault,
            senderUserId: input.senderUserId,
            advisorUserId: input.advisorUserId,
        });
        if (decision !== "send") return decision;
        if (!context.advisor) return "no_email";
        const leads = context.leads.filter((lead) => !isSilentTestContact(lead.contactAttributes));
        if (leads.length === 0) return context.leads.length > 0 ? "silent" : "failed";
        const now = input.nowMs ?? Date.now();
        const email = buildLeadAssignedEmail({
            businessName: context.organizationName,
            advisorName: context.advisor.name,
            senderName: input.senderName,
            reason: input.reason,
            dashboardUrl: input.dashboardUrl,
            leads: leads.map((lead) => ({
                conversationId: lead.conversationId,
                leadName: lead.leadName,
                product: lead.product,
                windowLine: replyWindowLine(lead, now),
            })),
        });
        await sendSimpliaEmail({ role: "operations", to: [context.advisor.email], subject: email.subject, html: email.html, text: email.text });
        return "sent";
    } catch (error) {
        // Sin ids ni correos en el log: solo el motivo.
        console.error("lead-assigned-notice: no se pudo avisar al asesor:", error instanceof Error ? error.message : String(error));
        return "failed";
    }
};
