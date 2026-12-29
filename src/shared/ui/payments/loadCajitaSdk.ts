// La Cajita de PayPhone renderiza el formulario de tarjeta en el navegador del cliente (IP de Ecuador), así el
// pago y la confirmación no salen de nuestro servidor en la nube (geo-bloqueado). Ver SL-PMO-003.
declare global {
    interface Window {
        PPaymentButtonBox?: new (config: Record<string, unknown>) => { render: (elementId: string) => void };
    }
}

const CAJITA_JS = "https://cdn.payphonetodoesposible.com/box/v2.0/payphone-payment-box.js";
const CAJITA_CSS = "https://cdn.payphonetodoesposible.com/box/v2.0/payphone-payment-box.css";

export const loadCajitaSdk = () =>
    new Promise<void>((resolve, reject) => {
        if (window.PPaymentButtonBox) return resolve();
        if (!document.querySelector(`link[href="${CAJITA_CSS}"]`)) {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = CAJITA_CSS;
            document.head.appendChild(link);
        }
        const existing = document.querySelector<HTMLScriptElement>(`script[src="${CAJITA_JS}"]`);
        if (existing) {
            existing.addEventListener("load", () => resolve());
            existing.addEventListener("error", () => reject(new Error("No se pudo cargar el pago con tarjeta.")));
            if (window.PPaymentButtonBox) resolve();
            return;
        }
        const script = document.createElement("script");
        script.src = CAJITA_JS;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("No se pudo cargar el pago con tarjeta."));
        document.body.appendChild(script);
    });
