import { ClipboardList, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/leadDisplay";
import type {
    LeadAppointmentStatusEventRow,
    LeadQualifyingAnswerRow,
    LeadSqlClassificationRow,
} from "@/infrastructure/supabase/LeadAuditTrailClient";

const QUALIFYING_VARIABLE_LABEL: Record<string, string> = {
    producto_interes: "Producto de interés",
    necesidad_principal: "Necesidad principal",
    volumen_o_frecuencia: "Volumen o frecuencia",
    rango_inversion: "Presupuesto estimado",
};

const APPOINTMENT_STATUS_LABEL: Record<string, string> = {
    not_started: "Sin iniciar",
    proposed: "Fecha propuesta",
    pending_data: "Recolectando datos",
    scheduled: "Agendada",
    completed: "Completada",
    cancelled: "Cancelada",
    no_show: "No se presentó",
};

const APPOINTMENT_STATUS_CLASS: Record<string, string> = {
    scheduled: "border-violet-300 text-violet-700",
    completed: "border-emerald-300 text-emerald-700",
    cancelled: "border-rose-300 text-rose-700",
    no_show: "border-rose-300 text-rose-700",
    proposed: "border-amber-300 text-amber-700",
    pending_data: "border-amber-300 text-amber-700",
    not_started: "border-muted text-muted-foreground",
};

type LeadAuditTrailPanelProps = {
    classifications: LeadSqlClassificationRow[];
    appointmentEvents: LeadAppointmentStatusEventRow[];
    qualifyingAnswers: LeadQualifyingAnswerRow[];
    loading: boolean;
};

/**
 * Panel de solo lectura con la auditoría de clasificación SQL y progreso de
 * cita de un lead (`lead_sql_classifications` / `lead_appointment_status_events`,
 * 2026-08-25). Solo en Calidad por ahora — Conversaciones y Seguimiento no lo
 * muestran, es una decisión de alcance, no un olvido.
 */
export const LeadAuditTrailPanel = ({ classifications, appointmentEvents, qualifyingAnswers, loading }: LeadAuditTrailPanelProps) => {
    if (loading) {
        return (
            <div className="flex items-center gap-2 border-t bg-muted/10 px-4 py-3 text-xs text-muted-foreground sm:px-6">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Cargando auditoría...
            </div>
        );
    }

    if (classifications.length === 0 && appointmentEvents.length === 0 && qualifyingAnswers.length === 0) return null;

    return (
        <div className="max-h-40 shrink-0 overflow-y-auto border-t bg-muted/10 px-4 py-3 sm:px-6">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                <ClipboardList className="h-3.5 w-3.5" />
                Auditoría SQL / cita
            </div>
            <div className="space-y-1.5">
                {appointmentEvents.map((event) => (
                    <div key={event.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline" className={APPOINTMENT_STATUS_CLASS[event.appointment_status] || ""}>
                            {APPOINTMENT_STATUS_LABEL[event.appointment_status] || event.appointment_status}
                        </Badge>
                        <span className="text-muted-foreground">{formatDateTime(event.created_at)}</span>
                        {event.created_by && <span className="italic text-muted-foreground">marcado por un asesor</span>}
                    </div>
                ))}
                {classifications.map((row) => (
                    <div key={row.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge
                            variant="outline"
                            className={row.sql_status ? "border-emerald-300 text-emerald-700" : "border-muted text-muted-foreground"}
                        >
                            {row.sql_status ? "SQL" : "No SQL"}
                        </Badge>
                        <span className="text-muted-foreground">{formatDateTime(row.created_at)}</span>
                        {row.trigger_template && <span className="font-mono text-[10px] text-muted-foreground">{row.trigger_template}</span>}
                        {row.sql_reason && <span className="text-muted-foreground">— {row.sql_reason}</span>}
                    </div>
                ))}
                {qualifyingAnswers.map((answer) => (
                    <div key={answer.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline" className="border-sky-300 text-sky-700">
                            {QUALIFYING_VARIABLE_LABEL[answer.variable] || answer.variable}
                        </Badge>
                        <span className="text-muted-foreground">{answer.captured_value}</span>
                        <span className="text-muted-foreground">{formatDateTime(answer.created_at)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};
