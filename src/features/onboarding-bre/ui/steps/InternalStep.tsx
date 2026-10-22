import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calculator, ChevronLeft, ChevronRight, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BUSINESS_DATA_CURRENCIES, emptyInternalBusinessData } from "@/domain/business/internalBusinessData";
import { calculateAverageTicket, calculateCac, calculateLtv } from "@/domain/business/salesMetricCalculators";
import { type InfoSealV1, type InternalBusinessDataV1, type MoneyMetricV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { BUSINESS_MODEL_OPTIONS, INTERNAL_INFO_SEALS, validateInternalBusinessData } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";

const SUB_STEPS = ["modelo", "ticket", "ltv", "cac"] as const;
type SubStep = (typeof SUB_STEPS)[number];
const SUB_LABELS: Record<SubStep, string> = { modelo: "Modelo de negocio", ticket: "Ticket promedio", ltv: "LTV", cac: "CAC" };
type MetricKey = "averageTicket" | "ltv" | "cac";
const METRIC_OF: Record<Exclude<SubStep, "modelo">, MetricKey> = { ticket: "averageTicket", ltv: "ltv", cac: "cac" };

const toNumber = (raw: string): number | null => (raw === "" ? null : Number(raw));
const hasMoneyValue = (metric: MoneyMetricV1) => metric.mode === "single" ? metric.value != null : metric.min != null || metric.max != null;
const formatMoney = (value: number, currency: string) => `${currency} ${value.toLocaleString("es", { maximumFractionDigits: 2 })}`;

/** The same currency + single/range editor the step always had. */
const MoneyInput = ({ id, value, error, onChange }: { id: string; value: MoneyMetricV1; error?: string; onChange: (value: MoneyMetricV1) => void }) => (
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

const MetricCard = ({ title, info, children }: { title: string; info: InfoSealV1; children: ReactNode }) => (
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

export const InternalStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const draft = useStepDraft<InternalBusinessDataV1>(project.id, "internal", project.internalData || emptyInternalBusinessData());
    const data = draft.value;
    const setData = draft.setValue;
    const sub = useSubStep(SUB_STEPS);
    const [errors, setErrors] = useState<Record<string, string>>({});
    // Calculator inputs are helpers only — never saved, never sent to the server.
    const [calc, setCalc] = useState<Record<string, number | null>>({});
    const setCalcValue = (key: string) => (value: number | null) => setCalc((current) => ({ ...current, [key]: value }));
    // El intento de finalize_base_context ya NO vive aquí: corre en segundo
    // plano en ProjectWizard sin importar en qué paso esté el usuario.
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveInternalData(project.id, data),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success(updated.status === "scraping"
                ? "Números guardados. Puedes seguir con lo que vendes mientras terminamos de leer tu información."
                : "Números guardados. Continuamos con lo que vendes.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const subHasError = (key: SubStep, source: Record<string, string>) =>
        key === "modelo" ? Boolean(source.businessModels || source.otherBusinessModel) : Boolean(source[METRIC_OF[key]]);
    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) {
            mutation.mutate();
            return;
        }
        const firstWithError = SUB_STEPS.find((key) => subHasError(key, nextErrors));
        if (firstWithError) sub.go(firstWithError);
    };
    const setMetric = (key: MetricKey) => (metric: MoneyMetricV1) => setData((current) => ({ ...current, [key]: metric }));
    const applyResult = (key: MetricKey) => (value: number) => setData((current) => ({ ...current, [key]: { ...current[key], mode: "single", value } }));

    const ticketForLtv = calc.ltvTicket ?? (data.averageTicket.mode === "single" ? data.averageTicket.value ?? null : null);
    const navItems = SUB_STEPS.map((key) => ({
        key,
        label: SUB_LABELS[key],
        done: key === "modelo" ? data.businessModels.length > 0 : hasMoneyValue(data[METRIC_OF[key]]),
        error: subHasError(key, errors),
    }));

    return (
        <StepFrame draft={draftStateOf(draft)}>
            <div className="space-y-4">
                {mutation.isPending && <LoadingOverlay />}
                <SubStepNav items={navItems} current={sub.current} onSelect={(key) => sub.go(key as SubStep)} />

                {sub.current === "modelo" && (
                    <MetricCard title="¿Cómo gana dinero tu negocio?" info={INTERNAL_INFO_SEALS.businessModels}>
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

                {sub.current === "ticket" && (
                    <MetricCard title="Ticket promedio" info={INTERNAL_INFO_SEALS.averageTicket}>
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

                {sub.current === "ltv" && (
                    <MetricCard title="LTV: cuánto te deja un cliente en total" info={INTERNAL_INFO_SEALS.ltv}>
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

                {sub.current === "cac" && (
                    <MetricCard title="CAC aproximado: cuánto te cuesta conseguir un cliente" info={INTERNAL_INFO_SEALS.cac}>
                        <p className="rounded-xl bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">
                            No necesita ser exacto. Si ya tienes una estimación, escríbela; si no, usa el cálculo rápido con los datos de un mismo mes.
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
                    <Button type="button" variant="outline" disabled={!sub.previous} onClick={() => sub.previous && sub.go(sub.previous)} className="min-h-11">
                        <ChevronLeft className="mr-1 h-4 w-4" />Anterior
                    </Button>
                    {sub.next ? (
                        <Button type="button" onClick={() => sub.next && sub.go(sub.next)} className="min-h-11">
                            Siguiente: {SUB_LABELS[sub.next]} <ChevronRight className="ml-1 h-4 w-4" />
                        </Button>
                    ) : (
                        <Button size="lg" disabled={mutation.isPending} onClick={submit} className="min-h-12">
                            {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                            Guardar mis números
                        </Button>
                    )}
                </div>
            </div>
        </StepFrame>
    );
};
