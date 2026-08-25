import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock } from 'lucide-react';
import { PublicAccessHeader, PublicAccessPage, publicCardClass, publicInputClass, publicPrimaryButtonClass } from '@/shared/ui/public-access/PublicAccessShell';
import { PASSWORD_HINT, PASSWORD_MIN_LENGTH, validatePassword } from '@/domain/auth/passwordPolicy';

const ResetPassword = () => {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [sessionReady, setSessionReady] = useState(false);
    const { updatePassword } = useAuth();
    const navigate = useNavigate();

    // Esta misma pantalla sirve para dos cosas distintas: restablecer una
    // contrasena olvidada y ESTRENAR la de un invitado.
    //
    // NO se puede detectar leyendo `type=invite` del hash: el cliente de
    // Supabase se crea al importar su modulo, o sea ANTES de que React monte, y
    // `detectSessionInUrl` ya ha consumido y limpiado el hash para cuando este
    // componente renderiza. Se detecta por los metadatos que nosotros mismos
    // ponemos al invitar (`invited_organization_id`), que viajan en la sesion.
    const [isInvite, setIsInvite] = useState(false);

    useEffect(() => {
        // Supabase exchanges the recovery link for a session automatically
        // (detectSessionInUrl). We just need to wait for it before allowing submit.
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSessionReady(Boolean(session));
            if (session?.user?.user_metadata?.invited_organization_id) setIsInvite(true);
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setSessionReady(true);
            if (session?.user?.user_metadata?.invited_organization_id) setIsInvite(true);
        });
        return () => subscription.unsubscribe();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        const invalid = validatePassword(password, confirmPassword);
        if (invalid) {
            setError(invalid);
            return;
        }

        setLoading(true);
        try {
            const { error: updateError } = await updatePassword(password);
            if (updateError) throw updateError;
            navigate('/', { replace: true });
        } catch (err: unknown) {
            console.error('Update password error:', err);
            // Se muestra el motivo REAL. La version anterior decia siempre "el
            // enlace pudo haber expirado", y eso mando a buscar un problema de
            // enlaces cuando lo que fallaba era la longitud de la contrasena.
            const motivo = err instanceof Error ? err.message : '';
            setError(motivo
                ? `No se pudo guardar la contraseña: ${motivo}`
                : isInvite
                    ? 'No se pudo crear la contraseña. Pide al administrador que te invite de nuevo.'
                    : 'No se pudo actualizar la contraseña. El enlace pudo haber expirado.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <PublicAccessPage header={<PublicAccessHeader eyebrow="Acceso seguro" />}>
                <div className={`w-full max-w-md border p-8 sm:p-10 ${publicCardClass}`}>
                    <h1 className="font-display text-2xl font-bold text-foreground">
                        {isInvite ? 'Crea tu contraseña' : 'Nueva contraseña'}
                    </h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        {isInvite
                            ? 'Ya casi estás. Define la contraseña con la que entrarás a SimpliaLeads.'
                            : 'Elige una nueva contraseña para tu cuenta.'}
                    </p>

                    {error && (
                        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="password" className="text-foreground">{isInvite ? 'Contraseña' : 'Nueva contraseña'}</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder={PASSWORD_HINT}
                                    disabled={loading || !sessionReady}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                    required
                                    minLength={PASSWORD_MIN_LENGTH}
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword" className="text-foreground">Confirmar contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="Repite la contraseña"
                                    disabled={loading || !sessionReady}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                    required
                                    minLength={PASSWORD_MIN_LENGTH}
                                />
                            </div>
                        </div>
                        <Button className={`w-full text-base ${publicPrimaryButtonClass}`} type="submit" disabled={loading || !sessionReady}>
                            {!sessionReady
                                ? 'Validando enlace...'
                                : loading
                                    ? 'Guardando...'
                                    : isInvite ? 'Crear contraseña y entrar' : 'Guardar nueva contraseña'}
                        </Button>
                    </form>
                </div>
        </PublicAccessPage>
    );
};

export default ResetPassword;
