import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, ImageOff, Loader2, Paperclip, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/**
 * Galería de adjuntos de un ticket de soporte, compartida por el portal interno
 * (/admin > Soporte) y el Centro de Ayuda del cliente (/ayuda > Mis solicitudes).
 *
 * Es presentacional: no sabe de dónde salen los archivos. Recibe la lista y una
 * función `resolveUrl` que canjea un id por una URL firmada, que cada feature
 * implementa contra su propia acción del backend.
 *
 * Por qué resuelve las URLs por adelantado en vez de al hacer clic: la versión
 * anterior hacía `window.open(await resolveUrl(id))`, y el `await` rompe la
 * cadena del gesto del usuario — el navegador lo trata como popup y lo bloquea
 * en silencio. El clic parecía no hacer nada. Con las URLs ya resueltas se
 * renderizan enlaces `<a>` de verdad, que nunca se bloquean y además permiten
 * abrir en pestaña nueva o copiar el enlace.
 */

interface GalleryAttachment {
    id: string;
    fileName: string;
    contentType: string;
    sizeBytes: number;
    createdAt: string;
}

interface SupportAttachmentGalleryProps {
    attachments: GalleryAttachment[];
    resolveUrl: (attachmentId: string) => Promise<string>;
    emptyLabel?: string;
}

const isImage = (contentType: string) => contentType.startsWith('image/');

const formatSize = (bytes: number) => bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KB`;

const formatDate = (value: string) => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime())
        ? ''
        : new Intl.DateTimeFormat('es-EC', { dateStyle: 'short', timeStyle: 'short' }).format(parsed);
};

/** Supabase Storage respeta `?download=<nombre>` para forzar la descarga. */
const toDownloadUrl = (url: string, fileName: string) =>
    `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(fileName)}`;

export const SupportAttachmentGallery = ({
    attachments,
    resolveUrl,
    emptyLabel = 'Sin adjuntos.',
}: SupportAttachmentGalleryProps) => {
    const [urls, setUrls] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [preview, setPreview] = useState<GalleryAttachment | null>(null);

    const ids = attachments.map((attachment) => attachment.id).join(',');

    const load = useCallback(async () => {
        if (!attachments.length) {
            setUrls({});
            return;
        }
        setLoading(true);
        setFailed(false);
        const resolved: Record<string, string> = {};
        let anyFailed = false;
        await Promise.all(attachments.map(async (attachment) => {
            try {
                resolved[attachment.id] = await resolveUrl(attachment.id);
            } catch {
                anyFailed = true;
            }
        }));
        setUrls(resolved);
        setFailed(anyFailed);
        setLoading(false);
        // `ids` cubre el cambio real de la lista; `attachments`/`resolveUrl` son
        // referencias nuevas en cada render del padre y provocarían un bucle.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ids]);

    useEffect(() => {
        void load();
    }, [load]);

    if (!attachments.length) {
        return <p className="text-sm text-muted-foreground">{emptyLabel}</p>;
    }

    return (
        <div className="space-y-3">
            {loading && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />Preparando los archivos...
                </p>
            )}
            {failed && !loading && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    <span>No se pudieron preparar algunos archivos.</span>
                    <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                        <RefreshCw className="mr-1.5 h-3 w-3" />Reintentar
                    </Button>
                </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
                {attachments.map((attachment) => {
                    const url = urls[attachment.id];
                    const image = isImage(attachment.contentType);
                    return (
                        <div key={attachment.id} className="overflow-hidden rounded-2xl border border-border bg-white shadow-card">
                            {image ? (
                                <button
                                    type="button"
                                    className="flex h-36 w-full items-center justify-center bg-muted/40 transition hover:bg-muted disabled:cursor-default"
                                    disabled={!url}
                                    onClick={() => setPreview(attachment)}
                                    title="Ver en grande"
                                >
                                    {url
                                        ? <img src={url} alt={attachment.fileName} className="h-full w-full object-contain" />
                                        : <ImageOff className="h-6 w-6 text-muted-foreground" />}
                                </button>
                            ) : (
                                <div className="flex h-36 w-full items-center justify-center bg-muted/40">
                                    <FileText className="h-9 w-9 text-[#071D4F]" />
                                </div>
                            )}

                            <div className="space-y-2 p-3">
                                <p className="truncate text-sm font-medium" title={attachment.fileName}>
                                    {attachment.fileName}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    {formatSize(attachment.sizeBytes)}
                                    {formatDate(attachment.createdAt) ? ` · ${formatDate(attachment.createdAt)}` : ''}
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {url ? (
                                        <>
                                            <Button asChild size="sm" variant="outline">
                                                <a href={url} target="_blank" rel="noopener noreferrer">
                                                    <Paperclip className="mr-1.5 h-3.5 w-3.5" />Ver
                                                </a>
                                            </Button>
                                            <Button asChild size="sm" variant="ghost">
                                                <a href={toDownloadUrl(url, attachment.fileName)}>
                                                    <Download className="mr-1.5 h-3.5 w-3.5" />Descargar
                                                </a>
                                            </Button>
                                        </>
                                    ) : (
                                        <span className="text-xs text-muted-foreground">
                                            {loading ? 'Preparando...' : 'No disponible'}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>

            <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle className="truncate pr-8 text-base">{preview?.fileName}</DialogTitle>
                    </DialogHeader>
                    {preview && urls[preview.id] && (
                        <img
                            src={urls[preview.id]}
                            alt={preview.fileName}
                            className="max-h-[70vh] w-full rounded-md object-contain"
                        />
                    )}
                    {preview && urls[preview.id] && (
                        <div className="flex justify-end gap-2">
                            <Button asChild variant="outline" size="sm">
                                <a href={urls[preview.id]} target="_blank" rel="noopener noreferrer">Abrir en pestaña nueva</a>
                            </Button>
                            <Button asChild size="sm">
                                <a href={toDownloadUrl(urls[preview.id], preview.fileName)}>
                                    <Download className="mr-1.5 h-3.5 w-3.5" />Descargar
                                </a>
                            </Button>
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};
