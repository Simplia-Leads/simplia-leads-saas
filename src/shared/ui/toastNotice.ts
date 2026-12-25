import { toast } from 'sonner';

/** Un aviso ya decidido: el texto y el tono los arma quien llama (el dominio), aquí solo se muestran. */
export interface ToastNotice {
    tone: 'success' | 'info' | 'error';
    text: string;
}

/**
 * Muestra un aviso breve. Presentación pura, sin reglas de negocio: `shared/` no importa del dominio (CLAUDE.md,
 * tabla de capas). Ejemplo: `showToastNotice(describeMetaSaleOutcome(result.metaSale))`. Sin aviso, no hace nada.
 */
export const showToastNotice = (notice: ToastNotice | null | undefined): void => {
    if (!notice) return;
    if (notice.tone === 'success') toast.success(notice.text);
    else if (notice.tone === 'error') toast.error(notice.text, { duration: 8000 });
    else toast.info(notice.text, { duration: 8000 });
};
