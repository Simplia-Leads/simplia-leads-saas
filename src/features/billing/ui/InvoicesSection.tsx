import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Eye, FileText, Loader2, Receipt } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { InvoiceDetailDialog } from './InvoiceDetailDialog';
import { fmtDate, money } from './billingFormat';

/**
 * OpenAI-style invoice listing: Fecha · Número · Descripción · Importe ·
 * Estado · ver/descargar. One record per organization_billing_periods (or
 * per initial payment), generated at period close — see
 * docs/billing/FACTURACION_AL_CLIENTE.md.
 */
export const InvoicesSection = () => {
    const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
    const query = useQuery({
        queryKey: ['my-invoices'],
        queryFn: () => paymentsOnboardingClient.listMyInvoices(),
    });
    const invoices = query.data ?? [];

    return (
        <section className="space-y-4">
            <div>
                <h2 className="font-display text-xl font-bold text-[#071D4F]">Facturas</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Un comprobante por período, con desglose de líneas y descarga en PDF. Se titula "Comprobante de cobro" hasta que Simplia registra el número de la factura del SRI.
                </p>
            </div>

            <Card>
                <CardContent className="p-0">
                    {query.isLoading && (
                        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" /> Cargando facturas...
                        </div>
                    )}
                    {query.isError && (
                        <p className="p-6 text-sm text-destructive">{query.error instanceof Error ? query.error.message : String(query.error)}</p>
                    )}
                    {!query.isLoading && invoices.length === 0 && (
                        <div className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
                            <FileText className="h-5 w-5" /> Todavía no hay facturas generadas.
                        </div>
                    )}
                    {invoices.length > 0 && (
                        <div className="divide-y">
                            {invoices.map((invoice) => (
                                <button
                                    key={invoice.id}
                                    type="button"
                                    onClick={() => setOpenInvoiceId(invoice.id)}
                                    className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left text-sm transition hover:bg-muted/40"
                                >
                                    <div className="flex items-center gap-3">
                                        <Receipt className="h-4 w-4 shrink-0 text-[#071D4F]" />
                                        <div>
                                            <p className="font-medium text-[#071D4F]">{invoice.invoiceNumber} · {invoice.concept}</p>
                                            <p className="text-xs text-muted-foreground">
                                                {invoice.issueDate ? fmtDate(invoice.issueDate) : 'Sin fecha de emisión'}
                                                {invoice.dueDate ? ` · Vence ${fmtDate(invoice.dueDate)}` : ''}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Badge variant={invoice.stage === 'invoice' ? 'secondary' : 'outline'}>{invoice.title}</Badge>
                                        <span className="font-semibold text-[#071D4F]">{money.format(invoice.totalUsd)}</span>
                                        <Button size="icon" variant="ghost" aria-label="Ver comprobante">
                                            <Eye className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <InvoiceDetailDialog
                invoiceId={openInvoiceId}
                open={Boolean(openInvoiceId)}
                onOpenChange={(next) => { if (!next) setOpenInvoiceId(null); }}
            />
        </section>
    );
};
