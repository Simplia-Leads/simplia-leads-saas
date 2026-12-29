import { Lock, LogOut, PauseCircle, RefreshCw, WifiOff } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/useAuth";
import { teamBlockCopy, type TeamBlockReason } from "@/domain/auth/accessBlock";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";

const ICONS: Record<TeamBlockReason, LucideIcon> = {
    member_disabled: Lock,
    no_business: Lock,
    check_failed: WifiOff,
    payment_pending: PauseCircle,
    canceled: PauseCircle,
    trial_ended: PauseCircle,
    payment_review: PauseCircle,
};

/**
 * Pantalla de bloqueo para quien no puede pagar, o para quien perdió su acceso (2026-12-28). Nunca muestra un botón
 * de pago ni el checkout: dice qué pasa y quién lo resuelve. Quien paga ve `SubscriptionSuspended` o
 * `TrialPaymentRequired` (regla en `resolveBlockScreen`).
 */
const TeamAccessBlocked = ({ reason, businessName }: { reason: TeamBlockReason; businessName?: string | null }) => {
    const { signOut } = useAuth();
    const copy = teamBlockCopy(reason, businessName);
    const Icon = ICONS[reason];

    return (
        <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-background px-5 py-12">
            <BrandPattern className="right-8 top-8 -z-10" />
            <BrandPattern className="bottom-0 left-0 -z-10 h-72 w-72" variant="arc" />
            <Card className="w-full max-w-lg">
                <CardContent className="p-8 text-center sm:p-10">
                    <BrandWordmark className="mb-8 items-center" compact />
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#F5F5F8] ring-1 ring-[#DFDDED]">
                        <Icon className="h-8 w-8 text-[#773AFB]" aria-hidden="true" />
                    </div>
                    <h1 className="mt-6 font-display text-2xl font-bold text-[#071D4F]">{copy.title}</h1>
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{copy.body}</p>
                    <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
                        {copy.retryLabel ? (
                            <Button type="button" onClick={() => window.location.reload()}>
                                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                                {copy.retryLabel}
                            </Button>
                        ) : null}
                        <Button type="button" variant="outline" onClick={() => void signOut()}>
                            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                            Cerrar sesión
                        </Button>
                    </div>
                </CardContent>
            </Card>
        </main>
    );
};

export default TeamAccessBlocked;
