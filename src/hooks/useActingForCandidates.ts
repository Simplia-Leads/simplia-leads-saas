import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { actingForCandidates, defaultActingFor, isValidActingFor } from '@/domain/team/actingFor';
import { memberGroupLabel } from '@/domain/team/memberGroups';
import { useActingForMember } from '@/hooks/useActingForMember';
import { listOrganizationMemberNames } from '@/infrastructure/supabase/OrganizationActionLogClient';
import { setActingForMember } from '@/lib/adminViewContext';
import type { ResponsableOption } from '@/shared/ui/team/ResponsableSelect';

/**
 * Los administradores a cuyo nombre puede registrar Simplia en un negocio, y el elegido (2026-12-27,
 * `src/domain/team/actingFor.ts`). Si no hay nadie elegido para ese negocio, o lo elegido ya no es un administrador
 * activo, elige al Propietario: Simplia nunca tiene que detenerse a elegir para empezar.
 *
 * Recibe el negocio porque «Ver onboarding» no arma la vista: ahí el negocio es el del proyecto. Comparte la caché
 * de `useOrganizationMembers` (misma clave).
 */
export const useActingForCandidates = (organizationId: string | null) => {
    const actingFor = useActingForMember();
    const query = useQuery({
        queryKey: ['organization-member-names', organizationId],
        queryFn: () => listOrganizationMemberNames(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });
    const members = query.data;
    const candidates = useMemo(() => actingForCandidates(members ?? []), [members]);
    const options = useMemo<ResponsableOption[]>(
        () => candidates.map((member) => ({ value: member.userId, label: memberGroupLabel(member) ?? 'Administrador sin nombre' })),
        [candidates],
    );

    useEffect(() => {
        if (!organizationId || !members) return;
        if (isValidActingFor(members, actingFor?.userId)) return;
        const fallback = defaultActingFor(members);
        setActingForMember(fallback
            ? { userId: fallback.userId, name: memberGroupLabel(fallback) ?? 'Administrador', organizationId }
            : null);
    }, [organizationId, members, actingFor?.userId]);

    const choose = (userId: string | null) => {
        const member = candidates.find((item) => item.userId === userId);
        if (!member || !organizationId) return;
        setActingForMember({ userId: member.userId, name: memberGroupLabel(member) ?? 'Administrador', organizationId });
    };

    return { options, actingFor, choose, loading: query.isLoading, hasCandidates: candidates.length > 0 };
};
