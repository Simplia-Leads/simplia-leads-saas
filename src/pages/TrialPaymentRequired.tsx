import { useEffect, useState } from "react";
import { Clock3, CreditCard, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { OrganizationAccessState } from "@/domain/billing/trialLifecycle";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

const remainingLabel = (until?: string | null) => {
    if (!until) return "00:00:00";
    const remaining = Math.max(0, new Date(until).getTime() - Date.now());
    const hours = Math.floor(remaining / 3_600_000);
    const minutes = Math.floor((remaining % 3_600_000) / 60_000);
    const seconds = Math.floor((remaining % 60_000) / 1_000);
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
};

const TrialPaymentRequired = ({ accessState }: { accessState: OrganizationAccessState }) => {
    const [, setTick] = useState(0);
    useEffect(() => {
        const interval = window.setInterval(() => setTick((value) => value + 1), 1_000);
        return () => window.clearInterval(interval);
    }, []);

    const reviewing = accessState.status === "payment_review";

    return (
        <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 py-12">
            <BrandPattern className="right-8 top-8 -z-10" />
            <Card className="w-full max-w-xl overflow-hidden border-0 shadow-xl">
                <div className="bg-[#071D4F] px-8 py-7 text-white">
                    <BrandWordmark inverse compact />
                    <h1 className="mt-5 font-display text-3xl font-bold">
                        {reviewing ? "Tu pago está en revisión" : "Tu prueba gratuita finalizó"}
                    </h1>
                </div>
                <CardContent className="space-y-6 p-8">
                    {reviewing ? (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                            <div className="flex items-start gap-3">
                                <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-700" />
                                <div>
                                    <p className="font-semibold text-emerald-950">Pago en revisión</p>
                                    <p className="mt-1 text-sm leading-relaxed text-emerald-800">
                                        Tu información está protegida y no será eliminada mientras Simplia revisa el comprobante.
                                    </p>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                El dashboard operativo está bloqueado. Activa un plan antes de que termine la ventana de protección para conservar la configuración y los datos de <strong>{accessState.businessName}</strong>.
                            </p>
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                                <Clock3 className="mx-auto h-5 w-5 text-amber-700" />
                                <p className="mt-2 text-xs font-semibold uppercase tracking-wider text-amber-800">Tiempo restante para iniciar el pago</p>
                                <p className="mt-2 font-mono text-4xl font-bold tabular-nums text-amber-950">
                                    {remainingLabel(accessState.paymentGraceEndsAt)}
                                </p>
                            </div>
                        </>
                    )}
                    <Button asChild size="lg" className="w-full">
                        <Link to="/ajustes/elegir-plan"><CreditCard className="mr-2 h-4 w-4" /> Elegir plan y activar</Link>
                    </Button>
                    <Button asChild variant="outline" className="w-full">
                        <Link to="/ayuda">Ir al centro de ayuda</Link>
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">
                        Puedes pagar por transferencia bancaria o tarjeta PayPhone cuando esté disponible.
                    </p>
                </CardContent>
            </Card>
        </main>
    );
};

export default TrialPaymentRequired;
