import { useId, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
    ArrowLeft,
    ChevronRight,
    GraduationCap,
    Headphones,
    Loader2,
    Mail,
    Phone,
    Settings2,
    Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import {
    ONBOARDING_PHONE_COUNTRY_CODES,
    hasCoordinationErrors,
    normalizePhoneDigits,
    validateOnboardingCoordination,
    type OnboardingCoordinationErrors,
    type OnboardingCoordinationMethod,
} from "@/features/onboarding-bre/model/onboardingCoordination";
import { StepFrame } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { POLISHED_CARD_CLASS } from "@/features/onboarding-bre/ui/shared/wizardShared";

const ACCOMPANIMENT_ITEMS = [
    {
        number: "01",
        icon: Settings2,
        title: "Configuración inicial",
        text: "Orientación para preparar tu cuenta y los ajustes iniciales de la plataforma.",
    },
    {
        number: "02",
        icon: Workflow,
        title: "Tu funnel comercial",
        text: "Acompañamiento para comprender y organizar las etapas de seguimiento de tus leads.",
    },
    {
        number: "03",
        icon: GraduationCap,
        title: "Capacitación del equipo",
        text: "Una sesión de 1 hora para aprender a usar SimpliaLeads en tu operación diaria.",
    },
    {
        number: "04",
        icon: Headphones,
        title: "Soporte y seguimiento",
        text: "Una sesión de soporte de 30 minutos para resolver dudas durante la puesta en marcha.",
    },
] as const;

const ProgressHeader = ({ step }: { step: 1 | 2 }) => (
    <div className="mb-6 flex items-center gap-3 text-xs font-semibold text-muted-foreground" aria-label={`Paso ${step} de 2`}>
        <span className="shrink-0">Paso {step} de 2</span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-primary/10">
            <div
                className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
                style={{ width: step === 1 ? "50%" : "100%" }}
            />
        </div>
        <span className="w-9 text-right">{step === 1 ? "50%" : "100%"}</span>
    </div>
);

export const CoordinationStep = ({
    projectId,
    onCompleted,
}: {
    projectId: string;
    onCompleted: (project: OnboardingBreProjectV1) => void;
}) => {
    const phoneId = useId();
    const emailId = useId();
    const consentId = useId();
    const [screen, setScreen] = useState<1 | 2>(1);
    const [method, setMethod] = useState<OnboardingCoordinationMethod>("phone");
    const [countryCode, setCountryCode] = useState("+593");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [consent, setConsent] = useState(false);
    const [errors, setErrors] = useState<OnboardingCoordinationErrors>({});

    const saveMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveCoordinationRequest({
            projectId,
            method,
            countryCode: method === "phone" ? countryCode : null,
            phone: method === "phone" ? normalizePhoneDigits(phone) : null,
            email: method === "email" ? email.trim().toLowerCase() : null,
            consent,
        }),
        onSuccess: onCompleted,
    });

    const selectMethod = (next: OnboardingCoordinationMethod) => {
        setMethod(next);
        setConsent(false);
        setErrors({});
        saveMutation.reset();
    };

    if (screen === 1) {
        return (
            <StepFrame
                showHelp={false}
                wide
                copy={{
                    title: "Todo listo para poner tus leads en movimiento.",
                    purpose: "Conoce lo que contempla tu proceso de incorporación a SimpliaLeads. Te acompañamos en la configuración, capacitación y resolución de dudas para que tu equipo pueda empezar a usar la plataforma.",
                }}
            >
                <ProgressHeader step={1} />
                <div className="grid gap-3 md:grid-cols-2">
                    {ACCOMPANIMENT_ITEMS.map(({ number, icon: Icon, title, text }) => (
                        <Card key={number} className={`h-full ${POLISHED_CARD_CLASS}`}>
                            <CardContent className="flex gap-4 p-5">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Icon className="h-5 w-5" aria-hidden />
                                    <span className="sr-only">{number}</span>
                                </div>
                                <div>
                                    <p className="text-sm font-semibold text-[#071D4F]">{number}. {title}</p>
                                    <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
                <div className="mt-5 rounded-2xl border border-primary/20 bg-primary/5 px-5 py-4 text-sm leading-6 text-[#44336F]">
                    <strong>Incluye 2 sesiones de acompañamiento:</strong> una capacitación de 1 hora y una sesión de soporte de 30 minutos. El alcance específico de configuraciones e integraciones se confirma con Simplia.
                </div>
                <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                    <p className="text-xs text-muted-foreground">Siguiente paso: coordinemos tus sesiones.</p>
                    <Button type="button" size="lg" className="min-h-12" onClick={() => setScreen(2)}>
                        Continuar <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                </div>
            </StepFrame>
        );
    }

    const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const nextErrors = validateOnboardingCoordination({ method, countryCode, phone, email, consent });
        setErrors(nextErrors);
        if (hasCoordinationErrors(nextErrors)) return;
        saveMutation.mutate();
    };

    return (
        <StepFrame
            showHelp={false}
            copy={{
                title: method === "phone" ? "Déjanos tu número. Nosotros te contactamos." : "Déjanos tu correo. Nosotros te contactamos.",
                purpose: method === "phone"
                    ? "Comparte tu WhatsApp y el equipo de Simplia se pondrá en contacto contigo para coordinar tus sesiones de soporte y capacitación."
                    : "Comparte el correo en el que prefieres recibir la coordinación de tus sesiones de soporte y capacitación.",
            }}
        >
            <ProgressHeader step={2} />
            <form className="mx-auto max-w-xl space-y-5" onSubmit={submit} noValidate>
                {method === "phone" ? (
                    <div className="space-y-2">
                        <Label htmlFor={phoneId}>Número de WhatsApp</Label>
                        <div className={`flex overflow-hidden rounded-[11px] border bg-white shadow-sm transition-[border-color,box-shadow] focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-ring/20 ${errors.phone ? "border-destructive" : "border-input"}`}>
                            <select
                                aria-label="Código de país"
                                value={countryCode}
                                onChange={(event) => setCountryCode(event.target.value)}
                                className="min-h-11 w-[148px] shrink-0 border-r border-border bg-muted/30 px-3 text-sm font-medium text-[#071D4F] outline-none"
                            >
                                {ONBOARDING_PHONE_COUNTRY_CODES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                            </select>
                            <input
                                id={phoneId}
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel-national"
                                value={phone}
                                onChange={(event) => setPhone(event.target.value)}
                                placeholder="099 999 9999"
                                aria-invalid={Boolean(errors.phone)}
                                aria-describedby={errors.phone ? `${phoneId}-error` : undefined}
                                className="min-h-11 min-w-0 flex-1 px-3.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
                            />
                        </div>
                        {errors.phone && <p id={`${phoneId}-error`} className="text-sm text-destructive">{errors.phone}</p>}
                        <button type="button" className="text-xs font-medium text-primary underline-offset-4 hover:underline" onClick={() => selectMethod("email")}>
                            ¿Prefieres coordinar por correo electrónico?
                        </button>
                    </div>
                ) : (
                    <div className="space-y-2">
                        <Label htmlFor={emailId}>Correo para la coordinación</Label>
                        <Input
                            id={emailId}
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder="tu@empresa.com"
                            aria-invalid={Boolean(errors.email)}
                            aria-describedby={errors.email ? `${emailId}-error` : undefined}
                        />
                        {errors.email && <p id={`${emailId}-error`} className="text-sm text-destructive">{errors.email}</p>}
                        <button type="button" className="text-xs font-medium text-primary underline-offset-4 hover:underline" onClick={() => selectMethod("phone")}>
                            Prefiero compartir mi número de WhatsApp
                        </button>
                    </div>
                )}

                <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/20 p-4">
                    <Checkbox
                        id={consentId}
                        checked={consent}
                        onCheckedChange={(checked) => setConsent(checked === true)}
                        aria-invalid={Boolean(errors.consent)}
                        aria-describedby={errors.consent ? `${consentId}-error` : undefined}
                    />
                    <div>
                        <Label htmlFor={consentId} className="cursor-pointer text-sm font-normal leading-6 text-muted-foreground">
                            Autorizo a Simplia a contactarme por {method === "phone" ? "este número" : "este correo"} para coordinar las sesiones de onboarding, soporte y capacitación.
                        </Label>
                        {errors.consent && <p id={`${consentId}-error`} className="mt-1 text-sm text-destructive">{errors.consent}</p>}
                    </div>
                </div>

                {saveMutation.isError && (
                    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                        {saveMutation.error instanceof Error ? saveMutation.error.message : "No pudimos guardar tu solicitud. Inténtalo nuevamente."}
                    </div>
                )}

                <Button type="submit" size="lg" className="min-h-12 w-full" disabled={saveMutation.isPending}>
                    {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : method === "phone" ? <Phone className="mr-2 h-4 w-4" /> : <Mail className="mr-2 h-4 w-4" />}
                    Solicitar coordinación
                </Button>
                <p className="text-center text-xs leading-5 text-muted-foreground">No necesitas escoger una fecha ahora. Nuestro equipo se pondrá en contacto contigo.</p>
                <Button type="button" variant="ghost" className="min-h-11 w-full" onClick={() => setScreen(1)} disabled={saveMutation.isPending}>
                    <ArrowLeft className="mr-2 h-4 w-4" /> Volver
                </Button>
            </form>
        </StepFrame>
    );
};

