import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, Mail, Search, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateTaxId } from "@/domain/billing/taxId";
import { TaxIdField } from "@/shared/ui/billing/TaxIdField";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";
import { isStoredMemberCajita, memberCajitaReturnPath, runPayphoneCajitaConfirm, storedCheckoutToken } from "@/features/payments-onboarding/infrastructure/payphoneCajitaReturn";
import { CHECKOUT_CARD_REGISTER_FAILED, checkoutCardReturnNotice, type CheckoutCardReturnNotice } from "@/features/payments-onboarding/model/checkoutCardReturn";
import { PublicAccessHeader, publicCardClass, publicContentContainerClass, publicInputClass, publicPrimaryButtonClass } from "@/shared/ui/public-access/PublicAccessShell";

const GENERIC_SUCCESS_MESSAGE = "Si encontramos una solicitud vigente con esos datos, enviaremos el enlace al correo administrativo.";

const CheckoutLookupPage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const [adminEmail, setAdminEmail] = useState("");
    const [taxId, setTaxId] = useState("");
    const [taxIdCountry, setTaxIdCountry] = useState("EC");
    const [localError, setLocalError] = useState("");

    // Retorno de la Cajita de PayPhone cuando redirige a la "Url de respuesta" estática del panel
    // (sin token de checkout en la ruta): ?id=..&clientTransactionId=.. Confirmamos client-side y
    // navegamos a /checkout/status/:token con el token recuperado de sessionStorage. Ver SL-PMO-003.
    const payphoneId = searchParams.get("id");
    const payphoneClientTx = searchParams.get("clientTransactionId");
    const isPayphoneReturn = Boolean(payphoneId && payphoneClientTx);
    const returnStartedRef = useRef(false);
    const [returnNotice, setReturnNotice] = useState<CheckoutCardReturnNotice | null>(null);

    // Esta pestaña no guardó el checkout: el pago se registra igual por la referencia de PayPhone, y como no hay estado que
    // mostrar se pide el enlace por correo.
    const registerWithoutToken = useCallback(async () => {
        setReturnNotice(null);
        try {
            const { paymentStatus, checkoutToken } = await runPayphoneCajitaConfirm({
                id: payphoneId ?? "",
                clientTransactionId: payphoneClientTx ?? "",
            });
            if (checkoutToken) {
                navigate(`/checkout/status/${checkoutToken}`, { replace: true });
                return;
            }
            setReturnNotice(checkoutCardReturnNotice(paymentStatus));
        } catch {
            setReturnNotice(CHECKOUT_CARD_REGISTER_FAILED);
        }
    }, [payphoneId, payphoneClientTx, navigate]);

    useEffect(() => {
        if (!isPayphoneReturn || returnStartedRef.current) return;
        returnStartedRef.current = true;
        // La Url de respuesta estática del panel de PayPhone cae aquí también cuando el pago lo inició un negocio
        // desde Facturación: se le devuelve a su pantalla, que confirma con su sesión.
        if (isStoredMemberCajita(payphoneClientTx ?? "")) {
            navigate(memberCajitaReturnPath(payphoneId ?? "", payphoneClientTx ?? ""), { replace: true });
            return;
        }
        // Si esta pestaña guardó el checkout al abrir la Cajita, su página registra el retorno, lo reintenta si falla y
        // muestra el resultado (C1): se le pasa tal cual lo que devolvió PayPhone.
        const knownToken = storedCheckoutToken(payphoneClientTx ?? "");
        if (knownToken) {
            const params = new URLSearchParams({ id: payphoneId ?? "", clientTransactionId: payphoneClientTx ?? "" });
            navigate(`/checkout/status/${knownToken}?${params.toString()}`, { replace: true });
            return;
        }
        void registerWithoutToken();
    }, [isPayphoneReturn, payphoneId, payphoneClientTx, navigate, registerWithoutToken]);

    const mutation = useMutation({
        mutationFn: async () => {
            setLocalError("");
            const taxIdValidation = validateTaxId(taxId, taxIdCountry);
            if (!adminEmail.trim().includes("@")) throw new Error("Ingresa un correo administrativo válido.");
            if (!taxIdValidation.valid) throw new Error(taxIdValidation.error ?? "Número de identificación inválido.");
            return paymentsOnboardingClient.requestCheckoutStatusLink({
                adminEmail: adminEmail.trim(),
                taxId: taxId.trim(),
            });
        },
        onError: (error) => setLocalError(error instanceof Error ? error.message : "No se pudo solicitar el enlace."),
    });

    const sent = mutation.isSuccess;

    return (
        <div className="public-access-theme min-h-screen bg-[#F5F5F8]">
            <PublicAccessHeader><Link to="/login" className="text-sm font-semibold text-[#773AFB] hover:underline">Iniciar sesión</Link></PublicAccessHeader>

            {isPayphoneReturn && !returnNotice ? (
                <main className={`${publicContentContainerClass} flex items-center justify-center py-24`}>
                    <div className="flex flex-col items-center gap-4 text-center">
                        <Loader2 className="h-10 w-10 animate-spin text-primary" />
                        <p className="font-display text-xl text-foreground">Confirmando tu pago con tarjeta…</p>
                        <p className="text-sm text-muted-foreground">No cierres esta ventana. En un momento verás tu estado.</p>
                    </div>
                </main>
            ) : (
            <main className={`${publicContentContainerClass} flex items-center justify-center py-14`}>
                <Card className={`w-full max-w-xl ${publicCardClass}`}>
                    <CardHeader className="space-y-3 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
                            <ShieldCheck className="h-7 w-7 text-primary" />
                        </div>
                        <CardTitle className="font-display text-3xl text-foreground">Consultar estado de pago</CardTitle>
                        <p className="text-sm leading-6 text-muted-foreground">
                            Si ya enviaste un comprobante pero todavía no tienes cuenta, solicita un enlace seguro. Por seguridad, solo enviaremos el enlace al correo administrativo registrado.
                        </p>
                    </CardHeader>
                    <CardContent>
                        {returnNotice && (
                            <Alert variant={returnNotice.tone === "error" ? "destructive" : "default"} className="mb-5">
                                <AlertTitle>{returnNotice.title}</AlertTitle>
                                <AlertDescription>
                                    <p>{returnNotice.description}</p>
                                    <p className="mt-2">Para ver el estado de tu pago, solicita el enlace por correo abajo.</p>
                                    {returnNotice.retry && (
                                        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={() => void registerWithoutToken()}>
                                            Reintentar el registro del pago
                                        </Button>
                                    )}
                                </AlertDescription>
                            </Alert>
                        )}
                        {sent ? (
                            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
                                <CheckCircle2 className="h-4 w-4" />
                                <AlertTitle>Revisa tu correo</AlertTitle>
                                <AlertDescription>{mutation.data?.message ?? GENERIC_SUCCESS_MESSAGE}</AlertDescription>
                            </Alert>
                        ) : (
                            <form
                                className="space-y-5"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    mutation.mutate();
                                }}
                            >
                                {localError && (
                                    <Alert variant="destructive">
                                        <AlertTitle>No se pudo solicitar el enlace</AlertTitle>
                                        <AlertDescription>{localError}</AlertDescription>
                                    </Alert>
                                )}

                                <div className="space-y-2">
                                    <Label htmlFor="adminEmail">Correo administrativo</Label>
                                    <div className="relative">
                                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                        <Input
                                            id="adminEmail"
                                            type="email"
                                            value={adminEmail}
                                            onChange={(event) => setAdminEmail(event.target.value)}
                                            className={`${publicInputClass} pl-10`}
                                            placeholder="tu@negocio.com"
                                            required
                                        />
                                    </div>
                                </div>

                                <TaxIdField
                                    idPrefix="lookup"
                                    taxId={taxId}
                                    taxIdCountry={taxIdCountry}
                                    onTaxIdChange={setTaxId}
                                    onCountryChange={setTaxIdCountry}
                                    required
                                />

                                <Button className={`w-full ${publicPrimaryButtonClass}`} disabled={mutation.isPending}>
                                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                                    Enviarme enlace de estado
                                </Button>
                            </form>
                        )}

                        <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
                            <Link to="/checkout" className="inline-flex items-center font-semibold text-primary hover:underline">
                                <ArrowLeft className="mr-1 h-4 w-4" /> Volver a checkout
                            </Link>
                            <Link to="/login" className="font-semibold text-muted-foreground hover:text-foreground hover:underline">
                                Ya tengo cuenta
                            </Link>
                        </div>
                    </CardContent>
                </Card>
            </main>
            )}
        </div>
    );
};

export default CheckoutLookupPage;
