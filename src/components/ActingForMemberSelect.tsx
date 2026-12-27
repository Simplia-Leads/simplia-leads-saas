import { useAuth } from '@/context/useAuth';
import { useActingForCandidates } from '@/hooks/useActingForCandidates';
import { ResponsableSelect } from '@/shared/ui/team/ResponsableSelect';

/**
 * «Mis cambios quedan a nombre de…»: Simplia actúa como el administrador que elige (2026-12-27,
 * `src/domain/team/actingFor.ts`). Va en la banda de «Entrar como administrador», en la barra del onboarding y en
 * la pregunta que aparece si el servidor la pide (409). Lo que Simplia haga sobre un lead, una aprobación o la
 * configuración inicial cuenta para ese administrador, y Actividad lo muestra como «Simplia, en nombre de X».
 *
 * Solo lista administradores (Propietario, Administrador, Administrador de proyecto), por su grupo y con el
 * Propietario primero, y viene elegido el Propietario. `organizationId`: el negocio, si no es el de la vista (el
 * proyecto abierto con «Ver onboarding»).
 */
export const ActingForMemberSelect = ({ organizationId }: { organizationId?: string | null }) => {
    const auth = useAuth();
    const { options, actingFor, choose, loading, hasCandidates } = useActingForCandidates(organizationId ?? auth.organizationId ?? null);

    return (
        <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Mis cambios quedan a nombre de:</span>
            <ResponsableSelect
                options={options}
                value={actingFor?.userId ?? null}
                onChange={choose}
                disabled={loading || !hasCandidates}
                invalid={!loading && !actingFor}
                placeholder={!loading && !hasCandidates ? 'El negocio no tiene administradores activos' : 'Elige un administrador'}
                className="h-8 w-80"
                ariaLabel="A nombre de qué administrador"
            />
        </label>
    );
};
