/**
 * «Avisarle por correo» (pedido del dueño, 2026-12-26): qué pasó con el correo al asesor que recibió un lead. El
 * servidor decide y envía (`_shared/lead-assigned-notice.ts`); esto solo lee su respuesta y se lo dice a quien envió.
 * Los valores son los mismos del servidor (`LeadNoticeOutcome`).
 */
export type LeadNoticeOutcome = 'sent' | 'off' | 'self' | 'no_email' | 'silent' | 'failed';

const OUTCOMES: readonly LeadNoticeOutcome[] = ['sent', 'off', 'self', 'no_email', 'silent', 'failed'];

export const readLeadNoticeOutcome = (value: unknown): LeadNoticeOutcome | null =>
    typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value) ? value as LeadNoticeOutcome : null;

/** El reparto: cuántos asesores quedaron en cada resultado. */
export type LeadNoticeSummary = Partial<Record<LeadNoticeOutcome, number>>;

export const readLeadNoticeSummary = (value: unknown): LeadNoticeSummary => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const summary: LeadNoticeSummary = {};
    for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
        const outcome = readLeadNoticeOutcome(key);
        const n = Number(count);
        if (outcome && Number.isInteger(n) && n > 0) summary[outcome] = n;
    }
    return summary;
};

export interface LeadNoticeToast {
    tone: 'success' | 'info' | 'error';
    text: string;
}

/** Lo que ve quien envió. Nada cuando no pidió aviso, se lo envió a sí mismo o era una prueba silenciosa. */
export const describeLeadNoticeOutcome = (outcome: LeadNoticeOutcome | null | undefined): LeadNoticeToast | null => {
    switch (outcome) {
        case 'sent': return { tone: 'success', text: 'Le avisamos por correo.' };
        case 'no_email': return { tone: 'info', text: 'No le avisamos por correo: esa persona no tiene un correo activo en el equipo.' };
        case 'failed': return { tone: 'error', text: 'No pudimos avisarle por correo. El lead sí quedó en su bandeja.' };
        default: return null;
    }
};

const asesores = (count: number) => (count === 1 ? '1 asesor' : `${count} asesores`);

/** El reparto al aprobar una ausencia: un correo por asesor. */
export const describeLeadNoticeSummary = (summary: LeadNoticeSummary): LeadNoticeToast | null => {
    const sent = summary.sent ?? 0;
    const failed = (summary.failed ?? 0) + (summary.no_email ?? 0);
    if (!sent && !failed) return null;
    if (!failed) return { tone: 'success', text: `Avisamos por correo a ${asesores(sent)}.` };
    const prefix = sent ? `Avisamos por correo a ${asesores(sent)}; ` : '';
    return { tone: 'error', text: `${prefix}a ${asesores(failed)} no le${failed === 1 ? '' : 's'} llegó el aviso. Los leads sí quedaron en sus bandejas.` };
};
