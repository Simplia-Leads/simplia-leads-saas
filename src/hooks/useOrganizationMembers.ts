import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import {
    listOrganizationMemberNames,
    type OrganizationMemberName,
} from '@/infrastructure/supabase/OrganizationActionLogClient';

/** El nombre con el que se muestra a un miembro: su nombre, o su correo si no puso nombre. */
export const memberDisplayName = (member: OrganizationMemberName | null | undefined): string | null =>
    member?.displayName?.trim() || member?.email?.trim() || null;

/**
 * Los nombres del equipo del negocio, y el de quien tiene la sesión abierta.
 *
 * `currentMemberName` es el «Responsable» por defecto de una cita o venta manual (decisión del dueño,
 * 2026-12-01: lo que uno registra cuenta para uno). Es `null` cuando Simplia mira un negocio con «Entrar como
 * administrador»: no es miembro, y poner su nombre atribuiría el trabajo a quien no lo hizo.
 *
 * Va por `organization_member_names` (security definer) porque la RLS de `user_profiles` es «solo yo».
 */
export const useOrganizationMembers = () => {
    const { organizationId, user, isAdminViewingAs } = useAuth();
    const query = useQuery({
        queryKey: ['organization-member-names', organizationId],
        queryFn: () => listOrganizationMemberNames(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });
    const members = query.data ?? [];
    const me = isAdminViewingAs ? null : members.find((member) => member.userId === user?.id) ?? null;
    return {
        members,
        currentMemberName: memberDisplayName(me),
        loading: query.isLoading,
    };
};
