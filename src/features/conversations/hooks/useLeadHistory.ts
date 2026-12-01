import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/useAuth";
import type { LeadHistoryEntry } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

const dayStart = (date?: Date | null): Date | null => {
    if (!date) return null;
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    return start;
};

const nextDayStart = (date?: Date | null): Date | null => {
    if (!date) return null;
    const end = new Date(date);
    end.setHours(0, 0, 0, 0);
    end.setDate(end.getDate() + 1);
    return end;
};

/**
 * «Historial de leads» (Conversaciones → Historial de leads, 2026-12-01): lo que salió de «Leads por atender» con
 * una cita, una venta o «Enviar al historial», dentro del rango de fechas del dashboard. Un asesor recibe solo lo
 * suyo: lo recorta el servidor (`lead_history`), no la pantalla.
 *
 * Solo carga cuando la vista está abierta (`enabled`), para no pedirlo en cada visita a Conversaciones.
 */
export const useLeadHistory = (range: { startDate?: Date | null; endDate?: Date | null }, enabled: boolean) => {
    const { organizationId } = useAuth();
    const [entries, setEntries] = useState<LeadHistoryEntry[]>([]);
    const [loading, setLoading] = useState(false);
    const fromTime = dayStart(range.startDate)?.getTime() ?? null;
    const toTime = nextDayStart(range.endDate)?.getTime() ?? null;

    const load = useCallback(async () => {
        if (!organizationId || !enabled) return;
        setLoading(true);
        try {
            setEntries(await leadCardClient.listHistory(organizationId, {
                from: fromTime === null ? null : new Date(fromTime),
                to: toTime === null ? null : new Date(toTime),
            }));
        } catch (error) {
            // Conversaciones tiene que seguir siendo usable aunque esto falle.
            console.error("[useLeadHistory] No se pudo cargar el historial:", error);
        } finally {
            setLoading(false);
        }
    }, [organizationId, enabled, fromTime, toTime]);

    useEffect(() => {
        void load();
    }, [load]);

    return { entries, loading, reload: load };
};
