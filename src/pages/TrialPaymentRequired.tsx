import { CreditCard, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { OrganizationAccessState } from "@/domain/billing/trialLifecycle";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

const TrialPaymentRequired = ({ accessState }: { accessState: OrganizationAccessState }) => {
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
                                El dashboard operativo está bloqueado para <strong>{accessState.businessName}</strong>. Los pagos desde la app estarán disponibles próximamente; contacta a Simplia desde el Centro de ayuda para revisar tu activación.
                            </p>
                        </>
                    )}
                    <Button asChild size="lg" className="w-full">
                        <Link to="/ajustes/elegir-plan"><CreditCard className="mr-2 h-4 w-4" /> Elegir plan y activar</Link>
                    </Button>
                    <Button asChild variant="outline" className="w-full">
                        <Link to="/ayuda">Ir al centro de ayuda</Link>
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">
                        Los pagos desde la app estarán disponibles próximamente. Para activar tu plan, contacta a Simplia desde el Centro de ayuda.
                    </p>
                </CardContent>
            </Card>
        </main>
    );
};

export default TrialPaymentRequired;
