import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { memberDisplayName, useOrganizationMembers } from '@/hooks/useOrganizationMembers';
import { useActingForMember } from '@/hooks/useActingForMember';
import { setActingForMember } from '@/lib/adminViewContext';
import { roleLabel } from '@/domain/auth/roleLabels';

/**
 * «Registrar mis cambios sobre leads a nombre de…», en la banda de «Entrar como administrador» (fase 2 del
 * rediseño, 2026-12-01). Simplia no es miembro del negocio: lo que haga sobre un lead (responder, cambiar la etapa,
 * una cita, una venta, los datos) cuenta para el miembro elegido, y Actividad lo muestra como «Simplia, en nombre
 * de X». Sin elegir, el servidor rechaza esas acciones (409). Campañas y configuración no lo necesitan.
 */
export const ActingForMemberSelect = () => {
    const { activeMembers, loading } = useOrganizationMembers();
    const actingFor = useActingForMember();

    return (
        <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Registrar mis cambios sobre leads a nombre de:</span>
            <Select
                value={actingFor?.userId ?? ''}
                onValueChange={(userId) => {
                    const member = activeMembers.find((item) => item.userId === userId);
                    setActingForMember(member ? { userId: member.userId, name: memberDisplayName(member) ?? 'Miembro' } : null);
                }}
                disabled={loading || activeMembers.length === 0}
            >
                <SelectTrigger className={`h-8 w-64 bg-background ${actingFor ? '' : 'border-amber-400'}`} aria-label="A nombre de qué miembro">
                    <SelectValue placeholder={activeMembers.length === 0 && !loading ? 'Este negocio no tiene miembros' : 'Elige un miembro'} />
                </SelectTrigger>
                <SelectContent>
                    {activeMembers.map((member) => (
                        <SelectItem key={member.userId} value={member.userId}>
                            {memberDisplayName(member) ?? 'Miembro sin nombre'} · {roleLabel(member.role)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </label>
    );
};
