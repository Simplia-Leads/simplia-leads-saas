import { Paperclip, X } from 'lucide-react';
import { Label } from '@/components/ui/label';

/**
 * Selector de archivos para acompañar un mensaje de soporte (respuesta del
 * cliente, respuesta del agente o nota de resolución). Presentacional: valida
 * tipo/tamaño/cantidad y mantiene la lista; quien lo usa decide qué hacer con
 * los archivos al enviar.
 */

export const SUPPORT_MAX_ATTACHMENTS = 3;
export const SUPPORT_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const SUPPORT_ALLOWED_ATTACHMENT_TYPES = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
];

interface SupportFilePickerProps {
    files: File[];
    onChange: (files: File[]) => void;
    onReject: (message: string) => void;
    disabled?: boolean;
    label?: string;
}

export const SupportFilePicker = ({
    files,
    onChange,
    onReject,
    disabled,
    label = 'Adjuntar archivo',
}: SupportFilePickerProps) => {
    const addFiles = (selected: FileList | null) => {
        if (!selected) return;
        const next = [...files];
        for (const file of Array.from(selected)) {
            if (next.length >= SUPPORT_MAX_ATTACHMENTS) {
                onReject(`Puedes adjuntar hasta ${SUPPORT_MAX_ATTACHMENTS} archivos por mensaje.`);
                break;
            }
            if (!SUPPORT_ALLOWED_ATTACHMENT_TYPES.includes(file.type)) {
                onReject(`"${file.name}" no es un formato permitido. Usa PNG, JPG, WEBP o PDF.`);
                continue;
            }
            if (file.size > SUPPORT_MAX_ATTACHMENT_BYTES) {
                onReject(`"${file.name}" supera los 10 MB.`);
                continue;
            }
            next.push(file);
        }
        onChange(next);
    };

    return (
        <div className="flex flex-wrap items-center gap-2">
            {files.map((file, index) => (
                <span
                    key={`${file.name}-${index}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-muted/40 px-2 py-1 text-xs"
                >
                    <Paperclip className="h-3 w-3 shrink-0" />
                    <span className="truncate" title={file.name}>{file.name}</span>
                    <button
                        type="button"
                        className="shrink-0 text-muted-foreground transition hover:text-destructive"
                        onClick={() => onChange(files.filter((_, position) => position !== index))}
                        aria-label={`Quitar ${file.name}`}
                    >
                        <X className="h-3 w-3" />
                    </button>
                </span>
            ))}
            {files.length < SUPPORT_MAX_ATTACHMENTS && !disabled && (
                <Label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">
                    <Paperclip className="h-3.5 w-3.5" />{label}
                    <input
                        type="file"
                        className="sr-only"
                        accept={SUPPORT_ALLOWED_ATTACHMENT_TYPES.join(',')}
                        multiple
                        onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }}
                    />
                </Label>
            )}
        </div>
    );
};
