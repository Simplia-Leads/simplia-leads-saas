import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Receipt, Save, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BUSINESS_DATA_CURRENCIES, emptyInternalBusinessData } from "@/domain/business/internalBusinessData";
import { type InfoSealV1, type InternalBusinessDataV1, type MoneyMetricV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { BUSINESS_MODEL_OPTIONS, INTERNAL_INFO_SEALS, validateInternalBusinessData } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, IconBadge, staggerDelay, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const MoneyCard = ({ label, info, value, error, onChange, icon, style }: { label: string; info: InfoSealV1; value: MoneyMetricV1; error?: string; onChange: (value: MoneyMetricV1) => void; icon?: LucideIcon; style?: React.CSSProperties }) => (
    <Card className="shadow-card animate-fade-in" style={style}>
        <CardHeader><div className="flex items-start justify-between"><div className="flex items-center gap-3">{icon && <IconBadge icon={icon} variant="primary" />}<div><CardTitle className="text-lg">{label}</CardTitle><CardDescription>Obligatorio</CardDescription></div></div><InfoSeal info={info} /></div></CardHeader>
        <CardContent className="space-y-4">
            <div className="grid grid-cols-[120px_1fr] gap-3">
                <Select value={value.currency} onValueChange={(currency) => onChange({ ...value, currency })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{BUSINESS_DATA_CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent></Select>
                <Select value={value.mode} onValueChange={(mode: "single" | "range") => onChange({ ...value, mode })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="single">Valor único</SelectItem><SelectItem value="range">Rango</SelectItem></SelectContent></Select>
            </div>
            {value.mode === "single" ? <Input type="number" min="0" step="0.01" placeholder="Valor estimado" value={value.value ?? ""} onChange={(event) => onChange({ ...value, value: event.target.value === "" ? null : Number(event.target.value) })} /> : <div className="grid grid-cols-2 gap-3"><Input type="number" min="0" step="0.01" placeholder="Mínimo" value={value.min ?? ""} onChange={(event) => onChange({ ...value, min: event.target.value === "" ? null : Number(event.target.value) })} /><Input type="number" min="0" step="0.01" placeholder="Máximo" value={value.max ?? ""} onChange={(event) => onChange({ ...value, max: event.target.value === "" ? null : Number(event.target.value) })} /></div>}
            {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
    </Card>
);

export const InternalStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [data, setData] = useState<InternalBusinessDataV1>(project.internalData || emptyInternalBusinessData());
    const [errors, setErrors] = useState<Record<string, string>>({});
    // El intento de finalize_base_context ya NO vive aquí: se decoupleó a un
    // efecto en segundo plano en el componente padre (ver
    // `useFinalizeBaseContextWhenReady`) para que corra sin importar en qué
    // paso esté el usuario — Catálogo y Preguntas filtro ya no dependen de
    // pasar por este guardado para desbloquearse (2026-09-16: ninguno de los
    // dos lee context_fields, así que no tienen nada que esperar).
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveInternalData(project.id, data),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success(updated.status === "scraping"
                ? "Datos internos guardados. Puedes seguir con Catálogo y Preguntas filtro mientras el análisis del sitio/redes termina en segundo plano."
                : "Datos internos guardados. Continuamos con tus productos y servicios.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Datos internos obligatorios</h2><p className="mt-1 text-muted-foreground">No podemos obtener estos datos automáticamente de tu sitio web o redes; necesitamos que los ingreses tú.</p></div>
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
                <MoneyCard label="Ticket promedio" info={INTERNAL_INFO_SEALS.averageTicket} value={data.averageTicket} error={errors.averageTicket} onChange={(averageTicket) => setData((current) => ({ ...current, averageTicket }))} icon={Receipt} style={staggerDelay(0)} />
                <MoneyCard label="LTV del cliente" info={INTERNAL_INFO_SEALS.ltv} value={data.ltv} error={errors.ltv} onChange={(ltv) => setData((current) => ({ ...current, ltv }))} icon={TrendingUp} style={staggerDelay(1)} />
                <MoneyCard label="CAC del negocio" info={INTERNAL_INFO_SEALS.cac} value={data.cac} error={errors.cac} onChange={(cac) => setData((current) => ({ ...current, cac }))} icon={Target} style={staggerDelay(2)} />
                <Card className="shadow-card animate-fade-in" style={staggerDelay(3)}><CardHeader><div className="flex items-start justify-between"><div><CardTitle className="text-lg">Modelo de negocio</CardTitle><CardDescription>Obligatorio, selección múltiple</CardDescription></div><InfoSeal info={INTERNAL_INFO_SEALS.businessModels} /></div></CardHeader><CardContent className="space-y-3"><div className="grid grid-cols-2 gap-2">{BUSINESS_MODEL_OPTIONS.map((model) => <label key={model} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition-colors duration-200 hover:bg-muted/40"><Checkbox checked={data.businessModels.includes(model)} onCheckedChange={(checked) => setData((current) => ({ ...current, businessModels: checked ? [...current.businessModels, model] : current.businessModels.filter((item) => item !== model) }))} /><span>{model}</span></label>)}</div>{data.businessModels.includes("Otro") && <Input placeholder="Describe el otro modelo" value={data.otherBusinessModel || ""} onChange={(event) => setData((current) => ({ ...current, otherBusinessModel: event.target.value }))} />}{(errors.businessModels || errors.otherBusinessModel) && <p className="text-sm text-destructive">{errors.businessModels || errors.otherBusinessModel}</p>}</CardContent></Card>
            </div>
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{project.status === "scraping" ? "Guardar datos internos" : "Guardar y continuar a objetivo"}</Button></div>
        </div>
    );
};
