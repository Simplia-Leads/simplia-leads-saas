/**
 * Private commercial context supplied by the business.
 *
 * This contract is shared by onboarding and the Sales Assistant settings. It
 * stays in the domain layer so neither feature needs to import from the other.
 */

export const BUSINESS_DATA_CURRENCIES = [
    'USD',
    'EUR',
    'COP',
    'MXN',
    'PEN',
    'CLP',
    'ARS',
    'BRL',
] as const;

export const BUSINESS_MODEL_OPTIONS = [
    'Venta única',
    'Venta recurrente',
    'Suscripción',
    'Membresía',
    'Comisión',
    'Financiamiento',
    'SaaS',
    'Marketplace',
    'Servicios por proyecto',
    'Servicios por cita',
    'Servicios por contrato',
    'Franquicia',
    'Otro',
] as const;

export type BusinessDataCurrency = typeof BUSINESS_DATA_CURRENCIES[number];
export type BusinessModel = typeof BUSINESS_MODEL_OPTIONS[number];

export interface MoneyMetric {
    currency: string;
    mode: 'single' | 'range';
    value?: number | null;
    min?: number | null;
    max?: number | null;
}

export interface InternalBusinessData {
    averageTicket: MoneyMetric;
    ltv: MoneyMetric;
    cac: MoneyMetric;
    businessModels: string[];
    otherBusinessModel?: string | null;
}

export type InternalBusinessDataErrors = Partial<Record<
    'averageTicket' | 'ltv' | 'cac' | 'businessModels' | 'otherBusinessModel',
    string
>>;

export const emptyMoneyMetric = (): MoneyMetric => ({
    currency: 'USD',
    mode: 'single',
    value: null,
    min: null,
    max: null,
});

export const emptyInternalBusinessData = (): InternalBusinessData => ({
    averageTicket: emptyMoneyMetric(),
    ltv: emptyMoneyMetric(),
    cac: emptyMoneyMetric(),
    businessModels: [],
    otherBusinessModel: '',
});

export const validateMoneyMetric = (metric: MoneyMetric | null | undefined): string | null => {
    if (!metric?.currency?.trim()) return 'Selecciona una moneda.';
    if (!BUSINESS_DATA_CURRENCIES.includes(metric.currency as BusinessDataCurrency)) {
        return 'Selecciona una moneda válida.';
    }
    if (metric.mode === 'single') {
        return typeof metric.value === 'number' && Number.isFinite(metric.value) && metric.value > 0
            ? null
            : 'Ingresa un valor mayor que cero.';
    }
    const min = metric.min;
    const max = metric.max;
    if (typeof min !== 'number' || !Number.isFinite(min) || min <= 0) return 'Ingresa un mínimo mayor que cero.';
    if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0) return 'Ingresa un máximo mayor que cero.';
    if (max < min) return 'El máximo no puede ser menor que el mínimo.';
    return null;
};

/**
 * Un LTV o un CAC sin ningún valor escrito. Desde 2026-12-21 son opcionales: no bloquean ningún paso, no entran al
 * prompt del asistente y, si el negocio ya los había guardado, se conservan y siguen editables.
 */
export const isMoneyMetricEmpty = (metric: MoneyMetric | null | undefined): boolean => {
    if (!metric) return true;
    return metric.mode === 'single'
        ? metric.value === null || metric.value === undefined
        : (metric.min === null || metric.min === undefined) && (metric.max === null || metric.max === undefined);
};

export const validateInternalBusinessData = (
    data: InternalBusinessData | null | undefined,
): InternalBusinessDataErrors => {
    const errors: InternalBusinessDataErrors = {};
    const ticketError = validateMoneyMetric(data?.averageTicket);
    const ltvError = isMoneyMetricEmpty(data?.ltv) ? null : validateMoneyMetric(data?.ltv);
    const cacError = isMoneyMetricEmpty(data?.cac) ? null : validateMoneyMetric(data?.cac);
    if (ticketError) errors.averageTicket = ticketError;
    if (ltvError) errors.ltv = ltvError;
    if (cacError) errors.cac = cacError;
    if (!data?.businessModels?.length) {
        errors.businessModels = 'Selecciona al menos un modelo de negocio.';
    } else if (
        new Set(data.businessModels).size !== data.businessModels.length
        || data.businessModels.some((model) => !BUSINESS_MODEL_OPTIONS.includes(model as BusinessModel))
    ) {
        errors.businessModels = 'Selecciona únicamente modelos de negocio válidos.';
    }
    if (data?.businessModels?.includes('Otro') && !data.otherBusinessModel?.trim()) {
        errors.otherBusinessModel = 'Describe el otro modelo de negocio.';
    }
    return errors;
};
