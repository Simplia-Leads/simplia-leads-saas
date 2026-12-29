import { useMemo } from "react";
import { Target } from "lucide-react";
import { addDaysToDateString, guayaquilStartOfDayIso } from "@/lib/guayaquilTime";
import { buildCampaignLeadResults } from "@/domain/meta/leadAdAttribution";
import { useLeadAdCampaignOutcomes } from "../hooks/useLeadAdCampaignOutcomes";
import type { MetaCampaignInsightRow } from "../../../domain/meta/metaAdsInsightsModel";

const formatCurrency = (value: number) =>
    new Intl.NumberFormat("es-US", { style: "currency", currency: "USD" }).format(value || 0);

/**
 * Medianoche del día (`YYYY-MM-DD`) en la zona de los reportes, la misma con la que se pide el gasto a Meta
 * (`getGuayaquilDateString`), y no la del navegador (comentario de Codex en el PR #151).
 */
const reportDayStartIso = (day: string, addDays = 0): string | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    return guayaquilStartOfDayIso(addDays ? addDaysToDateString(day, addDays) : day);
};

/**
 * «Qué trajo cada campaña» (decisión del dueño, 2026-12-26): el gasto de Meta Ads junto a los leads, citas y ventas
 * que llegaron por sus anuncios, cruzados por el id de la campaña (`lead_ad_campaign_outcomes`). Agrupa los conjuntos
 * de anuncios de una campaña para no contar dos veces sus leads. Un lead sin Meta conectado al llegar no tiene id de
 * campaña y no se cruza (queda con el título del anuncio en Conversaciones).
 */
export const CampaignLeadResults = ({
    rows,
    range,
}: {
    rows: readonly MetaCampaignInsightRow[];
    range: { since: string; until: string } | null;
}) => {
    const from = range?.since ? reportDayStartIso(range.since) : null;
    const to = range?.until ? reportDayStartIso(range.until, 1) : null;
    const { data: outcomes, isLoading, isError } = useLeadAdCampaignOutcomes(from, to);
    const results = useMemo(() => buildCampaignLeadResults(rows, outcomes ?? []), [rows, outcomes]);
    const withLeads = results.filter((row) => row.leads > 0);

    if (rows.length === 0) return null;
    // Un fallo no se pinta como «cero leads»: eso sería un resultado comercial falso (revisión de Codex, PR #151).
    if (isError) {
        return (
            <section className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8]/60 p-4" aria-label="Qué trajo cada campaña">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#071D4F]">
                    <Target className="h-4 w-4 text-[#773AFB]" />
                    Qué trajo cada campaña
                </h3>
                <p className="mt-2 text-xs text-[#5F6F8C]">
                    No pudimos leer los leads, citas y ventas de cada campaña. Vuelve a intentarlo con «Actualizar».
                </p>
            </section>
        );
    }
    if (isLoading || !outcomes || results.length === 0) return null;

    return (
        <section className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8]/60 p-4" aria-label="Qué trajo cada campaña">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#071D4F]">
                    <Target className="h-4 w-4 text-[#773AFB]" />
                    Qué trajo cada campaña
                </h3>
                <p className="text-xs text-[#5F6F8C]">
                    Leads que llegaron por un anuncio en estas fechas, con su cita y su venta.
                    {withLeads.length === 0 && " Ningún lead de estas fechas llegó por un anuncio con campaña identificada."}
                </p>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <tr className="border-b">
                            <th className="py-2 pr-4">Campaña</th>
                            <th className="py-2 pr-4 text-right">Gasto</th>
                            <th className="py-2 pr-4 text-right">Leads</th>
                            <th className="py-2 pr-4 text-right">Citas</th>
                            <th className="py-2 pr-4 text-right">Ventas</th>
                            <th className="py-2 pr-4 text-right">Costo por lead</th>
                            <th className="py-2 text-right">Costo por cita</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {results.map((row) => (
                            <tr key={row.campaignId}>
                                <td className="max-w-[320px] py-2 pr-4">
                                    <p className="truncate font-medium text-foreground" title={row.campaignName}>{row.campaignName}</p>
                                    <p className="truncate text-[10px] text-muted-foreground">{row.campaignId}</p>
                                </td>
                                <td className="py-2 pr-4 text-right">{formatCurrency(row.spend)}</td>
                                <td className="py-2 pr-4 text-right font-semibold">{row.leads}</td>
                                <td className="py-2 pr-4 text-right">{row.appointments}</td>
                                <td className="py-2 pr-4 text-right">{row.sales}</td>
                                <td className="py-2 pr-4 text-right">{row.costPerLead === null ? "—" : formatCurrency(row.costPerLead)}</td>
                                <td className="py-2 text-right">{row.costPerAppointment === null ? "—" : formatCurrency(row.costPerAppointment)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
};
