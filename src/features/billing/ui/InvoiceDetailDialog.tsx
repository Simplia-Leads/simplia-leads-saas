import { useQuery } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { paymentsOnboardingClient } from '@/features/payments-onboarding/infrastructure/PaymentsOnboardingClient';
import { fmtDate, money } from './billingFormat';

/**
 * Full invoice / comprobante de cobro document, laid out like OpenAI's own
 * billing invoice (the reference this feature is modeled on): header band,
 * De/Para blocks, amount headline, line items, totals ladder, footer.
 *
 * Fetches the SAME view model (via buildInvoiceViewModel on the backend)
 * that the PDF renderer consumes — screen and downloaded PDF can never show
 * different numbers because neither computes its own.
 *
 * Dialog layout follows the documented gotcha (CLAUDE.md, "Panel de
 * conversación"): DialogContent has no max-height of its own, so a fixed body
 * height cuts off the footer on short viewports — must be
 * `flex max-h-[92dvh] flex-col` with only the body scrolling.
 */
export const InvoiceDetailDialog = ({ invoiceId, open, onOpenChange }: {
    invoiceId: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) => {
    const query = useQuery({
        queryKey: ['my-invoice', invoiceId],
        queryFn: () => paymentsOnboardingClient.getMyInvoice(invoiceId as string),
        enabled: open && Boolean(invoiceId),
    });
    const invoice = query.data;

    // Resolved eagerly once the invoice loads — NOT inside the click handler.
    // `window.open(await …)`/a synthetic `.click()` fired after an await both
    // break the user-gesture chain and get silently popup-blocked (documented
    // gotcha, see PANEL_DE_CONVERSACION.md). Rendering a real `<a href>` once
    // the signed URL is already in hand is the only reliable pattern.
    const pdfQuery = useQuery({
        queryKey: ['my-invoice-pdf', invoiceId],
        queryFn: () => paymentsOnboardingClient.getMyInvoicePdf(invoiceId as string),
        enabled: open && Boolean(invoiceId) && Boolean(invoice),
        staleTime: 5 * 60_000,
    });

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{invoice?.title ?? 'Comprobante'}</DialogTitle>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
                    {query.isLoading && (
                        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                            <Loader2 className="h-5 w-5 animate-spin" /> Cargando comprobante...
                        </div>
                    )}
                    {query.isError && (
                        <Alert variant="destructive">
                            <AlertTitle>No se pudo cargar el comprobante</AlertTitle>
                            <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
                        </Alert>
                    )}

                    {invoice && (
                        <div className="space-y-6 text-sm">
                            {/* Header band — wordmark only. The legal seller name/RUC belong in
                                the "De" block below (invoice.seller); a hardcoded literal here
                                previously drifted from the real seller. */}
                            <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg bg-[#000B3A] p-5 text-white">
                                <div>
                                    <p className="font-display text-xl font-bold">
                                        Simplia<span className="text-[#773AFB]">Leads</span>
                                    </p>
                                </div>
                                <div className="text-right">
                                    <p className="text-lg font-bold">{invoice.title}</p>
                                    <p className="text-xs text-white/80">{invoice.invoiceNumber}</p>
                                    <p className="mt-1 text-xs text-white/70">Emisión: {invoice.issueDate ? fmtDate(invoice.issueDate) : '—'}</p>
                                    <p className="text-xs text-white/70">Vencimiento: {invoice.dueDate ? fmtDate(invoice.dueDate) : '—'}</p>
                                </div>
                            </div>

                            {/* De / Para */}
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">De</p>
                                    <p className="mt-1 font-semibold text-[#071D4F]">{invoice.seller.legalName}</p>
                                    <p className="text-xs text-muted-foreground">RUC {invoice.seller.taxId}</p>
                                    {invoice.seller.address && <p className="text-xs text-muted-foreground">{invoice.seller.address}</p>}
                                    {invoice.seller.email && <p className="text-xs text-muted-foreground">{invoice.seller.email}</p>}
                                </div>
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Para</p>
                                    <p className="mt-1 font-semibold text-[#071D4F]">{invoice.customer.legalName}</p>
                                    <p className="text-xs text-muted-foreground">{invoice.customer.taxIdLabel} {invoice.customer.taxId}</p>
                                    {invoice.customer.address && <p className="text-xs text-muted-foreground">{invoice.customer.address}</p>}
                                    {invoice.customer.email && <p className="text-xs text-muted-foreground">{invoice.customer.email}</p>}
                                </div>
                            </div>

                            {/* Amount headline — headlineLabel/headlineAmountUsd (not
                                amountLabel/amountDueUsd): once paid, shows "Monto pagado" + the
                                total instead of a confusing "$0.00". The totals ladder below still
                                correctly shows "Monto adeudado" = 0 once paid. */}
                            <div className="rounded-lg bg-muted/40 p-4">
                                <p className="text-xs text-muted-foreground">{invoice.headlineLabel}</p>
                                <p className="font-display text-2xl font-bold text-[#071D4F]">{money.format(invoice.headlineAmountUsd)}</p>
                                {invoice.dueDate && invoice.amountDueUsd > 0 && (
                                    <p className="mt-1 text-xs text-muted-foreground">Vence el {fmtDate(invoice.dueDate)}</p>
                                )}
                            </div>

                            {/* Line items */}
                            <div className="overflow-hidden rounded-lg border">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-[#000B3A] text-white">
                                        <tr>
                                            <th className="px-3 py-2 font-semibold">Descripción</th>
                                            <th className="px-3 py-2 text-right font-semibold">Cant.</th>
                                            <th className="px-3 py-2 text-right font-semibold">Precio unitario</th>
                                            <th className="px-3 py-2 text-right font-semibold">Importe</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {invoice.lineItems.map((item, index) => (
                                            <tr key={`${item.description}-${index}`} className={index % 2 === 0 ? 'bg-muted/40' : ''}>
                                                <td className="px-3 py-2">{item.description}</td>
                                                <td className="px-3 py-2 text-right">{item.quantity}</td>
                                                <td className="px-3 py-2 text-right">{money.format(item.unitPriceUsd)}</td>
                                                <td className="px-3 py-2 text-right font-medium">{money.format(item.amountUsd)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Totals */}
                            <div className="ml-auto max-w-xs space-y-1 text-sm">
                                <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{money.format(invoice.subtotalUsd)}</span></div>
                                {invoice.showsTaxLine ? (
                                    <div className="flex justify-between"><span className="text-muted-foreground">IVA {invoice.ivaRatePercent}%</span><span>{money.format(invoice.taxUsd)}</span></div>
                                ) : invoice.taxNote ? (
                                    <p className="text-xs text-muted-foreground">{invoice.taxNote}</p>
                                ) : null}
                                <div className="flex justify-between border-t pt-1 font-semibold text-[#000B3A]"><span>Total</span><span>{money.format(invoice.totalUsd)}</span></div>
                                <div className="flex justify-between font-semibold"><span className="text-muted-foreground">Monto adeudado</span><span>{money.format(invoice.amountDueUsd)}</span></div>
                            </div>

                            {/* Footer */}
                            <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
                                {invoice.periodStart && invoice.periodEnd && (
                                    <p>Período: {fmtDate(invoice.periodStart)} – {fmtDate(invoice.periodEnd)} · Plan {invoice.planCode}</p>
                                )}
                                <p>{invoice.concept}</p>
                                {invoice.stage === 'invoice' && (invoice.sriDocumentNumber || invoice.sriAuthorizationNumber) && (
                                    <p>
                                        {invoice.sriDocumentNumber && `Factura SRI Nº ${invoice.sriDocumentNumber}`}
                                        {invoice.sriDocumentNumber && invoice.sriAuthorizationNumber && ' · '}
                                        {invoice.sriAuthorizationNumber && `Autorización ${invoice.sriAuthorizationNumber}`}
                                    </p>
                                )}
                                {invoice.receiptLegalNotice && <p className="font-medium text-muted-foreground">{invoice.receiptLegalNotice}</p>}
                            </div>
                        </div>
                    )}
                </div>

                {invoice && (
                    <div className="flex justify-end border-t pt-3">
                        <Button asChild disabled={!pdfQuery.data} variant={pdfQuery.data ? "default" : "outline"}>
                            {pdfQuery.data ? (
                                <a href={pdfQuery.data.url} download={pdfQuery.data.fileName} target="_blank" rel="noopener noreferrer">
                                    <Download className="mr-2 h-4 w-4" /> Descargar PDF
                                </a>
                            ) : (
                                <span>
                                    {pdfQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                                    Preparando PDF...
                                </span>
                            )}
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
};
