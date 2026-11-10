/**
 * Costos de WhatsApp en Campañas: vocabulario, formato y lectura del archivo de
 * tarifas de Meta. El precio de cada mensaje NO se calcula aquí: vive en SQL
 * (`whatsapp_message_price`, `campaign_cost_estimate`, `campaign_cost_summary`)
 * para que exista una sola fuente.
 * Doc: docs/campaigns/COSTOS_Y_TARIFAS_WHATSAPP.md
 */

export type PricingCategory = 'marketing' | 'utility' | 'authentication' | 'service';

export const PRICING_CATEGORIES: readonly PricingCategory[] = ['marketing', 'utility', 'authentication', 'service'];

export const PRICING_CATEGORY_LABELS: Record<PricingCategory, string> = {
    marketing: 'Marketing',
    utility: 'Utilidad',
    authentication: 'Autenticación',
    service: 'Servicio (ventana abierta)',
};

export const PRICING_CATEGORY_HINTS: Record<PricingCategory, string> = {
    marketing: 'Plantillas de promoción, ofertas o reactivación.',
    utility: 'Plantillas sobre algo que el cliente pidió: confirmaciones, avisos de su pedido o cita.',
    authentication: 'Plantillas con códigos de verificación.',
    service: 'Mensajes libres dentro de la ventana de 24 h (tandas de «Ventana abierta»).',
};

export const isPricingCategory = (value: unknown): value is PricingCategory =>
    typeof value === 'string' && (PRICING_CATEGORIES as readonly string[]).includes(value);

/** Mercados de la tarifa de Meta: la clave es el nombre exacto de la columna «Market» del archivo. */
export const META_MARKET_LABELS: Record<string, string> = {
    'North America': 'Norteamérica',
    'Rest of Africa': 'Resto de África',
    'Rest of Asia Pacific': 'Resto de Asia-Pacífico',
    'Rest of Central & Eastern Europe': 'Resto de Europa Central y Oriental',
    'Rest of Latin America': 'Resto de Latinoamérica',
    'Rest of Middle East': 'Resto de Medio Oriente',
    'Rest of Western Europe': 'Resto de Europa Occidental',
    Other: 'Otros',
};

/** Etiqueta en español de un mercado; los países con tarifa propia se muestran como «Tarifa propia». */
export const metaMarketLabel = (market: string): string => META_MARKET_LABELS[market] ?? 'Tarifa propia';

export const isRegionalMarket = (market: string): boolean => market in META_MARKET_LABELS;

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

const usdTotal = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });
const usdUnit = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 6 });

/** Totales: 2 decimales; por debajo de 1 USD hasta 4, para que 0,0113 no se vea como 0,01. */
export const formatUsd = (value: number): string => {
    const safe = Number.isFinite(value) ? value : 0;
    return Math.abs(safe) > 0 && Math.abs(safe) < 1 ? usdSmall.format(safe) : usdTotal.format(safe);
};

/** Tarifa por mensaje: siempre al menos 4 decimales (Meta publica hasta 4). */
export const formatUnitUsd = (value: number): string => usdUnit.format(Number.isFinite(value) ? value : 0);

// ---------------------------------------------------------------------------
// Rangos de fecha
// ---------------------------------------------------------------------------

export type CostRangePreset = 'this_month' | 'last_month' | 'last_90_days' | 'this_year';

export const COST_RANGE_PRESET_LABELS: Record<CostRangePreset, string> = {
    this_month: 'Este mes',
    last_month: 'Mes anterior',
    last_90_days: 'Últimos 90 días',
    this_year: 'Este año',
};

export interface DateRangeValue {
    from: Date;
    to: Date;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

/** Rango en la hora local del navegador, cerrado en ambos extremos (to = 23:59:59.999). */
export const resolveCostRangePreset = (preset: CostRangePreset, now: Date): DateRangeValue => {
    switch (preset) {
        case 'this_month':
            return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: endOfDay(now) };
        case 'last_month': {
            const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const to = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0));
            return { from, to };
        }
        case 'last_90_days': {
            const from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 89));
            return { from, to: endOfDay(now) };
        }
        case 'this_year':
            return { from: new Date(now.getFullYear(), 0, 1), to: endOfDay(now) };
    }
};

/** Normaliza un rango elegido en el calendario: desde el inicio del primer día hasta el final del último. */
export const normalizeDateRange = (from: Date, to: Date | null | undefined): DateRangeValue => ({
    from: startOfDay(from),
    to: endOfDay(to ?? from),
});

/** Meses YYYY-MM entre dos fechas, ambos incluidos (para que el gráfico muestre los meses en cero). */
export const monthsBetween = (from: Date, to: Date): string[] => {
    const months: string[] = [];
    const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
    const last = new Date(to.getFullYear(), to.getMonth(), 1);
    while (cursor <= last && months.length < 60) {
        months.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
        cursor.setMonth(cursor.getMonth() + 1);
    }
    return months;
};

const MONTH_NAMES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const formatMonthLabel = (month: string): string => {
    const [year, monthNumber] = month.split('-').map(Number);
    if (!year || !monthNumber) return month;
    return `${MONTH_NAMES[monthNumber - 1]} ${String(year).slice(2)}`;
};

// ---------------------------------------------------------------------------
// Archivo de tarifas de Meta («List rates», CSV o XLSX)
// ---------------------------------------------------------------------------

export interface MetaRateCardRow {
    market: string;
    prices: Partial<Record<PricingCategory, number>>;
}

export interface MetaRateCardParseResult {
    rows: MetaRateCardRow[];
    effectiveLabel: string | null;
    warnings: string[];
}

const normalizeHeader = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');

const HEADER_TO_CATEGORY: Record<string, PricingCategory> = {
    marketing: 'marketing',
    utility: 'utility',
    authentication: 'authentication',
    service: 'service',
};

const parsePrice = (value: unknown): number | null => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const raw = String(value ?? '').trim().replace(/^\$/, '').replace(',', '.');
    if (!raw || !/^\d+(\.\d+)?$/.test(raw)) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Lee la hoja «List rates» que Meta publica por moneda. Busca la fila de
 * encabezado («Market | Currency | Marketing | Utility | Authentication |
 * Authentication-International | Service | …») y toma solo filas en USD.
 * «Authentication-International» y «Meta Business Agent» se ignoran a propósito.
 */
export const parseMetaRateCard = (table: unknown[][]): MetaRateCardParseResult => {
    const warnings: string[] = [];
    const effectiveCell = table.flat().map((cell) => String(cell ?? '')).find((cell) => /effective/i.test(cell)) ?? null;
    const headerIndex = table.findIndex((row) => Array.isArray(row) && normalizeHeader(row[0]) === 'market');
    if (headerIndex < 0) {
        return { rows: [], effectiveLabel: effectiveCell, warnings: ['No encontré la fila de encabezado «Market». ¿Es la hoja «List rates» de Meta?'] };
    }
    const header = table[headerIndex].map(normalizeHeader);
    const currencyColumn = header.indexOf('currency');
    const columns = Object.entries(HEADER_TO_CATEGORY)
        .map(([key, category]) => ({ category, index: header.indexOf(key) }))
        .filter((column) => column.index >= 0);
    if (columns.length === 0) {
        return { rows: [], effectiveLabel: effectiveCell, warnings: ['El archivo no tiene columnas Marketing, Utility, Authentication ni Service.'] };
    }

    const rows: MetaRateCardRow[] = [];
    for (const raw of table.slice(headerIndex + 1)) {
        if (!Array.isArray(raw)) continue;
        const market = String(raw[0] ?? '').trim();
        if (!market) continue;
        if (currencyColumn >= 0) {
            const currency = String(raw[currencyColumn] ?? '').trim().toUpperCase();
            if (currency && currency !== 'USD') {
                warnings.push(`«${market}» está en ${currency}; solo se aceptan tarifas en USD.`);
                continue;
            }
        }
        const prices: Partial<Record<PricingCategory, number>> = {};
        for (const column of columns) {
            const price = parsePrice(raw[column.index]);
            if (price !== null && price >= 0 && price < 10) prices[column.category] = price;
        }
        if (Object.keys(prices).length === 0) {
            warnings.push(`«${market}» no tiene tarifas legibles; se omite.`);
            continue;
        }
        rows.push({ market, prices });
    }
    return { rows, effectiveLabel: effectiveCell, warnings };
};

export interface PriceDiffRow {
    market: string;
    category: PricingCategory;
    current: number | null;
    next: number;
}

/**
 * Compara el archivo con las tarifas vigentes por mercado (la de cualquier país
 * del mercado; si difieren entre sí, la primera). Solo devuelve lo que cambia.
 */
export const diffRateCard = (
    rows: MetaRateCardRow[],
    currentByMarket: Record<string, Partial<Record<PricingCategory, number>>>,
): { changes: PriceDiffRow[]; unknownMarkets: string[] } => {
    const changes: PriceDiffRow[] = [];
    const unknownMarkets: string[] = [];
    for (const row of rows) {
        const current = currentByMarket[row.market];
        if (!current) {
            unknownMarkets.push(row.market);
            continue;
        }
        for (const category of PRICING_CATEGORIES) {
            const next = row.prices[category];
            if (next === undefined) continue;
            const before = current[category] ?? null;
            if (before === null || Math.abs(before - next) > 1e-9) changes.push({ market: row.market, category, current: before, next });
        }
    }
    return { changes, unknownMarkets };
};
