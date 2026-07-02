import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Mail, MailCheck } from 'lucide-react';

const ForgotPassword = () => {
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const { resetPassword } = useAuth();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');
        try {
            const { error: resetError } = await resetPassword(email);
            if (resetError) throw resetError;
            setSubmitted(true);
        } catch (err: unknown) {
            console.error('Reset password error:', err);
            setError('No se pudo enviar el correo de recuperación. Intenta nuevamente.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-slate-800 p-4">
            <Card className="w-full max-w-md border-slate-700 bg-slate-900/50 backdrop-blur-xl text-slate-100 shadow-2xl">
                {submitted ? (
                    <>
                        <CardHeader className="space-y-1 text-center">
                            <div className="flex justify-center mb-6">
                                <div className="p-4 rounded-full bg-primary/10 ring-1 ring-primary/50">
                                    <MailCheck className="w-10 h-10 text-primary" />
                                </div>
                            </div>
                            <CardTitle className="text-2xl font-bold text-primary">Revisa tu correo</CardTitle>
                            <CardDescription className="text-slate-400">
                                Si <span className="text-slate-200">{email}</span> tiene una cuenta, te enviamos un enlace para restablecer tu contraseña.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="text-center">
                            <Link to="/login" className="text-primary text-sm font-medium hover:underline">
                                Volver a iniciar sesión
                            </Link>
                        </CardContent>
                    </>
                ) : (
                    <>
                        <CardHeader className="space-y-1 text-center">
                            <CardTitle className="text-2xl font-bold text-primary">Recuperar contraseña</CardTitle>
                            <CardDescription className="text-slate-400">
                                Te enviaremos un enlace para restablecerla
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {error && (
                                <div className="mb-4 p-3 rounded-md bg-red-500/10 border border-red-500/50 text-red-500 text-sm font-medium text-center">
                                    {error}
                                </div>
                            )}
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="email">Correo electrónico</Label>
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
                                <Button className="w-full mt-6" type="submit" disabled={loading}>
                                    {loading ? 'Enviando...' : 'Enviar enlace de recuperación'}
                                </Button>
                            </form>
                            <p className="mt-6 text-center text-sm text-slate-400">
                                <Link to="/login" className="text-primary font-medium hover:underline">
                                    Volver a iniciar sesión
                                </Link>
                            </p>
                        </CardContent>
                    </>
                )}
            </Card>
        </div>
    );
};

export default ForgotPassword;
