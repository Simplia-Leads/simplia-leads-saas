import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/useAuth';
import { actionCodesForCategory, isOrganizationActionCategory } from '@/domain/audit/organizationActionCategories';
import { buildServerPageState, serverPageOffset, WINDOWED_LIST_PAGE_SIZE } from '@/lib/windowedList';
import { useModuleParam } from '@/shared/navigation/useModuleParam';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import { SectionModuleContent, SectionModules } from '@/shared/ui/navigation/SectionModules';
import {
    ACTIVITY_ALL_MODULE,
    activityModuleDescription,
    activityModules,
    hasFullActivityAccess,
    moduleIds,
} from '../../model/settingsModules';
import {
    listMyOrganizationActions,
    listOrganizationMemberIdentityHistory,
    listOrganizationMemberNames,
    type OrganizationMemberName,
} from '@/infrastructure/supabase/OrganizationActionLogClient';
import { actionLabel } from '@/domain/audit/organizationActionLabels';
import { indexMemberIdentityHistory, memberNameAt, type MemberIdentityIndex } from '@/domain/team/memberIdentity';

/** 20 filas por página, como toda lista que crece (docs/architecture/PAGINACION_DE_LISTAS.md). */
const PAGE_SIZE = WINDOWED_LIST_PAGE_SIZE;

/**
 * Cómo se nombra a quien hizo la acción.
 *
 * Sin nombre guardado se muestra lo que va antes de la @ y nunca el correo entero: el dueño puede
 * poner el nombre en Ajustes → Equipo, y mientras no lo haga esto sigue siendo legible.
 */
/** Los nombres de hoy y su historia: con ellos cada fila dice quién era la persona en ese momento. */
interface MemberNames {
    current: Map<string, OrganizationMemberName>;
    history: MemberIdentityIndex;
}

const currentLabel = (member: OrganizationMemberName | undefined): string | null =>
    member?.displayName || member?.email?.split('@')[0] || null;

/**
 * «Operador 1 · Lukas»: el grupo y la persona que tenía en `at`. En el resto de la app se nombra a cada uno por su
 * grupo (decisión del dueño, 2026-12-23); Actividad es la excepción que además dice quién fue, porque el grupo pasa
 * de una persona a otra con «Actualizar contacto». El nombre es el de su momento (2026-12-22); sin historia, el de
 * hoy; sin ninguno, lo que va antes de la @, nunca el correo entero.
 */
const withGroup = (member: OrganizationMemberName | undefined, person: string | null): string | null => {
    const group = member?.groupName?.trim();
    if (!group) return person;
    return person && person !== group ? `${group} · ${person}` : group;
};

const memberLabel = (userId: string, names: MemberNames, at: string): string => {
    const member = names.current.get(userId);
    const label = withGroup(member, memberNameAt(names.history, userId, at, currentLabel(member)));
    if (label) return label;
    return member ? 'Miembro del equipo' : 'Alguien que ya no está en el equipo';
};

const actorName = (
    actorUserId: string | null,
    actorRole: string | null,
    names: MemberNames,
    at: string,
    onBehalfOfUserId: string | null = null,
): string => {
    // Simplia con «Entrar como administrador» registra a nombre de un miembro (fase 2, 2026-12-01): se dicen los
    // dos, para que nadie crea que lo hizo el miembro en persona.
    if (onBehalfOfUserId) return `Simplia, en nombre de ${memberLabel(onBehalfOfUserId, names, at)}`;
    if (actorRole === 'platform_admin') return 'Simplia';
    // `logOrgActionEvent` escribe la fila sin actor cuando el llamador no lo pasa, y los procesos
    // automáticos (crones, webhooks) tampoco tienen uno.
    if (!actorUserId) return 'Sistema';
    return memberLabel(actorUserId, names, at);
};

/** «sobre un lead de Paolo»: la mitad del registro que explica que se atendió un lead ajeno. */
const leadOwnerNote = (
    newValue: unknown,
    actorUserId: string | null,
    names: MemberNames,
    at: string,
): string | null => {
    const payload = newValue && typeof newValue === 'object' ? newValue as Record<string, unknown> : null;
    const ownerId = typeof payload?.lead_asignado_a === 'string' ? payload.lead_asignado_a : null;
    if (!ownerId || ownerId === actorUserId) return null;
    const owner = names.current.get(ownerId);
    const label = withGroup(owner, memberNameAt(names.history, ownerId, at, currentLabel(owner))) || 'otro asesor';
    return `sobre un lead de ${label}`;
};

const RESULT_VARIANT: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    success: 'secondary',
    failure: 'destructive',
    denied: 'outline',
};

const RESULT_LABEL: Record<string, string> = {
    success: 'Correcto',
    failure: 'Falló',
    denied: 'Denegado',
};

/**
 * Ajustes → Actividad: lo que se hizo dentro del negocio. Un módulo por tema (2026-12-28) que filtra en el servidor
 * (`.in('action', …)`), 20 filas por página. Quien no ve el registro completo solo tiene los temas que la RLS le
 * entrega (Leads y Equipo), para que ninguno le salga vacío sin explicación.
 */
export const ActivityLogSection = () => {
    const { organizationId, role, isAdminViewingAs } = useAuth();
    const fullAccess = hasFullActivityAccess(role, isAdminViewingAs);
    const modules = activityModules({ fullAccess });
    const [activeModule, setActiveModule] = useModuleParam(moduleIds(modules));
    const [page, setPage] = useState(1);
    // Cambiar de tema vuelve a la primera página (regla global de paginación).
    useEffect(() => {
        setPage(1);
    }, [activeModule]);
    const actions = isOrganizationActionCategory(activeModule) ? actionCodesForCategory(activeModule) : undefined;

    const query = useQuery({
        queryKey: ['settings', 'activity-log', organizationId, activeModule, page],
        queryFn: () => listMyOrganizationActions(organizationId as string, {
            limit: PAGE_SIZE,
            offset: serverPageOffset(page, PAGE_SIZE),
            actions,
        }),
        enabled: Boolean(organizationId),
        // Al pasar de página la tabla no parpadea; al cambiar de tema sí se vacía, para no mostrar filas de otro tema.
        placeholderData: (previous, previousQuery) =>
            previousQuery?.queryKey[3] === activeModule ? previous : undefined,
    });

    // Los nombres se piden una sola vez por negocio, no por pagina: son pocos y no cambian al pasar
    // de pagina. Si fallan, la tabla sigue mostrandose con el respaldo de `actorName`.
    const membersQuery = useQuery({
        queryKey: ['settings', 'activity-log', 'members', organizationId],
        queryFn: () => listOrganizationMemberNames(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });

    const events = query.data?.events ?? [];
    const pageState = buildServerPageState(query.data?.total ?? 0, page, PAGE_SIZE);
    // Si el total bajó (por ejemplo, se purgaron filas viejas), la página pedida puede no existir: se va a la última.
    useEffect(() => {
        if (query.data && pageState.page !== page) setPage(pageState.page);
    }, [query.data, pageState.page, page]);

    // La historia de nombres se pide una vez por negocio: si falla, cada fila usa el nombre de hoy.
    const identityQuery = useQuery({
        queryKey: ['settings', 'activity-log', 'identity-history', organizationId],
        queryFn: () => listOrganizationMemberIdentityHistory(organizationId as string),
        enabled: Boolean(organizationId),
        staleTime: 5 * 60 * 1000,
    });
    const names = useMemo<MemberNames>(
        () => ({
            current: new Map((membersQuery.data ?? []).map((member) => [member.userId, member])),
            history: indexMemberIdentityHistory(identityQuery.data ?? []),
        }),
        [membersQuery.data, identityQuery.data],
    );

    const isAll = activeModule === ACTIVITY_ALL_MODULE.id;
    const activeLabel = modules.find((module) => module.id === activeModule)?.label ?? ACTIVITY_ALL_MODULE.label;

    const body = (
        <Card>
            <CardHeader>
                <CardTitle>{isAll ? 'Toda la actividad' : activeLabel}</CardTitle>
                <CardDescription>{activityModuleDescription(activeModule)}</CardDescription>
            </CardHeader>
            <CardContent>
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : 'No se pudo cargar la actividad.'}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <>
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Quién</TableHead>
                                        <TableHead>Acción</TableHead>
                                        <TableHead>Recurso</TableHead>
                                        <TableHead>Resultado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {events.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={5} className="text-center text-sm text-muted-foreground">
                                                {isAll ? 'Todavía no hay actividad registrada.' : 'Todavía no hay acciones de este tema.'}
                                            </TableCell>
                                        </TableRow>
                                    )}
                                    {events.map((event) => (
                                        <TableRow key={event.id}>
                                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                                {new Date(event.created_at).toLocaleString('es-EC')}
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {actorName(event.actor_user_id, event.actor_role, names, event.created_at, event.on_behalf_of_user_id)}
                                            </TableCell>
                                            <TableCell className="text-sm">
                                                {actionLabel(event.action)}
                                                {(() => {
                                                    // Se compara con quien cuenta: el miembro, si Simplia actuó a su nombre.
                                                    const nota = leadOwnerNote(event.new_value, event.on_behalf_of_user_id ?? event.actor_user_id, names, event.created_at);
                                                    return nota
                                                        ? <span className="block text-xs text-amber-700">{nota}</span>
                                                        : null;
                                                })()}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {event.resource_type
                                                    ? `${event.resource_type}${event.resource_id ? ` · ${event.resource_id}` : ''}`
                                                    : '—'}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={RESULT_VARIANT[event.result] ?? 'outline'} className="text-[10px]">
                                                    {RESULT_LABEL[event.result] ?? event.result}
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="mt-3">
                            <TablePaginationControls pageState={pageState} onPageChange={setPage} />
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );

    return (
        <SectionModules
            title="Actividad"
            description={fullAccess
                ? 'Quién hizo qué dentro de tu negocio, cuándo y con qué resultado. Si alguien atiende un lead asignado a otra persona, se indica aquí.'
                : 'Las acciones sobre los leads de tu negocio y las tuyas: quién hizo qué, cuándo y con qué resultado.'}
            modules={modules}
            value={activeModule}
            onValueChange={setActiveModule}
        >
            {/* Una sola tabla: se pinta en el módulo abierto y los demás quedan vacíos, así no se piden siete consultas. */}
            {modules.map((module) => (
                <SectionModuleContent key={module.id} value={module.id}>
                    {module.id === activeModule ? body : null}
                </SectionModuleContent>
            ))}
        </SectionModules>
    );
};
