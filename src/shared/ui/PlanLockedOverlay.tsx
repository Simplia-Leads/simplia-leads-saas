import { Link } from "react-router-dom";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PlanLockedOverlayProps {
    title: string;
    description: string;
    children: React.ReactNode;
    className?: string;
}

// Presentational-only wrapper (no business logic — src/shared/ui rule): renders
// its children dimmed and non-interactive behind a lock card with an upsell CTA
// to /ajustes/elegir-plan. Callers decide WHETHER to lock (planTier check lives in the
// consuming feature, not here) — this component only renders the locked look.
// Used for the 3 trial-gated dashboard surfaces (Meta Ads Insights, Meta CAPI
// config, Asistente de Ventas → Configuración del asistente) so a trial business sees
// what it's missing instead of the feature vanishing outright.
export function PlanLockedOverlay({ title, description, children, className }: PlanLockedOverlayProps) {
    return (
        <div className={cn("relative", className)}>
            <div className="pointer-events-none select-none opacity-40 blur-[1px]" aria-hidden="true">
                {children}
            </div>
            <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-background/60 backdrop-blur-sm">
                <div className="mx-4 flex max-w-sm flex-col items-center gap-3 rounded-xl border border-border bg-card p-6 text-center shadow-card">
                    <div className="rounded-full bg-primary/10 p-2.5">
                        <Lock className="h-5 w-5 text-primary" />
                    </div>
                    <div className="space-y-1">
                        <p className="font-display text-sm font-semibold text-foreground">{title}</p>
                        <p className="text-sm text-muted-foreground">{description}</p>
                    </div>
                    <Button asChild size="sm">
                        <Link to="/ajustes/elegir-plan">Disponible en el plan completo</Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
