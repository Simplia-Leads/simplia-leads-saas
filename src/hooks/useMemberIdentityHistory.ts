import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { indexMemberIdentityHistory, type MemberIdentityIndex } from '@/domain/team/memberIdentity';
import { listOrganizationMemberIdentityHistory } from '@/infrastructure/supabase/OrganizationActionLogClient';

/**
 * La historia del nombre y el correo del equipo del negocio activo, lista para `memberNameAt` (decisión del dueño,
 * 2026-12-22: lo fechado conserva el nombre de su momento). Se pide una vez cada 5 minutos; si falla, el índice queda
 * vacío y cada pantalla usa el nombre de hoy.
 */
export const useMemberIdentityHistory = (): MemberIdentityIndex => {
    const { organizationId } = useAuth();
    const query = useQuery({
        queryKey: ['organization-member-identity-history', organizationId],
        queryFn: () => listOrganizationMemberIdentityHistory(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });
    return useMemo(() => indexMemberIdentityHistory(query.data ?? []), [query.data]);
};
