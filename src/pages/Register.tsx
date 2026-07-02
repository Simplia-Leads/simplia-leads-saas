import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Building2, Lock, Mail, MailCheck } from 'lucide-react';

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || '';
    if (msg.includes('already registered') || msg.includes('already been registered')) {
        return 'Ya existe una cuenta con ese correo.';
    }
    if (msg.toLowerCase().includes('password')) return 'La contraseña debe tener al menos 8 caracteres.';
    return msg || 'No se pudo completar el registro. Intenta nuevamente.';
};

const Register = () => {
    const [businessName, setBusinessName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const { signUp } = useAuth();

    const handleRegister = async (e: React.FormEvent) => {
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
            const { error: signUpError } = await signUp(email, password, businessName);
            if (signUpError) throw signUpError;
            setSubmitted(true);
        } catch (err: unknown) {
            console.error('Register error:', err);
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    if (submitted) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
                <Card className="w-full max-w-md border-slate-700 bg-slate-900/50 backdrop-blur-xl text-slate-100 shadow-2xl text-center">
                    <CardHeader className="space-y-1">
                        <div className="flex justify-center mb-6">
                            <div className="p-4 rounded-full bg-primary/10 ring-1 ring-primary/50">
                                <MailCheck className="w-10 h-10 text-primary" />
                            </div>
                        </div>
                        <CardTitle className="text-2xl font-bold text-primary">Revisa tu correo</CardTitle>
                        <CardDescription className="text-slate-400">
                            Enviamos un enlace de verificación a <span className="text-slate-200">{email}</span>.
                            Confírmalo para poder iniciar sesión.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Link to="/login" className="text-primary text-sm font-medium hover:underline">
                            Volver a iniciar sesión
                        </Link>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
            <Card className="w-full max-w-md border-slate-700 bg-slate-900/50 backdrop-blur-xl text-slate-100 shadow-2xl">
                <CardHeader className="space-y-1 text-center">
                    <CardTitle className="text-3xl font-bold tracking-tight text-primary">Registra tu negocio</CardTitle>
                    <CardDescription className="text-slate-400">
                        Crea la cuenta principal de tu negocio en SimpliaLeads
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {error && (
                        <div className="mb-4 p-3 rounded-md bg-red-500/10 border border-red-500/50 text-red-500 text-sm font-medium text-center">
                            {error}
                        </div>
                    )}
                    <form onSubmit={handleRegister} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="businessName">Nombre del negocio</Label>
                            <div className="relative">
                                <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                                <Input
                                    id="businessName"
                                    placeholder="Mi Negocio S.A."
                                    disabled={loading}
                                    value={businessName}
                                    onChange={(e) => setBusinessName(e.target.value)}
                                    className="pl-10 bg-slate-800/50 border-slate-700 focus:border-primary"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="email">Correo del negocio</Label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="tu@negocio.com"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    disabled={loading}
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="pl-10 bg-slate-800/50 border-slate-700 focus:border-primary"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password">Contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder="Mínimo 8 caracteres"
                                    disabled={loading}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="pl-10 bg-slate-800/50 border-slate-700 focus:border-primary"
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="Repite la contraseña"
                                    disabled={loading}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="pl-10 bg-slate-800/50 border-slate-700 focus:border-primary"
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                        <Button className="w-full mt-6" type="submit" disabled={loading}>
                            {loading ? (
                                <div className="flex items-center gap-2">
                                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                    Creando cuenta...
                                </div>
                            ) : (
                                'Registrar negocio'
                            )}
                        </Button>
                    </form>
                    <p className="mt-6 text-center text-sm text-slate-400">
                        ¿Ya tienes cuenta?{' '}
                        <Link to="/login" className="text-primary font-medium hover:underline">
                            Iniciar sesión
                        </Link>
                    </p>
                </CardContent>
            </Card>
        </div>
    );
};

export default Register;
