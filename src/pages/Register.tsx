import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/context/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Building2, Check, FileText, Lock, Mail, MailCheck, MapPin, MessageCircle, Phone, Receipt, Target } from 'lucide-react';
import { validateEcuadorianRuc } from '@/domain/billing/ruc';
import {
    fetchActivePlans,
    fetchOnboardingFeeOptions,
    type OnboardingFeeOption,
    type SubscriptionPlan,
} from '@/infrastructure/supabase/SubscriptionPlansClient';

const errorMessage = (error: unknown) => {
    const msg = error instanceof Error ? error.message : (error as { message?: string })?.message || '';
    if (msg.includes('already registered') || msg.includes('already been registered')) {
        return 'Ya existe una cuenta con ese correo.';
    }
    if (msg.includes('RUC')) return 'El RUC ingresado no es válido.';
    if (msg.toLowerCase().includes('password')) return 'La contraseña debe tener al menos 8 caracteres.';
    return msg || 'No se pudo completar el registro. Intenta nuevamente.';
};

const priceFormatter = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 });
const numberFormatter = new Intl.NumberFormat('es-EC');

const TopBar = () => (
    <header className="bg-[#152252]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
            <p className="font-display text-lg font-bold text-white">
                Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
            </p>
            <p className="text-sm text-slate-300">
                ¿Ya tienes cuenta?{' '}
                <Link to="/login" className="font-semibold text-white underline-offset-4 hover:underline">
                    Iniciar sesión
                </Link>
            </p>
        </div>
    </header>
);

const SectionHeading = ({ step, title, description }: { step: string; title: string; description?: string }) => (
    <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-bold text-primary-foreground">
            {step}
        </span>
        <div>
            <h2 className="font-display text-xl font-bold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-slate-600">{description}</p>}
        </div>
    </div>
);

const Register = () => {
    const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
    const [feeOptions, setFeeOptions] = useState<OnboardingFeeOption[]>([]);
    const [catalogError, setCatalogError] = useState('');
    const [selectedPlan, setSelectedPlan] = useState('');
    const [selectedFeeOption, setSelectedFeeOption] = useState('');

    const [businessName, setBusinessName] = useState('');
    const [ruc, setRuc] = useState('');
    const [rucError, setRucError] = useState('');
    const [razonSocial, setRazonSocial] = useState('');
    const [direccion, setDireccion] = useState('');
    const [telefono, setTelefono] = useState('');
    const [email, setEmail] = useState('');
    const [billingEmail, setBillingEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const { signUp } = useAuth();

    useEffect(() => {
        let active = true;
        Promise.all([fetchActivePlans(), fetchOnboardingFeeOptions()])
            .then(([planList, options]) => {
                if (!active) return;
                setPlans(planList);
                setFeeOptions(options);
                const popular = planList.find((plan) => plan.isPopular) ?? planList[0];
                if (popular) setSelectedPlan((current) => current || popular.code);
                if (options[0]) setSelectedFeeOption((current) => current || options[0].code);
            })
            .catch((err) => {
                console.error('Error loading plan catalog:', err);
                if (active) setCatalogError('No se pudieron cargar los planes. Recarga la página.');
            });
        return () => {
            active = false;
        };
    }, []);

    const rucValidation = useMemo(() => (ruc ? validateEcuadorianRuc(ruc) : null), [ruc]);
    const currentPlan = plans.find((plan) => plan.code === selectedPlan) ?? null;
    const currentFee = feeOptions.find((option) => option.code === selectedFeeOption) ?? null;

    const handleRucBlur = () => {
        if (!ruc) {
            setRucError('');
            return;
        }
        const result = validateEcuadorianRuc(ruc);
        setRucError(result.valid ? '' : result.error ?? 'El RUC no es válido.');
    };

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!selectedPlan) {
            setError('Selecciona un plan para continuar.');
            return;
        }
        const rucResult = validateEcuadorianRuc(ruc);
        if (!rucResult.valid) {
            setRucError(rucResult.error ?? 'El RUC no es válido.');
            setError('Revisa el RUC ingresado.');
            return;
        }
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
            const { error: signUpError } = await signUp(email, password, businessName, {
                planCode: selectedPlan,
                onboardingFeeOption: selectedFeeOption || undefined,
                ruc: ruc.trim(),
                razonSocial: razonSocial.trim() || businessName.trim(),
                direccion: direccion.trim() || undefined,
                telefono: telefono.trim() || undefined,
                billingEmail: billingEmail.trim() || undefined,
            });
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
            <div className="min-h-screen bg-background">
                <TopBar />
                <div className="flex items-center justify-center px-5 py-24">
                    <div className="w-full max-w-md rounded-2xl border border-border bg-white p-10 text-center shadow-sm">
                        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                            <MailCheck className="h-8 w-8 text-primary" />
                        </div>
                        <h1 className="mt-6 font-display text-2xl font-bold text-slate-900">Revisa tu correo</h1>
                        <p className="mt-3 text-sm leading-relaxed text-slate-600">
                            Enviamos un enlace de verificación a <span className="font-semibold text-slate-900">{email}</span>.
                            Confírmalo para poder iniciar sesión con tu correo administrativo y tu contraseña.
                        </p>
                        <Link to="/login" className="mt-6 inline-block text-sm font-semibold text-primary hover:underline">
                            Volver a iniciar sesión
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background">
            <TopBar />

            <div className="mx-auto max-w-3xl px-5 pt-12 text-center">
                <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                    Registra tu negocio
                </h1>
                <p className="mx-auto mt-3 max-w-xl text-base text-slate-600">
                    Elige tu plan y crea la cuenta principal. Tu agente IA y tu dashboard quedan listos
                    después de un onboarding guiado.
                </p>
            </div>

            <form onSubmit={handleRegister} className="mx-auto max-w-6xl space-y-10 px-5 py-12">
                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-center text-sm font-medium text-red-700" role="alert">
                        {error}
                    </div>
                )}
                {catalogError && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center text-sm font-medium text-amber-800" role="alert">
                        {catalogError}
                    </div>
                )}

                {/* ---------------- 1 · Plan ---------------- */}
                <section className="space-y-6">
                    <SectionHeading
                        step="1"
                        title="Elige tu plan"
                        description="Precios mensuales con IVA incluido. Los excedentes de SQLs y WhatsApp se liquidan al cierre de cada período."
                    />
                    <div className="grid gap-5 md:grid-cols-3">
                        {plans.map((plan) => {
                            const selected = selectedPlan === plan.code;
                            return (
                                <button
                                    key={plan.code}
                                    type="button"
                                    onClick={() => setSelectedPlan(plan.code)}
                                    aria-pressed={selected}
                                    className={`relative flex flex-col rounded-2xl border-2 bg-white p-6 text-left shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                                        selected
                                            ? 'border-primary shadow-lg shadow-primary/10'
                                            : 'border-border hover:border-slate-300 hover:shadow-md'
                                    }`}
                                >
                                    {plan.isPopular && (
                                        <span className="absolute -top-3 left-6 rounded-full bg-[hsl(45,93%,58%)] px-3 py-0.5 font-display text-xs font-bold text-[#152252]">
                                            Más popular
                                        </span>
                                    )}
                                    <div className="flex items-center justify-between">
                                        <span className="font-display text-lg font-bold text-slate-900">{plan.name}</span>
                                        <span
                                            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                                                selected ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white'
                                            }`}
                                            aria-hidden
                                        >
                                            {selected && <Check className="h-4 w-4" />}
                                        </span>
                                    </div>
                                    <div className="mt-3 flex items-baseline gap-1.5">
                                        <span className="font-display text-4xl font-extrabold tracking-tight text-slate-900">
                                            {priceFormatter.format(plan.monthlyPriceUsd)}
                                        </span>
                                        <span className="text-sm text-slate-500">/mes · IVA incluido</span>
                                    </div>

                                    {/* Cuotas del plan: la razón de ser de cada precio */}
                                    <dl className="mt-5 grid grid-cols-2 divide-x divide-border overflow-hidden rounded-xl bg-secondary">
                                        <div className="px-4 py-3">
                                            <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                                <Target className="h-3 w-3" /> SQLs/mes
                                            </dt>
                                            <dd className="mt-0.5 font-display text-xl font-bold text-primary">
                                                {numberFormatter.format(plan.includedQualifiedLeads)}
                                            </dd>
                                            <dd className="text-[11px] text-slate-500">
                                                extra {priceFormatter.format(plan.extraLeadPriceUsd)} c/u
                                            </dd>
                                        </div>
                                        <div className="px-4 py-3">
                                            <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                                <MessageCircle className="h-3 w-3" /> WhatsApp
                                            </dt>
                                            <dd className="mt-0.5 font-display text-xl font-bold text-primary">
                                                {numberFormatter.format(plan.includedWhatsappMessages)}
                                            </dd>
                                            <dd className="text-[11px] text-slate-500">
                                                extra ${plan.extraWhatsappMessagePriceUsd.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')} c/u
                                            </dd>
                                        </div>
                                    </dl>

                                    <ul className="mt-5 space-y-2">
                                        {plan.features.map((feature) => (
                                            <li key={feature} className="flex items-start gap-2 text-sm text-slate-600">
                                                <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                                <span>{feature}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </button>
                            );
                        })}
                    </div>

                    {feeOptions.length > 0 && (
                        <div className="rounded-2xl border border-border bg-white p-5 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-6">
                            <div>
                                <Label htmlFor="feeOption" className="font-semibold text-slate-900">
                                    Onboarding inicial
                                </Label>
                                <p className="mt-0.5 text-sm text-slate-600">
                                    Pago único de configuración: tu agente IA, tu dashboard y la conexión de canales.
                                </p>
                            </div>
                            <select
                                id="feeOption"
                                value={selectedFeeOption}
                                onChange={(e) => setSelectedFeeOption(e.target.value)}
                                disabled={loading}
                                className="mt-3 w-full rounded-lg border border-input bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-ring sm:mt-0 sm:w-80"
                            >
                                {feeOptions.map((option) => (
                                    <option key={option.code} value={option.code}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </section>

                {/* ---------------- 2 · Datos del negocio ---------------- */}
                <section className="space-y-6">
                    <SectionHeading
                        step="2"
                        title="Datos del negocio"
                        description="Con estos datos emitimos tus facturas."
                    />
                    <div className="grid gap-5 rounded-2xl border border-border bg-white p-6 shadow-sm sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label htmlFor="businessName" className="text-slate-700">Nombre del negocio</Label>
                            <div className="relative">
                                <Building2 className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="businessName"
                                    placeholder="Mi Negocio S.A."
                                    disabled={loading}
                                    value={businessName}
                                    onChange={(e) => setBusinessName(e.target.value)}
                                    className="h-11 pl-10"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="ruc" className="text-slate-700">RUC</Label>
                            <div className="relative">
                                <FileText className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="ruc"
                                    inputMode="numeric"
                                    maxLength={13}
                                    placeholder="13 dígitos"
                                    disabled={loading}
                                    value={ruc}
                                    onChange={(e) => setRuc(e.target.value.replace(/\D/g, ''))}
                                    onBlur={handleRucBlur}
                                    className={`h-11 pl-10 ${rucError ? 'border-red-400 focus-visible:ring-red-400' : rucValidation?.valid ? 'border-emerald-400' : ''}`}
                                    required
                                />
                            </div>
                            {rucError && <p className="text-xs font-medium text-red-600">{rucError}</p>}
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="razonSocial" className="text-slate-700">Razón social</Label>
                            <div className="relative">
                                <Receipt className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="razonSocial"
                                    placeholder="Como aparece en el SRI"
                                    disabled={loading}
                                    value={razonSocial}
                                    onChange={(e) => setRazonSocial(e.target.value)}
                                    className="h-11 pl-10"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="telefono" className="text-slate-700">Teléfono</Label>
                            <div className="relative">
                                <Phone className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="telefono"
                                    type="tel"
                                    placeholder="0999999999"
                                    disabled={loading}
                                    value={telefono}
                                    onChange={(e) => setTelefono(e.target.value)}
                                    className="h-11 pl-10"
                                />
                            </div>
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="direccion" className="text-slate-700">Dirección</Label>
                            <div className="relative">
                                <MapPin className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="direccion"
                                    placeholder="Dirección fiscal del negocio"
                                    disabled={loading}
                                    value={direccion}
                                    onChange={(e) => setDireccion(e.target.value)}
                                    className="h-11 pl-10"
                                />
                            </div>
                        </div>
                    </div>
                </section>

                {/* ---------------- 3 · Cuenta y facturación ---------------- */}
                <section className="space-y-6">
                    <SectionHeading
                        step="3"
                        title="Cuenta y facturación"
                        description="Con el correo administrativo inicias sesión y recibes las notificaciones."
                    />
                    <div className="grid gap-5 rounded-2xl border border-border bg-white p-6 shadow-sm sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label htmlFor="email" className="text-slate-700">Correo administrativo</Label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="tu@negocio.com"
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
                            <Label htmlFor="billingEmail" className="text-slate-700">Correo de facturación</Label>
                            <div className="relative">
                                <Receipt className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="billingEmail"
                                    type="email"
                                    placeholder="Igual al administrativo si lo dejas vacío"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    disabled={loading}
                                    value={billingEmail}
                                    onChange={(e) => setBillingEmail(e.target.value)}
                                    className="h-11 pl-10"
                                />
                            </div>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="password" className="text-slate-700">Contraseña</Label>
                            <div className="relative">
                                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder="Mínimo 8 caracteres"
                                    disabled={loading}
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
                                    disabled={loading}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="h-11 pl-10"
                                    required
                                    minLength={8}
                                />
                            </div>
                        </div>
                    </div>
                </section>

                {/* ---------------- Resumen + CTA ---------------- */}
                <section className="rounded-2xl bg-[#152252] p-6 sm:flex sm:items-center sm:justify-between sm:gap-6">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-400">Tu selección</p>
                        <p className="mt-1 font-display text-xl font-bold text-white">
                            {currentPlan
                                ? `Plan ${currentPlan.name} — ${priceFormatter.format(currentPlan.monthlyPriceUsd)}/mes`
                                : 'Selecciona un plan'}
                        </p>
                        {currentFee && <p className="mt-0.5 text-sm text-slate-300">Onboarding: {currentFee.label}</p>}
                    </div>
                    <Button
                        type="submit"
                        size="lg"
                        disabled={loading || plans.length === 0}
                        className="mt-5 h-12 w-full bg-[hsl(45,93%,58%)] px-8 font-display text-base font-bold text-[#152252] hover:bg-[hsl(45,93%,52%)] sm:mt-0 sm:w-auto"
                    >
                        {loading ? (
                            <span className="flex items-center gap-2">
                                <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                                Creando cuenta...
                            </span>
                        ) : (
                            'Registrar negocio'
                        )}
                    </Button>
                </section>
            </form>
        </div>
    );
};

export default Register;
