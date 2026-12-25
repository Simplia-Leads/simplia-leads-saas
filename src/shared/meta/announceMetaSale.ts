import { toast } from 'sonner';
import { describeMetaSaleOutcome, type MetaSaleOutcome } from '@/domain/lead/metaSaleNotice';

/**
 * Avisa qué pasó con el evento «venta» de Meta. La venta ya la mandó el servidor (`lead-workflow-api`): aquí solo se
 * cuenta. Sin Meta CAPI en el negocio no dice nada.
 */
export const announceMetaSale = (outcome: MetaSaleOutcome | null | undefined): void => {
    const notice = describeMetaSaleOutcome(outcome);
    if (!notice) return;
    if (notice.tone === 'success') toast.success(notice.text);
    else if (notice.tone === 'error') toast.error(notice.text, { duration: 8000 });
    else toast.info(notice.text, { duration: 8000 });
};
