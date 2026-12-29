import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, History, Loader2, Pencil, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { formatDateTime } from "@/lib/leadDisplay";
import {
    diffRateCard,
    formatUnitUsd,
    isRegionalMarket,
    metaMarketLabel,
    type MetaRateCardParseResult,
    parseMetaRateCard,
    PRICING_CATEGORIES,
    PRICING_CATEGORY_LABELS,
    type PricingCategory,
    type PriceDiffRow,
} from "@/domain/campaigns/campaignCosts";
import { fetchPriceHistory, fetchPricingTable, type PricingCountry } from "@/infrastructure/supabase/CampaignsClient";
import { adminUpdateWhatsappPrices, type WhatsappPriceChange } from "@/infrastructure/supabase/AdminPortalClient";

/**
 * /admin → Finanzas → Tarifas de WhatsApp. Precio de lista por mensaje (USD)
 * por país y categoría, que los negocios ven en Campañas → Costos y que se
 * congela en cada envío. Editar exige manage_finance + step-up + motivo y deja
 * historial: nunca se sobrescribe una tarifa.
 * Doc: docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md
 */

const PRICING_TABLE_KEY = ["whatsapp-pricing", "table"];
const ALL = "all";

type PendingSave = { changes: WhatsappPriceChange[]; source: "manual" | "meta_csv"; reason: string; summary: string };

const SOURCE_LABELS: Record<string, string> = { seed: "Carga inicial", manual: "Manual", meta_csv: "Archivo de Meta" };

export const WhatsappPricesPanel = () => {
    const queryClient = useQueryClient();
    const { internalRoles } = useAuth();
    const canEdit = hasInternalCapability(internalRoles, "manage_finance");
    const table = useQuery({ queryKey: PRICING_TABLE_KEY, queryFn: fetchPricingTable });
    const [search, setSearch] = useState("");
    const [market, setMarket] = useState(ALL);
    const [editing, setEditing] = useState<PricingCountry | null>(null);
    const [historyFor, setHistoryFor] = useState<PricingCountry | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [pending, setPending] = useState<PendingSave | null>(null);

    const countries = useMemo(() => table.data ?? [], [table.data]);
    const markets = useMemo(() => Array.from(new Set(countries.map((item) => item.metaMarket))).sort((a, b) => {
        const regionalA = isRegionalMarket(a);
        const regionalB = isRegionalMarket(b);
        if (regionalA !== regionalB) return regionalA ? 1 : -1;
        return a.localeCompare(b);
    }), [countries]);
    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return countries.filter((item) => (market === ALL || item.metaMarket === market)
            && (!needle || item.name.toLowerCase().includes(needle) || item.countryCode.toLowerCase() === needle
                || item.callingPrefixes.some((prefix) => prefix.startsWith(needle.replace(/\D/g, "") || "-"))));
    }, [countries, market, search]);
    const lastChange = useMemo(() => {
        let latest: { at: string; by: string } | null = null;
        for (const country of countries) {
            for (const price of Object.values(country.prices)) {
                if (price && (!latest || price.effectiveFrom > latest.at)) latest = { at: price.effectiveFrom, by: price.createdByEmail };
            }
        }
        return latest;
    }, [countries]);

    const save = useMutation({
        mutationFn: (input: PendingSave & { stepUpChallengeId: string }) => adminUpdateWhatsappPrices(input),
        onSuccess: async (result) => {
            await queryClient.invalidateQueries({ queryKey: ["whatsapp-pricing"] });
            toast.success(result.changedRows > 0
                ? `Tarifas guardadas: ${result.changedRows} cambios. Aplican a los envíos desde ahora.`
                : "No había nada distinto que guardar.");
            setEditing(null);
            setImportOpen(false);
            setPending(null);
        },
        onError: (error) => {
            toast.error(error instanceof Error ? error.message : "No se pudieron guardar las tarifas.");
            setPending(null);
        },
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle>Tarifas de WhatsApp</CardTitle>
                <CardDescription>
                    Precio de lista por mensaje entregado, en USD, según el país del número que recibe y la categoría. Los negocios lo
                    ven en Campañas → Costos. Un cambio aplica a los envíos desde ese momento: lo ya enviado conserva su precio.
                    {lastChange && ` Última modificación: ${formatDateTime(lastChange.at)}${lastChange.by ? ` por ${lastChange.by}` : ""}.`}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="flex flex-wrap items-end gap-3">
                    <div className="relative min-w-[220px] flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)}
                            placeholder="Buscar país, código (EC) o prefijo (593)" />
                    </div>
                    <div className="w-full sm:w-64">
                        <Select value={market} onValueChange={setMarket}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent className="max-h-72">
                                <SelectItem value={ALL}>Todos los mercados</SelectItem>
                                {markets.map((item) => (
                                    <SelectItem key={item} value={item}>{isRegionalMarket(item) ? metaMarketLabel(item) : item}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    {canEdit && (
                        <Button type="button" variant="outline" onClick={() => setImportOpen(true)} disabled={!countries.length}>
                            <Upload className="mr-2 h-4 w-4" /> Importar archivo de Meta
                        </Button>
                    )}
                </div>

                {table.isLoading && (
                    <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando tarifas…</div>
                )}
                {table.isError && (
                    <p className="text-sm text-destructive">{table.error instanceof Error ? table.error.message : "No se pudieron cargar las tarifas."}</p>
                )}

                {!table.isLoading && (
                    <div className="overflow-x-auto rounded-xl border border-border">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>País</TableHead>
                                    <TableHead>Mercado de Meta</TableHead>
                                    {PRICING_CATEGORIES.map((category) => (
                                        <TableHead key={category} className="text-right">{PRICING_CATEGORY_LABELS[category].replace(" (ventana abierta)", "")}</TableHead>
                                    ))}
                                    <TableHead>Última modificación</TableHead>
                                    <TableHead className="w-24" />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filtered.length === 0 && (
                                    <TableRow><TableCell colSpan={8} className="text-center text-sm text-muted-foreground">Ningún país coincide.</TableCell></TableRow>
                                )}
                                {filtered.map((country) => {
                                    const latest = Object.values(country.prices)
                                        .filter(Boolean)
                                        .sort((a, b) => (b?.effectiveFrom ?? "").localeCompare(a?.effectiveFrom ?? ""))[0];
                                    return (
                                        <TableRow key={country.countryCode}>
                                            <TableCell>
                                                <p className="font-medium">{country.name}</p>
                                                <p className="text-xs text-muted-foreground">
                                                    {country.countryCode}
                                                    {country.callingPrefixes.length > 0 && ` · +${country.callingPrefixes.slice(0, 3).join(", +")}${country.callingPrefixes.length > 3 ? "…" : ""}`}
                                                </p>
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {isRegionalMarket(country.metaMarket)
                                                    ? <Badge variant="secondary">{metaMarketLabel(country.metaMarket)}</Badge>
                                                    : <span className="text-muted-foreground">Tarifa propia</span>}
                                            </TableCell>
                                            {PRICING_CATEGORIES.map((category) => (
                                                <TableCell key={category} className="text-right text-sm tabular-nums">
                                                    {country.prices[category] ? formatUnitUsd(country.prices[category]?.priceUsd ?? 0) : "—"}
                                                </TableCell>
                                            ))}
                                            <TableCell className="text-xs text-muted-foreground">
                                                {latest ? (
                                                    <>
                                                        {formatDateTime(latest.effectiveFrom)}
                                                        <br />
                                                        {latest.createdByEmail || SOURCE_LABELS[latest.source]}
                                                    </>
                                                ) : "—"}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex justify-end gap-1">
                                                    <Button type="button" size="icon" variant="ghost" aria-label={`Historial de ${country.name}`}
                                                        onClick={() => setHistoryFor(country)}>
                                                        <History className="h-4 w-4" />
                                                    </Button>
                                                    {canEdit && (
                                                        <Button type="button" size="icon" variant="ghost" aria-label={`Editar ${country.name}`}
                                                            onClick={() => setEditing(country)}>
                                                            <Pencil className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </CardContent>

            {editing && (
                <EditPricesDialog
                    country={editing}
                    marketCount={countries.filter((item) => item.metaMarket === editing.metaMarket).length}
                    busy={save.isPending || Boolean(pending)}
                    onCancel={() => setEditing(null)}
                    onSubmit={setPending}
                />
            )}
            {importOpen && (
                <ImportRateCardDialog
                    countries={countries}
                    busy={save.isPending || Boolean(pending)}
                    onCancel={() => setImportOpen(false)}
                    onSubmit={setPending}
                />
            )}
            {historyFor && <PriceHistoryDialog country={historyFor} onClose={() => setHistoryFor(null)} />}
            {pending && (
                <StepUpDialog
                    open={Boolean(pending)}
                    onOpenChange={(open) => { if (!open && !save.isPending) setPending(null); }}
                    title="Confirmar cambio de tarifas"
                    description={`${pending.summary} Ingresa tu código 2FA para guardarlo.`}
                    target={{
                        actionType: "update_whatsapp_prices",
                        resourceType: "whatsapp_message_prices",
                        payload: { changes: pending.changes, source: pending.source },
                    }}
                    onVerified={(stepUpChallengeId) => save.mutate({ ...pending, stepUpChallengeId })}
                />
            )}
        </Card>
    );
};

// ---------------------------------------------------------------------------
// Editar un país (o todo su mercado)
// ---------------------------------------------------------------------------

const parseInputPrice = (value: string): number | null => {
    const normalized = value.trim().replace(",", ".");
    if (!/^\d+(\.\d{1,6})?$/.test(normalized)) return null;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed < 10 ? parsed : null;
};

interface EditPricesDialogProps {
    country: PricingCountry;
    marketCount: number;
    busy: boolean;
    onCancel: () => void;
    onSubmit: (pending: PendingSave) => void;
}

const EditPricesDialog = ({ country, marketCount, busy, onCancel, onSubmit }: EditPricesDialogProps) => {
    const [values, setValues] = useState<Record<PricingCategory, string>>(() => {
        const initial = {} as Record<PricingCategory, string>;
        for (const category of PRICING_CATEGORIES) initial[category] = String(country.prices[category]?.priceUsd ?? "");
        return initial;
    });
    const [wholeMarket, setWholeMarket] = useState(false);
    const [reason, setReason] = useState("");

    const parsed = PRICING_CATEGORIES.map((category) => ({ category, value: parseInputPrice(values[category]) }));
    const invalid = parsed.filter((item) => item.value === null).map((item) => PRICING_CATEGORY_LABELS[item.category]);
    const changed = parsed.filter((item) => item.value !== null && item.value !== (country.prices[item.category]?.priceUsd ?? null));
    const canMarket = marketCount > 1;
    const canSave = invalid.length === 0 && reason.trim().length >= 4 && (changed.length > 0 || (wholeMarket && canMarket));

    const submit = () => {
        const prices: WhatsappPriceChange["prices"] = {};
        for (const item of parsed) if (item.value !== null) prices[item.category] = item.value;
        const target = wholeMarket && canMarket
            ? { market: country.metaMarket }
            : { countryCodes: [country.countryCode] };
        onSubmit({
            changes: [{ ...target, prices }],
            source: "manual",
            reason: reason.trim(),
            summary: wholeMarket && canMarket
                ? `Se aplicará a los ${marketCount} países de «${metaMarketLabel(country.metaMarket)}».`
                : `Se aplicará a ${country.name}.`,
        });
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Tarifas de {country.name}</DialogTitle>
                    <DialogDescription>
                        USD por mensaje entregado. Mercado de Meta: {isRegionalMarket(country.metaMarket) ? metaMarketLabel(country.metaMarket) : "tarifa propia"}.
                    </DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                    {PRICING_CATEGORIES.map((category) => (
                        <div key={category} className="space-y-1.5">
                            <Label htmlFor={`price-${category}`}>{PRICING_CATEGORY_LABELS[category]}</Label>
                            <Input id={`price-${category}`} inputMode="decimal" value={values[category]}
                                onChange={(event) => setValues((current) => ({ ...current, [category]: event.target.value }))} />
                            <p className="text-[11px] text-muted-foreground">
                                Hoy: {country.prices[category] ? formatUnitUsd(country.prices[category]?.priceUsd ?? 0) : "sin tarifa"}
                            </p>
                        </div>
                    ))}
                </div>
                {invalid.length > 0 && (
                    <p className="text-xs text-destructive">Revisa: {invalid.join(", ")}. Usa un número como 0.0113 (hasta 6 decimales).</p>
                )}
                {canMarket && (
                    <label className="flex items-start gap-2 rounded-lg border border-border p-3 text-sm">
                        <Checkbox checked={wholeMarket} onCheckedChange={(checked) => setWholeMarket(checked === true)} />
                        <span>
                            Aplicar a los {marketCount} países de «{metaMarketLabel(country.metaMarket)}»
                            <span className="block text-xs text-muted-foreground">Meta cambia sus precios por mercado: así no hay que editar país por país.</span>
                        </span>
                    </label>
                )}
                <div className="space-y-1.5">
                    <Label htmlFor="price-reason">Motivo</Label>
                    <Textarea id="price-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)}
                        placeholder="Ej. Meta actualizó la tarifa de marketing desde el 1 de enero" />
                </div>
                <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
                    Aplica a los envíos desde que guardes. Lo ya enviado conserva el precio con que salió, y la tarifa anterior queda en el historial.
                </p>
                <DialogFooter className="gap-2">
                    <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancelar</Button>
                    <Button type="button" disabled={!canSave || busy} onClick={submit}>
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

// ---------------------------------------------------------------------------
// Importar la hoja «List rates» de Meta (CSV o XLSX)
// ---------------------------------------------------------------------------

interface ImportRateCardDialogProps {
    countries: PricingCountry[];
    busy: boolean;
    onCancel: () => void;
    onSubmit: (pending: PendingSave) => void;
}

const readRateCardFile = async (file: File): Promise<unknown[][]> => {
    // Meta sirve un .xlsx aunque el enlace diga CSV: XLSX lee ambos.
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheetName = workbook.SheetNames.find((name) => /list rates/i.test(name)) ?? workbook.SheetNames[0];
    if (!sheetName) return [];
    return XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, defval: "", raw: true });
};

const ImportRateCardDialog = ({ countries, busy, onCancel, onSubmit }: ImportRateCardDialogProps) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const [fileName, setFileName] = useState("");
    const [parsed, setParsed] = useState<MetaRateCardParseResult | null>(null);
    const [reading, setReading] = useState(false);
    const [reason, setReason] = useState("");

    const currentByMarket = useMemo(() => {
        const map: Record<string, Partial<Record<PricingCategory, number>>> = {};
        for (const country of countries) {
            if (map[country.metaMarket]) continue;
            const prices: Partial<Record<PricingCategory, number>> = {};
            for (const category of PRICING_CATEGORIES) {
                const price = country.prices[category];
                if (price) prices[category] = price.priceUsd;
            }
            map[country.metaMarket] = prices;
        }
        return map;
    }, [countries]);
    const diff = useMemo(() => (parsed ? diffRateCard(parsed.rows, currentByMarket) : null), [parsed, currentByMarket]);

    const onFile = async (file: File | undefined) => {
        if (!file) return;
        setReading(true);
        setFileName(file.name);
        try {
            const result = parseMetaRateCard(await readRateCardFile(file));
            setParsed(result);
            if (!reason) setReason(result.effectiveLabel ? `Archivo de Meta: ${result.effectiveLabel}` : `Archivo de Meta ${file.name}`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo leer el archivo.");
            setParsed(null);
        } finally {
            setReading(false);
        }
    };

    const submit = () => {
        if (!diff || diff.changes.length === 0) return;
        const byMarket = new Map<string, WhatsappPriceChange["prices"]>();
        for (const change of diff.changes) {
            const prices = byMarket.get(change.market) ?? {};
            prices[change.category] = change.next;
            byMarket.set(change.market, prices);
        }
        const changes = Array.from(byMarket.entries()).map(([market, prices]) => ({ market, prices }));
        onSubmit({
            changes,
            source: "meta_csv",
            reason: reason.trim(),
            summary: `Se actualizarán ${diff.changes.length} tarifas en ${changes.length} mercados.`,
        });
    };

    return (
        <Dialog open onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
            <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col">
                <DialogHeader>
                    <DialogTitle>Importar tarifas de Meta</DialogTitle>
                    <DialogDescription>
                        Descarga «Tarifas en USD» (List rates) de la página de precios de WhatsApp Business Platform y súbela aquí. Se
                        compara con lo vigente y solo se guarda lo que cambió, para todos los países de cada mercado.
                    </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                    <div className="flex flex-wrap items-center gap-3">
                        <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden"
                            onChange={(event) => void onFile(event.target.files?.[0])} />
                        <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={reading || busy}>
                            {reading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileSpreadsheet className="mr-2 h-4 w-4" />}
                            Elegir archivo
                        </Button>
                        {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
                    </div>
                    {parsed?.effectiveLabel && <p className="text-sm font-medium text-[#071D4F]">{parsed.effectiveLabel}</p>}
                    {parsed && parsed.warnings.length > 0 && (
                        <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                            {parsed.warnings.map((warning) => <li key={warning}>• {warning}</li>)}
                        </ul>
                    )}
                    {diff && diff.unknownMarkets.length > 0 && (
                        <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                            Mercados del archivo que no están en la tabla (se ignoran): {diff.unknownMarkets.join(", ")}. Si Meta creó un
                            mercado nuevo, hay que agregar sus países con una migración.
                        </p>
                    )}
                    {diff && (
                        diff.changes.length === 0 ? (
                            <p className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
                                Las {parsed?.rows.length ?? 0} filas del archivo coinciden con las tarifas vigentes. No hay nada que guardar.
                            </p>
                        ) : (
                            <div className="overflow-x-auto rounded-xl border border-border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Mercado</TableHead>
                                            <TableHead>Categoría</TableHead>
                                            <TableHead className="text-right">Hoy</TableHead>
                                            <TableHead className="text-right">Nueva</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {diff.changes.map((change: PriceDiffRow) => (
                                            <TableRow key={`${change.market}-${change.category}`}>
                                                <TableCell className="text-sm">{isRegionalMarket(change.market) ? metaMarketLabel(change.market) : change.market}</TableCell>
                                                <TableCell className="text-sm">{PRICING_CATEGORY_LABELS[change.category]}</TableCell>
                                                <TableCell className="text-right text-sm tabular-nums">{change.current === null ? "—" : formatUnitUsd(change.current)}</TableCell>
                                                <TableCell className="text-right text-sm font-semibold tabular-nums">{formatUnitUsd(change.next)}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        )
                    )}
                    {diff && diff.changes.length > 0 && (
                        <div className="space-y-1.5">
                            <Label htmlFor="import-reason">Motivo</Label>
                            <Textarea id="import-reason" rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
                        </div>
                    )}
                </div>
                <DialogFooter className="gap-2">
                    <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancelar</Button>
                    <Button type="button" disabled={!diff || diff.changes.length === 0 || reason.trim().length < 4 || busy} onClick={submit}>
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Guardar {diff?.changes.length ?? 0} cambios
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

// ---------------------------------------------------------------------------
// Historial de un país
// ---------------------------------------------------------------------------

const PriceHistoryDialog = ({ country, onClose }: { country: PricingCountry; onClose: () => void }) => {
    const history = useQuery({ queryKey: ["whatsapp-pricing", "history", country.countryCode], queryFn: () => fetchPriceHistory(country.countryCode) });
    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="flex max-h-[92dvh] max-w-3xl flex-col">
                <DialogHeader>
                    <DialogTitle>Historial de tarifas · {country.name}</DialogTitle>
                    <DialogDescription>Cada cambio cierra la tarifa anterior; los envíos guardan la que estaba vigente al salir.</DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Desde</TableHead>
                                <TableHead>Categoría</TableHead>
                                <TableHead className="text-right">Tarifa</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead>Quién y por qué</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {history.isLoading && (
                                <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">Cargando…</TableCell></TableRow>
                            )}
                            {(history.data ?? []).map((entry) => (
                                <TableRow key={entry.priceId}>
                                    <TableCell className="whitespace-nowrap text-sm">{formatDateTime(entry.effectiveFrom)}</TableCell>
                                    <TableCell className="text-sm">{PRICING_CATEGORY_LABELS[entry.category]}</TableCell>
                                    <TableCell className="text-right text-sm tabular-nums">{formatUnitUsd(entry.priceUsd)}</TableCell>
                                    <TableCell className="text-sm">
                                        {entry.supersededAt
                                            ? <span className="text-muted-foreground">Reemplazada el {formatDateTime(entry.supersededAt)}</span>
                                            : <Badge>Vigente</Badge>}
                                    </TableCell>
                                    <TableCell className="max-w-[260px] text-xs text-muted-foreground">
                                        {entry.createdByEmail || SOURCE_LABELS[entry.source]}
                                        {entry.reason && <span className="block">{entry.reason}</span>}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </DialogContent>
        </Dialog>
    );
};
