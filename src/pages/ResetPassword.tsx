import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock } from 'lucide-react';
import { PublicAccessHeader, PublicAccessPage, publicCardClass, publicInputClass, publicPrimaryButtonClass } from '@/shared/ui/public-access/PublicAccessShell';

const ResetPassword = () => {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [sessionReady, setSessionReady] = useState(false);
    const { updatePassword } = useAuth();
    const navigate = useNavigate();

    // Esta misma pantalla sirve para dos cosas distintas: restablecer una
    // contrasena olvidada y ESTRENAR la de un invitado. GoTrue marca cual es en
    // el hash del enlace (`type=invite`). Se lee en el primer render, antes de
    // que `detectSessionInUrl` limpie el hash, y se guarda.
    const [isInvite] = useState(() => {
        if (typeof window === 'undefined') return false;
        return new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type') === 'invite';
    });

    useEffect(() => {
        // Supabase exchanges the recovery link for a session automatically
        // (detectSessionInUrl). We just need to wait for it before allowing submit.
        supabase.auth.getSession().then(({ data: { session } }) => {
            setSessionReady(Boolean(session));
        });
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
            if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setSessionReady(true);
        });
        return () => subscription.unsubscribe();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (password !== confirmPassword) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        if (password.length < 8) {
            setError('La contraseña debe tener al menos 8 caracteres.');
            return;
        }

        setLoading(true);
        try {
            const { error: updateError } = await updatePassword(password);
            if (updateError) throw updateError;
            navigate('/', { replace: true });
        } catch (err: unknown) {
            console.error('Update password error:', err);
            setError(isInvite
                ? 'No se pudo crear la contraseña. El enlace de invitación pudo haber expirado; pide al administrador que te invite de nuevo.'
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
                                    placeholder="Mínimo 8 caracteres"
                                    disabled={loading || !sessionReady}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                    required
                                    minLength={8}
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
                                    minLength={8}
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
