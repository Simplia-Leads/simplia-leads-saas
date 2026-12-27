import { ChevronDown, Tags, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatBusinessLabel } from "@/lib/displayCopy";
import { ChannelLogo, type ChannelLogoSlug } from "@/shared/ui/channel/ChannelLogo";

/**
 * Los filtros que pinta la barra. Misma forma que `ConversationListFilters`
 * (src/domain/conversation/conversationListFilters.ts); repetida aquí porque `shared/` no importa `domain/`.
 */
export type LeadFilterValues = {
    unansweredOnly: boolean;
    withoutLabel: boolean;
    campaign: string;
    labels: string[];
    labelMode: "any" | "all" | "only";
    product: string;
    channels: string[];
};

type LabelMode = LeadFilterValues["labelMode"];
type Choice = { value: string; label: string };

/** Radix Select no acepta "" como valor de un ítem: «todos» viaja como este centinela y se traduce a "". */
const ANY = "__todos__";
const toSelect = (value: string) => (value === "" ? ANY : value);
const fromSelect = (value: string) => (value === ANY ? "" : value);

const LABEL_MODES: Array<{ value: LabelMode; label: string; hint: string }> = [
    { value: "any", label: "Tiene alguna", hint: "Al menos una de las etiquetas elegidas." },
    { value: "all", label: "Tiene todas", hint: "Todas las elegidas; puede tener otras más." },
    { value: "only", label: "Solo estas", hint: "Exactamente las elegidas, ninguna otra." },
];

type LeadFilterBarProps<T extends LeadFilterValues> = {
    filters: T;
    onChange: (next: T) => void;
    /** Ya armadas por `filterBarChoices` (domain): incluyen «Sin campaña» / «Sin producto» cuando aplican. */
    channelItems: Array<{ slug: ChannelLogoSlug; label: string }>;
    campaignOptions: Choice[];
    productOptions: Choice[];
    labelOptions: string[];
    /** Hay algún filtro puesto (muestra «Limpiar filtros»). */
    canClear: boolean;
    onClear: () => void;
    /**
     * «Sin respuesta» y «Sin etiqueta» son del Listado. «Leads por atender» tiene su propio «Solo sin responder»
     * (que nadie del equipo le respondió) y el Historial y Seguimiento no los necesitan.
     */
    showListadoChecks?: boolean;
    /** Seguimiento no filtra por etiqueta: cada tabla ya es una etiqueta. */
    showLabels?: boolean;
};

/**
 * La barra de filtros de las bandejas (2026-12-26): las tres vistas de Conversaciones y las dos tablas de Seguimiento.
 * Canal (los logos se encienden y apagan), etiquetas (alguna / todas / solo estas; solo las que traen las filas de la
 * vista), campaña del anuncio y producto del catálogo; en el Listado, además, «Sin respuesta» y «Sin etiqueta». Sin
 * filtro de estado (decisión del dueño, 2026-12-26). Las reglas viven en `domain/conversation/conversationListFilters.ts`;
 * esto solo las pinta.
 */
export const LeadFilterBar = <T extends LeadFilterValues>({
    filters,
    onChange,
    channelItems,
    campaignOptions,
    productOptions,
    labelOptions,
    canClear,
    onClear,
    showListadoChecks = true,
    showLabels = true,
}: LeadFilterBarProps<T>) => {
    const set = (patch: Partial<LeadFilterValues>) => onChange({ ...filters, ...patch });
    const toggleChannel = (channel: string) =>
        set({ channels: filters.channels.includes(channel) ? filters.channels.filter((item) => item !== channel) : [...filters.channels, channel] });
    const toggleLabel = (label: string) =>
        set({ labels: filters.labels.includes(label) ? filters.labels.filter((item) => item !== label) : [...filters.labels, label] });
    const modeLabel = LABEL_MODES.find((mode) => mode.value === filters.labelMode)?.label ?? "";

    return (
        <div className="flex flex-wrap items-center gap-2">
            {/* Canal: un logo por canal que traen las filas; ninguno encendido = todos. */}
            {channelItems.length > 1 && (
                <div className="flex h-9 items-center gap-1 rounded-md border px-1.5" role="group" aria-label="Filtrar por canal">
                    {channelItems.map(({ slug, label }) => {
                        const active = filters.channels.includes(slug);
                        return (
                            <button
                                key={slug}
                                type="button"
                                aria-pressed={active}
                                title={active ? `Quitar ${label}` : `Solo ${label}`}
                                onClick={() => toggleChannel(slug)}
                                className={`rounded-md p-1 transition ${active ? "bg-[#F3EEFF] ring-2 ring-[#773AFB]" : filters.channels.length > 0 ? "opacity-40 hover:opacity-100" : "hover:bg-muted"}`}
                            >
                                <ChannelLogo slug={slug} label={label} className="h-5 w-5" />
                            </button>
                        );
                    })}
                </div>
            )}

            {showListadoChecks && (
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
            )}

            {/* «Sin etiqueta»: lo que el asistente todavía no clasificó. Excluye al filtro de etiquetas. */}
            {showListadoChecks && (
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
            )}

            {showLabels && (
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
                        <Select value={filters.labelMode} onValueChange={(value) => set({ labelMode: value as LabelMode })}>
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
                        {labelOptions.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Ninguna conversación de esta sección tiene etiquetas.</p>
                        ) : labelOptions.map((label) => (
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
            )}

            <Select value={toSelect(filters.campaign)} onValueChange={(value) => set({ campaign: fromSelect(value) })}>
                <SelectTrigger className="h-9 w-48" aria-label="Filtrar por campaña">
                    <SelectValue placeholder="Campaña" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={ANY}>Todas las campañas</SelectItem>
                    {campaignOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            <Select value={toSelect(filters.product)} onValueChange={(value) => set({ product: fromSelect(value) })}>
                <SelectTrigger className="h-9 w-48" aria-label="Filtrar por producto">
                    <SelectValue placeholder="Producto" />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value={ANY}>Todos los productos</SelectItem>
                    {productOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>

            {canClear && (
                <Button type="button" variant="ghost" size="sm" className="h-9 gap-1 text-xs" onClick={onClear}>
                    <X className="h-3.5 w-3.5" />
                    Limpiar filtros
                </Button>
            )}
        </div>
    );
};
