import { Link } from "react-router-dom";
import { CreditCard, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/useAuth";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

const PaymentRequired = () => {
    const { signOut } = useAuth();

    return (
        <div className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 py-12">
            <BrandPattern className="right-8 top-8 -z-10" />
            <BrandPattern className="bottom-0 left-0 -z-10 h-72 w-72" variant="arc" />
            <Card className="w-full max-w-lg">
                <CardContent className="p-10 text-center">
                    <BrandWordmark className="mb-8 items-center" compact />
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
                        <ShieldCheck className="h-8 w-8 text-amber-700" />
                    </div>
                    <h1 className="mt-6 font-display text-2xl font-bold text-[#071D4F]">Pago inicial pendiente</h1>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                        Tu cuenta existe, pero SimpliaLeads no habilita la configuración inicial ni el dashboard hasta que el pago inicial esté aprobado por el equipo de Simplia.
                    </p>
                    <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
                        <Button asChild>
                            <Link to="/checkout">
                                <CreditCard className="mr-2 h-4 w-4" />
                                Ir a checkout
                            </Link>
                        </Button>
                        <Button variant="outline" onClick={() => void signOut()}>
                            <LogOut className="mr-2 h-4 w-4" />
                            Cerrar sesión
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
};

export default PaymentRequired;
