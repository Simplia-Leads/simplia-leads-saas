import { Button } from "@/components/ui/button";
import { Users } from "lucide-react";
import type { AssignmentAdvisor } from "@/infrastructure/supabase/FollowupResponseClient";

/**
 * «Mis leads | Lukas | Paolo | Sin asignar | Todas» — de quién son los leads que estoy viendo.
 *
 * Es un **filtro de vista, nunca suplantación**: lo que uno haga sobre un lead ajeno sigue quedando
 * registrado a su propio nombre (`organization_action_log`, estampado en `chatwoot-proxy`). Por eso
 * un asesor puede mirar y atender la cartera de otro: un equipo comercial se cubre entre sí, y el
 * control es el registro, no el candado (decisión del dueño, 2026-11-27).
 *
 * Se arma con los asesores que de verdad existen (`lead_assignment_advisors`), no con una lista fija.
 */

export const ADVISOR_FILTER_ALL = "all";

type AdvisorSwitcherProps = {
    advisors: AssignmentAdvisor[];
    value: string;
    onChange: (value: string) => void;
    /** Para poner «Mis leads» primero y no repetir a la persona que está mirando. */
    currentUserId: string | null;
    /** El sentinela de «Sin asignar», que vive en el modelo de la cola. */
    unassignedValue: string;
};

export const AdvisorSwitcher = ({
    advisors,
    value,
    onChange,
    currentUserId,
    unassignedValue,
}: AdvisorSwitcherProps) => {
    const mine = currentUserId ? advisors.find((advisor) => advisor.userId === currentUserId) : undefined;
    const others = advisors.filter((advisor) => advisor.userId !== currentUserId);

    // Con nadie a quien cambiar no se pinta: en un negocio de una sola persona estas pastillas solo
    // ocupan espacio y hacen pensar que falta configurar algo.
    if (!others.length && !mine) return null;

    const pill = (key: string, label: string, hint?: string) => (
        <Button
            key={key}
            type="button"
            size="sm"
            variant={value === key ? "default" : "outline"}
            onClick={() => onChange(key)}
            title={hint}
            className="h-8"
        >
            {label}
        </Button>
    );

    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Users className="h-3.5 w-3.5" />
                Viendo los leads de
            </span>
            {mine && pill(mine.userId, "Mis leads", "Los leads asignados a mí")}
            {others.map((advisor) => pill(
                advisor.userId,
                advisor.displayName,
                `${advisor.openLeads} lead${advisor.openLeads === 1 ? "" : "s"} abierto${advisor.openLeads === 1 ? "" : "s"}`,
            ))}
            {pill(unassignedValue, "Sin asignar", "Leads que ningún asesor cubre todavía")}
            {pill(ADVISOR_FILTER_ALL, "Todas")}
        </div>
    );
};
