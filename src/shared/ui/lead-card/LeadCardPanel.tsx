import type { ReactNode } from "react";
import { ChevronDown, ClipboardList, Copy, Lightbulb, ListChecks, Loader2, MessageCircleQuestion, Package, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { LeadCardField, LeadCardView } from "@/domain/lead/leadCard";
import { formatDateTime } from "@/lib/leadDisplay";
import { TONE_BADGE_CLASS, type OutcomeTone } from "@/shared/ui/lead-outcome/outcomeStyles";
import { LeadChannelCell, type LeadChannelCellValue } from "@/shared/ui/lead-table/LeadTableCells";

/** The stage's color follows the same map as the buttons and the Historial: green done, amber needs someone, red off. */
const STATUS_TONE: Record<LeadCardView["statusTone"], OutcomeTone> = {
    neutral: "neutral",
    good: "appointment",
    attention: "human",
    closed: "lost",
};

const FIELD_PLACEHOLDER: Record<Exclude<LeadCardField["state"], "received">, { text: string; className: string }> = {
    missing: { text: "Falta", className: "border-amber-300 bg-amber-50 text-amber-800" },
    skipped: { text: "Prefirió no darlo", className: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]" },
    optional: { text: "No lo dio", className: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]" },
};

type LeadCardPanelProps = {
    card: LeadCardView | null;
    loading: boolean;
    /** Header of the card. Optional: the narrow column of Seguimiento and Calidad already shows the name above. */
    leadName?: string | null;
    /** The channel, already resolved by the screen. */
    channel?: LeadChannelCellValue | null;
    /** «Qué hacer»: the suggested next step of «Leads por atender». */
    suggestion?: string | null;
    /** `wide` lays the blocks out in two columns (the «Ficha del lead» tab); `column` stacks them (420 px side panel). */
    layout?: "wide" | "column";
};

const Block = ({ icon, title, action, className, children }: {
    icon: ReactNode;
    title: string;
    action?: ReactNode;
    className?: string;
    children: ReactNode;
}) => (
    <section className={`rounded-xl border border-[#DFDDED] bg-white p-4 shadow-sm ${className ?? ""}`} aria-label={title}>
        <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5F6F8C]">
                {icon}
                {title}
            </h3>
            {action}
        </div>
        {children}
    </section>
);

/**
 * Lo que el asistente recopiló del lead y qué pasó en la conversación. Está en las tres ventanas de historial
 * (Conversaciones, Seguimiento y Calidad) para que el negocio no tenga que leer el chat para cotizar.
 *
 * Rediseño del 2026-12-26 (pedido del dueño: «más bonito, más organizado»): un encabezado con quién es, su canal y en
 * qué quedó; «Qué hacer» cuando viene de «Leads por atender»; y bloques separados para el producto, lo que respondió,
 * sus datos y el recorrido.
 */
/**
 * «Qué hacer»: the suggested next step of «Leads por atender». Its own piece because it shows also when the lead has no
 * assistant card (a business without the qualification engine still gets the suggestion).
 */
export const LeadSuggestion = ({ text }: { text: string }) => (
    <section className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3" aria-label="Qué hacer">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">Qué hacer</p>
            <p className="text-sm text-[#071D4F]">{text}</p>
        </div>
    </section>
);

export const LeadCardPanel = ({ card, loading, leadName, channel, suggestion, layout = "column" }: LeadCardPanelProps) => {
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
    const wide = layout === "wide";

    return (
        <div className="space-y-4 border-b bg-[#F5F5F8]/60 px-4 py-4 text-sm sm:px-6">
            <header className="flex flex-wrap items-center gap-3 rounded-xl border border-[#CDB8FD] bg-gradient-to-r from-[#F3EEFF] to-white p-4">
                {channel && <LeadChannelCell channel={channel} />}
                <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#773AFB]">
                        <ClipboardList className="h-3.5 w-3.5" />
                        Ficha del lead
                    </p>
                    {leadName && <p className="truncate text-base font-semibold text-[#071D4F]">{leadName}</p>}
                </div>
                <Badge variant="outline" className={`text-xs font-semibold ${TONE_BADGE_CLASS[STATUS_TONE[card.statusTone]]}`}>
                    {card.statusLabel}
                </Badge>
            </header>

            {suggestion && <LeadSuggestion text={suggestion} />}

            <div className={wide ? "grid gap-4 lg:grid-cols-2" : "space-y-4"}>
                <Block icon={<Package className="h-3.5 w-3.5" />} title="Producto">
                    <p className="text-sm" data-testid="lead-card-related-product">
                        {card.relatedProduct ? (
                            <>
                                <span className="text-muted-foreground">Producto relacionado: </span>
                                <span className="rounded-md bg-[#F3EEFF] px-2 py-0.5 font-semibold text-[#773AFB]">{card.relatedProduct}</span>
                            </>
                        ) : (
                            <span className="text-muted-foreground">Sin producto relacionado</span>
                        )}
                    </p>
                    {card.product && (
                        <p className="mt-2 text-sm">
                            <span className="text-muted-foreground">Le interesa: </span>
                            <span className="font-medium text-[#071D4F]">{card.product}</span>
                        </p>
                    )}
                </Block>

                <Block icon={<MessageCircleQuestion className="h-3.5 w-3.5" />} title="Lo que respondió">
                    {card.answers.length > 0 ? (
                        <dl className="space-y-2">
                            {card.answers.map((item) => (
                                <div key={`${item.question}-${item.answer}`} className="rounded-lg bg-[#F5F5F8] px-3 py-2">
                                    <dt className="text-xs text-[#5F6F8C]">{item.question}</dt>
                                    <dd className="break-words font-medium text-[#071D4F]">{item.answer}</dd>
                                </div>
                            ))}
                        </dl>
                    ) : (
                        <p className="text-xs text-muted-foreground">Todavía no respondió preguntas del asistente.</p>
                    )}
                    {card.pendingQuestion && (
                        <p className="mt-2 rounded-lg border border-dashed border-amber-300 px-3 py-2 text-xs text-amber-800">
                            Aún no responde: {card.pendingQuestion}
                        </p>
                    )}
                </Block>

                {card.fields.length > 0 && (
                    <Block
                        icon={<UserRound className="h-3.5 w-3.5" />}
                        title={`Datos del cliente · ${received.length} de ${card.fields.length}`}
                        className={wide ? "lg:col-span-2" : undefined}
                        action={received.length > 0 ? (
                            <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5 px-2 text-xs" onClick={() => void copyData()}>
                                <Copy className="h-3 w-3" />
                                Copiar datos
                            </Button>
                        ) : undefined}
                    >
                        <dl className={`grid gap-2 ${wide ? "sm:grid-cols-2 xl:grid-cols-3" : "grid-cols-2"}`}>
                            {card.fields.map((field) => (
                                <div key={field.key} className="min-w-0 rounded-lg border border-[#ECEAF5] px-3 py-2">
                                    <dt className="text-xs text-[#5F6F8C]">{field.label}</dt>
                                    {field.state === "received" ? (
                                        <dd className="break-words font-medium text-[#071D4F]">{field.value}</dd>
                                    ) : (
                                        <dd className="mt-0.5">
                                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${FIELD_PLACEHOLDER[field.state].className}`}>
                                                {FIELD_PLACEHOLDER[field.state].text}
                                            </span>
                                        </dd>
                                    )}
                                </div>
                            ))}
                        </dl>
                    </Block>
                )}

                {card.events.length > 0 && (
                    <Block icon={<ListChecks className="h-3.5 w-3.5" />} title="Recorrido" className={wide ? "lg:col-span-2" : undefined}>
                        <Collapsible defaultOpen={wide}>
                            <CollapsibleTrigger className="group flex w-full items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                                <ChevronDown className="h-3.5 w-3.5 transition-transform group-data-[state=closed]:-rotate-90" />
                                {card.events.length} {card.events.length === 1 ? "paso" : "pasos"} de la conversación
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                                <ol className="mt-3 space-y-3 border-l-2 border-[#CDB8FD] pl-4">
                                    {card.events.map((event, index) => (
                                        <li key={`${event.at}-${index}`} className="relative text-xs">
                                            <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#773AFB]" />
                                            <p className="font-medium text-[#071D4F]">{event.label}</p>
                                            {event.detail && <p className="break-words text-muted-foreground">{event.detail}</p>}
                                            <p className="text-muted-foreground">{formatDateTime(event.at)}</p>
                                        </li>
                                    ))}
                                </ol>
                            </CollapsibleContent>
                        </Collapsible>
                    </Block>
                )}
            </div>
        </div>
    );
};
