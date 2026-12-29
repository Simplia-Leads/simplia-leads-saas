import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildRestrictionPreview } from "@/domain/bre/restrictions";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

/**
 * «Restricciones»: un campo por regla, con «Agregar restricción», y debajo de cada una cómo respondería el asistente.
 * Mismo componente en el onboarding y en Ajustes. Quien lo usa guarda la lista con `serializeRestrictions`
 * (una regla por línea, el formato de siempre).
 */
export const RestrictionsEditor = ({ items, onChange, businessName, template, maxItems = 20 }: {
    items: string[];
    onChange: (next: string[]) => void;
    businessName?: string;
    /** Texto de «No puedo ayudar» del negocio; sin él se usa el de fábrica. */
    template?: string;
    maxItems?: number;
}) => {
    const setItem = (index: number, value: string) => onChange(items.map((item, i) => (i === index ? value : item)));
    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-[#071D4F]">
                <p className="font-semibold">Para qué sirven</p>
                <p className="mt-1">
                    Son lo que tu asistente nunca debe decir, prometer ni hacer. Escribe una regla por campo, corta y concreta
                    («No dar precios que no estén en el catálogo»). Si un cliente toca ese tema, el asistente no lo responde:
                    le explica con amabilidad que no puede ayudarle con eso y le ofrece lo que sí puede hacer.
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                    El aviso de protección de datos no va aquí: el asistente lo envía solo, una vez, apenas el cliente comparte su primer dato.
                </p>
            </div>
            {items.length === 0 && (
                <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
                    Aún no agregaste ninguna restricción.
                </p>
            )}
            <ul className="space-y-4">
                {items.map((item, index) => {
                    const preview = buildRestrictionPreview(item, template);
                    return (
                        <li key={index} className="grid gap-3 rounded-xl border bg-white p-3 shadow-card lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor={`restriction-${index}`}>Restricción {index + 1}</Label>
                                <div className="flex items-center gap-2">
                                    <Input
                                        id={`restriction-${index}`}
                                        value={item}
                                        maxLength={240}
                                        className="min-h-11"
                                        placeholder="Ej.: No prometer descuentos, plazos ni resultados."
                                        onChange={(event) => setItem(index, event.target.value)}
                                    />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon"
                                        className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive"
                                        aria-label={`Quitar la restricción ${index + 1}`}
                                        onClick={() => onChange(items.filter((_, i) => i !== index))}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                </div>
                            </div>
                            <div className="min-w-0">
                                {preview ? (
                                    <WhatsAppChatPreview
                                        businessName={businessName || "Tu negocio"}
                                        messages={[
                                            { from: "client", text: preview.customerMessage },
                                            { from: "bot", text: preview.assistantMessage },
                                        ]}
                                        caption={preview.note}
                                    />
                                ) : (
                                    <p className="rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
                                        Escribe la restricción para ver cómo respondería el asistente.
                                    </p>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ul>
            <Button type="button" variant="outline" className="min-h-11" disabled={items.length >= maxItems} onClick={() => onChange([...items, ""])}>
                <Plus className="mr-2 h-4 w-4" />Agregar restricción
            </Button>
        </div>
    );
};
