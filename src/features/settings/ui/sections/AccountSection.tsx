import { useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { roleLabel } from '@/domain/auth/roleLabels';
import {
    fetchOrganizationProfile,
    updateOrganizationName,
} from '@/infrastructure/supabase/OrganizationSettingsClient';
import { PASSWORD_MIN_LENGTH } from '@/domain/auth/passwordPolicy';
import { PasswordInput } from '@/shared/ui/forms/PasswordInput';
import { SectionModuleContent, SectionModules } from '@/shared/ui/navigation/SectionModules';
import { useModuleParam } from '@/shared/navigation/useModuleParam';
import { getMyDisplayName, setMyDisplayName } from '@/infrastructure/supabase/MyProfileClient';
import { accountModules, moduleIds } from '../../model/settingsModules';

export const AccountSection = () => {
    const { user, role, organizationId, signIn, updatePassword, updateEmail, isAdminViewingAs } = useAuth();
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    // Un módulo por tarjeta (2026-12-28): «Negocio» solo para quien puede cambiar el nombre del negocio.
    const showBusiness = canManage && Boolean(organizationId);
    const modules = accountModules({ canManageBusiness: showBusiness });
    const [activeModule, setActiveModule] = useModuleParam(moduleIds(modules));

    const [newEmail, setNewEmail] = useState('');
    const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState('');
    const [savingEmail, setSavingEmail] = useState(false);
    const [emailMessage, setEmailMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const [businessName, setBusinessName] = useState('');
    const [savedBusinessName, setSavedBusinessName] = useState('');
    const [loadingProfile, setLoadingProfile] = useState(false);
    const [savingName, setSavingName] = useState(false);
    const [nameMessage, setNameMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const queryClient = useQueryClient();
    const [displayName, setDisplayName] = useState('');
    const [savedDisplayName, setSavedDisplayName] = useState('');
    const [savingDisplayName, setSavingDisplayName] = useState(false);
    const [displayNameMessage, setDisplayNameMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    useEffect(() => {
        if (!user?.id || isAdminViewingAs) return;
        let cancelled = false;
        getMyDisplayName(user.id)
            .then((name) => {
                if (cancelled) return;
                setDisplayName(name);
                setSavedDisplayName(name.trim());
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [user?.id, isAdminViewingAs]);

    // El nombre propio (2026-12-23): lo nuevo usa el nombre nuevo y lo de antes conserva el viejo
    // (`set_my_display_name` deja la versión en la historia). Se refrescan los nombres del equipo y su historia.
    const handleSaveDisplayName = async (event: React.FormEvent) => {
        event.preventDefault();
        setDisplayNameMessage(null);
        setSavingDisplayName(true);
        try {
            const saved = await setMyDisplayName(displayName);
            setDisplayName(saved);
            setSavedDisplayName(saved.trim());
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['organization-member-names'] }),
                queryClient.invalidateQueries({ queryKey: ['organization-member-identity-history'] }),
                queryClient.invalidateQueries({ queryKey: ['settings', 'activity-log'] }),
            ]);
            setDisplayNameMessage({ type: 'success', text: 'Nombre guardado.' });
        } catch (error) {
            setDisplayNameMessage({ type: 'error', text: error instanceof Error ? error.message : 'No se pudo guardar el nombre.' });
        } finally {
            setSavingDisplayName(false);
        }
    };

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
        if (newPassword.length < PASSWORD_MIN_LENGTH) {
            setPasswordMessage({
                type: 'error',
                text: `La nueva contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`,
            });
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

    const handleChangeEmail = async (event: React.FormEvent) => {
        event.preventDefault();
        setEmailMessage(null);
        const trimmedEmail = newEmail.trim();
        if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setEmailMessage({ type: 'error', text: 'Ingresa un correo válido.' });
            return;
        }
        if (trimmedEmail.toLowerCase() === (user?.email ?? '').toLowerCase()) {
            setEmailMessage({ type: 'error', text: 'Ese ya es tu correo actual.' });
            return;
        }
        if (!user?.email) {
            setEmailMessage({ type: 'error', text: 'No se pudo identificar tu correo de acceso.' });
            return;
        }
        setSavingEmail(true);
        try {
            // Re-autenticación: verifica la contraseña actual antes de permitir el cambio.
            const { error: signInError } = await signIn(user.email, currentPasswordForEmail);
            if (signInError) {
                setEmailMessage({ type: 'error', text: 'La contraseña actual no es correcta.' });
                return;
            }
            const { error } = await updateEmail(trimmedEmail);
            if (error) {
                setEmailMessage({ type: 'error', text: error.message });
                return;
            }
            setCurrentPasswordForEmail('');
            setEmailMessage({
                type: 'success',
                text: `Te enviamos un correo de confirmación a ${trimmedEmail} y otro a ${user.email}. Tu correo de acceso no cambia hasta que confirmes desde los DOS enlaces.`,
            });
        } finally {
            setSavingEmail(false);
        }
    };

    const feedback = (message: { type: 'success' | 'error'; text: string } | null) =>
        message ? (
            <p className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
                {message.text}
            </p>
        ) : null;

    return (
        <SectionModules
            title="Cuenta"
            description="Tu perfil, el nombre de tu negocio y cómo entras a SimpliaLeads."
            modules={modules}
            value={activeModule}
            onValueChange={setActiveModule}
        >
            <SectionModuleContent value="perfil">
                <Card>
                    <CardHeader>
                        <CardTitle>Perfil</CardTitle>
                        <CardDescription>Tu identidad dentro de SimpliaLeads.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {/* Tu nombre (2026-12-23): es el que ve el equipo. Simplia en «Entrar como administrador» no lo
                            edita aquí: sería el suyo, no el del negocio. */}
                        {!isAdminViewingAs && user?.id ? (
                            <form onSubmit={(e) => void handleSaveDisplayName(e)} className="space-y-2">
                                <div className="space-y-1">
                                    <Label htmlFor="my-display-name">Nombre</Label>
                                    <Input
                                        id="my-display-name"
                                        value={displayName}
                                        onChange={(e) => setDisplayName(e.target.value)}
                                        disabled={savingDisplayName}
                                        maxLength={120}
                                    />
                                    <p className="text-xs text-muted-foreground">
                                        Tu equipo lo ve en Ajustes → Equipo y en Actividad; en el resto de la app te ve por tu grupo. Lo que ya hiciste conserva el nombre que tenías en ese momento.
                                    </p>
                                </div>
                                {feedback(displayNameMessage)}
                                <Button
                                    type="submit"
                                    disabled={savingDisplayName || !displayName.trim() || displayName.trim() === savedDisplayName}
                                >
                                    {savingDisplayName && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Guardar mi nombre
                                </Button>
                            </form>
                        ) : null}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1">
                                <Label>Correo</Label>
                                <Input value={user?.email ?? ''} disabled />
                            </div>
                            <div className="space-y-1">
                                <Label>Rol</Label>
                                <Input value={role ? roleLabel(role) : ''} disabled />
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </SectionModuleContent>

            {showBusiness && (
                <SectionModuleContent value="negocio">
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
                </SectionModuleContent>
            )}

            <SectionModuleContent value="contrasena">
                <Card>
                    <CardHeader>
                        <CardTitle>Contraseña</CardTitle>
                        <CardDescription>Cambia tu contraseña de acceso. Necesitas tu contraseña actual.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
                            <div className="space-y-1">
                                <Label htmlFor="current-password">Contraseña actual</Label>
                                <PasswordInput
                                    id="current-password"
                                    autoComplete="current-password"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label htmlFor="new-password">Nueva contraseña</Label>
                                    <PasswordInput
                                        id="new-password"
                                        autoComplete="new-password"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="confirm-password">Confirmar nueva contraseña</Label>
                                    <PasswordInput
                                        id="confirm-password"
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
            </SectionModuleContent>

            <SectionModuleContent value="correo">
                <Card>
                    <CardHeader>
                        <CardTitle>Correo de acceso</CardTitle>
                        <CardDescription>Cambia el correo con el que inicias sesión. Necesitas tu contraseña actual.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={(e) => void handleChangeEmail(e)} className="space-y-3">
                            <div className="space-y-1">
                                <Label htmlFor="new-email">Nuevo correo</Label>
                                <Input
                                    id="new-email"
                                    type="email"
                                    autoComplete="email"
                                    value={newEmail}
                                    onChange={(e) => setNewEmail(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="space-y-1">
                                <Label htmlFor="current-password-email">Contraseña actual</Label>
                                <PasswordInput
                                    id="current-password-email"
                                    autoComplete="current-password"
                                    value={currentPasswordForEmail}
                                    onChange={(e) => setCurrentPasswordForEmail(e.target.value)}
                                    required
                                />
                            </div>
                            {feedback(emailMessage)}
                            <Button type="submit" disabled={savingEmail}>
                                {savingEmail && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Actualizar correo
                            </Button>
                        </form>
                    </CardContent>
                </Card>
            </SectionModuleContent>
        </SectionModules>
    );
};
