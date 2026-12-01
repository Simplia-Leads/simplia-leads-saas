import { useState } from "react";
import { ChevronDown, Clock, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDuration } from "@/domain/dashboard/durations";
import {
    HUMAN_REPLIES_SINCE,
    answeredShare,
    teamMemberLabel,
    type TeamPerformanceRow,
} from "@/domain/dashboard/teamPerformance";
import type { HandoffCase } from "@/domain/bre/handoffCases";

type AdvisorResponseTimeCardProps = {
    total: TeamPerformanceRow | null;
    members: TeamPerformanceRow[];
    unassigned: TeamPerformanceRow | null;
    cases: HandoffCase[];
    loading: boolean;
    casesLoading: boolean;
    error: string | null;
    onRefresh: () => void;
};

const SINCE_LABEL = new Intl.DateTimeFormat("es-EC", { day: "numeric", month: "long", year: "numeric" })
    .format(new Date(`${HUMAN_REPLIES_SINCE}T12:00:00`));

const responseTime = (row: TeamPerformanceRow | null) =>
    row && row.avgResponseSeconds !== null && row.responseSamples > 0 ? formatDuration(row.avgResponseSeconds) : "Sin datos";

const share = (row: TeamPerformanceRow | null) => {
    const value = row ? answeredShare(row) : null;
    return value === null ? "" : ` (${value} %)`;
};

/**
 * Operación → «Tiempo de respuesta del asesor» (fase 3 del rediseño, 2026-12-01): cuánto tarda una persona del
 * equipo en responder a un lead que el asistente le pasó. Por decisión del dueño, esta tarjeta nunca menciona la
 * herramienta de mensajería.
 */
export const AdvisorResponseTimeCard = ({
    total,
    members,
    unassigned,
    cases,
    loading,
    casesLoading,
    error,
    onRefresh,
}: AdvisorResponseTimeCardProps) => {
    const [casesOpen, setCasesOpen] = useState(false);
    const advisorRows = [...members.filter((row) => row.assigned > 0), ...(unassigned ? [unassigned] : [])];

    return (
        <Card>
            <CardHeader className="space-y-1">
                <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2 text-base">
                            <Clock className="h-5 w-5 text-primary" />
                            Tiempo de respuesta del asesor
                        </CardTitle>
                        <CardDescription className="max-w-3xl">
                            Cuánto tarda una persona del equipo en responder a un lead que pidió ayuda. Cuenta desde que el
                            lead se le asigna a un asesor —el mismo momento en que le llega el aviso por correo— hasta la
                            primera respuesta de una persona. «Sin responder» incluye los leads que solo respondió el
                            asistente. Datos desde el {SINCE_LABEL}.
                        </CardDescription>
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Actualizar" onClick={onRefresh} disabled={loading}>
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {error ? (
                    <p className="text-sm text-destructive">No se pudo cargar el tiempo de respuesta. Intenta actualizar.</p>
                ) : (
                    <Tabs defaultValue="general">
                        <TabsList>
                            <TabsTrigger value="general">General</TabsTrigger>
                            <TabsTrigger value="asesor">Por asesor</TabsTrigger>
                        </TabsList>

                        <TabsContent value="general" className="pt-3">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div className="rounded-xl border p-4">
                                    <p className="text-xs text-muted-foreground">Tiempo promedio de respuesta</p>
                                    <p className="mt-1 text-2xl font-bold">{loading ? "…" : responseTime(total)}</p>
                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                        Promedio de todo el equipo, sobre {total?.responseSamples ?? 0} respuesta(s).
                                    </p>
                                </div>
                                <div className="rounded-xl border p-4">
                                    <p className="text-xs text-muted-foreground">Respondidos</p>
                                    <p className="mt-1 text-2xl font-bold">
                                        {loading ? "…" : `${total?.answered ?? 0} de ${total?.assigned ?? 0}`}
                                    </p>
                                    <p className="mt-1 text-[11px] text-muted-foreground">Leads asignados que una persona respondió{share(total)}.</p>
                                </div>
                                <div className="rounded-xl border p-4">
                                    <p className="text-xs text-muted-foreground">Sin responder</p>
                                    <p className="mt-1 text-2xl font-bold text-rose-700">{loading ? "…" : total?.unanswered ?? 0}</p>
                                    <p className="mt-1 text-[11px] text-muted-foreground">Ninguna persona les ha contestado todavía.</p>
                                </div>
                            </div>
                        </TabsContent>

                        <TabsContent value="asesor" className="pt-3">
                            <div className="overflow-x-auto rounded-xl border">
                                <table className="w-full text-sm">
                                    <thead className="bg-muted/40 text-[10px] uppercase text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3 text-left">Asesor</th>
                                            <th className="px-4 py-3 text-right">Asignados</th>
                                            <th className="px-4 py-3 text-right">Respondidos</th>
                                            <th className="px-4 py-3 text-right">Sin responder</th>
                                            <th className="px-4 py-3 text-right">Tiempo promedio desde la asignación</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {advisorRows.map((row) => (
                                            <tr key={row.userId ?? "sin-asignar"} className="hover:bg-muted/20">
                                                <td className="px-4 py-3 font-medium">{teamMemberLabel(row)}</td>
                                                <td className="px-4 py-3 text-right">{row.assigned}</td>
                                                <td className="px-4 py-3 text-right">{row.answered}{share(row)}</td>
                                                <td className="px-4 py-3 text-right font-semibold text-rose-700">{row.unanswered}</td>
                                                <td className="px-4 py-3 text-right">{responseTime(row)}</td>
                                            </tr>
                                        ))}
                                        {advisorRows.length === 0 && (
                                            <tr>
                                                <td colSpan={5} className="px-4 py-10 text-center text-sm text-muted-foreground">
                                                    {loading ? "Cargando…" : "Ningún lead se le asignó a un asesor en estas fechas."}
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">
                                Un lead que tomó quien lo atendió primero cuenta para esa persona, pero no entra en su tiempo
                                promedio: se le asignó justo al responder.
                            </p>
                        </TabsContent>
                    </Tabs>
                )}

                <Collapsible open={casesOpen} onOpenChange={setCasesOpen}>
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="outline" size="sm" className="gap-2">
                            <ChevronDown className={`h-4 w-4 transition-transform ${casesOpen ? "rotate-180" : ""}`} />
                            Ver los casos que llegan a un asesor en tu negocio
                        </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="pt-3">
                        {casesLoading ? (
                            <p className="text-sm text-muted-foreground">Cargando…</p>
                        ) : (
                            <ul className="space-y-2">
                                {cases.map((item) => (
                                    <li key={item.id} className="rounded-lg border bg-muted/20 px-3 py-2">
                                        <p className="text-sm font-medium">{item.title}</p>
                                        <p className="text-xs text-muted-foreground">{item.detail}</p>
                                    </li>
                                ))}
                            </ul>
                        )}
                        <p className="mt-2 text-xs text-muted-foreground">
                            En cada caso le llega un correo al asesor asignado y al negocio, y el lead aparece en Conversaciones →
                            Leads para atender. La lista sale de las preguntas que tienes publicadas en Asistente de Ventas.
                        </p>
                    </CollapsibleContent>
                </Collapsible>
            </CardContent>
        </Card>
    );
};
