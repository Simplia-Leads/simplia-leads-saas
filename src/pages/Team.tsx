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
    inviteTeamMember,
    listTeam,
    removeTeamMember,
    revokeInvitation,
    type OrganizationMember,
    type PendingInvitation,
} from '@/infrastructure/supabase/TeamClient';
import { PageHeader } from '@/shared/ui/brand';

const Team = () => {
    const { role } = useAuth();
    const [members, setMembers] = useState<OrganizationMember[]>([]);
    const [pendingInvitations, setPendingInvitations] = useState<PendingInvitation[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState('operator');
    const [inviting, setInviting] = useState(false);

    const canManageTeam = isAdmin(role);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await listTeam();
            setMembers(data.members);
            setPendingInvitations(data.pendingInvitations);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar el equipo.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (canManageTeam) void load();
    }, [canManageTeam, load]);

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setInviting(true);
        try {
            await inviteTeamMember(inviteEmail.trim().toLowerCase(), inviteRole);
            setSuccess(`Invitación enviada a ${inviteEmail}.`);
            setInviteEmail('');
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

    const handleRemove = async (userId: string) => {
        setError('');
        try {
            await removeTeamMember(userId);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo eliminar al miembro.');
        }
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
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-lg">Miembros activos</CardTitle>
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
                                        <TableHead>Correo</TableHead>
                                        <TableHead>Rol</TableHead>
                                        <TableHead>Estado</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {members.map((member) => (
                                        <TableRow key={member.user_id}>
                                            <TableCell>{member.email}</TableCell>
                                            <TableCell>{roleLabel(member.role)}</TableCell>
                                            <TableCell>
                                                <Badge variant={member.status === 'active' ? 'default' : 'secondary'}>
                                                    {member.status === 'active' ? 'Activo' : 'Deshabilitado'}
                                                </Badge>
                                            </TableCell>
                                            <TableCell className="text-right">
                                                {member.role !== 'company_owner' && member.status === 'active' && (
                                                    <Button variant="ghost" size="sm" onClick={() => handleRemove(member.user_id)}>
                                                        Eliminar
                                                    </Button>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        )}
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
                                        <TableHead>Correo</TableHead>
                                        <TableHead>Rol</TableHead>
                                        <TableHead className="text-right">Acciones</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {pendingInvitations.map((invitation) => (
                                        <TableRow key={invitation.id}>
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
        </div>
    );
};

export default Team;
