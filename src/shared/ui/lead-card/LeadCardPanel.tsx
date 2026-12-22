import { ChevronDown, ClipboardList, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { LeadCardField, LeadCardView } from "@/domain/lead/leadCard";
import { formatDateTime } from "@/lib/leadDisplay";

const TONE_CLASS: Record<LeadCardView["statusTone"], string> = {
    neutral: "border-muted text-muted-foreground",
    good: "border-emerald-300 text-emerald-700",
    attention: "border-amber-300 text-amber-700",
    closed: "border-rose-300 text-rose-700",
};

const FIELD_PLACEHOLDER: Record<Exclude<LeadCardField["state"], "received">, { text: string; className: string }> = {
    missing: { text: "Falta", className: "font-medium text-amber-700" },
    skipped: { text: "Prefirió no darlo", className: "text-muted-foreground" },
    optional: { text: "No lo dio", className: "text-muted-foreground" },
};

type LeadCardPanelProps = {
    card: LeadCardView | null;
    loading: boolean;
};

/**
 * Lo que el asistente recopiló del lead y qué pasó en la conversación. Está en las tres ventanas de historial
 * (Conversaciones, Seguimiento y Calidad) para que el negocio no tenga que leer el chat para cotizar.
 */
export const LeadCardPanel = ({ card, loading }: LeadCardPanelProps) => {
    if (loading) {
        return (
            <div className="flex items-center gap-2 border-b px-4 py-3 text-xs text-muted-foreground sm:px-6">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Cargando la ficha del lead...
            </div>
        );
    }
    if (!card) return null;

    const received = card.fields.filter((field) => field.state === "received");
    const copyData = async () => {
        const lines = [
            card.relatedProduct ? `Producto relacionado: ${card.relatedProduct}` : "Sin producto relacionado",
            ...(card.product ? [`Le interesa: ${card.product}`] : []),
            ...card.answers.map((item) => `${item.question} ${item.answer}`),
            ...received.map((field) => `${field.label}: ${field.value}`),
        ];
        try {
            await navigator.clipboard.writeText(lines.join("\n"));
            toast.success("Datos copiados");
        } catch {
            toast.error("No se pudieron copiar los datos");
        }
    };

    return (
        <div className="space-y-3 border-b px-4 py-3 text-sm sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                    <ClipboardList className="h-3.5 w-3.5" />
                    Ficha del lead
                </span>
                <Badge variant="outline" className={TONE_CLASS[card.statusTone]}>{card.statusLabel}</Badge>
            </div>

            <p className="text-sm" data-testid="lead-card-related-product">
                {card.relatedProduct ? (
                    <>
                        <span className="text-muted-foreground">Producto relacionado: </span>
                        <span className="font-medium">{card.relatedProduct}</span>
                    </>
                ) : (
                    <span className="text-muted-foreground">Sin producto relacionado</span>
                )}
            </p>

            {card.product && (
                <p className="text-sm">
                    <span className="text-muted-foreground">Le interesa: </span>
                    <span className="font-medium">{card.product}</span>
                </p>
            )}

            {card.answers.length > 0 && (
                <dl className="space-y-1.5">
                    {card.answers.map((item) => (
                        <div key={`${item.question}-${item.answer}`}>
                            <dt className="text-xs text-muted-foreground">{item.question}</dt>
                            <dd className="break-words font-medium">{item.answer}</dd>
                        </div>
                    ))}
                </dl>
            )}

            {card.pendingQuestion && (
                <p className="text-xs text-muted-foreground">Aún no responde: {card.pendingQuestion}</p>
            )}

            {card.fields.length > 0 && (
                <dl className="space-y-1">
                    {card.fields.map((field) => (
                        <div key={field.key} className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-xs text-muted-foreground">{field.label}</dt>
                            {field.state === "received" ? (
                                <dd className="min-w-0 break-words text-right font-medium">{field.value}</dd>
                            ) : (
                                <dd className={`text-right text-xs ${FIELD_PLACEHOLDER[field.state].className}`}>
                                    {FIELD_PLACEHOLDER[field.state].text}
                                </dd>
                            )}
                        </div>
                    ))}
                </dl>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
                {received.length > 0 && (
                    <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => void copyData()}>
                        <Copy className="h-3 w-3" />
                        Copiar datos
                    </Button>
                )}
                {card.events.length > 0 && (
                    <Collapsible className="w-full">
                        <CollapsibleTrigger className="group flex w-full items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                            <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=closed]:-rotate-90" />
                            Recorrido ({card.events.length})
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            <ol className="mt-2 space-y-2 border-l pl-3">
                                {card.events.map((event, index) => (
                                    <li key={`${event.at}-${index}`} className="text-xs">
                                        <p className="font-medium text-foreground">{event.label}</p>
                                        {event.detail && <p className="break-words text-muted-foreground">{event.detail}</p>}
                                        <p className="text-muted-foreground">{formatDateTime(event.at)}</p>
                                    </li>
                                ))}
                            </ol>
                        </CollapsibleContent>
                    </Collapsible>
                )}
            </div>
        </div>
    );
};
