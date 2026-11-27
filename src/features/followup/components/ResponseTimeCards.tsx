import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, Bot, Clock, Loader2, RefreshCw, UserCheck, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KPICard } from "@/shared/ui/dashboard/KPICard";
import { TablePaginationControls } from "@/shared/ui/dashboard/TablePaginationControls";
import { buildWindowedListState } from "@/lib/windowedList";
import { formatDuration } from "@/domain/dashboard/durations";
import {
    advisorLabel,
    advisorRowsOf,
    describeEmptyClock,
    findTotalRow,
    responseMixShares,
    type ResponseMetricsRow,
} from "@/domain/followup/responseMetrics";

type CardsProps = {
    rows: ResponseMetricsRow[];
    loading: boolean;
    error: string | null;
    onRefresh: () => void;
};

/** La nota que acompaña a toda cifra de tiempo. Sin ella, el número promete más de lo que sabe. */
const ATTRIBUTION_NOTE =
    "Solo cuenta lo respondido desde SimpliaLeads: un mensaje escrito directamente en Chatwoot no se "
    + "puede atribuir a una persona, porque todas las respuestas salen con el mismo acceso del negocio.";

const CardShell = ({ title, description, icon, loading, onRefresh, children }: {
    title: string;
    description: ReactNode;
    icon: ReactNode;
    loading: boolean;
    onRefresh: () => void;
    children: ReactNode;
}) => (
    <Card className="border-border bg-card">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
            <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-lg">{icon}{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label={`Actualizar ${title}`} onClick={onRefresh} disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </Button>
        </CardHeader>
        <CardContent className="p-0">{children}</CardContent>
    </Card>
);

/** Los tres porcentajes que explican en qué acabó cada lead. Suman 100 exacto a propósito. */
const MixBars = ({ row }: { row: ResponseMetricsRow }) => {
    const shares = responseMixShares(row);
    const bars = [
        { label: "Respondió una persona", pct: shares.answeredPct, count: row.answered, tone: "bg-emerald-500" },
        { label: "Respondió el asistente", pct: shares.assistantOnlyPct, count: row.assistantOnly, tone: "bg-amber-500" },
        { label: "Sigue sin respuesta", pct: shares.waitingPct, count: row.waiting, tone: "bg-rose-500" },
    ];
    return (
        <div className="space-y-2">
            {bars.map((bar) => (
                <div key={bar.label} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">{bar.label}</span>
                        <span className="font-semibold text-foreground">{bar.pct}% · {bar.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <div className={`h-full rounded-full ${bar.tone}`} style={{ width: `${bar.pct}%` }} />
                    </div>
                </div>
            ))}
        </div>
    );
};

/** La tabla por asesor, compartida por las dos tarjetas: cambian las columnas de la derecha. */
const AdvisorTable = ({ rows, variant }: { rows: ResponseMetricsRow[]; variant: "time" | "unanswered" }) => {
    const [page, setPage] = useState(1);
    const windowed = buildWindowedListState(rows, page);
    useEffect(() => { setPage(1); }, [rows]);

    if (!rows.length) {
        return (
            <div className="space-y-2 px-6 pb-6 text-sm text-muted-foreground">
                <p>Todavía no hay leads asignados a un asesor.</p>
                <p className="text-xs">
                    El reparto se activa cuando el asistente deriva un lead o alguien lo pasa a seguimiento humano,
                    y reparte según los productos que cubre cada persona. Configúralos en Ajustes → Equipo.
                </p>
            </div>
        );
    }

    return (
        <>
            <div className="overflow-x-auto px-6">
                <table className="w-full text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-muted-foreground">
                        <tr>
                            <th className="py-2 pr-4">Asesor</th>
                            <th className="py-2 pr-4">Leads</th>
                            {variant === "time" ? (
                                <>
                                    <th className="py-2 pr-4">Respondidos</th>
                                    <th className="py-2 pr-4">Espera del cliente</th>
                                    <th className="py-2">Tiempo del asesor</th>
                                </>
                            ) : (
                                <>
                                    <th className="py-2 pr-4">Sin respuesta</th>
                                    <th className="py-2 pr-4">Respondió el asistente</th>
                                    <th className="py-2">Respondidos</th>
                                </>
                            )}
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {windowed.visibleItems.map((row) => (
                            <tr key={row.advisorUserId ?? "sin-asignar"}>
                                <td className="py-2 pr-4">
                                    <span className="font-medium">{advisorLabel(row)}</span>
                                    {!row.advisorUserId && (
                                        <Badge variant="outline" className="ml-2 text-[10px]">Nadie lo cubre</Badge>
                                    )}
                                </td>
                                <td className="py-2 pr-4 text-muted-foreground">{row.leads}</td>
                                {variant === "time" ? (
                                    <>
                                        <td className="py-2 pr-4 text-muted-foreground">{row.answered}</td>
                                        <td className="py-2 pr-4">{row.customerWait.samples ? formatDuration(row.customerWait.averageSeconds) : "—"}</td>
                                        <td className="py-2">{row.advisorTime.samples ? formatDuration(row.advisorTime.averageSeconds) : "—"}</td>
                                    </>
                                ) : (
                                    <>
                                        <td className="py-2 pr-4 font-semibold text-rose-600">{row.waiting}</td>
                                        <td className="py-2 pr-4 text-amber-600">{row.assistantOnly}</td>
                                        <td className="py-2 text-emerald-600">{row.answered}</td>
                                    </>
                                )}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <TablePaginationControls pageState={windowed} onPageChange={setPage} />
        </>
    );
};

const ErrorNote = ({ error }: { error: string }) => (
    <p className="px-6 pb-6 text-sm text-rose-600">{error}</p>
);

/** Tarjeta 1: cuánto se tarda en responder, en general y por asesor. */
export const ResponseTimeCard = ({ rows, loading, error, onRefresh }: CardsProps) => {
    const total = findTotalRow(rows);
    const advisors = advisorRowsOf(rows);
    const emptyNote = describeEmptyClock(total);

    return (
        <CardShell
            title="Tiempo de respuesta"
            description={
                <>
                    Dos relojes distintos: lo que esperó el <span className="font-medium text-foreground">cliente</span> desde
                    que necesitó una persona, y lo que tardó el <span className="font-medium text-foreground">asesor</span> desde
                    que el lead quedó en sus manos. {ATTRIBUTION_NOTE}
                </>
            }
            icon={<Clock className="h-5 w-5 text-primary" />}
            loading={loading}
            onRefresh={onRefresh}
        >
            {error ? <ErrorNote error={error} /> : (
                <Tabs defaultValue="general" className="px-6 pb-4">
                    <TabsList className="mb-4">
                        <TabsTrigger value="general">General</TabsTrigger>
                        <TabsTrigger value="advisor">Por asesor</TabsTrigger>
                    </TabsList>
                    <TabsContent value="general" className="space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                            <KPICard
                                title="Espera del cliente"
                                value={formatDuration(total?.customerWait.averageSeconds ?? null)}
                                subtitle={total?.customerWait.samples
                                    ? `Mediana ${formatDuration(total.customerWait.medianSeconds)} · ${total.customerWait.samples} de ${total.leads} casos`
                                    : "Desde que el asistente derivó el lead hasta que una persona respondió"}
                                icon={Clock}
                                variant="warning"
                            />
                            <KPICard
                                title="Tiempo del asesor"
                                value={formatDuration(total?.advisorTime.averageSeconds ?? null)}
                                subtitle={total?.advisorTime.samples
                                    ? `Mediana ${formatDuration(total.advisorTime.medianSeconds)} · ${total.advisorTime.samples} de ${total.leads} casos`
                                    : "Desde que el lead quedó en manos de una persona"}
                                icon={UserCheck}
                            />
                        </div>
                        {emptyNote && (
                            <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-800">
                                {emptyNote}
                            </p>
                        )}
                        {total && total.leads > 0 && <MixBars row={total} />}
                        {total && (
                            <div className="flex flex-wrap gap-2 text-xs">
                                <Badge variant="outline" className="gap-1">
                                    <Users className="h-3 w-3" />
                                    {total.leads - total.neverQueued} de {total.leads} llegaron a manos de una persona
                                </Badge>
                                <Badge variant="outline">{total.withAdvisor} con asesor asignado</Badge>
                            </div>
                        )}
                    </TabsContent>
                    <TabsContent value="advisor" className="-mx-6">
                        <AdvisorTable rows={advisors} variant="time" />
                    </TabsContent>
                </Tabs>
            )}
        </CardShell>
    );
};

/** Tarjeta 2: a quién no le han respondido, en general y por asesor. */
export const UnansweredLeadsCard = ({ rows, loading, error, onRefresh }: CardsProps) => {
    const total = findTotalRow(rows);
    const advisors = advisorRowsOf(rows);

    return (
        <CardShell
            title="Leads sin respuesta"
            description={
                <>
                    Leads que necesitaron a una persona y nadie del equipo les escribió. No es el mismo número que el
                    de Operación: allí se cuenta cualquier mensaje del cliente sin respuesta posterior; aquí solo los
                    leads que el asistente derivó o no pudo atender.
                </>
            }
            icon={<AlertCircle className="h-5 w-5 text-primary" />}
            loading={loading}
            onRefresh={onRefresh}
        >
            {error ? <ErrorNote error={error} /> : (
                <Tabs defaultValue="general" className="px-6 pb-4">
                    <TabsList className="mb-4">
                        <TabsTrigger value="general">General</TabsTrigger>
                        <TabsTrigger value="advisor">Por asesor</TabsTrigger>
                    </TabsList>
                    <TabsContent value="general" className="space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                            <KPICard
                                title="Sin respuesta de nadie"
                                value={total?.waiting ?? 0}
                                subtitle="No salió ningún mensaje después de que el lead necesitara una persona"
                                icon={AlertCircle}
                                variant="destructive"
                            />
                            <KPICard
                                title="Respondió el asistente"
                                value={total?.assistantOnly ?? 0}
                                subtitle="Salió una respuesta, pero no la envió una persona desde la app"
                                icon={Bot}
                                variant="warning"
                            />
                        </div>
                        {total && total.leads > 0 && <MixBars row={total} />}
                    </TabsContent>
                    <TabsContent value="advisor" className="-mx-6">
                        <AdvisorTable rows={advisors} variant="unanswered" />
                    </TabsContent>
                </Tabs>
            )}
        </CardShell>
    );
};
