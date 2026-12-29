// El emisor (Simplia) que muestra una factura: el que quedó congelado al crearla (`tax_documents.seller_snapshot`),
// completado campo por campo con el de hoy solo donde el congelado no tiene dato.
//
// El congelado llega en dos formas: camelCase (pago inicial y, desde 2026-12-28, la segunda cuota: la forma de
// `invoiceSellerSnapshot()`) y snake_case (las mensualidades: `create_invoice_for_billing_period()` copia la fila
// `billing_settings.invoice_seller` tal cual). Hasta 2026-12-28 la forma snake_case se ignoraba y las facturas
// mensuales mostraban siempre los datos fiscales del día en que se abrían (Codex, PR #167).

export interface InvoiceSeller {
    legalName: string;
    taxId: string;
    taxIdCountry: string;
    address: string | null;
    email: string | null;
    phone: string | null;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());

export const sellerFromSnapshot = (raw: unknown, current: InvoiceSeller): InvoiceSeller => {
    const snapshot = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
    const pick = (camel: string, snake: string) => text(snapshot[camel]) || text(snapshot[snake]);
    return {
        legalName: pick("legalName", "legal_name") || current.legalName,
        taxId: pick("taxId", "tax_id") || current.taxId,
        taxIdCountry: pick("taxIdCountry", "tax_id_country") || current.taxIdCountry,
        address: pick("address", "address") || current.address,
        email: pick("email", "email") || current.email,
        phone: pick("phone", "phone") || current.phone,
    };
};
