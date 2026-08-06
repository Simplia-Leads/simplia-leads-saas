import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, MailCheck } from 'lucide-react';
import { PublicAccessHeader, PublicAccessPage, publicCardClass, publicInputClass, publicPrimaryButtonClass } from '@/shared/ui/public-access/PublicAccessShell';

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
        <PublicAccessPage header={<PublicAccessHeader><Link to="/login" className="font-semibold text-[#773AFB] hover:underline">Iniciar sesión</Link></PublicAccessHeader>}>
                <div className={`w-full max-w-md border p-8 sm:p-10 ${publicCardClass}`}>
                    {submitted ? (
                        <div className="text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                                <MailCheck className="h-8 w-8 text-primary" />
                            </div>
                            <h1 className="mt-6 font-display text-2xl font-bold text-foreground">Revisa tu correo</h1>
                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                Si <span className="font-semibold text-foreground">{email}</span> tiene una cuenta,
                                te enviamos un enlace para restablecer tu contraseña.
                            </p>
                            <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-primary hover:underline">
                                Volver a iniciar sesión
                            </Link>
                        </div>
                    ) : (
                        <>
                            <h1 className="font-display text-2xl font-bold text-foreground">Recuperar contraseña</h1>
                            <p className="mt-2 text-sm text-muted-foreground">
                                Escribe tu correo administrativo y te enviaremos un enlace para restablecerla.
                            </p>

                            {error && (
                                <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                                    {error}
                                </div>
                            )}

                            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                                <div className="space-y-2">
                                    <Label htmlFor="email" className="text-foreground">Correo electrónico</Label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            id="email"
                                            type="email"
                                            placeholder="tu@negocio.com"
                                            autoCapitalize="none"
                                            autoCorrect="off"
                                            disabled={loading}
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                    className={`${publicInputClass} pl-10`}
                                            required
                                        />
                                    </div>
                                </div>
                                <Button className={`w-full text-base ${publicPrimaryButtonClass}`} type="submit" disabled={loading}>
                                    {loading ? 'Enviando...' : 'Enviar enlace de recuperación'}
                                </Button>
                            </form>

                            <p className="mt-6 text-center text-sm text-muted-foreground">
                                <Link to="/login" className="font-semibold text-primary hover:underline">
                                    Volver a iniciar sesión
                                </Link>
                            </p>
                        </>
                    )}
                </div>
        </PublicAccessPage>
    );
};

export default ForgotPassword;
