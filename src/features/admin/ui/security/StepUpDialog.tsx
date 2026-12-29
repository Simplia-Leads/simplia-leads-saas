import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { supabase } from "@/lib/supabase";
import { confirmStepUpChallenge, createStepUpChallenge, getMyMfaStatus, type StepUpTarget } from "@/infrastructure/supabase/InternalAdminClient";

interface StepUpDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    target: StepUpTarget;
    title: string;
    description: string;
    onVerified: (challengeId: string) => void;
    /**
     * La acción que sigue confirma el reto en el servidor en su misma petición (`log_view_as_access`), así que aquí
     * no se llama a `confirm_step_up_challenge`: una vuelta menos. Solo para acciones cuyo servidor lo hace.
     */
    deferConfirmation?: boolean;
}

/**
 * Reautenticación reforzada (step-up) antes de una acción crítica, según
 * doc §8.2/§9. Crea un reto atado a la acción/recurso/payload EXACTOS, pide
 * el código MFA, y solo llama `onVerified` si la verificación fue fresca y
 * el reto quedó confirmado en el backend — nunca confía en el propio cliente.
 */
export const StepUpDialog = ({ open, onOpenChange, target, title, description, onVerified, deferConfirmation = false }: StepUpDialogProps) => {
    const [factorId, setFactorId] = useState<string | null>(null);
    const [challengeId, setChallengeId] = useState<string | null>(null);
    const [code, setCode] = useState("");
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!open) return;
        setCode("");
        setError(null);
        setLoading(true);
        (async () => {
            try {
                const [factors, challenge] = await Promise.all([
                    supabase.auth.mfa.listFactors(),
                    createStepUpChallenge(target),
                ]);
                if (factors.error) throw new Error(factors.error.message);
                const verifiedFactor = factors.data.totp[0];
                if (!verifiedFactor) throw new Error("No tienes 2FA activado. Actívalo en Seguridad antes de continuar.");
                setFactorId(verifiedFactor.id);
                setChallengeId(challenge.challengeId);
            } catch (err) {
                setError(err instanceof Error ? err.message : "No se pudo iniciar la reautenticación.");
            } finally {
                setLoading(false);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const submit = async () => {
        if (!factorId || !challengeId || code.length !== 6) return;
        setSubmitting(true);
        setError(null);
        try {
            const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
            if (verifyError) throw new Error("Código incorrecto o vencido. Intenta de nuevo.");
            if (!deferConfirmation) await confirmStepUpChallenge(challengeId);
            onVerified(challengeId);
            onOpenChange(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo verificar el código.");
            setCode("");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                {loading ? (
                    <div className="flex justify-center py-6">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : error && !factorId ? (
                    <p className="text-sm text-destructive">{error}</p>
                ) : (
                    <div className="flex flex-col items-center gap-4 py-2">
                        <p className="text-sm text-muted-foreground">Ingresa el código de tu app de autenticación.</p>
                        <InputOTP maxLength={6} value={code} onChange={setCode} onComplete={() => void submit()}>
                            <InputOTPGroup>
                                {[0, 1, 2, 3, 4, 5].map((index) => (
                                    <InputOTPSlot key={index} index={index} />
                                ))}
                            </InputOTPGroup>
                        </InputOTP>
                        {error && <p className="text-sm text-destructive">{error}</p>}
                    </div>
                )}
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!factorId || code.length !== 6 || submitting} onClick={() => void submit()}>
                        {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Confirmar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
