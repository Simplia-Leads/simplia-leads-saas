import { toast } from 'sonner';

/** A notice that is already decided: the caller (the domain) builds the text and tone; this only displays it. */
export interface ToastNotice {
    tone: 'success' | 'info' | 'error';
    text: string;
}

/**
 * Shows a short toast. Pure presentation, no business rules: `shared/` does not import from the domain (CLAUDE.md,
 * layer table). Example: `showToastNotice(describeMetaSaleOutcome(result.metaSale))`. Without a notice it does nothing.
 */
export const showToastNotice = (notice: ToastNotice | null | undefined): void => {
    if (!notice) return;
    if (notice.tone === 'success') toast.success(notice.text);
    else if (notice.tone === 'error') toast.error(notice.text, { duration: 8000 });
    else toast.info(notice.text, { duration: 8000 });
};
