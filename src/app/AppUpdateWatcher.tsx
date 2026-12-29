import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { toast } from "sonner";
import {
    APP_UPDATE_POLL_MS,
    buildSignatureFromHtml,
    parseReloadAttempt,
    shouldCheckNow,
    shouldOfferUpdate,
    shouldReloadOnNavigation,
} from "@/domain/app/appBuild";
import { getActingForMember } from "@/lib/adminViewContext";

/**
 * La app se pone al día sola después de cada publicación (docs/architecture/ACTUALIZACION_DE_LA_APP_EN_EL_NAVEGADOR.md).
 *
 * Con la pestaña a la vista pregunta por el HTML publicado (al volver a ella, cada 5 min, al volver del historial y al
 * recuperar internet). Si su marca es otra: aviso fijo con «Actualizar», y la siguiente vez que la persona cambie de
 * pantalla la página se recarga sola con la versión nueva. Oculta, nunca pregunta. No toca Supabase: solo pide el
 * HTML (unos KB) al mismo dominio. En desarrollo no hace nada.
 */
const RELOAD_ATTEMPT_KEY = "simplia-app-update-reload";
const TOAST_ID = "simplia-app-update";

const readReloadAttempt = () => {
    try {
        return parseReloadAttempt(window.sessionStorage.getItem(RELOAD_ATTEMPT_KEY));
    } catch {
        return null;
    }
};

const reloadForNewBuild = (signature: string) => {
    try {
        window.sessionStorage.setItem(RELOAD_ATTEMPT_KEY, JSON.stringify({ signature, at: Date.now() }));
    } catch {
        /* sin sessionStorage: recarga igual */
    }
    window.location.reload();
};

const fetchServedSignature = async (): Promise<string | null> => {
    try {
        // no-store: el navegador manda `Cache-Control: no-cache`, como Ctrl+F5. El parámetro evita cualquier copia
        // intermedia por URL.
        const response = await fetch(`/?_v=${Date.now()}`, { cache: "no-store", credentials: "omit" });
        if (!response.ok) return null;
        return buildSignatureFromHtml(await response.text());
    } catch {
        return null; // sin internet o el sitio no responde: se pregunta otra vez más tarde
    }
};

export default function AppUpdateWatcher() {
    const location = useLocation();
    const runningSignature = useRef<string | null>(null);
    const lastCheckAt = useRef(Date.now()); // recién cargada: nada que preguntar todavía
    const previousPath = useRef(location.pathname);
    const [readySignature, setReadySignature] = useState<string | null>(null);

    const check = useCallback(async () => {
        const now = Date.now();
        const visible = document.visibilityState === "visible";
        if (!shouldCheckNow({ now, lastCheckAt: lastCheckAt.current, visible, online: navigator.onLine })) return;
        lastCheckAt.current = now;
        const served = await fetchServedSignature();
        if (served && shouldOfferUpdate(runningSignature.current, served, readReloadAttempt(), Date.now())) {
            setReadySignature(served);
        }
    }, []);

    useEffect(() => {
        if (import.meta.env.DEV) return;
        runningSignature.current = buildSignatureFromHtml(document.head.innerHTML);
        if (!runningSignature.current) return;

        const onVisible = () => { if (document.visibilityState === "visible") void check(); };
        const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void check(); };
        const onOnline = () => { void check(); };
        document.addEventListener("visibilitychange", onVisible);
        window.addEventListener("pageshow", onPageShow);
        window.addEventListener("online", onOnline);
        const timer = window.setInterval(() => { void check(); }, APP_UPDATE_POLL_MS);
        return () => {
            document.removeEventListener("visibilitychange", onVisible);
            window.removeEventListener("pageshow", onPageShow);
            window.removeEventListener("online", onOnline);
            window.clearInterval(timer);
        };
    }, [check]);

    useEffect(() => {
        if (!readySignature) return;
        toast("Hay una versión nueva de SimpliaLeads", {
            id: TOAST_ID,
            description: "Se cargará sola cuando cambies de pantalla. Si prefieres, actualiza ahora.",
            duration: Infinity,
            action: { label: "Actualizar", onClick: () => reloadForNewBuild(readySignature) },
        });
    }, [readySignature]);

    useEffect(() => {
        const nextPath = location.pathname;
        const from = previousPath.current;
        previousPath.current = nextPath;
        if (readySignature && shouldReloadOnNavigation({
            updateReady: true,
            previousPath: from,
            nextPath,
            actingForMember: Boolean(getActingForMember()),
        })) {
            reloadForNewBuild(readySignature);
        }
    }, [location.pathname, readySignature]);

    return null;
}
