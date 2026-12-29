import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { FollowupEligibilityView, FollowupStepView } from "@/application/lead-workflow/ports";

type FollowupEligibilityNoticeProps = {
    loading: boolean;
    error: string | null;
    eligibility: Pick<FollowupEligibilityView, "eligible" | "canEnroll" | "headline" | "reasons" | "steps"> | null;
};

const STEP_STATUS_TEXT: Record<FollowupStepView["status"], string> = {
    will_send: "Saldrá",
    already_sent: "Ya salió",
    too_late: "Ya pasó su momento",
    window_closes: "No alcanza la ventana",
    no_message: "Sin texto",
};

/**
 * La explicación de si el lead se puede inscribir en el seguimiento automático y por qué. Todo el texto lo arma el
 * servidor; aquí solo se pinta. «Sí» y «no» se distinguen por icono y por palabra, no solo por el color.
 */
export const FollowupEligibilityNotice = ({ loading, error, eligibility }: FollowupEligibilityNoticeProps) => {
    if (loading && !eligibility) {
        return (
            <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Revisando si se puede inscribir…
            </p>
        );
    }
    if (error) return <p role="alert" className="text-xs font-medium text-destructive">{error}</p>;
    if (!eligibility) return null;

    const ok = eligibility.eligible;
    return (
        <div
            className={`space-y-2 rounded-lg border p-3 text-xs ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
            data-testid="followup-eligibility"
        >
            <p className="flex items-center gap-2 font-semibold">
                {ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
                {ok ? "Se puede inscribir" : "No se puede inscribir"}
                <span className="font-normal">· {eligibility.headline}</span>
            </p>
            {eligibility.steps.length > 0 && (
                <ul className="space-y-1" aria-label="Recordatorios">
                    {eligibility.steps.map((step) => (
                        <li key={step.key} className="flex items-center gap-2">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{step.label}:</span>
                            <strong>{STEP_STATUS_TEXT[step.status]}</strong>
                        </li>
                    ))}
                </ul>
            )}
            <ul className="list-disc space-y-1 pl-4">
                {eligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
        </div>
    );
};
