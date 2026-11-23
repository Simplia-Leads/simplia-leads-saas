/**
 * Cupo del buzón de Campañas por correo. Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §2.
 *
 * El cupo lo calcula UNA sola fuente, `public.email_campaign_readiness` (SQL):
 * la usan el claim del worker y esta pantalla. Aquí solo se interpreta lo que
 * devuelve (requisitos, textos) y se estima en cuántos días termina una campaña.
 * Sin copia Deno: el servidor no necesita nada de este archivo.
 */

export type MailboxTier = "gmail_consumer" | "google_workspace" | "microsoft_365";
export type EmailProvider = "google" | "microsoft";
export type EmailBlockReason = "email_auth_failed" | "email_blocked" | "rate_limited" | "daily_limit";

export interface EmailCampaignReadiness {
    planTier: string;
    businessName: string;
    provider: EmailProvider;
    connected: boolean;
    mailbox: string | null;
    tier: MailboxTier;
    providerDailyLimit: number;
    tierDailyCap: number;
    warmupDay: number;
    warmupCap: number | null;
    warmupSchedule: number[];
    dailyCap: number;
    sentLast24h: number;
    remainingToday: number;
    perMinute: number;
    perRun: number;
    testEmailsToday: number;
    testEmailsPerDay: number;
    blockedUntil: string | null;
    blockReason: EmailBlockReason | null;
    lastError: string | null;
    lastErrorAt: string | null;
    firstCampaignSendAt: string | null;
}

export const MAILBOX_TIER_LABELS: Record<MailboxTier, string> = {
    gmail_consumer: "Gmail gratuito",
    google_workspace: "Google Workspace",
    microsoft_365: "Microsoft 365",
};

export const EMAIL_PROVIDER_LABELS: Record<EmailProvider, string> = {
    google: "Google (Gmail)",
    microsoft: "Microsoft 365 (Outlook)",
};

export const EMAIL_BLOCK_REASON_LABELS: Record<EmailBlockReason, string> = {
    email_auth_failed: "La conexión con tu correo venció o se revocó. Vuelve a conectarlo para seguir enviando.",
    email_blocked: "Tu proveedor de correo bloqueó los envíos desde esta cuenta. Revisa el aviso en tu bandeja y vuelve a conectar.",
    rate_limited: "Tu proveedor pidió bajar el ritmo. Los envíos siguen solos en un rato.",
    daily_limit: "Tu proveedor dice que se llegó a su límite diario. Los envíos siguen solos mañana.",
};

const BLOCK_REASONS = Object.keys(EMAIL_BLOCK_REASON_LABELS) as EmailBlockReason[];
const TIERS = Object.keys(MAILBOX_TIER_LABELS) as MailboxTier[];

const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const num = (value: unknown, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};
const nullableNum = (value: unknown) => (value === null || value === undefined || value === "" ? null : num(value));
const nullableText = (value: unknown) => (value === null || value === undefined || value === "" ? null : String(value));

export const parseEmailCampaignReadiness = (raw: unknown): EmailCampaignReadiness => {
    const source = record(raw);
    const tier = TIERS.includes(source.tier as MailboxTier) ? source.tier as MailboxTier : "gmail_consumer";
    const blockReason = BLOCK_REASONS.includes(source.blockReason as EmailBlockReason) ? source.blockReason as EmailBlockReason : null;
    return {
        planTier: String(source.planTier ?? "paid"),
        businessName: String(source.businessName ?? ""),
        provider: source.provider === "microsoft" ? "microsoft" : "google",
        connected: source.connected === true,
        mailbox: nullableText(source.mailbox),
        tier,
        providerDailyLimit: num(source.providerDailyLimit),
        tierDailyCap: num(source.tierDailyCap),
        warmupDay: Math.max(1, num(source.warmupDay, 1)),
        warmupCap: nullableNum(source.warmupCap),
        warmupSchedule: Array.isArray(source.warmupSchedule) ? source.warmupSchedule.map((value) => num(value)).filter((value) => value > 0) : [],
        dailyCap: num(source.dailyCap),
        sentLast24h: num(source.sentLast24h),
        remainingToday: num(source.remainingToday),
        perMinute: num(source.perMinute),
        perRun: num(source.perRun),
        testEmailsToday: num(source.testEmailsToday),
        testEmailsPerDay: num(source.testEmailsPerDay, 10),
        blockedUntil: nullableText(source.blockedUntil),
        blockReason,
        lastError: nullableText(source.lastError),
        lastErrorAt: nullableText(source.lastErrorAt),
        firstCampaignSendAt: nullableText(source.firstCampaignSendAt),
    };
};

export type EmailRequirementKey = "plan" | "connected" | "mailbox" | "healthy";

export interface EmailRequirement {
    key: EmailRequirementKey;
    ok: boolean;
    /** Si no se cumple, ¿impide crear y lanzar campañas? (`mailbox` solo avisa). */
    blocking: boolean;
    title: string;
    detail: string;
}

/** «Para usar esto primero…»: la lista que la pestaña muestra arriba. */
export const emailCampaignRequirements = (readiness: EmailCampaignReadiness): EmailRequirement[] => {
    const authBlocked = readiness.blockReason === "email_auth_failed" || readiness.blockReason === "email_blocked";
    return [
        {
            key: "plan",
            ok: readiness.planTier === "paid",
            blocking: true,
            title: "Plan completo",
            detail: readiness.planTier === "paid"
                ? "Tu plan incluye campañas por correo, sin costo por envío."
                : "Las campañas por correo se habilitan en el plan completo.",
        },
        {
            key: "connected",
            ok: readiness.connected,
            blocking: true,
            title: "Correo del negocio conectado",
            detail: readiness.connected
                ? `Los correos salen de tu ${EMAIL_PROVIDER_LABELS[readiness.provider]}. No hace falta otra credencial.`
                : "Conecta tu Gmail o tu Microsoft 365 en Integraciones → Correo. Es la misma conexión que usa tu asistente para confirmar citas.",
        },
        {
            key: "mailbox",
            ok: Boolean(readiness.mailbox),
            blocking: false,
            title: "Cuenta remitente identificada",
            detail: readiness.mailbox
                ? `Los correos salen desde ${readiness.mailbox}.`
                : "No sabemos qué cuenta conectaste, así que aplicamos el cupo más bajo (Gmail gratuito). Vuelve a conectarla para ver la cuenta y tu cupo real.",
        },
        {
            key: "healthy",
            ok: !authBlocked,
            blocking: true,
            title: "Conexión funcionando",
            detail: authBlocked
                ? EMAIL_BLOCK_REASON_LABELS[readiness.blockReason as EmailBlockReason]
                : "El último envío con tu correo funcionó, o todavía no has enviado.",
        },
    ];
};

export const canCreateEmailCampaigns = (readiness: EmailCampaignReadiness): boolean =>
    emailCampaignRequirements(readiness).every((requirement) => requirement.ok || !requirement.blocking);

export interface EmailDeliveryEstimate {
    /** Cuántos días (de 24 h) tarda en salir todo. 0 si no hay destinatarios. */
    days: number;
    /** Cuántos salen cada día: hoy lo que queda del cupo, después el cupo con el calentamiento. */
    perDay: number[];
}

/**
 * Plan de envío por día. Aproximado: el cupo es una ventana móvil de 24 h y el
 * ritmo real depende de cuántos caben por corrida. Sin envíos todavía, el
 * calentamiento empieza el día del primer envío (hoy = día 1). Tope de 365 días.
 */
export const estimateEmailDelivery = (total: number, readiness: EmailCampaignReadiness): EmailDeliveryEstimate => {
    let remaining = Math.max(0, Math.trunc(total));
    const perDay: number[] = [];
    if (remaining === 0) return { days: 0, perDay };
    const capForDay = (offset: number) => {
        if (offset === 0) return Math.max(0, readiness.remainingToday);
        const warmup = readiness.warmupSchedule[readiness.warmupDay + offset - 1];
        return Math.max(0, warmup ? Math.min(readiness.tierDailyCap, warmup) : readiness.tierDailyCap);
    };
    for (let offset = 0; offset < 365 && remaining > 0; offset += 1) {
        const sent = Math.min(remaining, capForDay(offset));
        perDay.push(sent);
        remaining -= sent;
    }
    return { days: perDay.length, perDay };
};
