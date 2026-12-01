import { useEffect, useState } from "react";
import { Archive, CalendarDays, DollarSign, Loader2, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadAttendStatus } from "@/domain/lead/leadCard";
import type { AssignmentAdvisor } from "@/infrastructure/supabase/LeadAssignmentsClient";

type LeadAttendActionsPanelProps = {
    /** Estado en «Leads por atender». Nulo = el lead no está en ninguna bandeja: no hay nada que cerrar. */
    attendStatus: LeadAttendStatus | null;
    /** Administradores y Simplia: pueden mandar el lead a un asesor. */
    seesEverything: boolean;
    advisors: AssignmentAdvisor[];
    /** Quién lo tiene hoy, para no ofrecer mandárselo a la misma persona. */
    currentAdvisorId: string | null;
    busy: boolean;
    onAppointment: () => void;
    onSale: () => void;
    onSendToHistory: () => Promise<void>;
    onAssign: (userId: string) => Promise<void>;
};

/**
 * Lo que se puede hacer con el lead desde su conversación (decisión del dueño, 2026-12-01):
 *   - En «Leads por atender»: su estado (Sin responder / Activo) y las tres salidas al Historial de leads —Cita
 *     agendada, Venta exitosa (los mismos flujos con sus datos de siempre) y Enviar al historial—.
 *   - Para un administrador: mandarlo a un asesor, que queda como responsable y lo ve en su bandeja.
 */
export const LeadAttendActionsPanel = ({
    attendStatus,
    seesEverything,
    advisors,
    currentAdvisorId,
    busy,
    onAppointment,
    onSale,
    onSendToHistory,
    onAssign,
}: LeadAttendActionsPanelProps) => {
    const [confirmHistoryOpen, setConfirmHistoryOpen] = useState(false);
    const [selectedAdvisor, setSelectedAdvisor] = useState("");

    // Otro lead abierto, o se lo acaban de mandar a alguien: la selección anterior ya no aplica.
    useEffect(() => { setSelectedAdvisor(""); }, [currentAdvisorId]);

    if (!attendStatus && !seesEverything) return null;
    const assignable = advisors.filter((advisor) => advisor.userId !== currentAdvisorId);

    return (
        <div className="space-y-4 border-b px-4 py-4">
            {attendStatus && (
                <section className="space-y-2" aria-label="Estado del lead">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Estado del lead</p>
                        {attendStatus === "Activo" ? (
                            <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-[10px] font-bold text-emerald-700">Activo</Badge>
                        ) : (
                            <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[10px] font-bold text-rose-700">Sin responder</Badge>
                        )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {attendStatus === "Activo"
                            ? "Ya le respondieron desde la app. Cuando termines, elige cómo salió:"
                            : "Pasa a Activo en cuanto le respondas desde aquí. Cuando termines, elige cómo salió:"}
                    </p>
                    <div className="grid gap-2">
                        <Button type="button" variant="outline" size="sm" className="justify-start gap-2 border-violet-300 text-violet-700 hover:bg-violet-50" disabled={busy} onClick={onAppointment}>
                            <CalendarDays className="h-4 w-4" />
                            Cita agendada
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="justify-start gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50" disabled={busy} onClick={onSale}>
                            <DollarSign className="h-4 w-4" />
                            Venta exitosa
                        </Button>
                        <Button type="button" variant="outline" size="sm" className="justify-start gap-2" disabled={busy} onClick={() => setConfirmHistoryOpen(true)}>
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Archive className="h-4 w-4" />}
                            Enviar al historial
                        </Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">Con cualquiera de los tres sale de «Leads por atender» y queda en el Historial de leads a tu nombre.</p>
                </section>
            )}

            {seesEverything && (
                <section className="space-y-2" aria-label="Enviar a un asesor">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Enviar a un asesor</p>
                    {assignable.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No hay otro asesor en el equipo a quien mandárselo.</p>
                    ) : (
                        <div className="flex gap-2">
                            <Select value={selectedAdvisor} onValueChange={setSelectedAdvisor}>
                                <SelectTrigger className="h-9 flex-1" aria-label="Asesor que queda como responsable">
                                    <SelectValue placeholder="Elige al asesor" />
                                </SelectTrigger>
                                <SelectContent>
                                    {assignable.map((advisor) => (
                                        <SelectItem key={advisor.userId} value={advisor.userId}>
                                            {advisor.displayName} · {advisor.openLeads} abiertos
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button
                                type="button"
                                size="sm"
                                className="h-9 gap-1"
                                disabled={busy || !selectedAdvisor}
                                onClick={() => void onAssign(selectedAdvisor)}
                            >
                                <Send className="h-4 w-4" />
                                Enviar
                            </Button>
                        </div>
                    )}
                    <p className="text-[11px] text-muted-foreground">Queda como responsable y le aparece en sus «Leads por atender».</p>
                </section>
            )}

            <AlertDialog open={confirmHistoryOpen} onOpenChange={setConfirmHistoryOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Enviar este lead al historial?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Sale de «Leads por atender» como gestionado, sin cita ni venta, y queda en el Historial de leads. Si el
                            cliente vuelve a necesitar a alguien, aparece otra vez en la bandeja.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                setConfirmHistoryOpen(false);
                                void onSendToHistory();
                            }}
                        >
                            Enviar al historial
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};
