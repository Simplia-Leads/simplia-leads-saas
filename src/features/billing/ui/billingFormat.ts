// Shared formatting helpers for the billing/facturación UI — pulled out
// during the FacturacionPage split (2026-08-06) so PlanUsageSection,
// BillingPeriodsSection, InvoicesSection and InvoiceDetailDialog don't each
// redefine the same Intl formatters.
export const money = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

export const fmtDate = (value: string) =>
    new Date(value).toLocaleDateString('es-EC', { dateStyle: 'medium', timeZone: 'America/Guayaquil' });

export const fmtDateTime = (value: string) =>
    new Date(value).toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Guayaquil' });
