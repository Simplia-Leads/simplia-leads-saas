import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { supabase } from "@/lib/supabase";
import { useAdminIdleTimeout } from "./useAdminIdleTimeout";

type GateState = "loading" | "enroll" | "challenge" | "unlocked" | "error";

interface EnrolledFactor {
    id: string;
    qrCode: string;
    secret: string;
}

/**
 * 2FA obligatorio para /admin (Fase B). Bloquea el contenido hasta que la
 * SESIÓN ACTUAL alcance aal2 — no basta con tener un factor verificado de
 * una sesión anterior, GoTrue exige repetir el desafío en cada login nuevo.
 *
 * Nunca se construye TOTP propio: todo pasa por `supabase.auth.mfa` (MFA
 * nativo de Supabase), decisión confirmada con el usuario. Ver
 * docs/admin/RBAC_INTERNO_SIMPLIALEADS.md.
 */
export const MfaGate = ({ children }: { children: React.ReactNode }) => {
    const [state, setState] = useState<GateState>("loading");
    const [factorId, setFactorId] = useState<string | null>(null);
    const [enrolled, setEnrolled] = useState<EnrolledFactor | null>(null);
    const [code, setCode] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const evaluate = async () => {
        setState("loading");
        const { data: factorsData, error: factorsError } = await supabase.auth.mfa.listFactors();
        if (factorsError) {
            setError(factorsError.message);
            setState("error");
            return;
        }
        const verifiedTotp = factorsData.totp[0];
        if (!verifiedTotp) {
            setState("enroll");
            return;
        }
        setFactorId(verifiedTotp.id);
        const { data: aalData, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalError) {
            setError(aalError.message);
            setState("error");
            return;
        }
        setState(aalData.currentLevel === "aal2" ? "unlocked" : "challenge");
    };

    useEffect(() => {
        void evaluate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const startEnrollment = async () => {
        setError(null);
        // Limpia cualquier factor sin verificar de un intento anterior
        // abandonado, para que el QR mostrado ahora sea siempre el vigente.
        const { data: factorsData } = await supabase.auth.mfa.listFactors();
        const stale = factorsData?.all.filter((factor) => factor.factor_type === "totp" && factor.status !== "verified") ?? [];
        for (const factor of stale) {
            await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }

        const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: "totp" });
        if (enrollError) {
            setError(enrollError.message);
            return;
        }
        setEnrolled({ id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
    };

    useEffect(() => {
        if (state === "enroll" && !enrolled) void startEnrollment();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [state]);

    const submitCode = async () => {
        const targetFactorId = enrolled?.id ?? factorId;
        if (!targetFactorId || code.length !== 6) return;
        setSubmitting(true);
        setError(null);
        const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: targetFactorId, code });
        setSubmitting(false);
        if (verifyError) {
            setError("Código incorrecto o vencido. Intenta de nuevo.");
            setCode("");
            return;
        }
        toast.success(enrolled ? "2FA activado correctamente." : "Verificación correcta.");
        setCode("");
        setEnrolled(null);
        setState("unlocked");
    };

    // Siempre montado (los hooks no pueden ser condicionales); el propio
    // hook solo empieza a contar actividad real, así que no hace nada
    // observable mientras el gate sigue bloqueado (enroll/challenge).
    useAdminIdleTimeout();

    if (state === "unlocked") return <>{children}</>;

    if (state === "loading") {
        return (
            <div className="flex min-h-screen items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
        );
    }

    return (
        <div className="flex min-h-screen items-center justify-center bg-background p-4">
            <Card className="w-full max-w-md">
                <CardHeader className="text-center">
                    <ShieldCheck className="mx-auto mb-2 h-8 w-8 text-primary" />
                    <CardTitle>{state === "enroll" ? "Activa la verificación en dos pasos" : "Verificación en dos pasos"}</CardTitle>
                    <CardDescription>
                        {state === "enroll"
                            ? "El acceso a /admin exige 2FA. Escanea el código con tu app de autenticación (Google Authenticator, Authy, 1Password...) e ingresa el código de 6 dígitos."
                            : "Ingresa el código de tu app de autenticación para continuar."}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {state === "error" && <p className="text-center text-sm text-destructive">{error}</p>}

                    {state === "enroll" && enrolled && (
                        <div className="flex flex-col items-center gap-3">
                            <img src={enrolled.qrCode} alt="Código QR para configurar 2FA" className="h-48 w-48 rounded-md border" />
                            <p className="text-center text-xs text-muted-foreground">
                                ¿No puedes escanear? Ingresa esta clave manualmente:
                            </p>
                            <code className="rounded bg-muted px-2 py-1 text-xs">{enrolled.secret}</code>
                        </div>
                    )}

                    {(state === "enroll" || state === "challenge") && (state !== "enroll" || enrolled) && (
                        <div className="flex flex-col items-center gap-4">
                            <InputOTP maxLength={6} value={code} onChange={setCode} onComplete={() => void submitCode()}>
                                <InputOTPGroup>
                                    {[0, 1, 2, 3, 4, 5].map((index) => (
                                        <InputOTPSlot key={index} index={index} />
                                    ))}
                                </InputOTPGroup>
                            </InputOTP>
                            {error && <p className="text-sm text-destructive">{error}</p>}
                            <Button className="w-full" disabled={code.length !== 6 || submitting} onClick={() => void submitCode()}>
                                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Verificar
                            </Button>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};
