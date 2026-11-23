import { useMemo, useState } from 'react';
import type { DateRange } from 'react-day-picker';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Info, Loader2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateRangePicker } from '@/shared/ui/dashboard/DateRangePicker';
import { EmptyState } from '@/shared/ui/brand';
import { formatDateTime } from '@/lib/leadDisplay';
import { CAMPAIGN_KIND_LABELS, CAMPAIGN_STATUS_LABELS, type CampaignKind } from '@/domain/campaigns/campaignModel';
import {
    COST_RANGE_PRESET_LABELS,
    type CostRangePreset,
    formatMonthLabel,
    formatUnitUsd,
    formatUsd,
    metaMarketLabel,
    monthsBetween,
    normalizeDateRange,
    PRICING_CATEGORIES,
    PRICING_CATEGORY_HINTS,
    PRICING_CATEGORY_LABELS,
    type PricingCategory,
    resolveCostRangePreset,
} from '@/domain/campaigns/campaignCosts';
import { type Campaign, type CostSummaryFilters, EMPTY_COST_FILTERS } from '@/infrastructure/supabase/CampaignsClient';
import { useBusinessPricingCountry, useCampaignCostSummary, usePricingTable } from '../hooks/useCampaigns';

/**
 * /campanas?tab=costos — cuánto lleva gastado el negocio en mensajes de WhatsApp
 * de sus campañas y cuánto le falta por gastar. El gasto sale de la instantánea
 * que se guarda al enviar cada mensaje (campaign_cost_summary); «por gastar» usa
 * la tarifa vigente. Doc: docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md
 */

const CATEGORY_COLORS: Record<PricingCategory, string> = {
    marketing: '#773AFB',
    utility: '#071D4F',
    authentication: '#8F64F4',
    service: '#1D4ED8',
};

const ALL = 'all';
const PRESETS: CostRangePreset[] = ['this_month', 'last_month', 'last_90_days', 'this_year'];

interface CampaignCostsTabProps {
    organizationId: string;
    campaigns: Campaign[];
    onOpenCampaign: (campaign: Campaign) => void;
}

export const CampaignCostsTab = ({ organizationId, campaigns, onOpenCampaign }: CampaignCostsTabProps) => {
    const [preset, setPreset] = useState<CostRangePreset | null>('this_month');
    const [range, setRange] = useState(() => resolveCostRangePreset('this_month', new Date()));
    // null = todavía no eligió: se usa el país del negocio en cuanto se conoce.
    const [countryChoice, setCountryChoice] = useState<string | null>(null);
    const [category, setCategory] = useState<string>(ALL);
    const [kind, setKind] = useState<string>(ALL);
    const [campaignId, setCampaignId] = useState<string>(ALL);

    const pricing = usePricingTable();
    const businessCountry = useBusinessPricingCountry(organizationId);
    const country = countryChoice ?? (businessCountry.isLoading ? null : businessCountry.data ?? ALL);

    const filters: CostSummaryFilters = useMemo(() => ({
        ...EMPTY_COST_FILTERS,
        countryCodes: country && country !== ALL ? [country] : [],
        categories: category !== ALL ? [category as PricingCategory] : [],
        // «Todas» = las de WhatsApp: las campañas por correo no tienen costo por mensaje.
        kinds: kind !== ALL ? [kind as CampaignKind] : ['window', 'template'],
        campaignIds: campaignId !== ALL ? [campaignId] : [],
    }), [country, category, kind, campaignId]);

    const summary = useCampaignCostSummary(organizationId, range, filters, country !== null);
    const data = summary.data;

    const countries = useMemo(() => pricing.data ?? [], [pricing.data]);
    const countryRow = countries.find((item) => item.countryCode === (country && country !== ALL ? country : businessCountry.data));
    const sortedCountries = useMemo(() => {
        const list = countries.filter((item) => item.countryCode !== 'ZZ');
        const business = businessCountry.data;
        return [...list.filter((item) => item.countryCode === business), ...list.filter((item) => item.countryCode !== business)];
    }, [countries, businessCountry.data]);

    const chartData = useMemo(() => {
        const months = monthsBetween(range.from, range.to);
        return months.map((month) => {
            const row: Record<string, string | number> = { month, label: formatMonthLabel(month) };
            for (const item of PRICING_CATEGORIES) {
                row[item] = (data?.monthly ?? [])
                    .filter((entry) => entry.month === month && entry.category === item)
                    .reduce((sum, entry) => sum + entry.usd, 0);
            }
            return row;
        });
    }, [data?.monthly, range.from, range.to]);
    const usedCategories = PRICING_CATEGORIES.filter((item) => (data?.monthly ?? []).some((entry) => entry.category === item));

    const campaignById = useMemo(() => new Map(campaigns.map((item) => [item.id, item])), [campaigns]);
    const average = data && data.billableMessages > 0 ? data.spentUsd / data.billableMessages : 0;

    const applyPreset = (next: CostRangePreset) => {
        setPreset(next);
        setRange(resolveCostRangePreset(next, new Date()));
    };
    const pickerValue: DateRange = { from: range.from, to: range.to };
    const resetFilters = () => {
        setCountryChoice(null);
        setCategory(ALL);
        setKind(ALL);
        setCampaignId(ALL);
        applyPreset('this_month');
    };

    const tiles = [
        { label: 'Gastado en el período', value: formatUsd(data?.spentUsd ?? 0), hint: 'Con la tarifa con que salió cada mensaje' },
        { label: 'Por gastar', value: formatUsd(data?.pendingUsd ?? 0), hint: `${data?.pendingMessages ?? 0} mensajes en cola o programados, tarifa de hoy` },
        { label: 'Mensajes cobrables', value: String(data?.billableMessages ?? 0), hint: `${data?.sentMessages ?? 0} enviados en total` },
        { label: 'Costo promedio', value: data && data.billableMessages > 0 ? formatUnitUsd(average) : '—', hint: 'Por mensaje cobrable' },
    ];

    return (
        <div className="space-y-4">
            <p className="max-w-3xl text-sm text-muted-foreground">
                Cuánto llevas gastado en mensajes de WhatsApp de tus campañas y cuánto falta por salir. Meta cobra según el
                país del número que recibe el mensaje y la categoría; te lo factura directamente a tu cuenta de WhatsApp Business.
            </p>

            <Card>
                <CardContent className="space-y-4 pt-6">
                    <div className="flex flex-wrap gap-2">
                        {PRESETS.map((item) => (
                            <Button key={item} type="button" size="sm" variant={preset === item ? 'default' : 'outline'}
                                className="rounded-full" onClick={() => applyPreset(item)}>
                                {COST_RANGE_PRESET_LABELS[item]}
                            </Button>
                        ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                            <Label>Fechas (inicio y fin)</Label>
                            <DateRangePicker
                                className="[&_button]:min-w-0 [&_button]:sm:w-full"
                                value={pickerValue}
                                onChange={(next) => {
                                    if (!next?.from) return;
                                    setPreset(null);
                                    setRange(normalizeDateRange(next.from, next.to));
                                }}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label>País del número</Label>
                            <Select value={country ?? ALL} onValueChange={setCountryChoice}>
                                <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                                <SelectContent className="max-h-72">
                                    <SelectItem value={ALL}>Todos los países</SelectItem>
                                    {sortedCountries.map((item) => (
                                        <SelectItem key={item.countryCode} value={item.countryCode}>
                                            {item.name}{item.countryCode === businessCountry.data ? ' (tu país)' : ''}
                                        </SelectItem>
                                    ))}
                                    <SelectItem value="ZZ">Otros países</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Categoría</Label>
                            <Select value={category} onValueChange={setCategory}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>Todas</SelectItem>
                                    {PRICING_CATEGORIES.map((item) => (
                                        <SelectItem key={item} value={item}>{PRICING_CATEGORY_LABELS[item]}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Tipo de campaña</Label>
                            <Select value={kind} onValueChange={setKind}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL}>Todas</SelectItem>
                                    <SelectItem value="window">{CAMPAIGN_KIND_LABELS.window}</SelectItem>
                                    <SelectItem value="template">{CAMPAIGN_KIND_LABELS.template}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Campaña</Label>
                            <Select value={campaignId} onValueChange={setCampaignId}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent className="max-h-72">
                                    <SelectItem value={ALL}>Todas</SelectItem>
                                    {campaigns.map((item) => (
                                        <SelectItem key={item.id} value={item.id}>
                                            {item.name}{item.deletedAt ? ' (eliminada)' : ''}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                            Del {formatDateTime(range.from.toISOString())} al {formatDateTime(range.to.toISOString())}.
                            «Por gastar» no depende de las fechas: es todo lo que sigue en cola.
                        </span>
                        <Button type="button" size="sm" variant="ghost" onClick={resetFilters}>Limpiar filtros</Button>
                    </div>
                </CardContent>
            </Card>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {tiles.map((tile) => (
                    <div key={tile.label} className="rounded-xl border border-border bg-card p-4">
                        <p className="text-xs text-muted-foreground">{tile.label}</p>
                        <p className="mt-1 text-2xl font-bold text-[#071D4F]">
                            {summary.isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : tile.value}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground">{tile.hint}</p>
                    </div>
                ))}
            </div>

            {summary.isError && (
                <p className="text-sm text-destructive">
                    {summary.error instanceof Error ? summary.error.message : 'No se pudo cargar el gasto.'}
                </p>
            )}

            <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Gasto por mes</CardTitle>
                        <CardDescription>Mensajes enviados en el período, por categoría.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        {(data?.billableMessages ?? 0) === 0 ? (
                            <EmptyState icon={Wallet} title="Sin gasto en este período"
                                description="Cuando tus campañas envíen mensajes de WhatsApp, aquí verás cuánto costaron." />
                        ) : (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} strokeOpacity={0.12} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                                        <YAxis tickFormatter={(value: number) => `$${value}`} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                                        <Tooltip formatter={(value: number) => formatUsd(value)} />
                                        <Legend />
                                        {usedCategories.map((item) => (
                                            <Bar key={item} dataKey={item} name={PRICING_CATEGORY_LABELS[item]} stackId="cost"
                                                fill={CATEGORY_COLORS[item]} />
                                        ))}
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Tarifas vigentes</CardTitle>
                        <CardDescription>
                            {countryRow
                                ? `${countryRow.name} · ${metaMarketLabel(countryRow.metaMarket) === 'Tarifa propia' ? 'tarifa propia' : metaMarketLabel(countryRow.metaMarket)}`
                                : 'Elige un país para ver sus tarifas.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {pricing.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                        {countryRow && (
                            <>
                                <ul className="divide-y divide-border rounded-xl border border-border">
                                    {PRICING_CATEGORIES.map((item) => (
                                        <li key={item} className="flex items-start justify-between gap-3 p-3">
                                            <div>
                                                <p className="text-sm font-medium text-[#071D4F]">{PRICING_CATEGORY_LABELS[item]}</p>
                                                <p className="text-[11px] text-muted-foreground">{PRICING_CATEGORY_HINTS[item]}</p>
                                            </div>
                                            <span className="whitespace-nowrap text-sm font-semibold">
                                                {countryRow.prices[item] ? formatUnitUsd(countryRow.prices[item]?.priceUsd ?? 0) : '—'}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                <p className="text-xs text-muted-foreground">
                                    Por mensaje, en USD. {countryRow.lastUpdatedAt ? `Actualizado el ${formatDateTime(countryRow.lastUpdatedAt)}.` : ''}
                                </p>
                            </>
                        )}
                        <div className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <ul className="space-y-1">
                                <li>Es una estimación con la tarifa de lista de Meta; la factura real está en tu Meta Business Manager.</li>
                                <li>Cada número de WhatsApp tiene 1.000 mensajes de servicio gratis al mes; aquí no se descuentan.</li>
                                <li>Las respuestas de tu asistente y el seguimiento automático también son mensajes de servicio, pero no se cuentan aquí.</li>
                                <li>Instagram, Facebook, TikTok y Telegram no tienen costo de Meta.</li>
                            </ul>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Por campaña</CardTitle>
                        <CardDescription>Lo enviado en el período y lo que todavía está en cola.</CardDescription>
                    </CardHeader>
                    <CardContent className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Campaña</TableHead>
                                    <TableHead>Categoría</TableHead>
                                    <TableHead className="text-right">Enviados</TableHead>
                                    <TableHead className="text-right">Gastado</TableHead>
                                    <TableHead className="text-right">Por gastar</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(data?.byCampaign ?? []).length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                                            Sin campañas con costo en estos filtros.
                                        </TableCell>
                                    </TableRow>
                                )}
                                {(data?.byCampaign ?? []).map((row) => {
                                    const campaign = campaignById.get(row.campaignId);
                                    return (
                                        <TableRow key={row.campaignId}>
                                            <TableCell>
                                                {campaign ? (
                                                    <button type="button" className="text-left font-medium text-[#071D4F] hover:underline"
                                                        onClick={() => onOpenCampaign(campaign)}>
                                                        {row.name}
                                                    </button>
                                                ) : <span className="font-medium">{row.name}</span>}
                                                <p className="text-xs text-muted-foreground">
                                                    {CAMPAIGN_KIND_LABELS[row.kind]} · {row.deletedAt ? 'Eliminada' : CAMPAIGN_STATUS_LABELS[row.status]}
                                                </p>
                                            </TableCell>
                                            <TableCell className="text-sm">{row.category ? PRICING_CATEGORY_LABELS[row.category] : '—'}</TableCell>
                                            <TableCell className="text-right text-sm">{row.sentMessages}</TableCell>
                                            <TableCell className="text-right text-sm font-semibold">{formatUsd(row.spentUsd)}</TableCell>
                                            <TableCell className="text-right text-sm">
                                                {row.pendingMessages > 0 ? `${formatUsd(row.pendingUsd)} (${row.pendingMessages})` : '—'}
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Por país y categoría</CardTitle>
                        <CardDescription>Del gasto del período.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <ul className="space-y-2">
                            {(data?.byCountry ?? []).length === 0 && <li className="text-sm text-muted-foreground">Sin envíos cobrables.</li>}
                            {(data?.byCountry ?? []).map((row) => (
                                <li key={row.countryCode} className="flex items-center justify-between gap-2 text-sm">
                                    <span>{row.countryName} <span className="text-xs text-muted-foreground">· {row.messages}</span></span>
                                    <span className="font-semibold">{formatUsd(row.usd)}</span>
                                </li>
                            ))}
                        </ul>
                        {(data?.byCategory ?? []).length > 0 && (
                            <ul className="space-y-2 border-t border-border pt-3">
                                {(data?.byCategory ?? []).map((row) => (
                                    <li key={row.category} className="flex items-center justify-between gap-2 text-sm">
                                        <span className="flex items-center gap-2">
                                            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CATEGORY_COLORS[row.category] }} />
                                            {PRICING_CATEGORY_LABELS[row.category]}
                                            <span className="text-xs text-muted-foreground">· {row.messages}</span>
                                        </span>
                                        <span className="font-semibold">{formatUsd(row.usd)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
};
