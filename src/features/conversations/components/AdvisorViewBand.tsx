import { Users } from "lucide-react";
import { ADVISOR_SCOPE_ALL, ADVISOR_SCOPE_UNASSIGNED } from "@/domain/followup/advisorScope";
import { ResponsableSelect, type ResponsableOption } from "@/shared/ui/team/ResponsableSelect";

type AdvisorViewBandProps = {
    /** «Grupo · nombre · correo», administradores primero (`useOrganizationMembers().responsableOptions`). */
    responsableOptions: ResponsableOption[];
    value: string;
    onChange: (value: string) => void;
};

/**
 * «Viendo los leads de: grupo · nombre · correo» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): de quién son los
 * leads que se ven en «Leads por atender» e «Historial de leads». Solo para quien ve todo el negocio; un asesor ve lo
 * suyo y nada más (lo recorta el servidor). Es un filtro de vista, nunca suplantación: lo que uno haga sobre un lead
 * ajeno queda registrado a su propio nombre.
 */
export const AdvisorViewBand = ({ responsableOptions, value, onChange }: AdvisorViewBandProps) => (
    <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Users className="h-3.5 w-3.5" />
            Viendo los leads de:
        </span>
        <ResponsableSelect
            options={[
                { value: ADVISOR_SCOPE_ALL, label: "Todo el equipo" },
                { value: ADVISOR_SCOPE_UNASSIGNED, label: "Sin asignar" },
                ...responsableOptions,
            ]}
            value={value}
            onChange={onChange}
            ariaLabel="De quién son los leads que se ven"
            className="h-8 w-80"
        />
    </div>
);
