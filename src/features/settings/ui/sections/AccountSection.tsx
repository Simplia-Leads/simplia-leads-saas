import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, ReceiptText, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import {
    fetchOrganizationProfile,
    updateOrganizationName,
} from '@/infrastructure/supabase/OrganizationSettingsClient';

const ROLE_LABELS: Record<string, string> = {
    platform_admin: 'Administrador de plataforma',
    company_owner: 'Propietario',
    company_admin: 'Administrador',
    project_admin: 'Administrador de proyecto',
    marketing: 'Marketing',
    operator: 'Operador',
    viewer: 'Solo lectura',
};

export const AccountSection = () => {
    const { user, role, organizationId, signIn, updatePassword, isAdminViewingAs } = useAuth();
    const canManage = canManageOrganization(role) || isAdminViewingAs;

    const [businessName, setBusinessName] = useState('');
    const [savedBusinessName, setSavedBusinessName] = useState('');
    const [loadingProfile, setLoadingProfile] = useState(false);
    const [savingName, setSavingName] = useState(false);
    const [nameMessage, setNameMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [savingPassword, setSavingPassword] = useState(false);
    const [passwordMessage, setPasswordMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const loadProfile = useCallback(async () => {
        if (!organizationId) return;
        setLoadingProfile(true);
        try {
            const profile = await fetchOrganizationProfile(organizationId);
            setBusinessName(profile.name);
            setSavedBusinessName(profile.name);
        } catch {
            // Nombre no disponible (p.ej. platform_admin sin organización): solo se oculta el formulario.
            setSavedBusinessName('');
        } finally {
            setLoadingProfile(false);
        }
    }, [organizationId]);

    useEffect(() => {
        void loadProfile();
    }, [loadProfile]);

    const handleSaveName = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!organizationId) return;
        setNameMessage(null);
        setSavingName(true);
        try {
            await updateOrganizationName(organizationId, businessName);
            setSavedBusinessName(businessName.trim());
            setNameMessage({ type: 'success', text: 'Nombre del negocio actualizado.' });
        } catch (err) {
            setNameMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo actualizar el nombre.',
            });
        } finally {
            setSavingName(false);
        }
    };

    const handleChangePassword = async (event: React.FormEvent) => {
        event.preventDefault();
        setPasswordMessage(null);
        if (newPassword.length < 8) {
            setPasswordMessage({ type: 'error', text: 'La nueva contraseña debe tener al menos 8 caracteres.' });
            return;
        }
        if (newPassword !== confirmPassword) {
            setPasswordMessage({ type: 'error', text: 'La confirmación no coincide con la nueva contraseña.' });
            return;
        }
        if (!user?.email) {
            setPasswordMessage({ type: 'error', text: 'No se pudo identificar tu correo de acceso.' });
            return;
        }
        setSavingPassword(true);
        try {
            // Re-autenticación: verifica la contraseña actual antes de permitir el cambio.
            const { error: signInError } = await signIn(user.email, currentPassword);
            if (signInError) {
                setPasswordMessage({ type: 'error', text: 'La contraseña actual no es correcta.' });
                return;
            }
            const { error } = await updatePassword(newPassword);
            if (error) {
                setPasswordMessage({ type: 'error', text: error.message });
                return;
            }
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            setPasswordMessage({ type: 'success', text: 'Contraseña actualizada correctamente.' });
        } finally {
            setSavingPassword(false);
        }
    };

    const feedback = (message: { type: 'success' | 'error'; text: string } | null) =>
        message ? (
            <p className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
                {message.text}
            </p>
        ) : null;

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader>
                    <CardTitle>Perfil</CardTitle>
                    <CardDescription>Tu identidad dentro de SimpliaLeads.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                            <Label>Correo</Label>
                            <Input value={user?.email ?? ''} disabled />
                        </div>
                        <div className="space-y-1">
                            <Label>Rol</Label>
                            <Input value={role ? ROLE_LABELS[role] ?? role : ''} disabled />
                        </div>
                    </div>
                </CardContent>
            </Card>

            {canManage && organizationId && (
                <Card>
                    <CardHeader>
                        <CardTitle>Negocio</CardTitle>
                        <CardDescription>Nombre con el que tu negocio aparece en la plataforma y sus notificaciones.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={(e) => void handleSaveName(e)} className="space-y-3">
                            <div className="space-y-1">
                                <Label htmlFor="business-name">Nombre del negocio</Label>
                                <Input
                                    id="business-name"
                                    value={businessName}
                                    onChange={(e) => setBusinessName(e.target.value)}
                                    disabled={loadingProfile || savingName}
                                    maxLength={120}
                                />
                            </div>
                            {feedback(nameMessage)}
                            <Button
                                type="submit"
                                disabled={savingName || loadingProfile || businessName.trim() === savedBusinessName}
                            >
                                {savingName && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Guardar nombre
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            )}

            <Card>
                <CardHeader>
                    <CardTitle>Contraseña</CardTitle>
                    <CardDescription>Cambia tu contraseña de acceso. Necesitas tu contraseña actual.</CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
                        <div className="space-y-1">
                            <Label htmlFor="current-password">Contraseña actual</Label>
                            <Input
                                id="current-password"
                                type="password"
                                autoComplete="current-password"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required
                            />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label htmlFor="new-password">Nueva contraseña</Label>
                                <Input
                                    id="new-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
                                <Input
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                />
                            </div>
                        </div>
                        {feedback(passwordMessage)}
                        <Button type="submit" disabled={savingPassword}>
                            {savingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Actualizar contraseña
                        </Button>
                    </form>
                </CardContent>
            </Card>

            {canManage && (
                <Card>
                    <CardHeader>
                        <CardTitle>Accesos rápidos</CardTitle>
                        <CardDescription>Gestión del negocio en otros módulos.</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-3">
                        <Button asChild variant="outline">
                            <Link to="/facturacion">
                                <ReceiptText className="mr-2 h-4 w-4" />
                                Facturación
                            </Link>
                        </Button>
                        <Button asChild variant="outline">
                            <Link to="/team">
                                <Users className="mr-2 h-4 w-4" />
                                Equipo
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
            )}
        </div>
    );
};
