import { useState } from "react";
import { HandHeart, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import {
    OTHER_APPOINTMENTS_MIN_QUERY,
    useOtherAdvisorAppointments,
} from "@/features/conversations/hooks/useOtherAdvisorAppointments";

type OtherAdvisorAppointmentsPanelProps = {
    busy: boolean;
    /** «Pedir este lead»: pasa por aprobación de un administrador. */
    onRequest: (conversationId: string) => Promise<boolean>;
};

/**
 * «Consultar citas agendadas de otro asesor» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): el asesor busca por
 * nombre, celular, id o fecha una cita que agendó otra persona, y lo único que puede hacer con ella es «Pedir este
 * lead». No lista nada hasta que escribe lo mínimo: el servidor tampoco lo permite.
 */
export const OtherAdvisorAppointmentsPanel = ({ busy, onRequest }: OtherAdvisorAppointmentsPanelProps) => {
    const [query, setQuery] = useState("");
    // Quien lo lleva, por su grupo («Operador 1», decisión del dueño, 2026-12-23).
    const { memberLabel: ownerLabel } = useOrganizationMembers();
    const { results, loading, error, searchable } = useOtherAdvisorAppointments(query, true);

    return (
        <div className="space-y-3 rounded-xl border border-[#DFDDED] bg-[#F5F5F8] p-4" aria-label="Consultar citas agendadas de otro asesor">
            <div className="space-y-1">
                <p className="text-sm font-semibold text-[#071D4F]">Consultar citas agendadas de otro asesor</p>
                <p className="text-xs text-[#5F6F8C]">
                    Busca por nombre, celular, ID o fecha (AAAA-MM-DD). Si lo quieres tú, pídelo: un administrador lo aprueba.
                </p>
            </div>
            <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={`Escribe al menos ${OTHER_APPOINTMENTS_MIN_QUERY} caracteres`}
                    aria-label="Buscar citas agendadas de otro asesor"
                    className="h-9 bg-background pl-9"
                />
            </div>
            {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
            {searchable && !loading && !error && results.length === 0 && (
                <p className="text-xs text-muted-foreground">Ninguna cita de otro asesor coincide con esa búsqueda.</p>
            )}
            {loading && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Buscando...
                </p>
            )}
            {results.length > 0 && (
                <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-background">
                    {results.map((item) => (
                        <li key={item.conversationId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0 space-y-0.5">
                                <p className="truncate text-sm font-semibold text-foreground">{item.leadName || `Conversación ${item.conversationId}`}</p>
                                <p className="font-mono text-[10px] text-muted-foreground">ID {item.conversationId}</p>
                                <p className="text-xs text-muted-foreground">
                                    {item.contact || "Sin contacto"}
                                    {item.eventDate ? ` · cita el ${item.eventDate}${item.eventTime ? ` a las ${item.eventTime}` : ""}` : ""}
                                    {ownerLabel(item.ownerUserId, item.ownerName) ? ` · lo lleva ${ownerLabel(item.ownerUserId, item.ownerName)}` : ""}
                                </p>
                            </div>
                            <Button type="button" size="sm" className="gap-2" disabled={busy} onClick={() => void onRequest(item.conversationId)}>
                                <HandHeart className="h-4 w-4" />
                                Pedir este lead
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
