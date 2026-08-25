import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, CheckCircle2, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/context/useAuth";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { PublicAccessHeader, publicContentContainerClass } from "@/shared/ui/public-access/PublicAccessShell";
import { PASSWORD_MIN_LENGTH, validatePassword } from '@/domain/auth/passwordPolicy';
import { TurnstileWidget } from "@/shared/ui/security/TurnstileWidget";
import { taxIdLocalName } from "@/domain/billing/taxId";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || "";
    if (msg.includes("already registered") || msg.includes("already been registered")) {
        return "Ya existe una cuenta con ese correo.";
    }
    if (msg.toLowerCase().includes("password")) return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    return msg || "No se pudo completar el registro. Intenta nuevamente.";
};

const TopBar = () => (
    <PublicAccessHeader>
            <p className="text-sm text-[#5F6F8C]">
                ¿Ya tienes cuenta?{" "}
                <Link to="/login" className="font-semibold text-[#773AFB] underline-offset-4 hover:underline">
                    Iniciar sesión
                </Link>
            </p>
    </PublicAccessHeader>
);

const Register = () => {
    const { token = "" } = useParams();
    const navigate = useNavigate();
    const { signUp, signUpTrial } = useAuth();
    const [businessName, setBusinessName] = useState("");
    const [email, setEmail] = useState("");
    const [acceptedLegal, setAcceptedLegal] = useState(false);
    const [turnstileToken, setTurnstileToken] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(false);
    const emailAlreadyRegistered = /correo.*(cuenta|registrad)|ya existe una cuenta/i.test(error);

    const checkoutQuery = useQuery({
        queryKey: ["payments-onboarding", "register-checkout", token],
        queryFn: () => paymentsOnboardingClient.getCheckoutStatus(token),
        enabled: Boolean(token),
    });

    const trialOfferQuery = useQuery({
        queryKey: ["payments-onboarding", "trial-offer"],
        queryFn: () => paymentsOnboardingClient.getTrialOffer(),
        enabled: !token,
    });

    const handleTrialRegister = async (event: React.FormEvent) => {
        event.preventDefault();
        setError("");
        const offer = trialOfferQuery.data;
        if (!offer?.enabled) {
            setError("Las nuevas pruebas gratuitas todavía no están habilitadas.");
            return;
        }
        if (!acceptedLegal) {
            setError("Debes aceptar los términos y la política de privacidad.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Las contraseñas no coinciden.");
            return;
        }
        const invalidPassword = validatePassword(password);
        if (invalidPassword) {
            setError(invalidPassword);
            return;
        }
        setLoading(true);
        try {
            const { error: signUpError } = await signUpTrial(
                email.trim().toLowerCase(),
                password,
                businessName.trim(),
                offer.terms.id,
                turnstileToken,
            );
            if (signUpError) throw signUpError;
            setSubmitted(true);
        } catch (err) {
            console.error("Trial register error:", err);
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (event: React.FormEvent) => {
        event.preventDefault();
        setError("");
        const checkout = checkoutQuery.data;
        if (!checkout || !token) {
            setError("El enlace de registro no es válido.");
            return;
        }
        if (checkout.status !== "approved") {
            setError("El pago inicial debe estar aprobado antes de crear la cuenta.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Las contraseñas no coinciden.");
            return;
        }
        const invalidPassword = validatePassword(password);
        if (invalidPassword) {
            setError(invalidPassword);
            return;
        }

        setLoading(true);
        try {
            const { error: signUpError } = await signUp(checkout.adminEmail, password, checkout.businessName, {
                planCode: checkout.planCode,
                onboardingFeeOption: checkout.onboardingFeeOptionCode,
                taxId: checkout.taxId,
                taxIdCountry: checkout.taxIdCountry,
                razonSocial: checkout.razonSocial,
                direccion: checkout.direccion ?? undefined,
                telefono: checkout.telefono ?? undefined,
                billingEmail: checkout.billingEmail ?? undefined,
                checkoutToken: token,
            });
            if (signUpError) throw signUpError;
            setSubmitted(true);
        } catch (err) {
            console.error("Register error:", err);
            setError(errorMessage(err));
        } finally {
            setLoading(false);
        }
    };

    if (!token) {
        if (trialOfferQuery.isLoading) {
            return (
                <div className="public-access-theme flex min-h-screen items-center justify-center bg-[#F5F5F8]">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            );
        }
        const offer = trialOfferQuery.data;
        if (submitted) {
            return (
                <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
                    <TopBar />
                    <div className="mx-auto flex max-w-md items-center justify-center px-5 py-20">
                        <Card className="w-full">
                            <CardContent className="p-10 text-center">
                                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                                    <Mail className="h-8 w-8 text-primary" />
                                </div>
                                <h1 className="mt-6 font-display text-2xl font-bold text-foreground">Confirma tu correo</h1>
                                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                    Enviamos el enlace a <strong>{email}</strong>. Al confirmarlo comienzan tus 7 días para completar el onboarding; los 5 días de prueba solo empiezan cuando tu dashboard esté activo.
                                </p>
                                <Button asChild className="mt-6"><Link to="/login">Ir a iniciar sesión</Link></Button>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            );
        }
        return (
            <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
                <TopBar />
                <main className={`${publicContentContainerClass} grid gap-10 py-12 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]`}>
                    <section>
                        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">Prueba gratuita · sin tarjeta</p>
                        <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-foreground">Crea tu cuenta y prueba SimpliaLeads 5 días</h1>
                        <p className="mt-3 max-w-2xl text-muted-foreground">
                            Registra solo lo esencial. Tendrás 7 días para completar el onboarding; la prueba de 120 horas comienza cuando Simplia termina la activación y tu dashboard queda operativo.
                        </p>

                        {(error || trialOfferQuery.error || !offer?.enabled) && (
                            <Alert variant="destructive" className="mt-6">
                                <AlertTitle>{!offer?.enabled ? "Próxima apertura" : "No se pudo crear la cuenta"}</AlertTitle>
                                <AlertDescription>
                                    {error || (trialOfferQuery.error instanceof Error ? trialOfferQuery.error.message : "") || "Las nuevas pruebas aún no están habilitadas. Puedes usar el checkout actual mientras activamos esta modalidad."}
                                    {emailAlreadyRegistered && (
                                        <span className="mt-3 flex flex-wrap gap-2">
                                            <Button asChild size="sm" variant="outline"><Link to="/forgot-password">Recuperar cuenta</Link></Button>
                                            <Button asChild size="sm" variant="outline"><Link to="/login">Iniciar sesión</Link></Button>
                                        </span>
                                    )}
                                </AlertDescription>
                            </Alert>
                        )}

                        <form onSubmit={handleTrialRegister} className="mt-8 space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
                            <div className="space-y-2">
                                <Label htmlFor="businessName">Nombre comercial</Label>
                                <div className="relative">
                                    <Building2 className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                    <Input id="businessName" value={businessName} onChange={(event) => setBusinessName(event.target.value)} className="h-11 pl-10" required minLength={2} disabled={loading || !offer?.enabled} />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="trialEmail">Correo</Label>
                                <Input id="trialEmail" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={loading || !offer?.enabled} />
                                <p className="text-xs text-muted-foreground">Este correo reserva una única prueba gratuita.</p>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="trialPassword">Contraseña</Label>
                                    <Input id="trialPassword" type="password" minLength={PASSWORD_MIN_LENGTH} value={password} onChange={(event) => setPassword(event.target.value)} required disabled={loading || !offer?.enabled} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="trialPasswordConfirm">Confirmar contraseña</Label>
                                    <Input id="trialPasswordConfirm" type="password" minLength={PASSWORD_MIN_LENGTH} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required disabled={loading || !offer?.enabled} />
                                </div>
                            </div>
                            {offer?.terms && (
                                <div className="rounded-xl border bg-muted/35 p-4">
                                    <div className="max-h-32 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">{offer.terms.contentMd}</div>
                                    <div className="mt-4 flex items-start gap-3">
                                        <Checkbox id="trialLegal" checked={acceptedLegal} onCheckedChange={(checked) => setAcceptedLegal(checked === true)} />
                                        <Label htmlFor="trialLegal" className="cursor-pointer text-sm font-normal leading-relaxed">
                                            Acepto {offer.terms.title}, incluida la conservación limitada del fingerprint antifraude, y los{" "}
                                            <Link to="/terminos" target="_blank" rel="noreferrer" className="font-medium text-[#773AFB] hover:underline">
                                                Términos y Condiciones de Uso y Contratación
                                            </Link>{" "}
                                            que rigen el uso de la plataforma durante la prueba.
                                        </Label>
                                    </div>
                                </div>
                            )}
                            {TURNSTILE_SITE_KEY && (
                                <TurnstileWidget
                                    siteKey={TURNSTILE_SITE_KEY}
                                    action="trial_signup"
                                    onToken={setTurnstileToken}
                                    onExpire={() => setTurnstileToken("")}
                                />
                            )}
                            <Button className="h-11 w-full" disabled={loading || !offer?.enabled}>
                                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                                Crear cuenta y probar gratis
                            </Button>
                        </form>
                    </section>
                    <aside className="space-y-4">
                        <Card><CardContent className="space-y-4 p-6">
                            <h2 className="font-display text-xl font-bold text-foreground">Cómo funciona</h2>
                            {[
                                ["1", "Confirma tu correo", "Desde ahí tienes 7 días para completar el onboarding."],
                                ["2", "Simplia activa tu operación", "La espera de configuración no consume tu tiempo."],
                                ["3", "Usa el dashboard 5 días", "Son 120 horas exactas desde la sincronización inicial."],
                                ["4", "Elige cómo continuar", "Selecciona plan y paga por transferencia o PayPhone."],
                            ].map(([step, title, detail]) => (
                                <div key={step} className="flex gap-3">
                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#773AFB] text-xs font-bold text-white">{step}</span>
                                    <div><p className="text-sm font-semibold text-foreground">{title}</p><p className="text-xs leading-relaxed text-muted-foreground">{detail}</p></div>
                                </div>
                            ))}
                        </CardContent></Card>
                        <Button asChild variant="outline" className="w-full"><Link to="/checkout">Prefiero contratar y pagar ahora</Link></Button>
                    </aside>
                </main>
            </div>
        );
    }

    if (checkoutQuery.isLoading) {
        return (
            <div className="public-access-theme flex min-h-screen items-center justify-center bg-[#F5F5F8]">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (checkoutQuery.error || !checkoutQuery.data) {
        return (
            <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
                <TopBar />
                <div className="mx-auto max-w-lg px-5 py-20">
                    <Alert variant="destructive">
                        <AlertTitle>No se pudo validar el checkout</AlertTitle>
                        <AlertDescription>{checkoutQuery.error instanceof Error ? checkoutQuery.error.message : "Intenta nuevamente."}</AlertDescription>
                    </Alert>
                    <Button asChild variant="outline" className="mt-4">
                        <Link to="/checkout"><ArrowLeft className="mr-2 h-4 w-4" /> Volver a checkout</Link>
                    </Button>
                </div>
            </div>
        );
    }

    const checkout = checkoutQuery.data;

    if (submitted) {
        return (
            <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
                <TopBar />
                <div className="mx-auto flex max-w-md items-center justify-center px-5 py-20">
                    <Card className="w-full">
                        <CardContent className="p-10 text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                                <Mail className="h-8 w-8 text-primary" />
                            </div>
                            <h1 className="mt-6 font-display text-2xl font-bold text-foreground">Revisa tu correo</h1>
                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                Enviamos un enlace de verificación a <span className="font-semibold text-foreground">{checkout.adminEmail}</span>.
                                Confírmalo para iniciar sesión y continuar con el onboarding.
                            </p>
                            <Button asChild className="mt-6">
                                <Link to="/login">Volver a iniciar sesión</Link>
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </div>
        );
    }

    if (checkout.status !== "approved") {
        return (
            <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
                <TopBar />
                <div className="mx-auto max-w-lg px-5 py-20">
                    <Alert>
                        <ShieldCheck className="h-4 w-4" />
                        <AlertTitle>El pago todavía no está aprobado</AlertTitle>
                        <AlertDescription>
                            Estado actual: <strong>{checkout.status}</strong>. Cuando Simplia apruebe tu pago podrás crear la cuenta.
                        </AlertDescription>
                    </Alert>
                    <Button asChild className="mt-4">
                        <Link to={`/checkout/status/${token}`}>Ver estado del pago</Link>
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
            <TopBar />
            <main className={`${publicContentContainerClass} grid gap-8 py-12 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px]`}>
                <section>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">Pago aprobado</p>
                    <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-foreground">Crea tu cuenta administrativa</h1>
                    <p className="mt-3 max-w-xl text-muted-foreground">
                        Usaremos el correo aprobado en el checkout. La organización, suscripción y perfil de facturación se crearán después de confirmar este registro.
                    </p>

                    {error && (
                        <Alert variant="destructive" className="mt-6">
                            <AlertTitle>No se pudo crear la cuenta</AlertTitle>
                            <AlertDescription>{error}</AlertDescription>
                        </Alert>
                    )}

                    <form onSubmit={handleRegister} className="mt-8 max-w-md space-y-5 rounded-2xl border bg-white p-6 shadow-sm">
                        <div className="space-y-2">
                            <Label htmlFor="email">Correo administrativo</Label>
                            <Input id="email" type="email" value={checkout.adminEmail} disabled />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password">Contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="password"
                                    type="password"
                                    minLength={PASSWORD_MIN_LENGTH}
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                    className="h-11 pl-10"
                                    required
                                    disabled={loading}
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="confirmPassword">Confirmar contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    minLength={PASSWORD_MIN_LENGTH}
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                    className="h-11 pl-10"
                                    required
                                    disabled={loading}
                                />
                            </div>
                        </div>
                        <Button className="h-11 w-full" disabled={loading}>
                            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                            Crear cuenta
                        </Button>
                    </form>
                </section>

                <aside>
                    <Card>
                        <CardContent className="space-y-4 p-6">
                            <div>
                                <p className="text-xs uppercase tracking-wide text-muted-foreground">Negocio</p>
                                <p className="font-display text-xl font-bold text-foreground">{checkout.businessName}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-sm">
                                <div><span className="text-muted-foreground">{taxIdLocalName(checkout.taxIdCountry)}</span><p className="font-medium">{checkout.taxId}</p></div>
                                <div><span className="text-muted-foreground">Plan</span><p className="font-medium">{checkout.planName}</p></div>
                                <div><span className="text-muted-foreground">Ciclo</span><p className="font-medium">{checkout.billingCycle === "annual" ? "Anual" : "Mensual"}</p></div>
                                <div><span className="text-muted-foreground">Total inicial</span><p className="font-medium">{money.format(checkout.totalAmountUsd)}</p></div>
                            </div>
                            <Alert>
                                <ShieldCheck className="h-4 w-4" />
                                <AlertTitle>Gate aprobado</AlertTitle>
                                <AlertDescription>Al crear la cuenta se habilita el acceso a la configuración inicial, no antes.</AlertDescription>
                            </Alert>
                        </CardContent>
                    </Card>
                </aside>
            </main>
        </div>
    );
};

export default Register;
