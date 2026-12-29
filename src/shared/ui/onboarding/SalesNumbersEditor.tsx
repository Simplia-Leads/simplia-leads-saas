import { useState, type ReactNode } from "react";
import { Calculator, ChevronLeft, ChevronRight } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    BUSINESS_DATA_CURRENCIES,
    BUSINESS_MODEL_OPTIONS,
    isMoneyMetricEmpty,
    type InternalBusinessData,
    type MoneyMetric,
} from "@/domain/business/internalBusinessData";
import { calculateAverageTicket, calculateCac, calculateLtv } from "@/domain/business/salesMetricCalculators";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { InfoSealPopover as InfoSeal, type InfoSealContent } from "@/shared/ui/onboarding/InfoSealPopover";

/**
 * «Tus números de venta»: modelo de negocio, ticket promedio, LTV y CAC. Es el mismo componente en el onboarding y en
 * Ajustes del asistente (Bloque 6, 2026-12-21). Solo presenta: quien lo usa guarda, valida y dice en qué parte está.
 * El ticket y el modelo son obligatorios; LTV y CAC son opcionales y no entran al prompt del asistente.
 */
export const SALES_NUMBERS_SUB_STEPS = ["modelo", "ticket", "ltv", "cac"] as const;
export type SalesNumbersSubStep = (typeof SALES_NUMBERS_SUB_STEPS)[number];
const SUB_STEPS = SALES_NUMBERS_SUB_STEPS;
type SubStep = SalesNumbersSubStep;
const SUB_LABELS: Record<SubStep, string> = { modelo: "Modelo de negocio", ticket: "Ticket promedio", ltv: "LTV (opcional)", cac: "CAC (opcional)" };
type MetricKey = "averageTicket" | "ltv" | "cac";
const METRIC_OF: Record<Exclude<SubStep, "modelo">, MetricKey> = { ticket: "averageTicket", ltv: "ltv", cac: "cac" };


const toNumber = (raw: string): number | null => (raw === "" ? null : Number(raw));
const hasMoneyValue = (metric: MoneyMetric) => metric.mode === "single" ? metric.value != null : metric.min != null || metric.max != null;
const formatMoney = (value: number, currency: string) => `${currency} ${value.toLocaleString("es", { maximumFractionDigits: 2 })}`;

/** The same currency + single/range editor the step always had. */
const MoneyInput = ({ id, value, error, onChange }: { id: string; value: MoneyMetric; error?: string; onChange: (value: MoneyMetric) => void }) => (
    <div className="space-y-3">
        <div className="grid grid-cols-[110px_1fr] gap-3">
            <Select value={value.currency} onValueChange={(currency) => onChange({ ...value, currency })}>
                <SelectTrigger aria-label="Moneda"><SelectValue /></SelectTrigger>
                <SelectContent>{BUSINESS_DATA_CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={value.mode} onValueChange={(mode: "single" | "range") => onChange({ ...value, mode })}>
                <SelectTrigger aria-label="Tipo de valor"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="single">Un valor aproximado</SelectItem><SelectItem value="range">Un rango (mínimo y máximo)</SelectItem></SelectContent>
            </Select>
        </div>
        {value.mode === "single" ? (
            <Input id={id} aria-label="Valor estimado" type="number" inputMode="decimal" min="0" step="0.01" className="min-h-12 text-base" placeholder="Valor estimado" value={value.value ?? ""} onChange={(event) => onChange({ ...value, value: toNumber(event.target.value) })} data-help-id={`internal.${id}`} />
        ) : (
            <div className="grid grid-cols-2 gap-3">
                <Input aria-label="Mínimo" type="number" inputMode="decimal" min="0" step="0.01" placeholder="Mínimo" value={value.min ?? ""} onChange={(event) => onChange({ ...value, min: toNumber(event.target.value) })} />
                <Input aria-label="Máximo" type="number" inputMode="decimal" min="0" step="0.01" placeholder="Máximo" value={value.max ?? ""} onChange={(event) => onChange({ ...value, max: toNumber(event.target.value) })} />
            </div>
        )}
        {error && <p className="text-sm font-medium text-destructive" role="alert">{error}</p>}
    </div>
);

/** "Calcúlalo conmigo": inputs the business does know, a live result, and an explicit "Usar este valor". */
const CalculatorPanel = ({ fields, result, currency, formula, onUse, triggerLabel = "¿No lo sabes? Calcúlalo conmigo" }: {
    fields: Array<{ id: string; label: string; hint?: string; value: number | null; onChange: (value: number | null) => void }>;
    result: number | null;
    currency: string;
    formula: string;
    onUse: (value: number) => void;
    triggerLabel?: string;
}) => (
    <Accordion type="single" collapsible className="rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-4">
        <AccordionItem value="calc" className="border-b-0">
            <AccordionTrigger className="min-h-12 text-sm font-semibold text-[#071D4F] hover:no-underline">
                <span className="flex items-center gap-2"><Calculator className="h-4 w-4 text-primary" aria-hidden />{triggerLabel}</span>
            </AccordionTrigger>
            <AccordionContent className="space-y-3">
                <p className="text-xs text-muted-foreground">{formula}</p>
                <div className={`grid gap-3 ${fields.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
                    {fields.map((field) => (
                        <div key={field.id} className="space-y-1">
                            <Label htmlFor={field.id} className="text-xs">{field.label}</Label>
                            <Input id={field.id} type="number" inputMode="decimal" min="0" step="any" value={field.value ?? ""} onChange={(event) => field.onChange(toNumber(event.target.value))} />
                            {field.hint && <p className="text-[11px] text-muted-foreground">{field.hint}</p>}
                        </div>
                    ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
                    <span className="text-sm" aria-live="polite">
                        {result === null ? "Completa los datos para ver el resultado." : <>Resultado: <strong className="text-[#071D4F]">{formatMoney(result, currency)}</strong></>}
                    </span>
                    <Button type="button" size="sm" disabled={result === null} onClick={() => result !== null && onUse(result)}>Usar este valor</Button>
                </div>
            </AccordionContent>
        </AccordionItem>
    </Accordion>
);

const MetricCard = ({ title, info, children }: { title: string; info: InfoSealContent; children: ReactNode }) => (
    <Card className="shadow-card animate-fade-in">
        <CardContent className="space-y-4 pt-6">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-lg font-semibold text-[#071D4F]">{title}</p>
                    <p className="text-sm text-muted-foreground">{info.definition}</p>
                </div>
                <InfoSeal info={info} />
            </div>
            {children}
        </CardContent>
    </Card>
);


export type SalesNumbersInfoSeals = Record<"averageTicket" | "ltv" | "cac" | "businessModels", InfoSealContent>;

export const salesNumbersSubStepHasError = (key: SalesNumbersSubStep, errors: Record<string, string | undefined>): boolean =>
    key === "modelo" ? Boolean(errors.businessModels || errors.otherBusinessModel) : Boolean(errors[METRIC_OF[key]]);

export const SalesNumbersEditor = ({ data, onChange, errors, sub, onSubChange, infoSeals, finalAction }: {
    data: InternalBusinessData;
    onChange: (update: (current: InternalBusinessData) => InternalBusinessData) => void;
    errors: Record<string, string | undefined>;
    sub: SalesNumbersSubStep;
    onSubChange: (next: SalesNumbersSubStep) => void;
    infoSeals: SalesNumbersInfoSeals;
    /** El botón que guarda: lo pone quien usa el componente, porque guardar es distinto en cada pantalla. */
    finalAction: ReactNode;
}) => {
    // Calculator inputs are helpers only — never saved, never sent to the server.
    const [calc, setCalc] = useState<Record<string, number | null>>({});
    const setCalcValue = (key: string) => (value: number | null) => setCalc((current) => ({ ...current, [key]: value }));
    const setData = onChange;
    const setMetric = (key: MetricKey) => (metric: MoneyMetric) => setData((current) => ({ ...current, [key]: metric }));
    const applyResult = (key: MetricKey) => (value: number) => setData((current) => ({ ...current, [key]: { ...current[key], mode: "single", value } }));
    const ticketForLtv = calc.ltvTicket ?? (data.averageTicket.mode === "single" ? data.averageTicket.value ?? null : null);
    const index = SUB_STEPS.indexOf(sub);
    const previous = index > 0 ? SUB_STEPS[index - 1] : null;
    const next = index < SUB_STEPS.length - 1 ? SUB_STEPS[index + 1] : null;
    const navItems = SUB_STEPS.map((key) => ({
        key,
        label: SUB_LABELS[key],
        done: key === "modelo" ? data.businessModels.length > 0 : !isMoneyMetricEmpty(data[METRIC_OF[key]]),
        error: salesNumbersSubStepHasError(key, errors),
    }));
    return (
        <div className="space-y-4">
                <SubStepNav items={navItems} current={sub} onSelect={(key) => onSubChange(key as SalesNumbersSubStep)} />

                {sub === "modelo" && (
                    <MetricCard title="¿Cómo gana dinero tu negocio?" info={infoSeals.businessModels}>
                        <p className="text-sm text-muted-foreground">Marca una o varias opciones.</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                            {BUSINESS_MODEL_OPTIONS.map((model) => (
                                <label key={model} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition-colors hover:bg-muted/40">
                                    <Checkbox checked={data.businessModels.includes(model)} onCheckedChange={(checked) => setData((current) => ({ ...current, businessModels: checked ? [...current.businessModels, model] : current.businessModels.filter((item) => item !== model) }))} />
                                    <span>{model}</span>
                                </label>
                            ))}
                        </div>
                        {data.businessModels.includes("Otro") && <Input aria-label="Describe el otro modelo" placeholder="Describe el otro modelo" value={data.otherBusinessModel || ""} onChange={(event) => setData((current) => ({ ...current, otherBusinessModel: event.target.value }))} />}
                        {(errors.businessModels || errors.otherBusinessModel) && <p className="text-sm font-medium text-destructive" role="alert">{errors.businessModels || errors.otherBusinessModel}</p>}
                    </MetricCard>
                )}

                {sub === "ticket" && (
                    <MetricCard title="Ticket promedio" info={infoSeals.averageTicket}>
                        <MoneyInput id="averageTicket" value={data.averageTicket} error={errors.averageTicket} onChange={setMetric("averageTicket")} />
                        <CalculatorPanel
                            formula="Ticket promedio = lo que vendiste en un periodo ÷ cuántas ventas hiciste en ese mismo periodo. Ejemplo: 10.000 ÷ 50 = 200."
                            currency={data.averageTicket.currency}
                            result={calculateAverageTicket(calc.ticketSales, calc.ticketCount)}
                            onUse={applyResult("averageTicket")}
                            fields={[
                                { id: "calc-ticket-sales", label: "Ventas del periodo", hint: "Por ejemplo, el último mes", value: calc.ticketSales ?? null, onChange: setCalcValue("ticketSales") },
                                { id: "calc-ticket-count", label: "Número de ventas", hint: "En el mismo periodo", value: calc.ticketCount ?? null, onChange: setCalcValue("ticketCount") },
                            ]}
                        />
                    </MetricCard>
                )}

                {sub === "ltv" && (
                    <MetricCard title="LTV: cuánto te deja un cliente en total" info={infoSeals.ltv}>
                        <p className="rounded-xl bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">Es opcional: puedes dejarlo vacío. Es para tu propia referencia y no cambia cómo responde el asistente.</p>
                        <MoneyInput id="ltv" value={data.ltv} error={errors.ltv} onChange={setMetric("ltv")} />
                        <CalculatorPanel
                            formula="LTV = ticket promedio × compras al año × años que sigue siendo tu cliente. Ejemplo: 200 × 0,5 × 24 = 2.400. Es el ingreso total del cliente, no la ganancia."
                            currency={data.ltv.currency}
                            result={calculateLtv(ticketForLtv, calc.ltvFrequency, calc.ltvYears)}
                            onUse={applyResult("ltv")}
                            fields={[
                                { id: "calc-ltv-ticket", label: "Ticket promedio", hint: "Lo tomamos de tu ticket promedio", value: ticketForLtv, onChange: setCalcValue("ltvTicket") },
                                { id: "calc-ltv-frequency", label: "Compras al año", hint: "Ej.: 2 si compra cada 6 meses", value: calc.ltvFrequency ?? null, onChange: setCalcValue("ltvFrequency") },
                                { id: "calc-ltv-years", label: "Años como cliente", value: calc.ltvYears ?? null, onChange: setCalcValue("ltvYears") },
                            ]}
                        />
                    </MetricCard>
                )}

                {sub === "cac" && (
                    <MetricCard title="CAC aproximado: cuánto te cuesta conseguir un cliente" info={infoSeals.cac}>
                        <p className="rounded-xl bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">
                            Es opcional y no cambia cómo responde el asistente. No necesita ser exacto: si ya tienes una estimación, escríbela; si no, usa el cálculo rápido con los datos de un mismo mes.
                        </p>
                        <MoneyInput id="cac" value={data.cac} error={errors.cac} onChange={setMetric("cac")} />
                        <CalculatorPanel
                            triggerLabel="Ayúdame a estimarlo con dos datos"
                            formula="Suma aproximadamente lo que gastaste para atraer clientes en un mes y divídelo para los clientes nuevos de ese mismo mes. Ejemplo: 1.500 ÷ 10 = 150."
                            currency={data.cac.currency}
                            result={calculateCac(calc.cacTotal, 0, calc.cacCustomers)}
                            onUse={applyResult("cac")}
                            fields={[
                                { id: "calc-cac-total", label: "Gasto total para conseguir clientes", hint: "Publicidad, comisiones y ventas del mes", value: calc.cacTotal ?? null, onChange: setCalcValue("cacTotal") },
                                { id: "calc-cac-customers", label: "Clientes nuevos del mes", hint: "Solo los nuevos, no todos tus clientes", value: calc.cacCustomers ?? null, onChange: setCalcValue("cacCustomers") },
                            ]}
                        />
                    </MetricCard>
                )}

            <div className="flex flex-wrap items-center justify-between gap-3">
                <Button type="button" variant="outline" disabled={!previous} onClick={() => previous && onSubChange(previous)} className="min-h-11">
                    <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                </Button>
                {next ? (
                    <Button type="button" onClick={() => onSubChange(next)} className="min-h-11">
                        Siguiente: {SUB_LABELS[next]} <ChevronRight className="ml-1 h-4 w-4" />
                    </Button>
                ) : finalAction}
            </div>
        </div>
    );
};
