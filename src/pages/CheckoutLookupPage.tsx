import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Loader2, Mail, Search, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateEcuadorianRuc } from "@/domain/billing/ruc";
import { paymentsOnboardingClient } from "@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient";

const GENERIC_SUCCESS_MESSAGE = "Si encontramos una solicitud vigente con esos datos, enviaremos el enlace al correo administrativo.";

const CheckoutLookupPage = () => {
    const [adminEmail, setAdminEmail] = useState("");
    const [ruc, setRuc] = useState("");
    const [localError, setLocalError] = useState("");

    const mutation = useMutation({
        mutationFn: async () => {
            setLocalError("");
            const rucValidation = validateEcuadorianRuc(ruc);
            if (!adminEmail.trim().includes("@")) throw new Error("Ingresa un correo administrativo válido.");
            if (!rucValidation.valid) throw new Error(rucValidation.error ?? "RUC inválido.");
            return paymentsOnboardingClient.requestCheckoutStatusLink({
                adminEmail: adminEmail.trim(),
                ruc: ruc.trim(),
            });
        },
        onError: (error) => setLocalError(error instanceof Error ? error.message : "No se pudo solicitar el enlace."),
    });

    const sent = mutation.isSuccess;

    return (
        <div className="min-h-screen bg-slate-50">
            <header className="bg-[#152252]">
                <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
                    <p className="font-display text-lg font-bold text-white">
                        Simplia<span className="text-[hsl(45,93%,58%)]">Leads</span>
                    </p>
                    <Link to="/login" className="text-sm font-semibold text-white hover:underline">
                        Iniciar sesión
                    </Link>
                </div>
            </header>

            <main className="mx-auto flex max-w-5xl items-center justify-center px-5 py-14">
                <Card className="w-full max-w-xl">
                    <CardHeader className="space-y-3 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
                            <ShieldCheck className="h-7 w-7 text-primary" />
                        </div>
                        <CardTitle className="font-display text-3xl text-slate-950">Consultar estado de pago</CardTitle>
                        <p className="text-sm leading-6 text-slate-600">
                            Si ya enviaste un comprobante pero todavía no tienes cuenta, solicita un enlace seguro. Por seguridad, solo enviaremos el enlace al correo administrativo registrado.
                        </p>
                    </CardHeader>
                    <CardContent>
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
                                        <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                                        <Input
                                            id="adminEmail"
                                            type="email"
                                            value={adminEmail}
                                            onChange={(event) => setAdminEmail(event.target.value)}
                                            className="h-11 pl-10"
                                            placeholder="tu@negocio.com"
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="ruc">RUC</Label>
                                    <Input
                                        id="ruc"
                                        inputMode="numeric"
                                        maxLength={13}
                                        value={ruc}
                                        onChange={(event) => setRuc(event.target.value.replace(/\D/g, ""))}
                                        placeholder="1793224254001"
                                        required
                                    />
                                </div>

                                <Button className="h-11 w-full" disabled={mutation.isPending}>
                                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                                    Enviarme enlace de estado
                                </Button>
                            </form>
                        )}

                        <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
                            <Link to="/checkout" className="inline-flex items-center font-semibold text-primary hover:underline">
                                <ArrowLeft className="mr-1 h-4 w-4" /> Volver a checkout
                            </Link>
                            <Link to="/login" className="font-semibold text-slate-600 hover:text-slate-900 hover:underline">
                                Ya tengo cuenta
                            </Link>
                        </div>
                    </CardContent>
                </Card>
            </main>
        </div>
    );
};

export default CheckoutLookupPage;
