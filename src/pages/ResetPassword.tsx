import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock } from 'lucide-react';

const ResetPassword = () => {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [sessionReady, setSessionReady] = useState(false);
    const { updatePassword } = useAuth();
    const navigate = useNavigate();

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
            setError('No se pudo actualizar la contraseña. El enlace pudo haber expirado.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-background">
            <header className="bg-[#152252]">
                <div className="mx-auto flex max-w-6xl items-center px-5 py-4">
                    <p className="font-display text-lg font-bold text-white">
                        Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                    </p>
                </div>
            </header>

            <div className="flex items-center justify-center px-5 py-20">
                <div className="w-full max-w-md rounded-2xl border border-border bg-white p-8 shadow-sm sm:p-10">
                    <h1 className="font-display text-2xl font-bold text-slate-900">Nueva contraseña</h1>
                    <p className="mt-2 text-sm text-slate-600">
                        Elige una nueva contraseña para tu cuenta.
                    </p>

                    {error && (
                        <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="password" className="text-slate-700">Nueva contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder="Mínimo 8 caracteres"
                                    disabled={loading || !sessionReady}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="h-11 pl-10"
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword" className="text-slate-700">Confirmar contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="Repite la contraseña"
                                    disabled={loading || !sessionReady}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="h-11 pl-10"
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                        <Button className="h-11 w-full text-base" type="submit" disabled={loading || !sessionReady}>
                            {!sessionReady ? 'Validando enlace...' : loading ? 'Guardando...' : 'Guardar nueva contraseña'}
                        </Button>
                    </form>
                </div>
            </div>
        </div>
    );
};

export default ResetPassword;
