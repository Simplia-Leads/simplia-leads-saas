import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ArrowRight, Lock, Mail } from 'lucide-react';

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || '';
    if (msg.includes('Invalid login credentials')) return 'Correo o contraseña incorrectos.';
    if (msg.includes('Email not confirmed')) return 'Verifica tu correo electrónico para iniciar sesión.';
    return msg || 'No se pudo iniciar sesión. Verifica tus credenciales.';
};

// El funnel es el corazón del producto: cada etapa que el dashboard controla.
// "SQL" va resaltado porque es la unidad comercial de SimpliaLeads.
const PIPELINE_STAGES = [
    { label: 'Lead', detail: 'Entran por tus mejores Redes Sociales!' },
    { label: 'SQL', detail: 'Los mejores Leads Calificados', highlight: true },
    { label: 'Cita', detail: 'Agendada sin intervención humana' },
    { label: 'Venta', detail: 'Medida y auditable en tu dashboard' },
];

const Login = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const { signIn } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError('');

        try {
            const { error: signInError } = await signIn(email, password);

            if (signInError) throw signInError;

            const redirectTo = (location.state as { from?: Location })?.from?.pathname || '/';
            navigate(redirectTo, { replace: true });
        } catch (err: unknown) {
            console.error('Login error:', err);
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-white lg:grid lg:grid-cols-[5fr_7fr]">
            {/* Panel de marca — visible solo en escritorio */}
            <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#152252] p-12 lg:flex">
                <div
                    aria-hidden
                    className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-primary/30 blur-3xl"
                />
                <div>
                    <p className="font-display text-2xl font-bold tracking-tight text-white">
                        Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-400">by Simplia Consulting</p>
                </div>

                <div className="max-w-sm">
                    <h2 className="font-display text-3xl font-bold leading-snug text-white">
                        Tu operación comercial, medida de punta a punta.
                    </h2>
                    <ol className="mt-10 space-y-6">
                        {PIPELINE_STAGES.map((stage, index) => (
                            <li key={stage.label} className="flex items-start gap-4">
                                <span
                                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-sm font-bold ${
                                        stage.highlight
                                            ? 'bg-[hsl(45,93%,58%)] text-[#152252]'
                                            : 'bg-white/10 text-slate-200'
                                    }`}
                                >
                                    {index + 1}
                                </span>
                                <div>
                                    <p className={`font-display text-lg font-bold ${stage.highlight ? 'text-[hsl(45,93%,58%)]' : 'text-white'}`}>
                                        {stage.label}
                                    </p>
                                    <p className="text-sm text-slate-400">{stage.detail}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>

                <p className="text-xs text-slate-400">
                    Control de leads, seguimiento y facturación para negocios que venden por WhatsApp.
                </p>
            </aside>

            {/* Lado del formulario */}
            <main className="flex min-h-screen flex-col">
                {/* Franja de marca en móvil */}
                <div className="flex items-center justify-between bg-[#152252] px-5 py-4 lg:hidden">
                    <p className="font-display text-lg font-bold text-white">
                        Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                    </p>
                    <div className="flex items-center gap-3 text-sm">
                        <Link to="/checkout/status" className="font-medium text-slate-300 hover:text-white">
                            Ver pago
                        </Link>
                        <Link to="/register" className="font-medium text-slate-300 hover:text-white">
                            Probar gratis
                        </Link>
                    </div>
                </div>

                <div className="flex flex-1 items-center justify-center px-5 py-12 sm:px-8">
                    <div className="w-full max-w-sm">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Panel de control</p>
                        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-900">
                            Inicia sesión
                        </h1>
                        <p className="mt-2 text-sm text-slate-600">
                            Entra con el correo administrativo de tu negocio.
                        </p>

                        {error && (
                            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" role="alert">
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleLogin} className="mt-8 space-y-5">
                            <div className="space-y-2">
                                <Label htmlFor="email" className="text-slate-700">Correo electrónico</Label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                    <Input
                                        id="email"
                                        placeholder="tu@negocio.com"
                                        type="email"
                                        autoCapitalize="none"
                                        autoCorrect="off"
                                        disabled={loading}
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="h-11 pl-10"
                                        required
                                    />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="password" className="text-slate-700">Contraseña</Label>
                                    <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
                                        ¿Olvidaste tu contraseña?
                                    </Link>
                                </div>
                                <div className="relative">
                                    <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                    <Input
                                        id="password"
                                        placeholder="••••••••"
                                        type="password"
                                        autoCapitalize="none"
                                        autoCorrect="off"
                                        disabled={loading}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        className="h-11 pl-10"
                                        required
                                    />
                                </div>
                            </div>
                            <Button className="h-11 w-full text-base" type="submit" disabled={loading}>
                                {loading ? (
                                    <span className="flex items-center gap-2">
                                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                        Verificando...
                                    </span>
                                ) : (
                                    <span className="flex items-center gap-2">
                                        Iniciar sesión
                                        <ArrowRight className="h-4 w-4" />
                                    </span>
                                )}
                            </Button>
                        </form>

                        <div className="mt-8 rounded-xl border border-primary/20 bg-primary/5 p-4 text-center">
                            <p className="font-semibold text-slate-900">Prueba SimpliaLeads gratis durante 5 días</p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                                Sin tarjeta. Tienes 7 días para completar el onboarding y los 5 días comienzan cuando tu dashboard queda activo. Después eliges plan y forma de pago.
                            </p>
                            <Button asChild variant="outline" className="mt-4 w-full border-primary text-primary hover:bg-primary hover:text-white">
                                <Link to="/register">Crear cuenta y probar gratis 5 días</Link>
                            </Button>
                        </div>
                        <p className="mt-3 text-center text-sm text-slate-600">
                            ¿Ya enviaste comprobante?{' '}
                            <Link to="/checkout/status" className="font-semibold text-primary hover:underline">
                                Consultar estado de pago
                            </Link>
                        </p>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default Login;
