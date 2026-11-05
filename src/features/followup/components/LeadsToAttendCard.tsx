import { useState } from "react";
import { Eye, Loader2, RefreshCw, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
    LEAD_ATTEND_REASON_LABEL,
    describeLeadToAttend,
    dropoffShare,
    formatWaitingTime,
    isSignificantDropoff,
    type LeadAttendReason,
    type LeadToAttend,
    type QuestionDropoff,
} from "@/domain/lead/leadCard";

const REASON_CLASS: Record<LeadAttendReason, string> = {
    assistant_failed: "border-rose-300 text-rose-700",
    out_of_hours: "border-sky-300 text-sky-700",
    asked_for_person: "border-rose-300 text-rose-700",
    handed_off: "border-amber-300 text-amber-700",
    data_complete: "border-emerald-300 text-emerald-700",
    data_missing: "border-amber-300 text-amber-700",
    postponed: "border-sky-300 text-sky-700",
    booked: "border-violet-300 text-violet-700",
};

const INITIAL_ROWS = 8;

type LeadsToAttendCardProps = {
    leads: LeadToAttend[];
    loading: boolean;
    /** El nombre que ya conoce el dashboard, por si el lead todavía no lo dio al asistente. */
    resolveName: (lead: LeadToAttend) => string;
    onOpen: (lead: LeadToAttend) => void;
    onRefresh: () => void;
};

export const LeadsToAttendCard = ({ leads, loading, resolveName, onOpen, onRefresh }: LeadsToAttendCardProps) => {
    const [showAll, setShowAll] = useState(false);
    const visible = showAll ? leads : leads.slice(0, INITIAL_ROWS);

    return (
        <Card className="border-border bg-card">
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <UserCheck className="h-5 w-5 text-primary" />
                        Leads para atender
                        {leads.length > 0 && <Badge variant="secondary">{leads.length}</Badge>}
                    </CardTitle>
                    <CardDescription>
                        Quienes necesitan a una persona, con todo lo que le dijeron al asistente. Primero, los que llevan más tiempo esperando.
                    </CardDescription>
                </div>
                <Button type="button" variant="ghost" size="icon" aria-label="Actualizar la lista" onClick={onRefresh} disabled={loading}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
            </CardHeader>
            <CardContent>
                {leads.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        {loading ? "Cargando..." : "Ningún lead está esperando a una persona."}
                    </p>
                ) : (
                    <ul className="divide-y">
                        {visible.map((lead) => (
                            <li key={lead.conversationId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-medium">{resolveName(lead)}</span>
                                        <Badge variant="outline" className={REASON_CLASS[lead.reason]}>
                                            {LEAD_ATTEND_REASON_LABEL[lead.reason]}
                                        </Badge>
                                        <span className="text-xs text-muted-foreground">{formatWaitingTime(lead.waitingSince)}</span>
                                    </div>
                                    <p className="text-sm text-muted-foreground">{describeLeadToAttend(lead)}</p>
                                    {(lead.product || lead.contact) && (
                                        <p className="break-words text-xs text-muted-foreground">
                                            {[lead.product, lead.contact].filter(Boolean).join(" · ")}
                                        </p>
                                    )}
                                </div>
                                <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" onClick={() => onOpen(lead)}>
                                    <Eye className="h-4 w-4" />
                                    Ver ficha
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                {leads.length > INITIAL_ROWS && (
                    <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setShowAll((current) => !current)}>
                        {showAll ? "Ver menos" : `Ver los ${leads.length}`}
                    </Button>
                )}
            </CardContent>
        </Card>
    );
};

type QuestionDropoffCardProps = {
    rows: QuestionDropoff[];
};

/** Dónde se quedan los leads en las preguntas filtro, para saber cuál conviene cambiar. */
export const QuestionDropoffCard = ({ rows }: QuestionDropoffCardProps) => {
    if (!rows.length) return null;
    const widest = Math.max(...rows.map((row) => row.reached), 1);
    return (
        <Card className="border-border bg-card">
            <CardHeader>
                <CardTitle className="text-lg">Dónde se quedan los leads</CardTitle>
                <CardDescription>
                    Últimos 30 días, por pregunta. Si en una se quedan muchos, quizá conviene cambiarla en Asistente de Ventas.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <ul className="space-y-4">
                    {rows.map((row) => (
                        <li key={row.nodeKey} className="space-y-1.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-sm font-medium">{row.question}</span>
                                {isSignificantDropoff(row) && (
                                    <Badge variant="outline" className="border-amber-300 text-amber-700">
                                        {Math.round(dropoffShare(row) * 100)}% no siguió
                                    </Badge>
                                )}
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <div className="h-full rounded-full bg-primary/70" style={{ width: `${(row.reached / widest) * 100}%` }} />
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Llegaron {row.reached} · Sin responder {row.stuck} · Pasaron a una persona {row.handedOff}
                            </p>
                        </li>
                    ))}
                </ul>
            </CardContent>
        </Card>
    );
};
