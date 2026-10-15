import { Package } from "lucide-react";

/** A finished catalog card with fictitious data, so the empty form is never the only reference. */
export const CatalogItemExample = () => (
    <div className="grid gap-3 sm:grid-cols-2" aria-label="Ejemplo de fichas de catálogo">
        {[
            { name: "Limpieza dental", category: "Odontología general", price: "USD 40", detail: "Incluye valoración y limpieza. No incluye radiografías." },
            { name: "Ortodoncia", category: "Ortodoncia", price: "Desde USD 900", detail: "Precio final según valoración. Se paga en cuotas." },
        ].map((item) => (
            <div key={item.name} className="rounded-xl border border-border bg-white p-3">
                <div className="flex items-start gap-2">
                    <Package className="mt-0.5 h-4 w-4 flex-none text-primary" aria-hidden />
                    <div className="space-y-1">
                        <p className="font-semibold text-[#071D4F]">{item.name}</p>
                        <p className="text-xs text-muted-foreground">{item.category} · <span className="font-semibold text-foreground">{item.price}</span></p>
                        <p className="text-xs text-muted-foreground">{item.detail}</p>
                    </div>
                </div>
            </div>
        ))}
    </div>
);
