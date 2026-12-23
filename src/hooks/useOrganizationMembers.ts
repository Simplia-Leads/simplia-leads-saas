import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/useAuth';
import { useActingForMember } from '@/hooks/useActingForMember';
import {
    listOrganizationMemberNames,
    type OrganizationMemberName,
} from '@/infrastructure/supabase/OrganizationActionLogClient';
import { memberGroupLabel, memberLabelFor, orderResponsableCandidates } from '@/domain/team/memberGroups';
import type { BulkMember } from '@/domain/lead/leadBulkRules';
import type { ResponsableOption } from '@/shared/ui/team/ResponsableSelect';

/**
 * El nombre con el que se muestra a un miembro: su grupo («Operador 1»), y sin grupo su nombre o su correo
 * (decisión del dueño, 2026-12-23; `memberGroupLabel`).
 */
export const memberDisplayName = (member: OrganizationMemberName | null | undefined): string | null =>
    member ? memberGroupLabel(member) : null;

/**
 * Los nombres del equipo del negocio, y el de quien tiene la sesión abierta.
 *
 * `currentMemberUserId` es el «Responsable» por defecto de una cita o venta manual (decisión del dueño,
 * 2026-12-01: lo que uno registra cuenta para uno). Con «Entrar como administrador» es el miembro que Simplia
 * eligió en la banda (`useActingForMember`), nunca Simplia: no es del equipo. Sin elegir, `null`. El servidor
 * escribe su grupo en `responsable` (decisión del dueño, 2026-12-23).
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
    // Desplegable de responsable/asesor: solo quien existe en el equipo, administradores primero, nombrado por su
    // grupo (decisión del dueño, 2026-12-23).
    const responsableOptions = useMemo<ResponsableOption[]>(
        () => orderResponsableCandidates(members).map((member) => ({
            value: member.userId,
            label: memberGroupLabel(member) ?? 'Miembro sin nombre',
        })),
        [members],
    );
    // Las listas que llegan del servidor (Leads por atender, Historial, Rendimiento, el reparto…) traen el id de la
    // persona y un nombre: se muestran con su grupo (`memberLabelFor`).
    const byUserId = useMemo(() => new Map(members.map((member) => [member.userId, member])), [members]);
    const memberLabel = useCallback(
        (userId: string | null | undefined, fallback?: string | null): string | null =>
            memberLabelFor(userId ? byUserId.get(userId) : undefined, fallback),
        [byUserId],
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
        memberLabel,
        currentMemberUserId: isAdminViewingAs ? actingFor?.userId ?? null : me?.userId ?? null,
        loading: query.isLoading,
    };
};
