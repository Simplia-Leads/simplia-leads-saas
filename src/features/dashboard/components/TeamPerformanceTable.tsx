import { Bot, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { roleLabel } from "@/domain/auth/roleLabels";
import {
    teamMemberLabel,
    type AssistantPerformance,
    type TeamPerformanceRow,
} from "@/domain/dashboard/teamPerformance";

type TeamPerformanceTableProps = {
    assistant: AssistantPerformance;
    members: TeamPerformanceRow[];
    unassigned: TeamPerformanceRow | null;
    loading: boolean;
    error: string | null;
};

const conversion = (row: TeamPerformanceRow) =>
    row.assigned > 0 ? `${Math.round((row.appointments / row.assigned) * 100)} %` : "—";

/**
 * Operación → «Desempeño por responsable» (fase 3 del rediseño, 2026-12-01). Primero el asistente, con el nombre
 * del negocio; después cada persona del equipo, de cualquier rol. Sale de la base (`team_lead_performance`), no de
 * un texto libre: un lead cuenta para quien lo tiene asignado, y las citas y ventas para quien las registra.
 */
export const TeamPerformanceTable = ({ assistant, members, unassigned, loading, error }: TeamPerformanceTableProps) => (
    <Card>
        <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-5 w-5 text-primary" />
                Desempeño por responsable
            </CardTitle>
            <CardDescription className="max-w-3xl">
                Un lead cuenta para un asesor cuando se le asigna: por el reparto automático cuando el asistente lo pasa al
                equipo, o porque lo tomó al ser el primero en atenderlo. Las citas y las ventas cuentan para quien las
                registra; lo que Simplia registre a nombre de alguien cuenta para esa persona.
            </CardDescription>
        </CardHeader>
        <CardContent>
            {error && <p className="mb-3 text-sm text-destructive">No se pudo cargar el desempeño del equipo. Intenta actualizar.</p>}
            <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-[10px] uppercase text-muted-foreground">
                        <tr>
                            <th className="px-4 py-3 text-left">Responsable</th>
                            <th className="px-4 py-3 text-left">Rol</th>
                            <th className="px-4 py-3 text-right">Leads</th>
                            <th className="px-4 py-3 text-right">Sin responder</th>
                            <th className="px-4 py-3 text-right">Acciones</th>
                            <th className="px-4 py-3 text-right">Citas</th>
                            <th className="px-4 py-3 text-right">Ventas</th>
                            <th className="px-4 py-3 text-right">Conversión</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        <tr className="bg-primary/5">
                            <td className="px-4 py-3 font-semibold">
                                <span className="flex items-center gap-2"><Bot className="h-4 w-4 text-primary" />{assistant.name}</span>
                            </td>
                            <td className="px-4 py-3"><Badge variant="secondary">Asistente de Ventas</Badge></td>
                            <td className="px-4 py-3 text-right font-semibold">{assistant.leads}</td>
                            <td className="px-4 py-3 text-right">{assistant.unanswered}</td>
                            <td className="px-4 py-3 text-right text-muted-foreground">—</td>
                            <td className="px-4 py-3 text-right">{assistant.appointments}</td>
                            <td className="px-4 py-3 text-right text-muted-foreground">—</td>
                            <td className="px-4 py-3 text-right font-semibold">{assistant.conversion === null ? "—" : `${assistant.conversion} %`}</td>
                        </tr>
                        {members.map((row) => (
                            <tr key={row.userId ?? teamMemberLabel(row)} className="hover:bg-muted/20">
                                <td className="px-4 py-3 font-medium">{teamMemberLabel(row)}</td>
                                <td className="px-4 py-3">
                                    <Badge variant="outline">{row.role ? roleLabel(row.role) : "Ya no está en el equipo"}</Badge>
                                </td>
                                <td className="px-4 py-3 text-right font-semibold">{row.assigned}</td>
                                <td className="px-4 py-3 text-right">{row.unanswered}</td>
                                <td className="px-4 py-3 text-right">{row.actions}</td>
                                <td className="px-4 py-3 text-right">{row.appointments}</td>
                                <td className="px-4 py-3 text-right">{row.sales}</td>
                                <td className="px-4 py-3 text-right font-semibold">{conversion(row)}</td>
                            </tr>
                        ))}
                        {members.length === 0 && (
                            <tr>
                                <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                    {loading ? "Cargando el equipo…" : "Todavía no hay personas en el equipo. Invítalas en Ajustes → Equipo."}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
                Asistente: leads del período, los que terminan sin respuesta y las citas que agendó él. Personas: leads
                asignados en el período, cuántos siguen sin que una persona les responda, sus acciones sobre leads y las
                citas y ventas que registró.
            </p>
            {unassigned && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <span className="font-semibold">{unassigned.assigned} lead(s) sin asesor</span> en estas fechas: nadie los
                    cubre en el reparto. Revisa los productos y turnos del equipo en Ajustes → Equipo.
                </div>
            )}
        </CardContent>
    </Card>
);
