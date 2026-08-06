import { useState } from 'react';
import { Building2, Info, Loader2, Receipt, ShieldCheck, Target, TrendingUp, type LucideIcon } from 'lucide-react';
import {
    BUSINESS_DATA_CURRENCIES,
    BUSINESS_MODEL_OPTIONS,
    emptyInternalBusinessData,
    validateInternalBusinessData,
    type InternalBusinessData,
    type InternalBusinessDataErrors,
    type MoneyMetric,
} from '@/domain/business/internalBusinessData';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { BotSettingsModuleKey } from '../domain/botSettings';

type SaveHandler = (moduleKey: BotSettingsModuleKey, payload: Record<string, unknown>) => Promise<void>;

interface MoneyMetricCardProps {
    fieldKey: 'averageTicket' | 'ltv' | 'cac';
    label: string;
    description: string;
    value: MoneyMetric;
    error?: string;
    icon: LucideIcon;
    onChange: (value: MoneyMetric) => void;
}

const MoneyMetricCard = ({ fieldKey, label, description, value, error, icon: Icon, onChange }: MoneyMetricCardProps) => (
    <Card className="h-full">
        <CardHeader className="space-y-2">
            <div className="flex items-center gap-2">
                <span className="rounded-md bg-[#071D4F]/10 p-2 text-[#071D4F]"><Icon className="h-4 w-4" /></span>
                <div>
                    <CardTitle className="text-base">{label}</CardTitle>
                    <CardDescription>Obligatorio</CardDescription>
                </div>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {description}
            </p>
        </CardHeader>
        <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
                <div className="space-y-1.5">
                    <Label htmlFor={`${fieldKey}-currency`}>Moneda</Label>
                    <Select value={value.currency} onValueChange={(currency) => onChange({ ...value, currency })}>
                        <SelectTrigger id={`${fieldKey}-currency`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                            {BUSINESS_DATA_CURRENCIES.map((currency) => (
                                <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor={`${fieldKey}-mode`}>Formato</Label>
                    <Select
                        value={value.mode}
                        onValueChange={(mode: MoneyMetric['mode']) => onChange({ ...value, mode })}
                    >
                        <SelectTrigger id={`${fieldKey}-mode`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="single">Valor único</SelectItem>
                            <SelectItem value="range">Rango</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
            {value.mode === 'single' ? (
                <div className="space-y-1.5">
                    <Label htmlFor={`${fieldKey}-value`}>Valor estimado</Label>
                    <Input
                        id={`${fieldKey}-value`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={value.value ?? ''}
                        onChange={(event) => onChange({
                            ...value,
                            value: event.target.value === '' ? null : Number(event.target.value),
                        })}
                    />
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                        <Label htmlFor={`${fieldKey}-min`}>Mínimo</Label>
                        <Input
                            id={`${fieldKey}-min`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={value.min ?? ''}
                            onChange={(event) => onChange({
                                ...value,
                                min: event.target.value === '' ? null : Number(event.target.value),
                            })}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor={`${fieldKey}-max`}>Máximo</Label>
                        <Input
                            id={`${fieldKey}-max`}
                            type="number"
                            min="0"
                            step="0.01"
                            value={value.max ?? ''}
                            onChange={(event) => onChange({
                                ...value,
                                max: event.target.value === '' ? null : Number(event.target.value),
                            })}
                        />
                    </div>
                </div>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
    </Card>
);

export const BusinessDataForm = ({
    internalData,
    saving,
    onSave,
}: {
    internalData: InternalBusinessData | null;
    saving: boolean;
    onSave: SaveHandler;
}) => {
    const [data, setData] = useState<InternalBusinessData>(() => internalData || emptyInternalBusinessData());
    const [errors, setErrors] = useState<InternalBusinessDataErrors>({});
    const isDirty = JSON.stringify(data) !== JSON.stringify(internalData || emptyInternalBusinessData());

    const updateMetric = (key: 'averageTicket' | 'ltv' | 'cac', metric: MoneyMetric) => {
        setData((current) => ({ ...current, [key]: metric }));
        setErrors((current) => ({ ...current, [key]: undefined }));
    };

    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;
        void onSave('internal_data', { data }).catch(() => undefined);
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <Building2 className="h-5 w-5 text-[#071D4F]" />
                    <CardTitle className="text-base">Datos del negocio</CardTitle>
                </div>
                <CardDescription>
                    Contexto comercial que ayuda al asistente a entender el valor de cada oportunidad.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
                <Alert className="border-blue-200 bg-blue-50 text-[#071D4F]">
                    <ShieldCheck className="h-4 w-4" />
                    <AlertTitle>Información privada</AlertTitle>
                    <AlertDescription>
                        Estos datos orientan internamente la calificación comercial. El asistente no debe revelarlos a tus clientes.
                    </AlertDescription>
                </Alert>

                <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    <MoneyMetricCard
                        fieldKey="averageTicket"
                        label="Ticket promedio"
                        description="Valor aproximado que un cliente paga por compra, cita, servicio o contrato."
                        value={data.averageTicket}
                        error={errors.averageTicket}
                        icon={Receipt}
                        onChange={(metric) => updateMetric('averageTicket', metric)}
                    />
                    <MoneyMetricCard
                        fieldKey="ltv"
                        label="LTV del cliente"
                        description="Valor total aproximado que un cliente genera durante toda su relación con el negocio."
                        value={data.ltv}
                        error={errors.ltv}
                        icon={TrendingUp}
                        onChange={(metric) => updateMetric('ltv', metric)}
                    />
                    <MoneyMetricCard
                        fieldKey="cac"
                        label="CAC del negocio"
                        description="Costo total aproximado de conseguir un cliente nuevo."
                        value={data.cac}
                        error={errors.cac}
                        icon={Target}
                        onChange={(metric) => updateMetric('cac', metric)}
                    />
                </div>

                <Card>
                    <CardHeader className="space-y-2">
                        <CardTitle className="text-base">Modelo de negocio</CardTitle>
                        <CardDescription>Obligatorio; puedes seleccionar varias opciones.</CardDescription>
                        <p className="flex items-start gap-2 text-xs text-muted-foreground">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            Define las formas mediante las que la empresa genera ingresos.
                        </p>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {BUSINESS_MODEL_OPTIONS.map((model) => (
                                <label key={model} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition-colors hover:bg-muted/40">
                                    <Checkbox
                                        checked={data.businessModels.includes(model)}
                                        onCheckedChange={(checked) => {
                                            setData((current) => ({
                                                ...current,
                                                businessModels: checked
                                                    ? [...current.businessModels, model]
                                                    : current.businessModels.filter((item) => item !== model),
                                                otherBusinessModel: model === 'Otro' && !checked ? '' : current.otherBusinessModel,
                                            }));
                                            setErrors((current) => ({ ...current, businessModels: undefined, otherBusinessModel: undefined }));
                                        }}
                                    />
                                    <span>{model}</span>
                                </label>
                            ))}
                        </div>
                        {data.businessModels.includes('Otro') && (
                            <div className="space-y-1.5">
                                <Label htmlFor="other-business-model">Describe el otro modelo</Label>
                                <Input
                                    id="other-business-model"
                                    value={data.otherBusinessModel || ''}
                                    onChange={(event) => {
                                        setData((current) => ({ ...current, otherBusinessModel: event.target.value }));
                                        setErrors((current) => ({ ...current, otherBusinessModel: undefined }));
                                    }}
                                />
                            </div>
                        )}
                        {(errors.businessModels || errors.otherBusinessModel) && (
                            <p className="text-sm text-destructive">{errors.businessModels || errors.otherBusinessModel}</p>
                        )}
                    </CardContent>
                </Card>

                <Button type="button" disabled={saving || !isDirty} onClick={submit}>
                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Guardar como borrador
                </Button>
            </CardContent>
        </Card>
    );
};
