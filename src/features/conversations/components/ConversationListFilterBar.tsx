import { ChevronDown, Tags, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatBusinessLabel } from "@/lib/displayCopy";
import {
    CAMPAIGN_NONE,
    CONVERSATION_STATUS_OPTIONS,
    EMPTY_CONVERSATION_LIST_FILTERS,
    PRODUCT_NONE,
    hasConversationListFilters,
    type ConversationFilterOptions,
    type ConversationLabelMatchMode,
    type ConversationListFilters,
} from "@/domain/conversation/conversationListFilters";

/** Radix Select no acepta "" como valor de un ítem: «todos» viaja como este centinela y se traduce a "". */
const ANY = "__todos__";
const toSelect = (value: string) => (value === "" ? ANY : value);
const fromSelect = (value: string) => (value === ANY ? "" : value);

const LABEL_MODES: Array<{ value: ConversationLabelMatchMode; label: string; hint: string }> = [
    { value: "any", label: "Tiene alguna", hint: "Al menos una de las etiquetas elegidas." },
    { value: "all", label: "Tiene todas", hint: "Todas las elegidas; puede tener otras más." },
    { value: "only", label: "Solo estas", hint: "Exactamente las elegidas, ninguna otra." },
];

type ConversationListFilterBarProps = {
    filters: ConversationListFilters;
    options: ConversationFilterOptions;
    onChange: (next: ConversationListFilters) => void;
};

/**
 * Filtros del Listado de Conversaciones (2026-12-01), pensados como los de una bandeja de atención: sin
 * respuesta, campaña, etiquetas (alguna / todas / solo estas), producto y estado. Las reglas viven en
 * `domain/conversation/conversationListFilters.ts`; esto solo las pinta.
 */
export const ConversationListFilterBar = ({ filters, options, onChange }: ConversationListFilterBarProps) => {
    const set = (patch: Partial<ConversationListFilters>) => onChange({ ...filters, ...patch });
    const toggleLabel = (label: string) =>
        set({ labels: filters.labels.includes(label) ? filters.labels.filter((item) => item !== label) : [...filters.labels, label] });
    const modeLabel = LABEL_MODES.find((mode) => mode.value === filters.labelMode)?.label ?? "";

    return (
        <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-9 items-center gap-2 rounded-md border px-3">
                <Checkbox
                    id="conversations-unanswered"
                    checked={filters.unansweredOnly}
                    onCheckedChange={(checked) => set({ unansweredOnly: checked === true })}
                />
                <Label
                    htmlFor="conversations-unanswered"
                    className="cursor-pointer text-sm font-normal"
                    title="El último mensaje lo escribió el cliente y nadie le ha contestado todavía."
                >
                    Sin respuesta
                </Label>
            </div>

            {/* «Sin etiqueta»: lo que el asistente todavía no clasificó. Excluye al filtro de etiquetas. */}
            <div className="flex h-9 items-center gap-2 rounded-md border px-3">
                <Checkbox
                    id="conversations-without-label"
                    checked={filters.withoutLabel}
                    onCheckedChange={(checked) => set(checked === true ? { withoutLabel: true, labels: [] } : { withoutLabel: false })}
                />
                <Label
                    htmlFor="conversations-without-label"
                    className="cursor-pointer text-sm font-normal"
                    title="Conversaciones que todavía no tienen ninguna etiqueta."
                >
                    Sin etiqueta
                </Label>
            </div>

            <Popover>
                <PopoverTrigger asChild>
                    <Button type="button" variant="outline" className="h-9 gap-2 text-sm font-normal" disabled={filters.withoutLabel}>
                        <Tags className="h-4 w-4" />
                        {filters.labels.length === 0 ? "Etiquetas" : `${modeLabel}: ${filters.labels.length}`}
                        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 space-y-3 p-3">
                    <div className="space-y-1">
                        <p className="text-xs font-semibold text-muted-foreground">Cómo combinar las etiquetas</p>
                        <Select value={filters.labelMode} onValueChange={(value) => set({ labelMode: value as ConversationLabelMatchMode })}>
                            <SelectTrigger className="h-8 text-sm" aria-label="Cómo combinar las etiquetas">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                {LABEL_MODES.map((mode) => (
                                    <SelectItem key={mode.value} value={mode.value}>{mode.label}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-[11px] text-muted-foreground">{LABEL_MODES.find((mode) => mode.value === filters.labelMode)?.hint}</p>
                    </div>
                    <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                        {options.labels.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No hay etiquetas todavía.</p>
                        ) : options.labels.map((label) => (
                            <label key={label} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-muted/50">
                                <Checkbox checked={filters.labels.includes(label)} onCheckedChange={() => toggleLabel(label)} />
                                {formatBusinessLabel(label)}
                            </label>
                        ))}
                    </div>
                    {filters.labels.length > 0 && (
                        <Button type="button" variant="ghost" size="sm" className="h-7 w-full text-xs" onClick={() => set({ labels: [] })}>
                            Quitar etiquetas
                        </Button>
                    )}
                </PopoverContent>
            </Popover>

            <Select value={toSelect(filters.campaign)} onValueChange={(value) => set({ campaign: fromSelect(value) })}>
                <SelectTrigger className="h-9 w-48" aria-label="Filtrar por campaña">
                    <SelectValue placeholder="Campaña" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={ANY}>Todas las campañas</SelectItem>
                    {options.hasWithoutCampaign && <SelectItem value={CAMPAIGN_NONE}>Sin campaña</SelectItem>}
                    {options.campaigns.map((campaign) => (
                        <SelectItem key={campaign} value={campaign}>{campaign}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            <Select value={toSelect(filters.product)} onValueChange={(value) => set({ product: fromSelect(value) })}>
                <SelectTrigger className="h-9 w-48" aria-label="Filtrar por producto">
                    <SelectValue placeholder="Producto" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={ANY}>Todos los productos</SelectItem>
                    {options.hasWithoutProduct && <SelectItem value={PRODUCT_NONE}>Sin producto</SelectItem>}
                    {options.products.map((product) => (
                        <SelectItem key={product} value={product}>{product}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            <Select value={toSelect(filters.status)} onValueChange={(value) => set({ status: fromSelect(value) })}>
                <SelectTrigger className="h-9 w-44" aria-label="Filtrar por estado de la conversación">
                    <SelectValue placeholder="Estado" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={ANY}>Todos los estados</SelectItem>
                    {CONVERSATION_STATUS_OPTIONS.map((status) => (
                        <SelectItem key={status.value} value={status.value}>{status.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            {hasConversationListFilters(filters) && (
                <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs" onClick={() => onChange(EMPTY_CONVERSATION_LIST_FILTERS)}>
                    <X className="h-3.5 w-3.5" />
                    Limpiar filtros
                </Button>
            )}
        </div>
    );
};
