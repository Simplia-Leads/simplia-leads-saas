import { useCallback, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import {
    buildVariableInsertion,
    findTemplateTokens,
    insertTemplateVariable,
    previewTemplateText,
    repairTemplateEdit,
    snapSelectionToTokens,
    tokenRangeForDelete,
    type TemplatePreviewSegment,
    type TemplateVariableOption,
    type TextSelection,
} from '@/domain/bre/templateVariables';

interface TemplateVariableEditorProps {
    id?: string;
    value: string;
    onChange: (value: string) => void;
    /** Los datos que se pueden poner con un botón («+ Nombre del cliente», …). */
    variables: TemplateVariableOption[];
    placeholder?: string;
    /** Alto mínimo; el campo crece con el texto. */
    minRows?: number;
    disabled?: boolean;
    'aria-describedby'?: string;
}

// La misma caja para el texto y para el fondo que pinta los datos: un píxel de diferencia los desalinea.
const BOX = 'px-3.5 py-3 text-sm leading-relaxed';

/**
 * Editor de una plantilla del asistente con sus datos (`[nombre]`, `[fecha]`, …) como piezas enteras (pedido del dueño,
 * 2026-12-28): cada dato se pinta como una pastilla, «Borrar» o «Supr» junto a él lo quitan entero, el cursor no se
 * puede dejar dentro de uno y los botones lo ponen donde está el cursor. Las reglas viven en
 * `src/domain/bre/templateVariables.ts`; aquí solo se aplican al campo.
 *
 * El borrado no se hace a mano: se selecciona el dato y se deja que el navegador borre, así Ctrl+Z lo devuelve. Los
 * botones escriben con `insertText` por lo mismo, y solo si el navegador no lo permite cambian el texto directamente.
 *
 * Y todo cambio pasa por `repairTemplateEdit` antes de guardarse: el teclado del celular (Gboard en Android) borra sin
 * mandar «Borrar», y sin esa revisión «[nombre» se guardaba y le llegaba al cliente tal cual (Codex, PR #174). Durante
 * una composición del teclado el texto no se toca, para no cortarla: se revisa al terminar.
 */
export const TemplateVariableEditor = ({
    id,
    value,
    onChange,
    variables,
    placeholder,
    minRows = 8,
    disabled,
    'aria-describedby': describedBy,
}: TemplateVariableEditorProps) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    // La última selección conocida: dice hacia dónde se movía el cursor y dónde poner un dato desde un botón.
    const lastSelection = useRef<TextSelection | null>(null);
    const composing = useRef(false);
    // El texto al empezar una composición del teclado: al terminarla se compara con este.
    const compositionBase = useRef<string | null>(null);
    const lastWidth = useRef(0);

    const tokens = useMemo(() => findTemplateTokens(value), [value]);

    const fitHeight = useCallback(() => {
        const element = textareaRef.current;
        if (!element) return;
        element.style.height = 'auto';
        const chrome = element.offsetHeight - element.clientHeight;
        element.style.height = `${Math.max(element.scrollHeight + chrome, element.offsetHeight)}px`;
    }, []);

    useLayoutEffect(() => {
        fitHeight();
    }, [value, fitHeight]);

    // El alto depende del ancho (las líneas largas se parten): se recalcula solo si cambió el ancho.
    useLayoutEffect(() => {
        const element = textareaRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            const width = Math.round(entry.contentRect.width);
            if (width === lastWidth.current) return;
            lastWidth.current = width;
            fitHeight();
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, [fitHeight]);

    const handleSelect = () => {
        const element = textareaRef.current;
        if (!element || composing.current) return;
        const current = { start: element.selectionStart, end: element.selectionEnd };
        const snapped = snapSelectionToTokens(element.value, current, lastSelection.current);
        if (snapped.start !== current.start || snapped.end !== current.end) {
            element.setSelectionRange(snapped.start, snapped.end, element.selectionDirection);
        }
        lastSelection.current = snapped;
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (composing.current || (event.key !== 'Backspace' && event.key !== 'Delete')) return;
        const element = event.currentTarget;
        const range = tokenRangeForDelete(
            element.value,
            { start: element.selectionStart, end: element.selectionEnd },
            event.key,
        );
        // Solo se agranda la selección: el borrado lo hace el navegador y queda en su historial de deshacer.
        if (range) element.setSelectionRange(range.start, range.end);
    };

    // Guarda un cambio; si partió un dato, el dato se va entero (o lo escrito dentro pasa a su borde).
    const commitEdit = (previous: string, next: string, caret: number | null) => {
        const repaired = repairTemplateEdit(previous, next, caret);
        if (!repaired) {
            onChange(next);
            return;
        }
        onChange(repaired.text);
        lastSelection.current = { start: repaired.caret, end: repaired.caret };
        requestAnimationFrame(() => {
            const element = textareaRef.current;
            if (element && element.value === repaired.text) element.setSelectionRange(repaired.caret, repaired.caret);
        });
    };

    const insertVariable = (raw: string) => {
        const element = textareaRef.current;
        if (!element || disabled) return;
        const text = element.value;
        const base = lastSelection.current ?? { start: text.length, end: text.length };
        const selection = snapSelectionToTokens(text, {
            start: Math.min(base.start, text.length),
            end: Math.min(base.end, text.length),
        });
        element.focus();
        element.setSelectionRange(selection.start, selection.end);
        const insertion = buildVariableInsertion(text, selection, raw);
        const inserted = typeof document.execCommand === 'function' && document.execCommand('insertText', false, insertion);
        if (inserted && element.value !== text) {
            const caret = selection.start + insertion.length;
            lastSelection.current = { start: caret, end: caret };
            return;
        }
        const next = insertTemplateVariable(text, selection, raw);
        onChange(next.text);
        lastSelection.current = { start: next.caret, end: next.caret };
        requestAnimationFrame(() => {
            element.focus();
            element.setSelectionRange(next.caret, next.caret);
        });
    };

    // El botón no le quita el foco al texto: así el dato va donde estaba el cursor.
    const keepFocus = (event: MouseEvent) => event.preventDefault();

    return (
        <div className="space-y-2">
            <div className={cn('relative rounded-[11px] bg-white', disabled && 'bg-muted/50')}>
                <div
                    aria-hidden
                    className={cn(
                        'pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-[11px] border border-transparent text-transparent',
                        BOX,
                    )}
                >
                    {tokens.length === 0
                        ? value
                        : tokens.map((token, index) => (
                            <span key={`${token.start}-${token.raw}`}>
                                {value.slice(index === 0 ? 0 : tokens[index - 1].end, token.start)}
                                <mark className="rounded-[4px] bg-[#773AFB]/15 text-transparent shadow-[0_0_0_1.5px_rgba(119,58,251,0.22)]">
                                    {token.raw}
                                </mark>
                            </span>
                        ))}
                    {tokens.length > 0 ? value.slice(tokens[tokens.length - 1].end) : null}
                </div>
                <Textarea
                    ref={textareaRef}
                    id={id}
                    value={value}
                    onChange={(event) => {
                        if (composing.current) onChange(event.target.value);
                        else commitEdit(value, event.target.value, event.target.selectionStart);
                    }}
                    onSelect={handleSelect}
                    onKeyDown={handleKeyDown}
                    onCompositionStart={(event) => {
                        composing.current = true;
                        compositionBase.current = event.currentTarget.value;
                    }}
                    onCompositionEnd={(event) => {
                        composing.current = false;
                        const element = event.currentTarget;
                        const base = compositionBase.current;
                        compositionBase.current = null;
                        if (base !== null && base !== element.value) commitEdit(base, element.value, element.selectionStart);
                        handleSelect();
                    }}
                    rows={minRows}
                    disabled={disabled}
                    placeholder={placeholder}
                    aria-describedby={describedBy}
                    className={cn('relative resize-none overflow-hidden bg-transparent', BOX)}
                />
            </div>
            {variables.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Datos que puedes poner en el mensaje">
                    {variables.map((variable) => (
                        <Button
                            key={variable.key}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 rounded-full border-[#773AFB]/40 text-xs text-[#4B22B8] hover:bg-[#773AFB]/10"
                            disabled={disabled}
                            onMouseDown={keepFocus}
                            onClick={() => insertVariable(variable.raw)}
                            title={`Pone ${variable.raw} donde está el cursor`}
                        >
                            <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                            {variable.label}
                        </Button>
                    ))}
                </div>
            )}
        </div>
    );
};

const PreviewBubble = ({ title, segments }: { title: string; segments: TemplatePreviewSegment[] }) => (
    <div className="rounded-lg border border-[#DFDDED] bg-white p-3">
        <p className="mb-1.5 text-xs font-semibold text-[#5F6F8C]">{title}</p>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[#071D4F]">
            {segments.map((segment, index) =>
                segment.kind === 'text' ? (
                    <span key={index}>{segment.text}</span>
                ) : (
                    <span key={index} className="rounded bg-[#773AFB]/10 px-1 text-[#4B22B8]">{segment.label}</span>
                ))}
        </p>
    </div>
);

/**
 * «Así lo verá el cliente»: el mismo mensaje con el nombre puesto y sin él, como lo deja el asistente cuando el cliente
 * todavía no lo dio (`previewTemplateText`). Los demás datos se muestran con su nombre en español.
 */
export const TemplateMessagePreview = ({ text, sampleName }: { text: string; sampleName: string }) => {
    const withName = previewTemplateText(text, { name: sampleName });
    const withoutName = previewTemplateText(text);
    const hasOtherData = withName.some((segment) => segment.kind === 'variable');
    return (
        <section className="space-y-2" aria-label="Así lo verá el cliente">
            <p className="text-sm font-medium text-[#071D4F]">Así lo verá el cliente</p>
            <div className="grid gap-3 md:grid-cols-2">
                <PreviewBubble title={`Si ya dio su nombre (por ejemplo, ${sampleName})`} segments={withName} />
                <PreviewBubble title="Si todavía no lo dio" segments={withoutName} />
            </div>
            {hasOtherData && (
                <p className="text-xs text-muted-foreground">
                    Los otros datos se ven aquí con su nombre; al enviar, el asistente pone el dato real de esa conversación.
                </p>
            )}
        </section>
    );
};
