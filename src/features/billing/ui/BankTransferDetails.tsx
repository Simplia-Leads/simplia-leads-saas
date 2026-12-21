export const BankTransferDetails = ({ bank }: { bank: Record<string, unknown> }) => (
    <div className="rounded-lg border bg-muted/40 p-4 text-sm">
        <p className="font-semibold text-foreground">Datos para transferencia</p>
        <div className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {[
                ['Banco', bank.bank],
                ['Tipo', bank.account_type],
                ['Cuenta', bank.account_number],
                ['Titular', bank.account_holder ?? bank.holder],
                ['RUC / ID', bank.tax_id ?? bank.holder_id ?? bank.document_id],
                ['Correo', bank.email],
                ['Celular', bank.phone],
            ]
                .filter(([, value]) => value)
                .map(([key, value]) => <div key={String(key)}><span className="text-muted-foreground">{String(key)}: </span><span className="font-medium">{String(value)}</span></div>)}
        </div>
    </div>
);
