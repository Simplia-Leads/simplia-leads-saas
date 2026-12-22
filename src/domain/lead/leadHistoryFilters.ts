/**
 * El filtro por etiqueta de salida del «Historial de leads» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): qué
 * dejó una persona al cerrar el lead. Puro y sin Supabase.
 */
import type { LeadHistoryEntry } from "./leadCard";

export type LeadHistoryExitFilter =
    | "all"
    | "cita_agendada_humano"
    | "venta_exitosa"
    | "venta_perdida"
    | "solicita_informacion"
    | "interesado"
    | "desinteresado"
    | "migration"
    | "sent_to_history"
    | "product_change";

export const LEAD_HISTORY_EXIT_FILTERS: ReadonlyArray<{ value: LeadHistoryExitFilter; label: string }> = [
    { value: "all", label: "Todas las salidas" },
    { value: "cita_agendada_humano", label: "Cita agendada" },
    { value: "venta_exitosa", label: "Venta exitosa" },
    { value: "venta_perdida", label: "Venta perdida" },
    { value: "solicita_informacion", label: "Resuelto: solicita información" },
    { value: "interesado", label: "Resuelto: interesado" },
    { value: "desinteresado", label: "Resuelto: desinteresado" },
    { value: "migration", label: "Migrado" },
    { value: "sent_to_history", label: "Enviado al historial" },
    { value: "product_change", label: "Cambió de producto" },
];

/** La etiqueta con la que salió, también en lo que solo trae el resultado (la pantalla vieja). */
export const historyExitLabel = (entry: Pick<LeadHistoryEntry, "exitLabel" | "outcome">): string | null => {
    if (entry.exitLabel) return entry.exitLabel;
    if (entry.outcome === "appointment") return "cita_agendada_humano";
    if (entry.outcome === "sale") return "venta_exitosa";
    if (entry.outcome === "lost") return "venta_perdida";
    return null;
};

export const matchesHistoryExitFilter = (
    entry: Pick<LeadHistoryEntry, "exitLabel" | "outcome" | "origin">,
    filter: LeadHistoryExitFilter,
): boolean => {
    if (filter === "all") return true;
    // «Migrado» y «Enviado al historial» son un ORIGEN: conservan la etiqueta con la que salieron.
    if (filter === "migration") return entry.origin === "migration" || entry.outcome === "migration";
    if (filter === "sent_to_history") return entry.origin === "sent_to_history" || entry.outcome === "sent_to_history";
    if (filter === "product_change") return entry.origin === "product_change" || entry.outcome === "product_change";
    return historyExitLabel(entry) === filter
        && entry.origin !== "migration" && entry.outcome !== "migration";
};
