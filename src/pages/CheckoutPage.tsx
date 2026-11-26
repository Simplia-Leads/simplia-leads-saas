import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, Check, CreditCard, FileText, Loader2, Mail, MapPin, MessageCircle, Phone, Receipt, ShieldCheck, Tag, Target, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { validateTaxId } from "@/domain/billing/taxId";
import { computeCheckoutCharges } from "@/domain/billing/checkoutPricing";
import { TERMS_ACCEPTANCE_CHECKBOX_TEXT } from "@/domain/billing/termsAcceptance";
import {
    firstIncompleteCheckoutStep,
    isCheckoutStepComplete,
    missingCheckoutRequirements,
    nextCheckoutStep,
    type CheckoutStepId,
    type CheckoutStepState,
} from "@/domain/billing/checkoutSteps";
import { TaxIdField } from "@/shared/ui/billing/TaxIdField";
import { fileToBase64, paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import type { BillingCycle } from "@/features/payments-onboarding/model/types";
import { CheckoutSection } from "@/features/payments-onboarding/ui/CheckoutSection";
import { TermsDocumentDialog } from "@/features/payments-onboarding/ui/TermsDocumentDialog";
import { useAuth } from "@/context/useAuth";
import { PublicAccessHeader, publicPrimaryButtonClass, publicWideContainerClass } from "@/shared/ui/public-access/PublicAccessShell";

const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const numberFormatter = new Intl.NumberFormat("es-EC");

const TopBar = ({ trialConversion = false }: { trialConversion?: boolean }) => (
    <PublicAccessHeader>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#5F6F8C]">
                <Link to="/checkout/status" className="font-semibold text-[#773AFB] underline-offset-4 hover:underline">
                    Consultar estado de pago
                </Link>
                {trialConversion ? (
                    <Link to="/" className="font-semibold text-[#071D4F] underline-offset-4 hover:underline">Volver al dashboard</Link>
                ) : (
                    <span>
                        ¿Ya tienes cuenta?{" "}
                        <Link to="/login" className="font-semibold text-[#071D4F] underline-offset-4 hover:underline">
                            Iniciar sesión
                        </Link>
                    </span>
                )}
            </div>
    </PublicAccessHeader>
);

const fileList = (files: FileList | null) => Array.from(files ?? []).slice(0, 3);

const RequiredMark = () => <span className="ml-0.5 text-red-600" aria-hidden="true">*</span>;

const stepDomId = (step: CheckoutStepId) => `checkout-step-${step}`;

// --- PayPhone Cajita (pago con tarjeta client-side, puente ante el geo-bloqueo) ---------------
// La Cajita renderiza el formulario de pago en el navegador del cliente (IP de Ecuador), así el
// pago y la confirmación no salen de nuestro servidor en la nube (geo-bloqueado). Ver SL-PMO-003.
declare global {
    interface Window {
        PPaymentButtonBox?: new (config: Record<string, unknown>) => { render: (elementId: string) => void };
    }
}

const CAJITA_JS = "https://cdn.payphonetodoesposible.com/box/v2.0/payphone-payment-box.js";
const CAJITA_CSS = "https://cdn.payphonetodoesposible.com/box/v2.0/payphone-payment-box.css";

const loadCajitaSdk = () =>
    new Promise<void>((resolve, reject) => {
        if (window.PPaymentButtonBox) return resolve();
        if (!document.querySelector(`link[href="${CAJITA_CSS}"]`)) {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = CAJITA_CSS;
            document.head.appendChild(link);
        }
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${CAJITA_JS}"]`);
        if (existing) {
            existing.addEventListener("load", () => resolve());
            existing.addEventListener("error", () => reject(new Error("No se pudo cargar el pago con tarjeta.")));
            if (window.PPaymentButtonBox) resolve();
            return;
        }
        const script = document.createElement("script");
        script.src = CAJITA_JS;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("No se pudo cargar el pago con tarjeta."));
        document.body.appendChild(script);
    });

const CheckoutPage = ({ mode = "legacy", embedded = false }: { mode?: "legacy" | "trial"; embedded?: boolean }) => {
    const isTrialConversion = mode === "trial";
    const { accessState, refreshAccessState } = useAuth();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const discountCode = searchParams.get("discount")?.trim() || "";
    const [discountDraft, setDiscountDraft] = useState(discountCode);
    const catalogQuery = useQuery({
        queryKey: ["payments-onboarding", "catalog", discountCode],
        queryFn: () => paymentsOnboardingClient.getCheckoutCatalog(discountCode),
    });

    const catalog = catalogQuery.data;
    const [selectedPlanCode, setSelectedPlanCode] = useState("");
    const [selectedFeeCode, setSelectedFeeCode] = useState("");
    const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
    const [businessName, setBusinessName] = useState("");
    const [taxId, setTaxId] = useState("");
    const [taxIdCountry, setTaxIdCountry] = useState("EC");
    const [razonSocial, setRazonSocial] = useState("");
    const [direccion, setDireccion] = useState("");
    const [telefono, setTelefono] = useState("");
    const [adminEmail, setAdminEmail] = useState("");
    const [billingEmail, setBillingEmail] = useState("");
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [termsRead, setTermsRead] = useState(false);
    const [termsDialogOpen, setTermsDialogOpen] = useState(false);
    const [proofFiles, setProofFiles] = useState<File[]>([]);
    const [comment, setComment] = useState("");
    const [paymentMethod, setPaymentMethod] = useState<"manual_bank" | "payphone">("manual_bank");
    const [cajitaConfig, setCajitaConfig] = useState<Record<string, unknown> | null>(null);
    // Acordeón: un solo paso abierto a la vez. `null` = todos cerrados (el cliente
    // puede plegar el que está viendo para ver el resumen completo del formulario).
    const [openStep, setOpenStep] = useState<CheckoutStepId | null>("plan");

    // Cuando ya tenemos la config de la Cajita, cargamos el SDK y renderizamos el widget en #pp-button.
    useEffect(() => {
        if (!cajitaConfig) return;
        let cancelled = false;
        loadCajitaSdk()
            .then(() => {
                if (cancelled || !window.PPaymentButtonBox) return;
                try {
                    new window.PPaymentButtonBox(cajitaConfig).render("pp-button");
                } catch {
                    toast.error("No se pudo mostrar el formulario de tarjeta. Intenta de nuevo.");
                }
            })
            .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo cargar el pago con tarjeta."));
        return () => {
            cancelled = true;
        };
    }, [cajitaConfig]);

    // La Cajita se inyecta por id dentro del paso 4: si el acordeón lo cerrara, el
    // cliente se quedaría a medio pago sin formulario visible.
    useEffect(() => {
        if (cajitaConfig) setOpenStep("payment");
    }, [cajitaConfig]);

    useEffect(() => {
        if (!catalog) return;
        const popular = catalog.plans.find((plan) => plan.isPopular) ?? catalog.plans[0];
        if (popular) setSelectedPlanCode((current) => current || popular.code);
        const requiredFeeCode = catalog.discount?.onboardingFeeOptionCode;
        if (requiredFeeCode && catalog.onboardingFeeOptions.some((fee) => fee.code === requiredFeeCode)) {
            setSelectedFeeCode(requiredFeeCode);
        } else if (catalog.onboardingFeeOptions[0]) {
            setSelectedFeeCode((current) => current || catalog.onboardingFeeOptions[0].code);
        }
    }, [catalog]);

    useEffect(() => {
        if (!isTrialConversion || !accessState) return;
        setBusinessName(accessState.businessName ?? "");
        // No tax id prefill: the free trial no longer collects one
        // (docs/business/SL-PMO-012), so a trial conversion is the FIRST time
        // this business types it — unlike businessName/adminEmail below,
        // which the trial DID verify and stay disabled in the form.
        setAdminEmail(accessState.adminEmail ?? "");
        setBillingEmail((current) => current || accessState.adminEmail || "");
    }, [accessState, isTrialConversion]);

    const currentPlan = catalog?.plans.find((plan) => plan.code === selectedPlanCode) ?? null;
    const currentFee = catalog?.onboardingFeeOptions.find((fee) => fee.code === selectedFeeCode) ?? null;
    // Mismo cálculo que las <option> del select de onboarding: con override, el
    // label mostrado en el Resumen debe decir el monto real de la cuota (p. ej.
    // "$150"), no el de lista del catálogo (p. ej. "$450") que trae `fee.label`.
    const currentFeeOverride = currentFee ? catalog?.discount?.onboardingFeeOverrides?.[currentFee.code] : undefined;
    const currentFeeLabel = !currentFee
        ? "—"
        : currentFeeOverride !== undefined
            ? currentFee.payments > 1
                ? `${currentFee.payments} pagos de ${money.format(currentFeeOverride)} + IVA cada uno`
                : `1 pago único de ${money.format(currentFeeOverride)} + IVA`
            : currentFee.code === catalog?.discount?.onboardingFeeOptionCode && catalog.discount.onboardingPriceUsd !== null
                ? `1 pago promocional de ${money.format(catalog.discount.onboardingPriceUsd)} + IVA`
                : currentFee.label;
    // Espejo exacto de la math que el backend usa en createCheckoutIntent (computeCheckoutCharges,
    // src/domain/billing/checkoutPricing.ts), incluido el descuento resuelto server-side cuando el
    // checkout se abre con ?discount=CODIGO — así el preview coincide con lo que de verdad se cobra.
    const charges = useMemo(() => {
        if (!currentPlan || !currentFee) return null;
        return computeCheckoutCharges({
            billingCycle,
            monthlyPriceUsd: currentPlan.monthlyPriceUsd,
            annualPriceUsd: currentPlan.annualPriceUsd ?? undefined,
            annualDiscountPercent: currentPlan.annualDiscountPercent,
            onboardingFee: { code: currentFee.code, amountUsd: currentFee.amountUsd, plusIva: currentFee.plusIva },
            ivaRate: catalog?.ivaRate ?? 0.15,
            discount: catalog?.discount
                ? {
                    discountType: catalog.discount.discountType,
                    value: catalog.discount.value,
                    appliesTo: catalog.discount.appliesTo,
                    onboardingPriceUsd: catalog.discount.onboardingPriceUsd,
                    recurringPlanDiscountPercent: catalog.discount.recurringPlanDiscountPercent,
                    onboardingFeeOverrides: catalog.discount.onboardingFeeOverrides,
                }
                : null,
        });
    }, [currentPlan, currentFee, billingCycle, catalog?.ivaRate, catalog?.discount]);
    const totalEstimate = charges?.totalUsd ?? 0;
    // El tercer componente de discountAmountUsd (además del descuento del plan y del
    // onboarding, ya separados): el % o monto fijo "clásico" que usan SIMPLIA100,
    // PRODESEG4 y PAYPHONE1 sobre subscriptionAmount+onboardingAmount+onboardingTax.
    // Se deriva en vez de tocar computeCheckoutCharges porque el Resumen es el único
    // lugar que necesita las tres líneas por separado.
    const legacyDiscountAmountUsd = charges
        ? Math.max(0, charges.discountAmountUsd - charges.recurringDiscountAmountUsd - charges.onboardingDiscountAmountUsd)
        : 0;
    // Total $0 por un código (SIMPLIA100, PRODESEG4…): no se pide método ni comprobante.
    // El servidor vuelve a verificar el $0 en confirm_zero_total_checkout.
    const zeroTotal = Boolean(catalog?.discount) && Boolean(charges) && totalEstimate === 0;

    // Modelo de pasos (puro, `src/domain/billing/checkoutSteps.ts`). Sustituye a la
    // validación nativa del navegador: un input `required` dentro de un paso plegado
    // (display:none) bloquea el submit sin mostrar mensaje alguno, así que el <form>
    // va `noValidate` y aquí decidimos qué falta y a qué paso hay que volver.
    const stepState: CheckoutStepState = useMemo(() => ({
        planCode: selectedPlanCode,
        onboardingFeeCode: selectedFeeCode,
        businessName,
        taxIdValid: validateTaxId(taxId, taxIdCountry).valid,
        razonSocial,
        telefono,
        direccion,
        adminEmail,
        acceptedTerms,
        paymentMethod,
        proofFileCount: proofFiles.length,
        zeroTotal,
    }), [
        zeroTotal,
        selectedPlanCode,
        selectedFeeCode,
        businessName,
        taxId,
        taxIdCountry,
        razonSocial,
        telefono,
        direccion,
        adminEmail,
        acceptedTerms,
        paymentMethod,
        proofFiles.length,
    ]);
    const missingRequirements = useMemo(() => missingCheckoutRequirements(stepState), [stepState]);
    const isStepComplete = (step: CheckoutStepId) => isCheckoutStepComplete(step, stepState);

    const createInitialCheckout = async () => {
        const shared = {
            taxId: taxId.trim(),
            taxIdCountry,
            razonSocial: razonSocial.trim(),
            direccion: direccion.trim(),
            telefono: telefono.trim(),
            billingEmail: billingEmail.trim(),
            planCode: selectedPlanCode,
            billingCycle,
            onboardingFeeOptionCode: selectedFeeCode,
            discountCode: discountCode || undefined,
        };
        if (isTrialConversion) {
            return paymentsOnboardingClient.startTrialConversionCheckout(shared);
        }
        return paymentsOnboardingClient.createCheckoutIntent({
            ...shared,
            businessName: businessName.trim(),
            adminEmail: adminEmail.trim(),
        });
    };

    const submitMutation = useMutation({
        mutationFn: async () => {
            if (!catalog || !currentPlan || !currentFee) throw new Error("Selecciona plan y onboarding.");
            const taxIdValidation = validateTaxId(taxId, taxIdCountry);
            if (!taxIdValidation.valid) throw new Error(taxIdValidation.error ?? "Número de identificación inválido.");
            if (!telefono.trim()) throw new Error("Ingresa un teléfono de contacto.");
            if (!direccion.trim()) throw new Error("Ingresa la dirección fiscal.");
            if (!acceptedTerms) throw new Error("Debes aceptar los Términos y Condiciones.");
            if (!proofFiles.length) throw new Error("Sube al menos un comprobante.");
            if (proofFiles.length > 3) throw new Error("Solo puedes subir hasta 3 comprobantes.");

            let checkout = await createInitialCheckout();
            if (!checkout.token) throw new Error("No se recibió token de checkout.");
            const token = checkout.token;
            checkout = await paymentsOnboardingClient.acceptTerms(token, catalog.terms.id);
            checkout = await paymentsOnboardingClient.createManualBankPayment(token);
            for (const file of proofFiles) {
                const fileBase64 = await fileToBase64(file);
                checkout = await paymentsOnboardingClient.uploadPaymentProof({
                    token,
                    fileName: file.name,
                    contentType: file.type,
                    fileBase64,
                    comment: comment.trim() || undefined,
                });
            }
            checkout = await paymentsOnboardingClient.submitPaymentForReview(token);
            return { token, checkout };
        },
        onSuccess: ({ token }) => {
            void refreshAccessState();
            toast.success("Comprobante enviado. También enviamos un enlace de seguimiento a tu correo.");
            navigate(`/checkout/status/${token}`, { replace: true });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo enviar el pago."),
    });

    const zeroTotalMutation = useMutation({
        mutationFn: async () => {
            if (!catalog || !currentPlan || !currentFee) throw new Error("Selecciona plan y onboarding.");
            if (!acceptedTerms) throw new Error("Debes aceptar los Términos y Condiciones.");
            let checkout = await createInitialCheckout();
            if (!checkout.token) throw new Error("No se recibió token de checkout.");
            const token = checkout.token;
            checkout = await paymentsOnboardingClient.acceptTerms(token, catalog.terms.id);
            checkout = await paymentsOnboardingClient.confirmZeroTotalCheckout(token);
            return { token, checkout };
        },
        onSuccess: ({ token }) => {
            void refreshAccessState();
            toast.success(isTrialConversion ? "Listo: tu plan quedó activo sin costo." : "Listo: te enviamos el enlace para crear tu cuenta.");
            navigate(`/checkout/status/${token}`, { replace: true });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo confirmar."),
    });

    const payphoneMutation = useMutation({
        mutationFn: async () => {
            if (!catalog || !currentPlan || !currentFee) throw new Error("Selecciona plan y onboarding.");
            const taxIdValidation = validateTaxId(taxId, taxIdCountry);
            if (!taxIdValidation.valid) throw new Error(taxIdValidation.error ?? "Número de identificación inválido.");
            if (!telefono.trim()) throw new Error("Ingresa un teléfono de contacto.");
            if (!direccion.trim()) throw new Error("Ingresa la dirección fiscal.");
            if (!acceptedTerms) throw new Error("Debes aceptar los Términos y Condiciones.");

            const checkout = await createInitialCheckout();
            if (!checkout.token) throw new Error("No se recibió token de checkout.");
            const token = checkout.token;
            await paymentsOnboardingClient.acceptTerms(token, catalog.terms.id);
            const { cajita } = await paymentsOnboardingClient.preparePayphoneCajita(token);
            if (!cajita?.token || !cajita?.clientTransactionId) throw new Error("No se pudo iniciar el pago con tarjeta.");
            return { cajita, token };
        },
        onSuccess: ({ cajita, token }) => {
            // El token de PayPhone y la referencia se guardan para el Confirm client-side al volver
            // (sobrevive el redirect de la Cajita). Guardamos DOS claves: por token de checkout (cuando
            // PayPhone respeta nuestro responseUrl con token) y por clientTransactionId (que PayPhone
            // SIEMPRE devuelve, aunque use la "Url de respuesta" estática de su panel sin el token).
            const clientTransactionId = String(cajita.clientTransactionId ?? "");
            try {
                sessionStorage.setItem(
                    `pp_cajita_${token}`,
                    JSON.stringify({ token: cajita.token, clientTransactionId }),
                );
                if (clientTransactionId) {
                    sessionStorage.setItem(
                        `pp_cajita_tx_${clientTransactionId}`,
                        JSON.stringify({ ppToken: cajita.token, checkoutToken: token }),
                    );
                }
            } catch {
                /* sessionStorage no disponible: el confirm caerá al webhook */
            }
            setCajitaConfig(cajita);
            toast.success("Completa el pago con tu tarjeta en el recuadro seguro.");
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo iniciar el pago con tarjeta."),
    });

    if (catalogQuery.isLoading) {
        return (
            <div className={`flex items-center justify-center ${embedded ? 'min-h-64 rounded-xl bg-muted/35' : 'public-access-theme min-h-screen bg-[#F5F5F8]'}`}>
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
        );
    }

    if (catalogQuery.error || !catalog) {
        return (
            <div className={embedded ? 'rounded-xl bg-muted/35' : 'public-access-theme min-h-screen bg-[#F5F5F8]'}>
                {!embedded && <TopBar trialConversion={isTrialConversion} />}
                <div className={`mx-auto max-w-2xl px-5 ${embedded ? 'py-8' : 'py-16'}`}>
                    <Alert variant="destructive">
                        <AlertTitle>No se pudo cargar el checkout</AlertTitle>
                        <AlertDescription>{catalogQuery.error instanceof Error ? catalogQuery.error.message : "Intenta nuevamente."}</AlertDescription>
                    </Alert>
                </div>
            </div>
        );
    }

    const annualEnabled = Boolean(catalog.annualPlanSettings.enabled);
    const payphoneEnabled = (catalog.paymentProvider?.online ?? []).includes("payphone");
    const isSubmitting = submitMutation.isPending || payphoneMutation.isPending || zeroTotalMutation.isPending;
    const bankAccounts = catalog.bankAccounts.length > 0
        ? catalog.bankAccounts
        : catalog.bankAccount
            ? [catalog.bankAccount]
            : [];

    const openStepAndScroll = (step: CheckoutStepId) => {
        setOpenStep(step);
        // El scroll va en el siguiente frame: el paso todavía está plegado cuando se
        // llama, así que su altura final aún no existe.
        requestAnimationFrame(() => {
            document.getElementById(stepDomId(step))?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    };

    const toggleStep = (step: CheckoutStepId) => {
        if (openStep === step) {
            setOpenStep(null);
            return;
        }
        openStepAndScroll(step);
    };

    const applyDiscountCode = () => {
        const nextCode = discountDraft.trim().toUpperCase();
        const nextParams = new URLSearchParams(searchParams);
        if (nextCode) nextParams.set("discount", nextCode);
        else nextParams.delete("discount");
        setSearchParams(nextParams, { replace: true });
    };

    /** "Continuar": valida sólo ese paso y abre el siguiente. */
    const continueFromStep = (step: CheckoutStepId) => {
        const pending = missingRequirements.find((requirement) => requirement.step === step);
        if (pending) {
            toast.error(`Falta completar: ${pending.label}`);
            return;
        }
        const next = nextCheckoutStep(step);
        if (next) openStepAndScroll(next);
    };

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (isSubmitting) return;
        const blocking = firstIncompleteCheckoutStep(stepState);
        if (blocking) {
            const pending = missingRequirements.find((requirement) => requirement.step === blocking);
            openStepAndScroll(blocking);
            toast.error(pending ? `Falta completar: ${pending.label}` : "Completa los datos pendientes.");
            return;
        }
        if (zeroTotal) zeroTotalMutation.mutate();
        else if (paymentMethod === "payphone") payphoneMutation.mutate();
        else submitMutation.mutate();
    };

    const cycleLabel = billingCycle === "annual" ? "Anual" : "Mensual";
    const planSummary = currentPlan
        ? `${currentPlan.name} · ${cycleLabel}${currentFee ? ` · ${currentFee.label}` : ""} · ${money.format(totalEstimate)}`
        : "Elige tu plan";
    const billingSummary = isStepComplete("billing")
        ? `${razonSocial.trim() || businessName.trim()}${taxId.trim() ? ` · ${taxId.trim()}` : ""}`
        : "Nombre, identificación fiscal, teléfono, dirección y correo";
    const termsSummary = acceptedTerms
        ? `Aceptados · versión ${catalog.terms.version}`
        : "Pendiente: sin aceptarlos no puedes pagar";
    const paymentSummary = zeroTotal ? "Sin pago: el descuento cubre el total" : paymentMethod === "payphone"
        ? (cajitaConfig ? "Tarjeta · completa el pago en el recuadro seguro" : "Tarjeta de crédito o débito")
        : proofFiles.length > 0
            ? `Transferencia bancaria · ${proofFiles.length} ${proofFiles.length === 1 ? "comprobante" : "comprobantes"}`
            : "Transferencia bancaria · falta el comprobante";

    return (
        <div className={embedded ? 'bg-transparent' : 'public-access-theme min-h-screen bg-[#F5F5F8]'}>
            {!embedded && <TopBar trialConversion={isTrialConversion} />}
            <main className={embedded ? "px-0 py-0" : `${publicWideContainerClass} py-10`}>
                <div className="mb-8 text-center">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-primary">{isTrialConversion ? "Activación de plan" : "Pago inicial"}</p>
                    <h1 className="mt-2 font-display text-4xl font-bold tracking-tight text-foreground">
                        {isTrialConversion ? "Elige tu plan y conserva tu operación" : "Empieza con SimpliaLeads"}
                    </h1>
                    <p className="mx-auto mt-3 max-w-2xl text-muted-foreground">
                        {isTrialConversion
                            ? "Tu negocio y tu correo ya están verificados. Completa los datos fiscales y elige transferencia o tarjeta para comenzar el período pagado."
                            : "Primero registramos tu pago y T&C. Cuando Simplia apruebe el comprobante podrás crear tu cuenta y continuar con la configuración inicial."}
                    </p>
                </div>

                <form
                    noValidate
                    className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-8"
                    onSubmit={handleSubmit}
                >
                    <div className="space-y-4">
                        <CheckoutSection
                            id={stepDomId("plan")}
                            stepNumber={1}
                            title="Plan y onboarding"
                            icon={<Target className="h-5 w-5 text-primary" />}
                            open={openStep === "plan"}
                            complete={isStepComplete("plan")}
                            description={<>Elige el plan mensual o anual y la modalidad del onboarding inicial. <RequiredMark /></>}
                            summary={planSummary}
                            onToggle={() => toggleStep("plan")}
                            footer={
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                                    <p className="text-sm text-muted-foreground">
                                        Total inicial estimado <strong className="text-foreground">{money.format(totalEstimate)}</strong>
                                    </p>
                                    <Button type="button" onClick={() => continueFromStep("plan")}>
                                        Continuar
                                        <ArrowRight className="ml-2 h-4 w-4" />
                                    </Button>
                                </div>
                            }
                        >
                            <div className="grid gap-4 md:grid-cols-3">
                                {catalog.plans.map((plan) => {
                                    const selected = plan.code === selectedPlanCode;
                                    const recurringPercent = catalog.discount?.recurringPlanDiscountPercent ?? 0;
                                    const promotionalMonthlyPrice = Math.round(plan.monthlyPriceUsd * (1 - recurringPercent / 100) * 100) / 100;
                                    return (
                                        <button
                                            key={plan.code}
                                            type="button"
                                            onClick={() => setSelectedPlanCode(plan.code)}
                                            className={`rounded-2xl border-2 bg-white p-5 text-left transition ${selected ? "border-primary shadow-lg shadow-primary/10" : "border-border hover:border-primary/40"}`}
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="font-display text-lg font-bold">{plan.name}</span>
                                                {selected && <Check className="h-5 w-5 text-primary" />}
                                            </div>
                                            {recurringPercent > 0 ? (
                                                <div className="mt-2">
                                                    <p className="text-sm text-muted-foreground line-through">{money.format(plan.monthlyPriceUsd)}</p>
                                                    <p className="font-display text-3xl font-extrabold text-emerald-700">{money.format(promotionalMonthlyPrice)}</p>
                                                </div>
                                            ) : (
                                                <p className="mt-2 font-display text-3xl font-extrabold">{money.format(plan.monthlyPriceUsd)}</p>
                                            )}
                                            <p className="text-xs text-muted-foreground">mensual · IVA incluido</p>
                                            <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                                                {(() => {
                                                    const leadsOverride = catalog.discount?.planLeadsOverrides?.[plan.code.toLowerCase()];
                                                    return leadsOverride !== undefined ? (
                                                        <span>
                                                            <span className="line-through opacity-50">{numberFormatter.format(plan.includedQualifiedLeads)}</span>
                                                            {" "}<span className="font-semibold text-emerald-700">{numberFormatter.format(leadsOverride)}</span> SQLs
                                                        </span>
                                                    ) : (
                                                        <span>{numberFormatter.format(plan.includedQualifiedLeads)} SQLs</span>
                                                    );
                                                })()}
                                                <span>{numberFormatter.format(plan.includedWhatsappMessages)} WhatsApp</span>
                                            </div>
                                            {plan.annualDiscountPercent > 0 && (
                                                <p className="mt-3 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                                                    Anual -{plan.annualDiscountPercent}%
                                                </p>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                            {annualEnabled && (
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <button type="button" onClick={() => setBillingCycle("monthly")} className={`rounded-xl border p-4 text-left ${billingCycle === "monthly" ? "border-primary bg-primary/5" : "border-border bg-white"}`}>
                                        <p className="font-semibold">Mensual</p>
                                        <p className="text-sm text-muted-foreground">Primer mes + onboarding inicial.</p>
                                    </button>
                                    <button type="button" onClick={() => setBillingCycle("annual")} className={`rounded-xl border p-4 text-left ${billingCycle === "annual" ? "border-primary bg-primary/5" : "border-border bg-white"}`}>
                                        <p className="font-semibold">Anual</p>
                                        <p className="text-sm text-muted-foreground">12 meses con descuento parametrizable.</p>
                                    </button>
                                </div>
                            )}
                            <div className="space-y-2">
                                <Label htmlFor="onboardingFee">Onboarding inicial <RequiredMark /></Label>
                                <select
                                    id="onboardingFee"
                                    value={selectedFeeCode}
                                    onChange={(event) => setSelectedFeeCode(event.target.value)}
                                    disabled={Boolean(catalog.discount?.onboardingFeeOptionCode)}
                                    className="h-11 w-full rounded-md border border-input bg-white px-3 text-sm"
                                >
                                    {catalog.onboardingFeeOptions
                                        .filter((fee) => {
                                            const overrides = catalog.discount?.onboardingFeeOverrides;
                                            return !overrides || Object.keys(overrides).length === 0 || Object.prototype.hasOwnProperty.call(overrides, fee.code);
                                        })
                                        .map((fee) => {
                                            const override = catalog.discount?.onboardingFeeOverrides?.[fee.code];
                                            const label = override !== undefined
                                                ? fee.payments > 1
                                                    ? `${fee.payments} pagos de ${money.format(override)} + IVA cada uno`
                                                    : `1 pago único de ${money.format(override)} + IVA`
                                                : fee.code === catalog.discount?.onboardingFeeOptionCode && catalog.discount.onboardingPriceUsd !== null
                                                    ? `1 pago promocional de ${money.format(catalog.discount.onboardingPriceUsd)} + IVA`
                                                    : fee.label;
                                            return (
                                                <option key={fee.code} value={fee.code}>
                                                    {label}
                                                </option>
                                            );
                                        })}
                                </select>
                            </div>
                            <div className="space-y-2 rounded-xl border bg-muted/25 p-4">
                                <Label htmlFor="discountCode">Código promocional</Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="discountCode"
                                        value={discountDraft}
                                        onChange={(event) => setDiscountDraft(event.target.value.toUpperCase())}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") {
                                                event.preventDefault();
                                                applyDiscountCode();
                                            }
                                        }}
                                        placeholder="Escribe tu código"
                                    />
                                    <Button type="button" variant="outline" onClick={applyDiscountCode} disabled={catalogQuery.isFetching}>
                                        {catalogQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Tag className="mr-2 h-4 w-4" />}
                                        Aplicar
                                    </Button>
                                </div>
                                {discountCode && catalog.discount && (
                                    <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                                        <p className="font-semibold">Código {catalog.discount.code} aplicado</p>
                                        <p>
                                            {catalog.discount.onboardingFeeOverrides && Object.keys(catalog.discount.onboardingFeeOverrides).length > 0
                                                ? `Onboarding: ${catalog.onboardingFeeOptions
                                                    .filter((fee) => Object.prototype.hasOwnProperty.call(catalog.discount!.onboardingFeeOverrides!, fee.code))
                                                    .map((fee) => {
                                                        const amount = catalog.discount!.onboardingFeeOverrides![fee.code];
                                                        return fee.payments > 1
                                                            ? `${fee.payments} pagos de ${money.format(amount)} + IVA`
                                                            : `${money.format(amount)} + IVA en un pago`;
                                                    })
                                                    .join(" o ")}. `
                                                : catalog.discount.onboardingPriceUsd !== null
                                                    ? `Onboarding a ${money.format(catalog.discount.onboardingPriceUsd)} antes de IVA. `
                                                    : ""}
                                            {catalog.discount.recurringPlanDiscountPercent > 0
                                                ? `${catalog.discount.recurringPlanDiscountPercent}% de descuento permanente sobre la base del plan.`
                                                : catalog.discount.label}
                                        </p>
                                    </div>
                                )}
                                {discountCode && !catalog.discount && !catalogQuery.isFetching && (
                                    <p className="text-xs font-semibold text-red-600">
                                        El código &quot;{discountCode}&quot; no existe, no está activo o agotó sus usos.
                                    </p>
                                )}
                            </div>
                        </CheckoutSection>

                        <CheckoutSection
                            id={stepDomId("billing")}
                            stepNumber={2}
                            title="Datos de facturación"
                            icon={<Building2 className="h-5 w-5 text-primary" />}
                            open={openStep === "billing"}
                            complete={isStepComplete("billing")}
                            description={<>Los campos marcados con <RequiredMark /> son obligatorios para validar el pago y emitir la factura.</>}
                            summary={billingSummary}
                            onToggle={() => toggleStep("billing")}
                            footer={
                                <div className="flex justify-end border-t pt-4">
                                    <Button type="button" onClick={() => continueFromStep("billing")}>
                                        Continuar
                                        <ArrowRight className="ml-2 h-4 w-4" />
                                    </Button>
                                </div>
                            }
                        >
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="businessName">Nombre comercial <RequiredMark /></Label>
                                    <Input id="businessName" value={businessName} onChange={(event) => setBusinessName(event.target.value)} disabled={isTrialConversion} />
                                </div>
                                <TaxIdField
                                    idPrefix="checkout"
                                    taxId={taxId}
                                    taxIdCountry={taxIdCountry}
                                    onTaxIdChange={setTaxId}
                                    onCountryChange={setTaxIdCountry}
                                    required
                                />
                                <div className="space-y-2">
                                    <Label htmlFor="razonSocial">Razón social <RequiredMark /></Label>
                                    <Input id="razonSocial" value={razonSocial} onChange={(event) => setRazonSocial(event.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="telefono">Teléfono <RequiredMark /></Label>
                                    <Input id="telefono" type="tel" value={telefono} onChange={(event) => setTelefono(event.target.value)} />
                                </div>
                                <div className="space-y-2 sm:col-span-2">
                                    <Label htmlFor="direccion">Dirección fiscal <RequiredMark /></Label>
                                    <Input id="direccion" value={direccion} onChange={(event) => setDireccion(event.target.value)} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="adminEmail">Correo administrativo <RequiredMark /></Label>
                                    <Input id="adminEmail" type="email" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} disabled={isTrialConversion} />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="billingEmail">Correo de facturación</Label>
                                    <Input id="billingEmail" type="email" value={billingEmail} onChange={(event) => setBillingEmail(event.target.value)} placeholder="Opcional" />
                                </div>
                            </div>
                        </CheckoutSection>

                        <CheckoutSection
                            id={stepDomId("terms")}
                            stepNumber={3}
                            title="Términos y condiciones"
                            icon={<ShieldCheck className="h-5 w-5 text-primary" />}
                            open={openStep === "terms"}
                            complete={isStepComplete("terms")}
                            description="Acéptalos aquí; sin esta aceptación el paso 4 no puede cobrarte."
                            summary={termsSummary}
                            onToggle={() => toggleStep("terms")}
                            footer={
                                <div className="flex justify-end border-t pt-4">
                                    <Button type="button" onClick={() => continueFromStep("terms")}>
                                        Continuar al pago
                                        <ArrowRight className="ml-2 h-4 w-4" />
                                    </Button>
                                </div>
                            }
                        >
                            <div className="rounded-xl border bg-muted/35 p-4">
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                    <div>
                                        <p className="font-semibold">{catalog.terms.title}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">Versión {catalog.terms.version} · Documento controlado SL-LEGAL-001</p>
                                        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                                            Revisa el documento completo antes de aceptar. La aceptación queda registrada con la versión leída, la fecha, el texto aceptado y la evidencia técnica del checkout.
                                        </p>
                                    </div>
                                    <Button type="button" variant="outline" className="shrink-0" onClick={() => setTermsDialogOpen(true)}>
                                        <FileText className="mr-2 h-4 w-4" />
                                        Leer términos
                                    </Button>
                                </div>
                                <label className="mt-4 flex items-start gap-2 rounded-lg border bg-white p-3 text-sm">
                                    <input
                                        type="checkbox"
                                        className="mt-1"
                                        checked={acceptedTerms}
                                        onChange={(event) => setAcceptedTerms(event.target.checked)}
                                    />
                                    <span className="text-foreground">
                                        {TERMS_ACCEPTANCE_CHECKBOX_TEXT} <RequiredMark />
                                        {termsRead && <span className="block text-xs text-emerald-700">Documento revisado en esta sesión.</span>}
                                    </span>
                                </label>
                                <TermsDocumentDialog
                                    open={termsDialogOpen}
                                    terms={catalog.terms}
                                    onOpenChange={setTermsDialogOpen}
                                    onRead={() => setTermsRead(true)}
                                />
                            </div>
                            {!acceptedTerms && (
                                <p className="text-sm text-amber-700">
                                    Sin esta aceptación no se habilita ningún método de pago.
                                </p>
                            )}
                        </CheckoutSection>

                        <CheckoutSection
                            id={stepDomId("payment")}
                            stepNumber={4}
                            title="Pago"
                            icon={<CreditCard className="h-5 w-5 text-primary" />}
                            open={openStep === "payment"}
                            complete={isStepComplete("payment")}
                            description="Elige cómo pagar y confirma con el botón que está al final de este paso."
                            summary={paymentSummary}
                            locked={Boolean(cajitaConfig)}
                            onToggle={() => toggleStep("payment")}
                        >
                            {zeroTotal ? (
                                <Alert className="border-emerald-200 bg-emerald-50">
                                    <Check className="h-4 w-4 text-emerald-700" />
                                    <AlertTitle className="text-emerald-900">No hay nada que pagar</AlertTitle>
                                    <AlertDescription className="text-emerald-900">
                                        Tu código de descuento cubre el total. Confirma abajo y {isTrialConversion ? "tu plan se activa de inmediato" : "te enviamos el enlace para crear tu cuenta"}.
                                        Tu factura se emite igual, con el precio real y el descuento aplicado.
                                    </AlertDescription>
                                </Alert>
                            ) : (
                            <>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <button
                                    type="button"
                                    onClick={() => setPaymentMethod("manual_bank")}
                                    className={`rounded-xl border-2 p-4 text-left transition ${paymentMethod === "manual_bank" ? "border-primary bg-primary/5" : "border-border bg-white hover:border-primary/40"}`}
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2 font-semibold"><Receipt className="h-4 w-4" /> Transferencia bancaria</div>
                                        {paymentMethod === "manual_bank" && <Check className="h-4 w-4 text-primary" />}
                                    </div>
                                    <p className="mt-1 text-sm text-muted-foreground">Sube el comprobante; Simplia lo valida manualmente.</p>
                                </button>
                                <button
                                    type="button"
                                    disabled={!payphoneEnabled}
                                    onClick={() => payphoneEnabled && setPaymentMethod("payphone")}
                                    className={`rounded-xl border-2 p-4 text-left transition ${!payphoneEnabled ? "cursor-not-allowed border-dashed border-border bg-white opacity-70" : paymentMethod === "payphone" ? "border-primary bg-primary/5" : "border-border bg-white hover:border-primary/40"}`}
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4" /> Tarjeta de crédito o débito</div>
                                        {payphoneEnabled && paymentMethod === "payphone" && <Check className="h-4 w-4 text-primary" />}
                                    </div>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        {payphoneEnabled ? "Paga con tarjeta al instante; se aprueba automáticamente." : "Próximamente, al tener Token, StoreID y webhook autorizado."}
                                    </p>
                                </button>
                            </div>

                            {paymentMethod === "manual_bank" ? (
                                <>
                                    <div className="rounded-xl border bg-white p-4 text-sm">
                                        <p className="font-semibold">Datos para transferencia</p>
                                        {bankAccounts.length === 0 ? (
                                            <p className="mt-3 text-muted-foreground">La cuenta bancaria será confirmada por Simplia antes de recibir pagos.</p>
                                        ) : (
                                            <div className="mt-3 grid gap-3">
                                                {bankAccounts.map((bank, index) => (
                                                    <div key={bank.id ?? `${bank.bank}-${bank.account_number}-${index}`} className="rounded-lg border border-border bg-muted/35 p-3">
                                                        <dl className="grid gap-2 sm:grid-cols-2">
                                                            <div><dt className="text-muted-foreground">Banco</dt><dd className="font-medium">{bank.bank ?? "Por confirmar"}</dd></div>
                                                            <div><dt className="text-muted-foreground">Tipo</dt><dd>{bank.account_type ?? "Por confirmar"}</dd></div>
                                                            <div><dt className="text-muted-foreground">Cuenta</dt><dd className="font-semibold">{bank.account_number ?? "Por confirmar"}</dd></div>
                                                            <div><dt className="text-muted-foreground">Titular</dt><dd>{bank.holder ?? "Simplia"}</dd></div>
                                                            {bank.holder_id && <div><dt className="text-muted-foreground">RUC / ID</dt><dd>{bank.holder_id}</dd></div>}
                                                            {bank.email && <div><dt className="text-muted-foreground">Correo</dt><dd>{bank.email}</dd></div>}
                                                            {bank.phone && <div><dt className="text-muted-foreground">Celular</dt><dd>{bank.phone}</dd></div>}
                                                            {bank.region && <div><dt className="text-muted-foreground">Región</dt><dd>{bank.region}</dd></div>}
                                                        </dl>
                                                        {bank.instructions && <p className="mt-3 text-muted-foreground">{bank.instructions}</p>}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="space-y-2 sm:col-span-2">
                                            <Label htmlFor="proofFiles">Comprobantes (1 a 3) <RequiredMark /></Label>
                                            <Input id="proofFiles" type="file" multiple accept="image/png,image/jpeg,application/pdf" onChange={(event) => setProofFiles(fileList(event.target.files))} />
                                        </div>
                                        <div className="space-y-2 sm:col-span-2">
                                            <Label htmlFor="comment">Nota opcional</Label>
                                            <Input id="comment" value={comment} onChange={(event) => setComment(event.target.value)} />
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="space-y-3">
                                    <Alert>
                                        <CreditCard className="h-4 w-4" />
                                        <AlertTitle>Pago con tarjeta</AlertTitle>
                                        <AlertDescription>
                                            {cajitaConfig
                                                ? "Completa el pago con tu tarjeta de crédito o débito en el recuadro seguro de abajo. Cuando el pago se apruebe, tu cuenta se habilita automáticamente."
                                                : "Al presionar “Pagar con tarjeta” aparecerá aquí un recuadro seguro para pagar con tu tarjeta de crédito o débito, sin salir de esta página."}
                                        </AlertDescription>
                                    </Alert>
                                    <div id="pp-button" className={cajitaConfig ? "rounded-xl border bg-white p-4" : "hidden"} />
                                </div>
                            )}
                            </>
                            )}

                            {/*
                              El botón de confirmación vive AQUÍ, junto al método elegido, y ya no en la
                              tarjeta de resumen de la derecha: el resumen sólo informa el total.
                            */}
                            <div className="space-y-3 rounded-xl border border-[#D9CEF2] bg-[#F5F5F8] p-4">
                                {missingRequirements.length > 0 && (
                                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                                        <p className="font-semibold text-amber-900">Falta completar antes de pagar</p>
                                        <ul className="mt-2 space-y-1">
                                            {missingRequirements.map((requirement) => (
                                                <li key={`${requirement.step}-${requirement.label}`}>
                                                    <button
                                                        type="button"
                                                        onClick={() => openStepAndScroll(requirement.step)}
                                                        className="text-left text-amber-900 underline-offset-4 hover:underline"
                                                    >
                                                        {requirement.label}
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs uppercase tracking-wide text-muted-foreground">Total inicial estimado</p>
                                        <p className="font-display text-2xl font-extrabold text-[#773AFB]">{money.format(totalEstimate)}</p>
                                    </div>
                                    <Button
                                        className={`font-display font-bold ${publicPrimaryButtonClass}`}
                                        disabled={isSubmitting || (paymentMethod === "payphone" && Boolean(cajitaConfig))}
                                    >
                                        {isSubmitting
                                            ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                            : zeroTotal
                                                ? <Check className="mr-2 h-4 w-4" />
                                            : paymentMethod === "payphone"
                                                ? <CreditCard className="mr-2 h-4 w-4" />
                                                : <Upload className="mr-2 h-4 w-4" />}
                                        {zeroTotal
                                            ? "Confirmar sin pago"
                                            : paymentMethod === "payphone"
                                            ? (cajitaConfig ? "Paga en el recuadro de arriba" : "Pagar con tarjeta")
                                            : "Enviar pago a revisión"}
                                    </Button>
                                </div>
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                    {isTrialConversion
                                        ? "Al aprobarse el primer pago termina la prueba y el período contratado comienza de inmediato. El pago con tarjeta no autoriza cobros recurrentes."
                                        : "Crear este checkout no crea una cuenta operativa. El registro queda disponible solo cuando Simplia apruebe el pago."}
                                </p>
                            </div>
                        </CheckoutSection>
                    </div>

                    <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
                        <Card className="public-access-card border-[#D9CEF2] bg-white/90">
                            <CardHeader className="rounded-t-[1.45rem] bg-gradient-to-r from-[#773AFB] to-[#8F64F4] text-white">
                                <CardTitle>Resumen</CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-4 pt-6">
                                <div className="space-y-3 text-sm">
                                    <div>
                                        <div className="flex items-center justify-between">
                                            <span className="text-muted-foreground">Plan</span>
                                            <strong>{currentPlan?.name ?? "—"} · {billingCycle === "annual" ? "Anual" : "Mensual"}</strong>
                                        </div>
                                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                                            <span>Precio del plan (IVA incluido)</span>
                                            <span>
                                                {charges && charges.recurringDiscountAmountUsd > 0 ? (
                                                    <>
                                                        <span className="line-through opacity-60">{money.format(charges.listSubscriptionAmountUsd)}</span>{" "}
                                                        <span className="font-semibold text-emerald-700">{money.format(charges.subscriptionAmountUsd)}</span>
                                                    </>
                                                ) : (
                                                    money.format(charges?.subscriptionAmountUsd ?? 0)
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="border-t pt-2">
                                        <p className="text-muted-foreground">Onboarding</p>
                                        <p className="font-semibold">{currentFeeLabel}</p>
                                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                                            <span>Esta cuota, antes de IVA</span>
                                            <span>
                                                {charges && charges.onboardingDiscountAmountUsd > 0 ? (
                                                    <>
                                                        <span className="line-through opacity-60">{money.format(charges.listOnboardingAmountUsd)}</span>{" "}
                                                        <span className="font-semibold text-emerald-700">{money.format(charges.onboardingAmountUsd)}</span>
                                                    </>
                                                ) : (
                                                    money.format(charges?.onboardingAmountUsd ?? 0)
                                                )}
                                            </span>
                                        </div>
                                        {Boolean(charges?.onboardingTaxUsd) && (
                                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                <span>+ IVA del onboarding</span>
                                                <span>{money.format(charges?.onboardingTaxUsd ?? 0)}</span>
                                            </div>
                                        )}
                                    </div>

                                    {catalog.discount && charges && (charges.recurringDiscountAmountUsd > 0 || charges.onboardingDiscountAmountUsd > 0 || legacyDiscountAmountUsd > 0) && (
                                        <div className="space-y-1 border-t pt-2">
                                            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                                Descuentos ({catalog.discount.code})
                                            </p>
                                            {charges.recurringDiscountAmountUsd > 0 && (
                                                <div className="flex items-center justify-between text-emerald-700">
                                                    <span>Descuento del plan</span>
                                                    <strong>-{money.format(charges.recurringDiscountAmountUsd)}</strong>
                                                </div>
                                            )}
                                            {charges.onboardingDiscountAmountUsd > 0 && (
                                                <div className="flex items-center justify-between text-emerald-700">
                                                    <span>Descuento del onboarding</span>
                                                    <strong>-{money.format(charges.onboardingDiscountAmountUsd)}</strong>
                                                </div>
                                            )}
                                            {legacyDiscountAmountUsd > 0 && (
                                                <div className="flex items-center justify-between text-emerald-700">
                                                    <span>{catalog.discount.label}</span>
                                                    <strong>-{money.format(legacyDiscountAmountUsd)}</strong>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {discountCode && catalog && !catalog.discount && (
                                        <p className="text-xs font-semibold text-red-600">
                                            El código &quot;{discountCode}&quot; no existe, no está activo o agotó sus usos.
                                        </p>
                                    )}

                                    <div className="border-t pt-3">
                                        <p className="text-xs uppercase tracking-wide text-muted-foreground">Total inicial a pagar hoy</p>
                                        <p className="font-display text-3xl font-extrabold text-[#773AFB]">{money.format(totalEstimate)}</p>
                                    </div>
                                </div>
                                <div className="rounded-lg border border-dashed border-[#D9CEF2] bg-[#F5F5F8] p-3 text-xs text-muted-foreground">
                                    {missingRequirements.length === 0
                                        ? "Todo listo: confirma tu pago en el paso 4."
                                        : `${missingRequirements.length === 1 ? "Te falta 1 dato" : `Te faltan ${missingRequirements.length} datos`} por completar.`}
                                    {" "}
                                    <button
                                        type="button"
                                        onClick={() => openStepAndScroll(firstIncompleteCheckoutStep(stepState) ?? "payment")}
                                        className="font-semibold text-[#773AFB] underline-offset-4 hover:underline"
                                    >
                                        {missingRequirements.length === 0 ? "Ir al pago" : "Ir a lo que falta"}
                                    </button>
                                </div>
                            </CardContent>
                        </Card>
                        <div className="grid gap-2 text-xs text-muted-foreground">
                            <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" /> Recibirás notificaciones en el correo administrativo.</p>
                            <p className="flex items-center gap-2"><FileText className="h-3.5 w-3.5" /> La factura se registra para emisión electrónica SRI.</p>
                            <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5" /> Se usan los datos fiscales declarados.</p>
                            <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" /> Simplia puede contactarte si falta información.</p>
                            <p className="flex items-center gap-2"><MessageCircle className="h-3.5 w-3.5" /> La configuración inicial se habilita después del pago aprobado.</p>
                        </div>
                    </aside>
                </form>
            </main>
        </div>
    );
};

export const ActivatePlanPage = () => <CheckoutPage mode="trial" embedded />;

export default CheckoutPage;
