/**
 * Cómo se escribe el costo por mensaje: en centavos mientras sea menos de una unidad («0,24 centavos», no «$0,0024»),
 * con coma decimal. Desde una unidad hacia arriba, en la moneda. Una sola función para la app y el onboarding.
 */
const formatNumber = (value: number, maxFraction: number): string =>
    new Intl.NumberFormat('es-EC', { minimumFractionDigits: 0, maximumFractionDigits: maxFraction }).format(value);

export const formatCostPerMessage = (amount: number, currency: string = 'USD'): string => {
    if (!Number.isFinite(amount) || amount <= 0) return '0 centavos';
    if (amount >= 1) {
        return new Intl.NumberFormat('es-EC', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
    }
    const cents = amount * 100;
    if (cents < 0.01) return 'menos de 0,01 centavos';
    const text = formatNumber(cents, cents < 1 ? 2 : 1);
    return `${text} ${text === '1' ? 'centavo' : 'centavos'}`;
};
