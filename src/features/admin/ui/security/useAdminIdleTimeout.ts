import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"] as const;

/**
 * Política de sesión (Fase F, doc §19): cierra la sesión de /admin tras 30
 * minutos sin actividad del usuario. Complementa (no reemplaza) la duración
 * máxima de 8h aplicada del lado del servidor (`enforce_admin_session_max_duration`,
 * migración 20260828140000) — esta parte SÍ tiene que vivir en el frontend
 * porque "actividad" (mover el mouse, escribir, hacer scroll) es información
 * que solo el navegador tiene; el servidor no ve nada de eso entre requests.
 *
 * Se monta solo dentro de MfaGate, es decir, solo mientras la sesión ya
 * pasó el 2FA obligatorio de /admin — nunca afecta al resto de la app.
 */
export function useAdminIdleTimeout() {
    const { signOut } = useAuth();

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;

        const handleIdle = () => {
            toast.error("Tu sesión de /admin se cerró por 30 minutos de inactividad.");
            void signOut();
        };

        const resetTimer = () => {
            clearTimeout(timer);
            timer = setTimeout(handleIdle, IDLE_TIMEOUT_MS);
        };

        for (const eventName of ACTIVITY_EVENTS) {
            window.addEventListener(eventName, resetTimer, { passive: true });
        }
        resetTimer();

        return () => {
            clearTimeout(timer);
            for (const eventName of ACTIVITY_EVENTS) {
                window.removeEventListener(eventName, resetTimer);
            }
        };
    }, [signOut]);
}
