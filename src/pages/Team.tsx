import { Fragment, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { isAdmin } from '@/domain/auth/permissions';
import { INVITABLE_ROLES, roleDescription, roleLabel } from '@/domain/auth/roleLabels';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, UserPlus } from 'lucide-react';
import {
    createTeamGroup,
    deleteTeamGroup,
    inviteTeamMember,
    listTeam,
    reactivateTeamMember,
    removeTeamMember,
    renameTeamGroup,
    replaceTeamMember,
    cancelTeamMemberEmailChange,
    requestTeamMemberEmailChange,
    resendTeamInvitation,
    resendTeamMemberEmailChange,
    revokeInvitation,
    sendTeamMemberPasswordReset,
    setTeamMemberGroup,
    setTeamMemberLeadSettings,
    setTeamMemberProducts,
    updateTeamMemberDisplayName,
    updateTeamMemberRole,
    type AssignableProductOption,
    type MemberLeadSettings,
    type OrganizationMember,
    type PendingInvitation,
    type TeamGroup,
} from '@/infrastructure/supabase/TeamClient';
import { isRoutingAdvisor, weightLabel } from '@/domain/assignment/leadRouting';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { MemberActionButton } from '@/features/team/components/MemberActionButton';
import { availabilityBadge, sectionMembersByRole } from '@/features/team/model/memberSections';
import { freeGroups } from '@/domain/team/memberGroups';
import { PageHeader } from '@/shared/ui/brand';
import { MemberProductsDialog } from '@/features/team/components/MemberProductsDialog';
import { MemberLeadSettingsDialog } from '@/features/team/components/MemberLeadSettingsDialog';
import { RemoveMemberDialog } from '@/features/team/components/RemoveMemberDialog';
import { TeamGroupsCard } from '@/features/team/components/TeamGroupsCard';
import { ReplaceMemberDialog } from '@/features/team/components/ReplaceMemberDialog';
import { EditMemberIdentityDialog } from '@/features/team/components/EditMemberIdentityDialog';
import { MemberGroupDialog, type MemberGroupDialogMode } from '@/features/team/components/MemberGroupDialog';
import { RedistributeLeadsDialog } from '@/shared/ui/lead-redistribution/RedistributeLeadsDialog';
import { useLeadRedistribution } from '@/hooks/useLeadAvailabilityRequests';
import { SectionModuleContent, SectionModules } from '@/shared/ui/navigation/SectionModules';
import { useModuleParam } from '@/shared/navigation/useModuleParam';
import { moduleIds, TEAM_MODULES } from '@/features/settings/model/settingsModules';

// Solo en el entorno de pruebas: el correo sale solo a las direcciones permitidas (EMAIL_ALLOWED_RECIPIENTS), para
// que nada de pruebas le llegue a un cliente real. Auth da la invitación por enviada igual, así que se avisa aquí.
/**
 * Por qué el correo de esta persona no se cambia desde Equipo: el propio se cambia en Ajustes → Cuenta, y el del
 * propietario solo él (es la cuenta fundadora). Mismas reglas que `request_member_email_change`.
 */
const emailLockedReason = (member: OrganizationMember, currentUserId: string | null | undefined): string | null => {
    if (member.user_id === currentUserId) return 'Tu propio correo lo cambias en Ajustes → Cuenta.';
    if (member.role === 'company_owner') return 'El correo del propietario solo lo cambia él mismo, desde Ajustes → Cuenta.';
    return null;
};

const RETAINED_IN_STAGING =
    'no le llegará el correo: en el entorno de pruebas solo sale a las direcciones permitidas. '
    + 'Pide a Simplia que agregue ese correo y vuelva a enviar la invitación.';

const Team = () => {
    const { role, user } = useAuth();
    const userId = user?.id ?? null;
    const [members, setMembers] = useState<OrganizationMember[]>([]);
    const [pendingInvitations, setPendingInvitations] = useState<PendingInvitation[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [inviteEmail, setInviteEmail] = useState('');
    // El nombre lo escribe quien invita: es el unico que sabe como se llama la persona, y sin el las
    // pastillas de asesor de Seguimiento y Conversaciones muestran el correo entero.
    const [inviteName, setInviteName] = useState('');
    const [inviteRole, setInviteRole] = useState('operator');
    // Invitar exige grupo (2026-12-08): solo uno libre, sin persona ni invitación pendiente.
    const [inviteGroupId, setInviteGroupId] = useState('');
    const [inviting, setInviting] = useState(false);

    const [groups, setGroups] = useState<TeamGroup[]>([]);
    const [replaceDialogMember, setReplaceDialogMember] = useState<OrganizationMember | null>(null);
    const [groupDialog, setGroupDialog] = useState<{ member: OrganizationMember; mode: MemberGroupDialogMode } | null>(null);

    const [assignableProducts, setAssignableProducts] = useState<AssignableProductOption[]>([]);
    const [unassignedLeads, setUnassignedLeads] = useState(0);
    const [productsDialogMember, setProductsDialogMember] = useState<OrganizationMember | null>(null);
    const [leadSettingsMember, setLeadSettingsMember] = useState<OrganizationMember | null>(null);
    const [timezone, setTimezone] = useState('America/Guayaquil');
    const [removeDialogMember, setRemoveDialogMember] = useState<OrganizationMember | null>(null);
    const [changingRoleFor, setChangingRoleFor] = useState<string | null>(null);
    const [resendingFor, setResendingFor] = useState<string | null>(null);
    // «Editar nombre y correo» y sus acciones de la fila (2026-12-23).
    const [identityDialogMember, setIdentityDialogMember] = useState<OrganizationMember | null>(null);
    const [identityBusyFor, setIdentityBusyFor] = useState<string | null>(null);

    const canManageTeam = isAdmin(role);
    // Módulos (2026-12-28): «Miembros» (con quienes no tienen acceso), «Invitar» (con las invitaciones pendientes) y
    // «Grupos», uno a la vez. Los mensajes de cada acción van arriba de los módulos: se ven desde cualquiera.
    const [activeModule, setActiveModule] = useModuleParam(moduleIds(TEAM_MODULES));

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await listTeam();
            setMembers(data.members);
            setPendingInvitations(data.pendingInvitations);
            setGroups(data.groups);
            setAssignableProducts(data.assignableProducts);
            setUnassignedLeads(data.unassignedLeads);
            setTimezone(data.timezone);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar el equipo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (canManageTeam) void load();
    }, [canManageTeam, load]);

    const availableGroups = freeGroups(groups);

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        if (!inviteGroupId) {
            setError(availableGroups.length === 0
                ? 'No hay grupos libres. Crea uno en «Grupos» antes de invitar.'
                : 'Elige el grupo de esta persona.');
            return;
        }
        setInviting(true);
        try {
            const outcome = await inviteTeamMember(inviteEmail.trim().toLowerCase(), inviteRole, inviteName.trim(), inviteGroupId);
            // Un correo que ya tenía cuenta en este negocio recupera su acceso (2026-12-28): se dice qué pasó.
            if (outcome.reactivated && outcome.emailError) {
                setError(`${inviteEmail} ya tenía cuenta: le devolvimos el acceso, pero no se pudo enviar el correo. `
                    + 'Usa «Reenviar invitación» en su fila.');
            } else if (outcome.reactivated && !outcome.emailSent) {
                setSuccess(`${inviteEmail} ya tenía cuenta: le devolvimos el acceso. Puede entrar con su contraseña de `
                    + 'siempre o, si no la recuerda, con «¿Olvidaste tu contraseña?».');
            } else if (outcome.emailRetainedInStaging) {
                setError(`Se creó la invitación de ${inviteEmail}, pero ${RETAINED_IN_STAGING}`);
            } else if (outcome.reactivated) {
                setSuccess(`${inviteEmail} ya tenía cuenta: le devolvimos el acceso y le reenviamos el correo para que `
                    + 'cree su contraseña.');
            } else {
                setSuccess(`Invitación enviada a ${inviteEmail}.`);
            }
            setInviteEmail('');
            setInviteName('');
            setInviteGroupId('');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo enviar la invitación.');
        } finally {
            setInviting(false);
        }
    };

    const handleRevoke = async (invitationId: string) => {
        setError('');
        try {
            await revokeInvitation(invitationId);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo revocar la invitación.');
        }
    };

    // Quien fue invitado ya figura como miembro activo (la membresía nace al invitar), así que el reenvío vive en su
    // fila y no en «Invitaciones pendientes».
    const handleResendInvitation = async (member: OrganizationMember) => {
        setError('');
        setSuccess('');
        setResendingFor(member.user_id);
        const target = member.email || member.displayName || 'esta persona';
        try {
            const outcome = await resendTeamInvitation(member.user_id);
            if (outcome.emailRetainedInStaging) setError(`Se volvió a crear la invitación de ${target}, pero ${RETAINED_IN_STAGING}`);
            else setSuccess(`Invitación reenviada a ${target}.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo reenviar la invitación.');
        } finally {
            setResendingFor(null);
        }
    };

    // «Editar nombre y correo»: la misma persona (otra persona es «Actualizar contacto»). El nombre cambia al guardar;
    // el correo, cuando la persona confirma desde el correo nuevo, salvo que nunca haya entrado (decisión del dueño,
    // 2026-12-22). Un error lo muestra el diálogo, que queda abierto.
    const handleSaveIdentity = async (
        member: OrganizationMember,
        change: { displayName: string | null; email: string | null },
    ) => {
        setError('');
        setSuccess('');
        const notes: string[] = [];
        if (change.displayName !== null) {
            await updateTeamMemberDisplayName(member.user_id, change.displayName);
            notes.push('Nombre actualizado: lo que ya hizo conserva el nombre de su momento.');
        }
        if (change.email !== null) {
            try {
                const outcome = await requestTeamMemberEmailChange(member.user_id, change.email);
                if (outcome.mode === 'reinvited') {
                    if (outcome.emailRetainedInStaging) {
                        setIdentityDialogMember(null);
                        setError(`Se corrigió el correo a ${outcome.maskedEmail}, pero ${RETAINED_IN_STAGING}`);
                        await load();
                        return;
                    }
                    notes.push(`Correo corregido: le enviamos la invitación a ${outcome.maskedEmail}.`);
                } else if (outcome.linkRetainedInStaging) {
                    setIdentityDialogMember(null);
                    setError(`Se pidió el cambio a ${outcome.maskedEmail}, pero ${RETAINED_IN_STAGING}`);
                    await load();
                    return;
                } else {
                    notes.push(
                        `Le enviamos un enlace a ${outcome.maskedEmail}: el correo cambia cuando lo confirme. `
                        + 'Mientras tanto sigue entrando con el actual.',
                    );
                }
            } catch (err) {
                // El nombre pudo quedar guardado: se recarga para no mostrar uno viejo.
                if (change.displayName !== null) await load();
                throw err;
            }
        }
        setIdentityDialogMember(null);
        setSuccess(notes.join(' '));
        await load();
    };

    const runIdentityAction = async (member: OrganizationMember, run: () => Promise<string | null>) => {
        setError('');
        setSuccess('');
        setIdentityBusyFor(member.user_id);
        try {
            const message = await run();
            if (message) setSuccess(message);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
        } finally {
            setIdentityBusyFor(null);
        }
    };

    const handleResendEmailChange = (member: OrganizationMember) => runIdentityAction(member, async () => {
        const outcome = await resendTeamMemberEmailChange(member.user_id);
        if (outcome.linkRetainedInStaging) {
            setError(`Se generó un enlace nuevo para ${outcome.maskedEmail}, pero ${RETAINED_IN_STAGING}`);
            return null;
        }
        return `Enlace reenviado a ${outcome.maskedEmail}. Vence en 48 horas.`;
    });

    const handleCancelEmailChange = (member: OrganizationMember) => runIdentityAction(member, async () => {
        await cancelTeamMemberEmailChange(member.user_id);
        return 'Cambio de correo cancelado: sigue con su correo de siempre.';
    });

    const handleSendPasswordReset = (member: OrganizationMember) => runIdentityAction(member, async () => {
        const outcome = await sendTeamMemberPasswordReset(member.user_id);
        if (outcome.resetRetainedInStaging) {
            setError(`No le llegará el correo a ${outcome.maskedEmail}: en el entorno de pruebas solo sale a las direcciones permitidas.`);
            return null;
        }
        return `Le enviamos a ${outcome.maskedEmail} el correo para cambiar su contraseña.`;
    });

    const handleRemove = async (userId: string, transferTo: string | null) => {
        setError('');
        setSuccess('');
        try {
            const moved = await removeTeamMember(userId, transferTo);
            setRemoveDialogMember(null);
            setSuccess(moved > 0
                ? `Miembro eliminado. Se movieron ${moved} ${moved === 1 ? 'lead' : 'leads'}.`
                : 'Miembro eliminado.');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo eliminar al miembro.');
        }
    };

    // Devolver acceso y asignar grupo pasan por el mismo diálogo: el error lo muestra el diálogo, que queda abierto.
    const handleGroupDialogConfirm = async (targetUserId: string, groupId: string) => {
        if (!groupDialog) return;
        setError('');
        setSuccess('');
        if (groupDialog.mode === 'reactivate') {
            await reactivateTeamMember(targetUserId, groupId);
            setSuccess('Miembro reactivado. Vuelve sin productos: asígnaselos para que reciba leads.');
        } else {
            await setTeamMemberGroup(targetUserId, groupId);
            setSuccess('Grupo actualizado.');
        }
        setGroupDialog(null);
        await load();
    };

    const handleReplace = async (targetUserId: string, email: string, displayName: string) => {
        setError('');
        setSuccess('');
        const outcome = await replaceTeamMember(targetUserId, email, displayName);
        const moved = outcome.transferredLeads;
        setReplaceDialogMember(null);
        if (outcome.emailRetainedInStaging) {
            const movedNote = moved > 0 ? ` y recibió ${moved} ${moved === 1 ? 'lead' : 'leads'}` : '';
            setError(`${email} ya ocupa el grupo${movedNote}, pero ${RETAINED_IN_STAGING}`);
        } else {
            setSuccess(moved > 0
                ? `Invitación enviada a ${email}. ${moved} ${moved === 1 ? 'lead pasó' : 'leads pasaron'} a su bandeja.`
                : `Invitación enviada a ${email}. Ya ocupa el grupo.`);
        }
        await load();
    };

    const handleCreateGroup = async (name: string) => {
        await createTeamGroup(name);
        await load();
    };

    const handleRenameGroup = async (groupId: string, name: string) => {
        await renameTeamGroup(groupId, name);
        await load();
    };

    const handleDeleteGroup = async (groupId: string) => {
        await deleteTeamGroup(groupId);
        await load();
    };

    const handleRoleChange = async (userId: string, nextRole: string) => {
        setError('');
        setSuccess('');
        setChangingRoleFor(userId);
        try {
            await updateTeamMemberRole(userId, nextRole);
            setSuccess('Rol actualizado.');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
        } finally {
            setChangingRoleFor(null);
        }
    };

    const handleSaveProducts = async (userId: string, products: string[]) => {
        setError('');
        setSuccess('');
        try {
            await setTeamMemberProducts(userId, products);
            setProductsDialogMember(null);
            setSuccess('Productos actualizados.');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudieron guardar los productos.');
        }
    };

    // Pasar a alguien a Ausente reparte antes sus «Leads por atender» (decisión del dueño, 2026-12-01): la misma
    // ventana que al aprobar la solicitud de un asesor. Es la aprobación la que lo deja Ausente.
    const redistribution = useLeadRedistribution(({ moved, approved }) => {
        if (!approved) return;
        setSuccess(moved > 0
            ? `Quedó como No disponible y ${moved} ${moved === 1 ? 'lead pasó' : 'leads pasaron'} a otros asesores.`
            : 'Quedó como No disponible.');
        void load();
    });

    // El error se relanza: el diálogo lo muestra y queda abierto, sin perder lo que el dueño editó.
    const handleSaveLeadSettings = async (
        targetUserId: string,
        settings: Pick<MemberLeadSettings, 'weight' | 'available' | 'schedule'>,
    ) => {
        setError('');
        setSuccess('');
        const member = members.find((item) => item.user_id === targetUserId);
        const turningOff = Boolean(member?.leadSettings.available) && !settings.available;
        // Al apagar se guarda el resto (peso, turno) y la disponibilidad la cambia el reparto, en el mismo paso que
        // mueve sus leads. Si el dueño cancela el reparto, sigue disponible.
        await setTeamMemberLeadSettings(targetUserId, turningOff ? { ...settings, available: true } : settings);
        setLeadSettingsMember(null);
        if (turningOff) {
            void redistribution.openFor({ userId: targetUserId });
            await load();
            return;
        }
        setSuccess('Reparto actualizado.');
        await load();
    };

    if (!canManageTeam) {
        return (
            <div className="min-h-screen flex items-center justify-center p-4">
                <Card className="max-w-md">
                    <CardHeader>
                        <CardTitle>Sin acceso</CardTitle>
                        <CardDescription>Solo el administrador del negocio puede gestionar el equipo.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Link to="/" className="text-primary text-sm font-medium hover:underline">
                            Volver al dashboard
                        </Link>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const teamModules = TEAM_MODULES.map((module) => (
        module.id === 'invitar' ? { ...module, badge: pendingInvitations.length } : module
    ));

    return (
        <div className="mx-auto max-w-4xl space-y-6">
                <PageHeader
                    eyebrow="Personas y permisos"
                    title="Equipo"
                    description="Invita integrantes y asigna el acceso necesario para su trabajo."
                />

                {error && (
                    <div role="alert" className="p-3 rounded-md bg-red-500/10 border border-red-500/50 text-red-600 text-sm">
                        {error}
                    </div>
                )}
                {success && (
                    <div role="status" className="p-3 rounded-md bg-green-500/10 border border-green-500/50 text-green-700 text-sm">
                        {success}
                    </div>
                )}

                <SectionModules
                    ariaLabel="Equipo"
                    modules={teamModules}
                    value={activeModule}
                    onValueChange={setActiveModule}
                >
                    <SectionModuleContent value="miembros">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Miembros activos</CardTitle>
                                <CardDescription>
                                    Cuando un lead pide una persona, se asigna a un solo asesor y le llega el aviso. Quien tiene
                                    productos recibe solo esos; quien no tiene ninguno recibe los leads sin producto. En «Reparto»
                                    decides si está disponible, cuántos recibe frente a los demás y su turno.
                                </CardDescription>
                                {/* Hueco de cobertura: leads que entraron a la cola y que
                                    ningún asesor cubre. Es lo que el admin necesita ver
                                    para saber que le falta asignar productos a alguien. */}
                                {!loading && unassignedLeads > 0 ? (
                                    <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                                        Hay {unassignedLeads} {unassignedLeads === 1 ? 'lead' : 'leads'} en la cola que no cubre
                                        ningún asesor. {unassignedLeads === 1 ? 'Aparece' : 'Aparecen'} en «Sin asignar» dentro de
                                        Seguimiento.
                                    </p>
                                ) : null}
                            </CardHeader>
                            <CardContent>
                                {loading ? (
                                    <div className="flex justify-center py-8">
                                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                                    </div>
                                ) : (
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Persona y rol</TableHead>
                                                <TableHead>Reparto y productos</TableHead>
                                                <TableHead className="w-[210px]">Acciones</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {sectionMembersByRole(members.filter((member) => member.status === 'active')).map(({ section, members: sectionMembers }) => (
                                                <Fragment key={section.key}>
                                                    {/* Secciones por rol (pedido del dueño, 2026-12-23): administradores arriba, solo lectura abajo. */}
                                                    <TableRow className="bg-[#F5F5F8] hover:bg-[#F5F5F8]">
                                                        <TableCell colSpan={3} className="py-2.5">
                                                            <span className="text-sm font-semibold text-[#071D4F]">{section.title}</span>
                                                            <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[#5F6F8C]">{sectionMembers.length}</span>
                                                            <span className="ml-2 text-xs text-[#5F6F8C]">{section.description}</span>
                                                        </TableCell>
                                                    </TableRow>
                                            {sectionMembers.map((member) => {
                                                // El propietario no se toca: es la cuenta fundadora y
                                                // degradarla dejaría al negocio sin acceso a facturación.
                                                const isOwner = member.role === 'company_owner';
                                                const isSelf = member.user_id === userId;
                                                const editable = !isOwner && !isSelf && member.status === 'active';
                                                return (
                                                    <TableRow key={member.user_id} className="[&>td]:align-top">
                                                        <TableCell className="min-w-[200px]">
                                                            {/* Persona: grupo, nombre, correo, rol y estado en una sola celda, para que «Acciones» quepa sin desplazar. */}
                                                            {member.groupName ? (
                                                                <span className="text-sm font-medium">{member.groupName}</span>
                                                            ) : (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="h-7 border-amber-300 text-xs"
                                                                    onClick={() => setGroupDialog({ member, mode: 'assign' })}
                                                                >
                                                                    Asignar grupo
                                                                </Button>
                                                            )}
                                                            <div className="mt-1">
                                                            {/* El nombre ya viajaba en OrganizationMember y no se
                                                                pintaba. Es el que ven los demas en el selector de
                                                                asesor, asi que aqui es donde se nota si falta. */}
                                                            {member.displayName
                                                                ? <span className="font-medium">{member.displayName}</span>
                                                                : <span className="text-xs italic text-muted-foreground">Sin nombre</span>}
                                                            <div className="text-xs text-muted-foreground">{member.email}</div>
                                                            {member.accessConfirmed === false ? (
                                                                <p className="mt-1 text-xs text-amber-800">
                                                                    Invitación enviada: aún no entra a la app.
                                                                </p>
                                                            ) : null}
                                                            {member.pendingEmailChange ? (
                                                                <div className="mt-1 text-xs text-amber-800">
                                                                    <p>
                                                                        Cambio de correo pendiente: {member.pendingEmailChange.maskedEmail}
                                                                        {member.pendingEmailChange.expired
                                                                            ? '. El enlace venció.'
                                                                            : '. Cambia cuando lo confirme desde ese correo.'}
                                                                    </p>
                                                                    <div className="mt-1 flex gap-2">
                                                                        <button
                                                                            type="button"
                                                                            className="underline disabled:opacity-50"
                                                                            disabled={identityBusyFor === member.user_id}
                                                                            onClick={() => void handleResendEmailChange(member)}
                                                                        >
                                                                            Reenviar enlace
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="underline disabled:opacity-50"
                                                                            disabled={identityBusyFor === member.user_id}
                                                                            onClick={() => void handleCancelEmailChange(member)}
                                                                        >
                                                                            Cancelar
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : null}
                                                            </div>
                                                            {/* Rol dentro de «Persona»: la fila ya es alta por los botones apilados, y así
                                                                «Acciones» cabe sin desplazar también en una pantalla de 1366 px. */}
                                                            <div className="mt-2">
                                                            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-[#5F6F8C]">Rol</p>
                                                            {editable ? (
                                                                <Select
                                                                    value={member.role}
                                                                    disabled={changingRoleFor === member.user_id}
                                                                    onValueChange={(next) => handleRoleChange(member.user_id, next)}
                                                                >
                                                                    <SelectTrigger className="h-9 w-full max-w-[13rem]"><SelectValue /></SelectTrigger>
                                                                    <SelectContent>
                                                                        {INVITABLE_ROLES.map((r) => (
                                                                            <SelectItem key={r} value={r}>{roleLabel(r)}</SelectItem>
                                                                        ))}
                                                                    </SelectContent>
                                                                </Select>
                                                            ) : (
                                                                <span className="text-sm">
                                                                    {roleLabel(member.role)}
                                                                    {isSelf ? (
                                                                        <span className="ml-2 text-xs text-muted-foreground">(tú)</span>
                                                                    ) : null}
                                                                </span>
                                                            )}
                                                            </div>
                                                            <div className="mt-2">
                                                            {member.accessConfirmed === false ? (
                                                                <Badge variant="secondary">Aún no entra</Badge>
                                                            ) : (
                                                                <Badge variant={member.status === 'active' ? 'default' : 'secondary'}>
                                                                    {member.status === 'active' ? 'Activo' : 'Deshabilitado'}
                                                                </Badge>
                                                            )}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="min-w-[170px]">
                                                            {/* Reparto: disponibilidad (verde/rojo), peso y turno; debajo, los productos que atiende. */}
                                                            {isRoutingAdvisor(member) ? (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {(() => {
                                                                        const availability = availabilityBadge(member.leadSettings.available);
                                                                        return (
                                                                            <Tooltip>
                                                                                <TooltipTrigger asChild>
                                                                                    <span tabIndex={0} className="inline-flex rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#773AFB]">
                                                                                        <Badge
                                                                                            className={availability.tone === 'available'
                                                                                                ? 'gap-1.5 border-emerald-300 bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-50'
                                                                                                : 'gap-1.5 border-red-300 bg-red-50 font-medium text-red-700 hover:bg-red-50'}
                                                                                        >
                                                                                            <span className={`h-2 w-2 rounded-full ${availability.tone === 'available' ? 'bg-emerald-500' : 'bg-red-500'}`} />
                                                                                            {availability.label}
                                                                                        </Badge>
                                                                                    </span>
                                                                                </TooltipTrigger>
                                                                                <TooltipContent className="max-w-xs text-xs leading-5">{availability.help}</TooltipContent>
                                                                            </Tooltip>
                                                                        );
                                                                    })()}
                                                                    {member.leadSettings.weight !== 1 ? (
                                                                        <Badge variant="secondary" className="font-normal">
                                                                            {weightLabel(member.leadSettings.weight)}
                                                                        </Badge>
                                                                    ) : null}
                                                                    {member.leadSettings.schedule ? (
                                                                        <Badge variant="secondary" className="font-normal">Con turno</Badge>
                                                                    ) : null}
                                                                </div>
                                                            ) : (
                                                                <span className="text-xs text-muted-foreground">No recibe leads</span>
                                                            )}
                                                            <div className="mt-2">
                                                            {member.products.length === 0 ? (
                                                                <span className="text-xs text-muted-foreground">
                                                                    {isRoutingAdvisor(member)
                                                                        ? 'Generalista: recibe los leads sin producto'
                                                                        : 'Sin productos asignados'}
                                                                </span>
                                                            ) : (
                                                                <div className="flex flex-wrap gap-1">
                                                                    {member.products.slice(0, 3).map((product) => (
                                                                        <Badge key={product} variant="outline" className="font-normal">
                                                                            {product}
                                                                        </Badge>
                                                                    ))}
                                                                    {member.products.length > 3 ? (
                                                                        <Badge variant="secondary" className="font-normal">
                                                                            +{member.products.length - 3}
                                                                        </Badge>
                                                                    ) : null}
                                                                </div>
                                                            )}
                                                            {member.openLeads > 0 ? (
                                                                <p className="mt-1 text-xs text-muted-foreground">
                                                                    {member.openLeads} {member.openLeads === 1 ? 'lead abierto' : 'leads abiertos'}
                                                                </p>
                                                            ) : null}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                                                            {/* Un botón por fila, con su color y su ayuda al pasar el mouse (2026-12-23). */}
                                                            <div className="flex min-w-[190px] flex-col gap-1.5">
                                                                {member.accessConfirmed === false && !isSelf ? (
                                                                    <MemberActionButton
                                                                        action="resend_invitation"
                                                                        busy={resendingFor === member.user_id}
                                                                        onClick={() => handleResendInvitation(member)}
                                                                    />
                                                                ) : null}
                                                                <MemberActionButton action="edit_identity" onClick={() => setIdentityDialogMember(member)} />
                                                                {member.accessConfirmed !== false && !isSelf ? (
                                                                    <MemberActionButton
                                                                        action="password_reset"
                                                                        busy={identityBusyFor === member.user_id}
                                                                        onClick={() => void handleSendPasswordReset(member)}
                                                                    />
                                                                ) : null}
                                                                {member.status === 'active' ? (
                                                                    <MemberActionButton action="products" onClick={() => setProductsDialogMember(member)} />
                                                                ) : null}
                                                                {isRoutingAdvisor(member) ? (
                                                                    <MemberActionButton action="lead_settings" onClick={() => setLeadSettingsMember(member)} />
                                                                ) : null}
                                                                {/* Cuando alguien se va: otra persona entra a su grupo y recibe sus
                                                                    «Leads por atender». Requiere que tenga grupo. */}
                                                                {editable && member.groupId ? (
                                                                    <MemberActionButton action="replace_member" onClick={() => setReplaceDialogMember(member)} />
                                                                ) : null}
                                                                {editable ? (
                                                                    <MemberActionButton action="remove_member" onClick={() => setRemoveDialogMember(member)} />
                                                                ) : null}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}
                                                </Fragment>
                                            ))}
                                        </TableBody>
                                    </Table>
                                )}
                            </CardContent>
                        </Card>

                        {members.some((member) => member.status !== 'active') && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-lg">Sin acceso</CardTitle>
                                    <CardDescription>
                                        Ya no entran al negocio ni reciben leads. Puedes devolverles el acceso cuando
                                        quieras; volverán sin productos asignados.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Grupo</TableHead>
                                                <TableHead>Correo</TableHead>
                                                <TableHead>Rol</TableHead>
                                                <TableHead className="text-right">Acciones</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {members.filter((member) => member.status !== 'active').map((member) => (
                                                <TableRow key={member.user_id}>
                                                    <TableCell className="text-sm">{member.groupName ?? '—'}</TableCell>
                                                    <TableCell>
                                                        {member.displayName ? <span className="font-medium">{member.displayName}</span> : null}
                                                        <div className="text-xs text-muted-foreground">{member.email}</div>
                                                    </TableCell>
                                                    <TableCell className="text-sm">{roleLabel(member.role)}</TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => setGroupDialog({ member, mode: 'reactivate' })}
                                                        >
                                                            Devolver acceso
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        )}
                    </SectionModuleContent>

                    <SectionModuleContent value="invitar">
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-lg">Invitar a un integrante</CardTitle>
                                <CardDescription>
                                    Recibirá un correo para verificar su cuenta y crear su contraseña.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                {/* Cuadrícula: en una fila los cinco campos quedaban ilegibles a 1366 px («Nombr», «colega»). */}
                                <form onSubmit={handleInvite} className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_11rem_14rem_auto]">
                                    <div className="space-y-1">
                                        <Label htmlFor="inviteName" className="sr-only">Nombre</Label>
                                        <Input
                                            id="inviteName"
                                            placeholder="Nombre (ej. Lukas)"
                                            value={inviteName}
                                            onChange={(e) => setInviteName(e.target.value)}
                                            disabled={inviting}
                                            maxLength={120}
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="inviteEmail" className="sr-only">Correo</Label>
                                        <Input
                                            id="inviteEmail"
                                            type="email"
                                            placeholder="colega@negocio.com"
                                            value={inviteEmail}
                                            onChange={(e) => setInviteEmail(e.target.value)}
                                            disabled={inviting}
                                            required
                                        />
                                    </div>
                                    <Select value={inviteGroupId} onValueChange={setInviteGroupId} disabled={inviting || availableGroups.length === 0}>
                                        <SelectTrigger className="w-full" aria-label="Grupo">
                                            <SelectValue placeholder={availableGroups.length === 0 ? 'Sin grupos libres' : 'Grupo'} />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableGroups.map((group) => (
                                                <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Select value={inviteRole} onValueChange={setInviteRole} disabled={inviting}>
                                        <SelectTrigger className="w-full" aria-label="Rol">
                                            {/* Solo el nombre: la descripción de la opción cortaba el valor en «Operador…». */}
                                            <SelectValue>{roleLabel(inviteRole)}</SelectValue>
                                        </SelectTrigger>
                                        <SelectContent className="max-w-[22rem]">
                                            {INVITABLE_ROLES.map((r) => (
                                                <SelectItem key={r} value={r}>
                                                    <span className="font-medium">{roleLabel(r)}</span>
                                                    <span className="block text-xs text-muted-foreground">{roleDescription(r)}</span>
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    <Button type="submit" disabled={inviting} className="sm:col-span-2 sm:justify-self-end 2xl:col-span-1">
                                        {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4 mr-2" />}
                                        Invitar
                                    </Button>
                                </form>
                                <p className="mt-3 text-xs text-muted-foreground">
                                    <strong>{roleLabel(inviteRole)}:</strong> {roleDescription(inviteRole)}
                                </p>
                                {!loading && availableGroups.length === 0 ? (
                                    <p className="mt-2 text-xs text-amber-800">
                                        Para invitar a alguien primero crea su grupo en{' '}
                                        <button
                                            type="button"
                                            className="font-semibold underline underline-offset-2"
                                            onClick={() => setActiveModule('grupos')}
                                        >
                                            «Grupos»
                                        </button>
                                        : cada persona entra a un grupo libre.
                                    </p>
                                ) : null}
                            </CardContent>
                        </Card>

                        {pendingInvitations.length > 0 && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="text-lg">Invitaciones pendientes</CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Grupo</TableHead>
                                                <TableHead>Correo</TableHead>
                                                <TableHead>Rol</TableHead>
                                                <TableHead className="text-right">Acciones</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {pendingInvitations.map((invitation) => (
                                                <TableRow key={invitation.id}>
                                                    <TableCell className="text-sm">{invitation.groupName ?? '—'}</TableCell>
                                                    <TableCell>{invitation.email}</TableCell>
                                                    <TableCell>{roleLabel(invitation.role)}</TableCell>
                                                    <TableCell className="text-right">
                                                        <Button variant="ghost" size="sm" onClick={() => handleRevoke(invitation.id)}>
                                                            Revocar
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </CardContent>
                            </Card>
                        )}
                    </SectionModuleContent>

                    <SectionModuleContent value="grupos">
                        <TeamGroupsCard
                            groups={groups}
                            loading={loading}
                            onCreate={handleCreateGroup}
                            onRename={handleRenameGroup}
                            onDelete={handleDeleteGroup}
                        />
                    </SectionModuleContent>
                </SectionModules>

                <MemberProductsDialog
                    member={productsDialogMember}
                    availableProducts={assignableProducts}
                    onClose={() => setProductsDialogMember(null)}
                    onSave={handleSaveProducts}
                />

                <MemberLeadSettingsDialog
                    member={leadSettingsMember}
                    members={members}
                    timezone={timezone}
                    onClose={() => setLeadSettingsMember(null)}
                    onSave={handleSaveLeadSettings}
                />

                <RedistributeLeadsDialog {...redistribution.dialogProps} approveLabel="Dejar como No disponible y repartir" />

                <ReplaceMemberDialog
                    member={replaceDialogMember}
                    onClose={() => setReplaceDialogMember(null)}
                    onConfirm={handleReplace}
                />

                <EditMemberIdentityDialog
                    member={identityDialogMember}
                    emailLockedReason={identityDialogMember ? emailLockedReason(identityDialogMember, userId) : null}
                    onClose={() => setIdentityDialogMember(null)}
                    onConfirm={handleSaveIdentity}
                />

                <MemberGroupDialog
                    member={groupDialog?.member ?? null}
                    mode={groupDialog?.mode ?? 'assign'}
                    groups={groups}
                    onClose={() => setGroupDialog(null)}
                    onConfirm={handleGroupDialogConfirm}
                />

                <RemoveMemberDialog
                    member={removeDialogMember}
                    candidates={members.filter((candidate) =>
                        candidate.status === 'active' && candidate.user_id !== removeDialogMember?.user_id)}
                    onClose={() => setRemoveDialogMember(null)}
                    onConfirm={handleRemove}
                />
        </div>
    );
};

export default Team;
