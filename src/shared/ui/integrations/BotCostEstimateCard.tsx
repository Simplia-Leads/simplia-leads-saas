import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Coins, Lightbulb, Loader2 } from "lucide-react";
import { getBotCostEstimate } from "@/infrastructure/supabase/BotCostEstimateClient";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const CURRENCY_KEY = "sl-cost-currency";
const CURRENCY_NAMES: Record<string, string> = {
    USD: "Dólar (USD)", EUR: "Euro (EUR)", MXN: "Peso mexicano (MXN)", COP: "Peso colombiano (COP)",
    PEN: "Sol peruano (PEN)", CLP: "Peso chileno (CLP)", ARS: "Peso argentino (ARS)", GTQ: "Quetzal (GTQ)",
    DOP: "Peso dominicano (DOP)", BOB: "Boliviano (BOB)",
};

const readCurrency = (): string => {
    try {
        return window.localStorage.getItem(CURRENCY_KEY) || "USD";
    } catch {
        return "USD";
    }
};

/** Montos pequeños con dos cifras significativas («US$ 0,0025»); los grandes, con dos decimales. */
const money = (value: number, currency: string, small = false) => new Intl.NumberFormat("es-EC", {
    style: "currency",
    currency,
    ...(small ? { minimumSignificantDigits: 2, maximumSignificantDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
}).format(value);

/**
 * Cuánto le cuesta al negocio, en su propia cuenta de OpenAI, cada mensaje de
 * su asistente y cada lead hasta agendar. Solo resultados y consejos: la
 * fórmula vive en el servidor (`estimate_bot_cost`) y nunca se muestra.
 */
export const BotCostEstimateCard = ({
    projectId,
    objective,
}: {
    projectId?: string;
    objective?: "appointments" | "meetings" | null;
}) => {
    const query = useQuery({
        queryKey: ["bot-cost-estimate", projectId ?? "current"],
        queryFn: () => getBotCostEstimate(projectId),
        staleTime: 5 * 60_000,
    });
    const booking = objective === "meetings" ? "una reunión" : "una cita";
    const [currency, setCurrency] = useState(readCurrency);

    if (query.isLoading) {
        return (
            <Card className="shadow-card">
                <CardContent className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />Calculando el costo de tu asistente…
                </CardContent>
            </Card>
        );
    }
    const estimate = query.data;
    if (query.isError || !estimate) return null;

    const rates = estimate.exchangeRates && Object.keys(estimate.exchangeRates).length ? estimate.exchangeRates : { USD: 1 };
    const activeCurrency = rates[currency] ? currency : "USD";
    const rate = rates[activeCurrency] ?? 1;
    const perMessage = estimate.costPerMessageUsd * rate;
    const perLead = estimate.costPerLeadUsd * rate;
    const chooseCurrency = (value: string) => {
        setCurrency(value);
        try {
            window.localStorage.setItem(CURRENCY_KEY, value);
        } catch {
            // Sin almacenamiento la moneda elegida vale solo para esta vista.
        }
    };
    const questions = estimate.qualifyingQuestions;
    const drivers = [
        questions.longest > 0
            ? questions.longest === questions.shortest
                ? `${questions.longest} ${questions.longest === 1 ? "pregunta filtro" : "preguntas filtro"}`
                : `entre ${questions.shortest} y ${questions.longest} preguntas filtro`
            : "sin preguntas filtro",
        estimate.hasCatalog ? "con catálogo de productos" : "sin catálogo de productos",
    ];

    return (
        <Card className="border-primary/20 shadow-card">
            <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start gap-3">
                    <Coins className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                    <div className="min-w-0 flex-1">
                        <CardTitle className="text-base">Costo estimado de tu asistente</CardTitle>
                        <CardDescription className="mt-1 leading-6">
                            Lo que se descuenta de tu cuenta de OpenAI por las respuestas de tu asistente, según cómo lo configuraste ({drivers.join(", ")}).
                        </CardDescription>
                    </div>
                    <Select value={activeCurrency} onValueChange={chooseCurrency}>
                        <SelectTrigger className="h-10 w-full sm:w-56" aria-label="Moneda en la que ver el costo"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {Object.keys(rates).map((code) => <SelectItem key={code} value={code}>{CURRENCY_NAMES[code] ?? code}</SelectItem>)}
                        </SelectContent>
                    </Select>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border bg-white p-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Por mensaje</p>
                        <p className="mt-1 text-2xl font-bold text-[#071D4F]">{money(perMessage, activeCurrency, true)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">Cada respuesta de tu asistente: <strong>{money(perMessage * 1000, activeCurrency)}</strong> por cada 1.000 mensajes.</p>
                    </div>
                    <div className="rounded-xl border bg-white p-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">Por lead, hasta agendar</p>
                        <p className="mt-1 text-2xl font-bold text-[#071D4F]">≈ {money(perLead, activeCurrency, true)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                            <strong>{money(perLead * 100, activeCurrency)}</strong> por cada 100 leads. Es una conversación completa hasta que el cliente agenda {booking} (entre {estimate.shortestMessages} y {estimate.longestMessages} mensajes, más dudas en el camino).
                        </p>
                    </div>
                </div>
                <div className="space-y-2 rounded-xl bg-muted/40 p-3">
                    <p className="flex items-center gap-2 text-sm font-semibold text-[#071D4F]">
                        <Lightbulb className="h-4 w-4 text-amber-600" aria-hidden />Para bajar el costo
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {estimate.recommendations.map((item) => <li key={item}>{item}</li>)}
                    </ul>
                </div>
                <p className="text-xs text-muted-foreground">
                    Es un promedio estimado: conversaciones con más dudas cuestan un poco más. OpenAI cobra en dólares
                    {activeCurrency !== "USD" ? "; la conversión a otra moneda es aproximada" : ""}.
                </p>
            </CardContent>
        </Card>
    );
};
