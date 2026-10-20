import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, CalendarCheck2, Crosshair, Lock, Mail, MessagesSquare, Sparkles, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/useAuth";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { PublicAccessBrand, publicInputClass, publicPrimaryButtonClass, publicWideContainerClass } from "@/shared/ui/public-access/PublicAccessShell";

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || "";
    if (msg.includes("Invalid login credentials")) return "Correo o contraseña incorrectos.";
    if (msg.includes("Email not confirmed")) return "Verifica tu correo electrónico para iniciar sesión.";
    return msg || "No se pudo iniciar sesión. Verifica tus credenciales.";
};

const BENEFITS = [
    { icon: UsersRound, title: "Centraliza", detail: "Reúne tus leads y conversaciones." },
    { icon: Crosshair, title: "Califica", detail: "Identifica las mejores oportunidades." },
    { icon: MessagesSquare, title: "Da seguimiento", detail: "Mantén cada conversación activa." },
    { icon: CalendarCheck2, title: "Convierte", detail: "Agenda más citas y mide resultados." },
];

const Login = () => {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const { signIn } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    // Volver de Google/Microsoft sin sesión (p. ej. la pestaña no la tenía) deja
    // al negocio en esta pantalla sin saber si su integración quedó conectada.
    // El paso de origen trae `?gcal=connected` / `?ms=connected`, así que aquí
    // se puede decir exactamente qué pasó en vez de mostrar un login a secas.
    const cameFrom = (location.state as { from?: { pathname?: string; search?: string } })?.from;
    const returnParams = new URLSearchParams(cameFrom?.search || "");
    const returnedFromProvider = returnParams.get("gcal") === "connected"
        ? "Google"
        : returnParams.get("ms") === "connected"
            ? "Microsoft 365"
            : null;

    const handleLogin = async (event: React.FormEvent) => {
        event.preventDefault();
        setLoading(true);
        setError("");
        try {
            const { error: signInError } = await signIn(email, password);
            if (signInError) throw signInError;
            // Se conserva el `search` para volver al mismo paso del onboarding.
            const redirectTo = `${cameFrom?.pathname || "/"}${cameFrom?.search || ""}`;
            navigate(redirectTo, { replace: true });
        } catch (err: unknown) {
            console.error("Login error:", err);
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="public-access-theme relative min-h-screen overflow-hidden bg-[#F5F5F8] text-[#071D4F]">
            <div aria-hidden className="public-access-orb public-access-orb-left" />
            <div aria-hidden className="public-access-orb public-access-orb-right" />
            <main className={`relative z-[1] grid min-h-screen items-center gap-10 py-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16 xl:gap-24 ${publicWideContainerClass}`}>
                <section className="mx-auto w-full max-w-[720px] lg:py-3" aria-labelledby="login-hero-title">
                    <PublicAccessBrand />
                    <div className="mt-10 sm:mt-14 lg:mt-20">
                        <h1 id="login-hero-title" className="font-display text-[2.7rem] font-bold leading-[1.03] tracking-[-0.055em] sm:text-6xl xl:text-[4.15rem]">
                            Convierte<br />
                            <span className="public-access-gradient-text">más leads</span><br />
                            en citas.
                        </h1>
                        <p className="mt-5 max-w-[610px] text-base leading-7 text-[#5F6F8C] sm:text-lg">
                            SimpliaLeads responde, califica y da seguimiento a tus prospectos para que tu equipo se enfoque en cerrar ventas.
                        </p>
                    </div>

                    <ul className="mt-8 hidden max-w-[620px] space-y-5 sm:block" aria-label="Beneficios de SimpliaLeads">
                        {BENEFITS.map(({ icon: Icon, title, detail }) => (
                            <li key={title} className="flex items-center gap-5">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DFDDED] bg-white/65 text-[#071D4F] shadow-sm">
                                    <Icon className="h-5 w-5" aria-hidden />
                                </span>
                                <span className="border-l border-[#DFDDED] pl-5">
                                    <strong className="block font-display text-[15px] text-[#071D4F]">{title}</strong>
                                    <span className="text-sm text-[#5F6F8C]">{detail}</span>
                                </span>
                            </li>
                        ))}
                    </ul>

                    <p className="mt-9 hidden text-sm font-medium text-[#071D4F] sm:block">
                        Más seguimiento. <span className="text-[#773AFB]">Más citas.</span> Menos oportunidades perdidas.
                    </p>
                </section>

                <section className="public-access-card mx-auto w-full max-w-[780px] border border-white/85 bg-white/78 p-6 sm:p-10 lg:p-12 xl:p-14" aria-labelledby="login-title">
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#773AFB]">SimpliaLeads</p>
                    <h2 id="login-title" className="mt-3 font-display text-3xl font-bold tracking-[-0.035em] sm:text-4xl">Bienvenido de vuelta</h2>
                    <p className="mt-2 text-sm text-[#5F6F8C] sm:text-base">Gestiona tus leads, conversaciones y resultados.</p>

                    {returnedFromProvider && (
                        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/90 p-3 text-sm font-medium text-emerald-800" role="status">
                            Conectamos tu cuenta de {returnedFromProvider}. Vuelve a entrar y continúa donde estabas: la conexión ya quedó guardada.
                        </div>
                    )}
                    {error && (
                        <div className="mt-6 rounded-xl border border-red-200 bg-red-50/90 p-3 text-sm font-medium text-red-700" role="alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleLogin} className="mt-8 space-y-5">
                        <div className="space-y-2">
                            <Label htmlFor="email" className="text-[#071D4F]">Correo electrónico</Label>
                            <div className="relative">
                                <Mail className="absolute left-4 top-4 h-4 w-4 text-[#5F6F8C]" aria-hidden />
                                <Input id="email" placeholder="tu@empresa.com" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" disabled={loading} value={email} onChange={(event) => setEmail(event.target.value)} className={`${publicInputClass} pl-11`} required />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <div className="flex items-center justify-between gap-3">
                                <Label htmlFor="password" className="text-[#071D4F]">Contraseña</Label>
                                <Link to="/forgot-password" className="text-xs font-semibold text-[#773AFB] hover:underline">¿Olvidaste tu contraseña?</Link>
                            </div>
                            <div className="relative">
                                <Lock className="absolute left-4 top-4 h-4 w-4 text-[#5F6F8C]" aria-hidden />
                                <PasswordInput id="password" placeholder="••••••••" autoComplete="current-password" disabled={loading} value={password} onChange={(event) => setPassword(event.target.value)} className={`${publicInputClass} pl-11`} required />
                            </div>
                        </div>
                        <Button className={`w-full ${publicPrimaryButtonClass}`} type="submit" disabled={loading}>
                            {loading ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />Verificando...</> : <>Iniciar sesión <ArrowRight className="ml-2 h-4 w-4" aria-hidden /></>}
                        </Button>
                    </form>

                    <div className="my-7 flex items-center gap-4 text-xs text-[#5F6F8C]" aria-hidden>
                        <span className="h-px flex-1 bg-[#DFDDED]" />
                        <span>¿Aún no tienes una cuenta?</span>
                        <span className="h-px flex-1 bg-[#DFDDED]" />
                    </div>

                    <Button asChild variant="outline" className="h-12 w-full border-[#8F64F4] bg-white/60 font-semibold text-[#773AFB] hover:bg-[#F5F1FF] hover:text-[#5D25DB]">
                        <Link to="/checkout">Crear cuenta</Link>
                    </Button>

                    <div className="mt-6 flex items-center gap-4 rounded-2xl border border-white/80 bg-[#F4F0FF] p-4 sm:p-5">
                        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#DFDDED] bg-white text-[#773AFB]">
                            <Sparkles className="h-6 w-6" aria-hidden />
                        </span>
                        <div>
                            <p className="font-display font-bold text-[#071D4F]">Prueba SimpliaLeads Gratis</p>
                            <p className="mt-0.5 text-xs leading-5 text-[#5F6F8C]">Descubre cómo la IA puede ayudarte a generar más citas.</p>
                            <Link to="/register" className="mt-2 inline-flex items-center text-sm font-semibold text-[#773AFB] hover:underline">
                                Crear tu prueba gratuita <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
                            </Link>
                        </div>
                    </div>

                    <p className="mt-6 text-center text-[11px] leading-5 text-[#5F6F8C]">
                        Al continuar, aceptas los <Link to="/terminos" className="font-medium text-[#773AFB] hover:underline">Términos y Condiciones</Link>.
                    </p>
                </section>
            </main>
        </div>
    );
};

export default Login;
