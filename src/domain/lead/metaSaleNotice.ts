/**
 * What happened to the Meta «venta» (Purchase) event after a sale was saved (2026-12-24). The server sends it
 * (`supabase/functions/_shared/meta-capi-sale.ts`) and returns this summary in `metaSale`; the screen only reports it.
 * No customer data.
 */
export type MetaSaleStatus = 'sent' | 'already_sent' | 'skipped' | 'failed' | 'inactive';

export interface MetaSaleOutcome {
    status: MetaSaleStatus;
    sent: number;
    failed: number;
    skipped: number;
    reason: string | null;
}

const STATUSES: readonly MetaSaleStatus[] = ['sent', 'already_sent', 'skipped', 'failed', 'inactive'];

/** Reads what the server returned; anything else means there is nothing to report. */
export const readMetaSaleOutcome = (value: unknown): MetaSaleOutcome | null => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    if (!STATUSES.includes(raw.status as MetaSaleStatus)) return null;
    const count = (key: string) => (Number.isFinite(Number(raw[key])) ? Math.max(0, Math.trunc(Number(raw[key]))) : 0);
    return {
        status: raw.status as MetaSaleStatus,
        sent: count('sent'),
        failed: count('failed'),
        skipped: count('skipped'),
        reason: typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : null,
    };
};

export interface MetaSaleNotice {
    tone: 'success' | 'info' | 'error';
    text: string;
}

const ventas = (count: number) => (count === 1 ? '1 venta' : `${count} ventas`);

/**
 * The notice for the person. Nothing when the business does not use Meta CAPI (or is on the free trial), nor when
 * Meta already had the sale: there is nothing to act on.
 */
export const describeMetaSaleOutcome = (outcome: MetaSaleOutcome | null | undefined): MetaSaleNotice | null => {
    if (!outcome) return null;
    const total = outcome.sent + outcome.failed + outcome.skipped;
    switch (outcome.status) {
        case 'inactive':
        case 'already_sent':
            return null;
        case 'sent': {
            if (total <= 1) return { tone: 'success', text: 'Venta enviada a Meta.' };
            const sent = `${ventas(outcome.sent)} ${outcome.sent === 1 ? 'enviada' : 'enviadas'} a Meta.`;
            const skipped = outcome.skipped > 0 ? ` ${ventas(outcome.skipped)} no se ${outcome.skipped === 1 ? 'envió' : 'enviaron'}.` : '';
            return { tone: 'success', text: `${sent}${skipped}` };
        }
        case 'failed': {
            const why = outcome.reason ? ` Motivo: ${outcome.reason}` : '';
            const which = total > 1
                ? `${ventas(outcome.failed)} de ${total} no ${outcome.failed === 1 ? 'llegó' : 'llegaron'} a Meta.`
                : 'La venta se guardó, pero no llegó a Meta.';
            return { tone: 'error', text: `${which}${why}` };
        }
        case 'skipped': {
            const why = outcome.reason ? ` ${outcome.reason}` : '';
            const which = total > 1
                ? `${ventas(outcome.skipped)} no se ${outcome.skipped === 1 ? 'envió' : 'enviaron'} a Meta.`
                : 'La venta se guardó; no se envió a Meta.';
            return { tone: 'info', text: `${which}${why}` };
        }
    }
};

const PRECEDENCE: readonly MetaSaleStatus[] = ['inactive', 'failed', 'sent', 'skipped', 'already_sent'];

/**
 * Merges several batches (the Excel upload saves 100 rows at a time) into a single notice, with the same precedence
 * as the server (`metaSaleOutcome`): disabled, then something failed, then something was sent, then all skipped.
 */
export const mergeMetaSaleOutcomes = (outcomes: ReadonlyArray<MetaSaleOutcome | null | undefined>): MetaSaleOutcome | null => {
    const present = outcomes.filter((outcome): outcome is MetaSaleOutcome => Boolean(outcome));
    if (present.length === 0) return null;
    const status = PRECEDENCE.find((candidate) => present.some((outcome) => outcome.status === candidate)) ?? 'already_sent';
    return {
        status,
        sent: present.reduce((sum, outcome) => sum + outcome.sent, 0),
        failed: present.reduce((sum, outcome) => sum + outcome.failed, 0),
        skipped: present.reduce((sum, outcome) => sum + outcome.skipped, 0),
        reason: present.find((outcome) => outcome.status === status && outcome.reason)?.reason ?? null,
    };
};
