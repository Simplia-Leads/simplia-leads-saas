import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Un dato del negocio que encontramos (nombre comercial, horarios, servicios…) con «Editar». Es la misma tarjeta en
 * «Revisa lo que encontramos» del onboarding y en «Datos del negocio» de Ajustes; quien la usa decide qué hace
 * `onSave` (guardar al momento, o juntar el cambio con otros).
 */
export const ContextFieldCard = ({ id, label, text, onSave, pending = false, saveLabel = "Guardar corrección", badge }: {
    id: string;
    label: string;
    text: string;
    onSave: (text: string) => void;
    pending?: boolean;
    saveLabel?: string;
    badge?: ReactNode;
}) => {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState(text);
    useEffect(() => {
        setDraft(text);
    }, [text]);
    return (
        <div className="min-w-0 rounded-xl border bg-card p-4 shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <Label htmlFor={editing ? id : undefined} className="text-base font-medium">{label}</Label>
                <div className="flex items-center gap-2">
                    {badge}
                    <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-9" onClick={() => { setEditing((current) => !current); setDraft(text); }}>
                        {editing ? "Cancelar" : "Editar"}
                    </Button>
                </div>
            </div>
            {editing ? (
                <div className="mt-3 space-y-3">
                    <Textarea id={id} rows={Math.min(10, Math.max(3, draft.split("\n").length + 1))} value={draft} onChange={(event) => setDraft(event.target.value)} />
                    <Button
                        type="button"
                        size="sm"
                        className="min-h-11 sm:min-h-9"
                        disabled={pending || !draft.trim()}
                        onClick={() => {
                            onSave(draft);
                            setEditing(false);
                        }}
                    >
                        {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        {saveLabel}
                    </Button>
                </div>
            ) : (
                <div className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">
                    {text || <span className="italic text-muted-foreground">No encontrado</span>}
                </div>
            )}
        </div>
    );
};
