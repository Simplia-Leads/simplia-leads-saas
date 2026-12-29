import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import {
    SQL_OBJECTION_HELP_TEXT,
    SQL_OBJECTION_MAX_REASON,
    SQL_OBJECTION_MIN_REASON,
    type SqlEvidenceRow,
} from '@/domain/billing/sqlEvidence';
import { fmtDateTime } from './billingFormat';

/**
 * «Objetar este SQL» (SL-LEGAL-002 §9, decisión del dueño 2026-12-22).
 *
 * Es **ida y vuelta**: el negocio escribe una vez por qué cree que ese SQL no debió cobrarse, Simplia responde una vez
 * y ahí termina. No es un chat, y la pantalla lo dice antes de que escriba nada, para que nadie espere una
 * conversación. Lo que sí explica es qué pasa con cada respuesta, porque de eso depende su factura.
 */
export const SqlObjectionDialog = ({ row, open, onOpenChange, onSubmit, submitting }: {
    row: SqlEvidenceRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSubmit: (reason: string) => void;
    submitting: boolean;
}) => {
    const [reason, setReason] = useState('');
    useEffect(() => { if (open) setReason(''); }, [open, row?.qualifiedLeadId]);
    if (!row) return null;

    const tooShort = reason.trim().length < SQL_OBJECTION_MIN_REASON;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-base">
                        <AlertTriangle className="h-4 w-4 text-[#773AFB]" />
                        Objetar este SQL calificado
                    </DialogTitle>
                    <DialogDescription>
                        {row.leadName ?? `Conversación ${row.conversationId}`} · {fmtDateTime(row.qualifiedAt)}
                    </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto text-sm">
                    <p className="text-muted-foreground">{SQL_OBJECTION_HELP_TEXT}</p>
                    <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                        Es una ida y una vuelta: escribes tu motivo, lo revisamos y te respondemos una sola vez aquí
                        mismo. Después la objeción queda cerrada.
                    </p>
                    <div>
                        <label className="text-sm font-medium text-foreground" htmlFor="sql-objection-reason">
                            ¿Por qué crees que este lead no debió contar?
                        </label>
                        <Textarea
                            id="sql-objection-reason"
                            className="mt-1 min-h-[120px]"
                            maxLength={SQL_OBJECTION_MAX_REASON}
                            placeholder="Por ejemplo: el número no existe, es la misma persona que ya nos escribió, o la cita la agendó nuestra asesora."
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                        />
                        <p className="mt-1 text-right text-[11px] text-muted-foreground">
                            {reason.trim().length}/{SQL_OBJECTION_MAX_REASON}
                        </p>
                    </div>
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
                        Cancelar
                    </Button>
                    <Button type="button" onClick={() => onSubmit(reason.trim())} disabled={tooShort || submitting}>
                        {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Enviar objeción
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
