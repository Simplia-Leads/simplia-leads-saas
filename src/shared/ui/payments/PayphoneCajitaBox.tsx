import { useEffect } from "react";
import { toast } from "sonner";
import { loadCajitaSdk } from "./loadCajitaSdk";

/** Formulario de tarjeta de PayPhone: carga el SDK y lo dibuja dentro de su propio contenedor. */
export const PayphoneCajitaBox = ({ config, containerId }: { config: Record<string, unknown>; containerId: string }) => {
    useEffect(() => {
        let cancelled = false;
        loadCajitaSdk()
            .then(() => {
                if (cancelled || !window.PPaymentButtonBox) return;
                try {
                    new window.PPaymentButtonBox(config).render(containerId);
                } catch {
                    toast.error("No se pudo mostrar el formulario de tarjeta. Intenta de nuevo.");
                }
            })
            .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo cargar el pago con tarjeta."));
        return () => {
            cancelled = true;
        };
    }, [config, containerId]);

    return <div id={containerId} className="rounded-xl border bg-white p-4" />;
};
