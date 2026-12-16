import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { useActingForMember } from '@/hooks/useActingForMember';
import {
    listOrganizationMemberNames,
    type OrganizationMemberName,
} from '@/infrastructure/supabase/OrganizationActionLogClient';
import { memberOptionLabel, orderResponsableCandidates } from '@/domain/team/memberGroups';
import type { BulkMember } from '@/domain/lead/leadBulkRules';
import type { ResponsableOption } from '@/shared/ui/team/ResponsableSelect';

/** El nombre con el que se muestra a un miembro: su nombre, o su correo si no puso nombre. */
export const memberDisplayName = (member: OrganizationMemberName | null | undefined): string | null =>
    member?.displayName?.trim() || member?.email?.trim() || null;

/**
 * Los nombres del equipo del negocio, y el de quien tiene la sesión abierta.
 *
 * `currentMemberName` es el «Responsable» por defecto de una cita o venta manual (decisión del dueño,
 * 2026-12-01: lo que uno registra cuenta para uno). Con «Entrar como administrador» es el miembro que Simplia
 * eligió en la banda (`useActingForMember`), nunca Simplia: no es del equipo. Sin elegir, `null`.
 *
 * Va por `organization_member_names` (security definer) porque la RLS de `user_profiles` es «solo yo».
 */
export const useOrganizationMembers = () => {
    const { organizationId, user, isAdminViewingAs } = useAuth();
    // Simplia mirando el negocio registra a nombre del miembro que eligió en la banda (fase 2, 2026-12-01).
    const actingFor = useActingForMember();
    const query = useQuery({
        queryKey: ['organization-member-names', organizationId],
        queryFn: () => listOrganizationMemberNames(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });
    const members = useMemo(() => query.data ?? [], [query.data]);
    // Sin `status` (base vieja) se asume activo: esconder a todo el equipo sería peor.
    const activeMembers = members.filter((member) => !member.status || member.status === 'active');
    const me = isAdminViewingAs ? null : members.find((member) => member.userId === user?.id) ?? null;
    // Desplegable de responsable/asesor (2026-12-08): solo quien existe en el equipo, administradores primero, con
    // «grupo · nombre · correo».
    const responsableOptions = useMemo<ResponsableOption[]>(
        () => orderResponsableCandidates(members).map((member) => ({
            value: member.userId,
            label: memberOptionLabel(member),
        })),
        [members],
    );
    // Las personas que pueden ser responsables en una carga (venta manual, importar leads): solo activas.
    const bulkMembers = useMemo<BulkMember[]>(
        () => orderResponsableCandidates(members).map((member) => ({
            userId: member.userId,
            displayName: member.displayName,
            email: member.email,
            groupName: member.groupName,
        })),
        [members],
    );
    return {
        members,
        activeMembers,
        responsableOptions,
        bulkMembers,
        currentMemberUserId: isAdminViewingAs ? actingFor?.userId ?? null : me?.userId ?? null,
        currentMemberName: isAdminViewingAs ? actingFor?.name ?? null : memberDisplayName(me),
        loading: query.isLoading,
    };
};
