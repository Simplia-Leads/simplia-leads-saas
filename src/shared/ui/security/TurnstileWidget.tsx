import { useEffect, useRef } from "react";

// Cloudflare Turnstile — layer 3 of the free-trial anti-abuse gate (see
// docs/business/SL-PMO-012). Loaded with explicit rendering, same idempotent
// script-injection pattern as CheckoutPage.tsx's `loadCajitaSdk` for the
// PayPhone Cajita widget.
declare global {
    interface Window {
        turnstile?: {
            render: (container: string | HTMLElement, options: Record<string, unknown>) => string;
            reset: (widgetId?: string) => void;
            remove: (widgetId: string) => void;
        };
    }
}

const TURNSTILE_JS = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const loadTurnstileSdk = () =>
    new Promise<void>((resolve, reject) => {
        if (window.turnstile) return resolve();
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_JS}"]`);
        if (existing) {
            existing.addEventListener("load", () => resolve());
            existing.addEventListener("error", () => reject(new Error("No se pudo cargar la verificación anti-bot.")));
            if (window.turnstile) resolve();
            return;
        }
        const script = document.createElement("script");
        script.src = TURNSTILE_JS;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("No se pudo cargar la verificación anti-bot."));
        document.body.appendChild(script);
    });

export interface TurnstileWidgetProps {
    siteKey: string;
    action: string;
    onToken: (token: string) => void;
    onExpire?: () => void;
}

/**
 * Renders nothing (returns null) when no site key is configured — the free
 * trial ships with `turnstile_required = false` for a 24h soak, so a missing
 * `VITE_TURNSTILE_SITE_KEY` must never block signup, just skip verification.
 */
export const TurnstileWidget = ({ siteKey, action, onToken, onExpire }: TurnstileWidgetProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);

    useEffect(() => {
        if (!siteKey || !containerRef.current) return;
        let cancelled = false;
        loadTurnstileSdk()
            .then(() => {
                if (cancelled || !window.turnstile || !containerRef.current) return;
                widgetIdRef.current = window.turnstile.render(containerRef.current, {
                    sitekey: siteKey,
                    action,
                    callback: (token: string) => onToken(token),
                    "expired-callback": () => onExpire?.(),
                    "error-callback": () => onExpire?.(),
                });
            })
            .catch(() => onExpire?.());
        return () => {
            cancelled = true;
            if (widgetIdRef.current && window.turnstile) {
                window.turnstile.remove(widgetIdRef.current);
                widgetIdRef.current = null;
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [siteKey, action]);

    if (!siteKey) return null;
    return <div ref={containerRef} />;
};
