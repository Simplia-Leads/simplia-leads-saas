import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAuth } from "@/context/useAuth";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || "";
    if (msg.includes("already registered") || msg.includes("already been registered")) {
        return "Ya existe una cuenta con ese correo.";
    }
    if (msg.toLowerCase().includes("password")) return "La contraseña debe tener al menos 8 caracteres.";
    return msg || "No se pudo completar el registro. Intenta nuevamente.";
};

const TopBar = () => (
    <header className="bg-[#152252]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
            <p className="font-display text-lg font-bold text-white">
                Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
            </p>
            <p className="text-sm text-slate-300">
                ¿Ya tienes cuenta?{" "}
                <Link to="/login" className="font-semibold text-white underline-offset-4 hover:underline">
                    Iniciar sesión
                </Link>
            </p>
        </div>
    </header>
);

const Register = () => {
    const { token = "" } = useParams();
    const navigate = useNavigate();
    const { signUp } = useAuth();
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [submitted, setSubmitted] = useState(false);

    const checkoutQuery = useQuery({
        queryKey: ["payments-onboarding", "register-checkout", token],
        queryFn: () => paymentsOnboardingClient.getCheckoutStatus(token),
        enabled: Boolean(token),
    });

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
        if (password.length < 8) {
            setError("La contraseña debe tener al menos 8 caracteres.");
            return;
        }

        setLoading(true);
        try {
            const { error: signUpError } = await signUp(checkout.adminEmail, password, checkout.businessName, {
                planCode: checkout.planCode,
                onboardingFeeOption: checkout.onboardingFeeOptionCode,
                ruc: checkout.ruc,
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
        return (
            <div className="min-h-screen bg-slate-50">
                <TopBar />
                <div className="mx-auto flex max-w-lg items-center justify-center px-5 py-20">
                    <Alert>
                        <ShieldCheck className="h-4 w-4" />
                        <AlertTitle>Primero completa el pago inicial</AlertTitle>
                        <AlertDescription>
                            El registro libre está bloqueado. Para crear una cuenta necesitas un pago aprobado.
                            <Button asChild className="mt-4 w-full">
                                <Link to="/checkout">Empezar checkout</Link>
                            </Button>
                        </AlertDescription>
                    </Alert>
                </div>
            </div>
        );
    }

    if (checkoutQuery.isLoading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-slate-50">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (checkoutQuery.error || !checkoutQuery.data) {
        return (
            <div className="min-h-screen bg-slate-50">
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
            <div className="min-h-screen bg-slate-50">
                <TopBar />
                <div className="mx-auto flex max-w-md items-center justify-center px-5 py-20">
                    <Card className="w-full">
                        <CardContent className="p-10 text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                                <Mail className="h-8 w-8 text-primary" />
                            </div>
                            <h1 className="mt-6 font-display text-2xl font-bold text-slate-900">Revisa tu correo</h1>
                            <p className="mt-3 text-sm leading-relaxed text-slate-600">
                                Enviamos un enlace de verificación a <span className="font-semibold text-slate-900">{checkout.adminEmail}</span>.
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
            <div className="min-h-screen bg-slate-50">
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
        <div className="min-h-screen bg-slate-50">
            <TopBar />
            <main className="mx-auto grid max-w-5xl gap-8 px-5 py-12 lg:grid-cols-[minmax(0,1fr)_380px]">
                <section>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">Pago aprobado</p>
                    <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-slate-950">Crea tu cuenta administrativa</h1>
                    <p className="mt-3 max-w-xl text-slate-600">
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
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="password"
                                    type="password"
                                    minLength={8}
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
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    minLength={8}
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
                                <p className="text-xs uppercase tracking-wide text-slate-500">Negocio</p>
                                <p className="font-display text-xl font-bold text-slate-950">{checkout.businessName}</p>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-sm">
                                <div><span className="text-slate-500">RUC</span><p className="font-medium">{checkout.ruc}</p></div>
                                <div><span className="text-slate-500">Plan</span><p className="font-medium">{checkout.planName}</p></div>
                                <div><span className="text-slate-500">Ciclo</span><p className="font-medium">{checkout.billingCycle === "annual" ? "Anual" : "Mensual"}</p></div>
                                <div><span className="text-slate-500">Total inicial</span><p className="font-medium">{money.format(checkout.totalAmountUsd)}</p></div>
                            </div>
                            <Alert>
                                <ShieldCheck className="h-4 w-4" />
                                <AlertTitle>Gate aprobado</AlertTitle>
                                <AlertDescription>Al crear la cuenta se habilita el acceso al onboarding BRE, no antes.</AlertDescription>
                            </Alert>
                        </CardContent>
                    </Card>
                </aside>
            </main>
        </div>
    );
};

export default Register;
