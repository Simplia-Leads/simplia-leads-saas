import { memberDisplayName, useOrganizationMembers } from '@/hooks/useOrganizationMembers';
import { useActingForMember } from '@/hooks/useActingForMember';
import { setActingForMember } from '@/lib/adminViewContext';
import { ResponsableSelect } from '@/shared/ui/team/ResponsableSelect';

/**
 * «Registrar mis cambios sobre leads a nombre de…», en la banda de «Entrar como administrador» (fase 2 del
 * rediseño, 2026-12-01). Simplia no es miembro del negocio: lo que haga sobre un lead (responder, cambiar la etapa,
 * una cita, una venta, los datos) cuenta para el miembro elegido, y Actividad lo muestra como «Simplia, en nombre
 * de X». Sin elegir, el servidor rechaza esas acciones (409). Campañas y configuración no lo necesitan.
 *
 * Muestra a cada persona por su grupo («Operador 1», decisión del dueño, 2026-12-23), con los administradores primero
 * (`orderResponsableCandidates`), igual que cualquier desplegable de responsable.
 */
export const ActingForMemberSelect = () => {
    const { activeMembers, responsableOptions, loading } = useOrganizationMembers();
    const actingFor = useActingForMember();

    return (
        <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Registrar mis cambios sobre leads a nombre de:</span>
            <ResponsableSelect
                options={responsableOptions}
                value={actingFor?.userId ?? null}
                onChange={(userId) => {
                    const member = activeMembers.find((item) => item.userId === userId);
                    setActingForMember(member ? { userId: member.userId, name: memberDisplayName(member) ?? 'Miembro' } : null);
                }}
                disabled={loading}
                invalid={!actingFor}
                placeholder="Elige un miembro"
                className="h-8 w-80"
                ariaLabel="A nombre de qué miembro"
            />
        </label>
    );
};
