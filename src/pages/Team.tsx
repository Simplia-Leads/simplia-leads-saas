import { useCallback, useEffect, useState } from 'react';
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
    resendTeamInvitation,
    revokeInvitation,
    setTeamMemberGroup,
    setTeamMemberLeadSettings,
    setTeamMemberProducts,
    updateTeamMemberRole,
    type AssignableProductOption,
    type MemberLeadSettings,
    type OrganizationMember,
    type PendingInvitation,
    type TeamGroup,
} from '@/infrastructure/supabase/TeamClient';
import { isRoutingAdvisor, weightLabel } from '@/domain/assignment/leadRouting';
import { freeGroups } from '@/domain/team/memberGroups';
import { PageHeader } from '@/shared/ui/brand';
import { MemberProductsDialog } from '@/features/team/components/MemberProductsDialog';
import { MemberLeadSettingsDialog } from '@/features/team/components/MemberLeadSettingsDialog';
import { RemoveMemberDialog } from '@/features/team/components/RemoveMemberDialog';
import { TeamGroupsCard } from '@/features/team/components/TeamGroupsCard';
import { ReplaceMemberDialog } from '@/features/team/components/ReplaceMemberDialog';
import { MemberGroupDialog, type MemberGroupDialogMode } from '@/features/team/components/MemberGroupDialog';
import { RedistributeLeadsDialog } from '@/shared/ui/lead-redistribution/RedistributeLeadsDialog';
import { useLeadRedistribution } from '@/hooks/useLeadAvailabilityRequests';

// Solo en el entorno de pruebas: el correo sale solo a las direcciones permitidas (EMAIL_ALLOWED_RECIPIENTS), para
// que nada de pruebas le llegue a un cliente real. Auth da la invitación por enviada igual, así que se avisa aquí.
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

    const canManageTeam = isAdmin(role);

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
            ? `Quedó como Ausente y ${moved} ${moved === 1 ? 'lead pasó' : 'leads pasaron'} a otros asesores.`
            : 'Quedó como Ausente.');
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

    return (
        <div className="mx-auto max-w-4xl space-y-6">
                <PageHeader
                    eyebrow="Personas y permisos"
                    title="Equipo"
                    description="Invita integrantes y asigna el acceso necesario para su trabajo."
                />

                <TeamGroupsCard
                    groups={groups}
                    loading={loading}
                    onCreate={handleCreateGroup}
                    onRename={handleRenameGroup}
                    onDelete={handleDeleteGroup}
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Invitar a un integrante</CardTitle>
                        <CardDescription>
                            Recibirá un correo para verificar su cuenta y crear su contraseña.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {error && (
                            <div className="mb-4 p-3 rounded-md bg-red-500/10 border border-red-500/50 text-red-600 text-sm">
                                {error}
                            </div>
                        )}
                        {success && (
                            <div className="mb-4 p-3 rounded-md bg-green-500/10 border border-green-500/50 text-green-700 text-sm">
                                {success}
                            </div>
                        )}
                        <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-3">
                            <div className="flex-1 space-y-1">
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
                            <div className="flex-1 space-y-1">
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
                                <SelectTrigger className="w-full sm:w-44" aria-label="Grupo">
                                    <SelectValue placeholder={availableGroups.length === 0 ? 'Sin grupos libres' : 'Grupo'} />
                                </SelectTrigger>
                                <SelectContent>
                                    {availableGroups.map((group) => (
                                        <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Select value={inviteRole} onValueChange={setInviteRole} disabled={inviting}>
                                <SelectTrigger className="w-full sm:w-56">
                                    <SelectValue />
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
                            <Button type="submit" disabled={inviting}>
                                {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4 mr-2" />}
                                Invitar
                            </Button>
                        </form>
                        <p className="mt-3 text-xs text-muted-foreground">
                            <strong>{roleLabel(inviteRole)}:</strong> {roleDescription(inviteRole)}
                        </p>
                        {!loading && availableGroups.length === 0 ? (
                            <p className="mt-2 text-xs text-amber-800">
                                Para invitar a alguien primero crea su grupo en «Grupos»: cada persona entra a un grupo
                                libre.
                            </p>
                        ) : null}
                    </CardContent>
                </Card>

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
                                        <TableHead>Grupo</TableHead>
                                        <TableHead>Correo</TableHead>
                                        <TableHead>Rol</TableHead>
                                        <TableHead>Productos que atiende</TableHead>
                                        <TableHead>Reparto</TableHead>
                                        <TableHead>Estado</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {members.filter((member) => member.status === 'active').map((member) => {
                                        // El propietario no se toca: es la cuenta fundadora y
                                        // degradarla dejaría al negocio sin acceso a facturación.
                                        const isOwner = member.role === 'company_owner';
                                        const isSelf = member.user_id === userId;
                                        const editable = !isOwner && !isSelf && member.status === 'active';
                                        return (
                                            <TableRow key={member.user_id}>
                                                <TableCell>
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
                                                </TableCell>
                                                <TableCell>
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
                                                </TableCell>
                                                <TableCell>
                                                    {editable ? (
                                                        <Select
                                                            value={member.role}
                                                            disabled={changingRoleFor === member.user_id}
                                                            onValueChange={(next) => handleRoleChange(member.user_id, next)}
                                                        >
                                                            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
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
                                                </TableCell>
                                                <TableCell>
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
                                                </TableCell>
                                                <TableCell>
                                                    {isRoutingAdvisor(member) ? (
                                                        <div className="flex flex-wrap gap-1">
                                                            {member.leadSettings.available ? (
                                                                <Badge variant="outline" className="font-normal">Disponible</Badge>
                                                            ) : (
                                                                <Badge className="border-amber-300 bg-amber-50 font-normal text-amber-900 hover:bg-amber-50">
                                                                    Ausente
                                                                </Badge>
                                                            )}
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
                                                </TableCell>
                                                <TableCell>
                                                    {member.accessConfirmed === false ? (
                                                        <Badge variant="secondary">Aún no entra</Badge>
                                                    ) : (
                                                        <Badge variant={member.status === 'active' ? 'default' : 'secondary'}>
                                                            {member.status === 'active' ? 'Activo' : 'Deshabilitado'}
                                                        </Badge>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    {member.accessConfirmed === false && !isSelf ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            disabled={resendingFor === member.user_id}
                                                            onClick={() => handleResendInvitation(member)}
                                                        >
                                                            {resendingFor === member.user_id
                                                                ? <Loader2 className="h-4 w-4 animate-spin" />
                                                                : 'Reenviar invitación'}
                                                        </Button>
                                                    ) : null}
                                                    {member.status === 'active' ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => setProductsDialogMember(member)}
                                                        >
                                                            Productos
                                                        </Button>
                                                    ) : null}
                                                    {isRoutingAdvisor(member) ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => setLeadSettingsMember(member)}
                                                        >
                                                            Reparto
                                                        </Button>
                                                    ) : null}
                                                    {/* Cuando alguien se va: otra persona entra a su grupo y recibe sus
                                                        «Leads por atender». Requiere que tenga grupo. */}
                                                    {editable && member.groupId ? (
                                                        <Button variant="ghost" size="sm" onClick={() => setReplaceDialogMember(member)}>
                                                            Actualizar contacto
                                                        </Button>
                                                    ) : null}
                                                    {editable ? (
                                                        <Button variant="ghost" size="sm" onClick={() => setRemoveDialogMember(member)}>
                                                            Eliminar
                                                        </Button>
                                                    ) : null}
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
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

                <RedistributeLeadsDialog {...redistribution.dialogProps} approveLabel="Dejar como Ausente y repartir" />

                <ReplaceMemberDialog
                    member={replaceDialogMember}
                    onClose={() => setReplaceDialogMember(null)}
                    onConfirm={handleReplace}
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
