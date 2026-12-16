import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type { ApprovalDecision } from '@/application/lead-workflow/ports';

interface DecideApprovalDialogProps {
    open: boolean;
    decision: ApprovalDecision;
    /** La frase de lo que se pide («Paolo quiere enviar este lead al Listado.»). */
    summary: string;
    leadTitle: string;
    busy: boolean;
    error: string | null;
    onConfirm: (reason: string) => void;
    onOpenChange: (open: boolean) => void;
}

const MAX_REASON = 300;

/**
 * Confirmación de una decisión. El motivo es opcional: queda guardado junto a la decisión y el asesor lo ve. Se
 * monta solo mientras hay una solicitud elegida (con `key`), así el motivo siempre empieza vacío.
 */
export const DecideApprovalDialog = ({
    open,
    decision,
    summary,
    leadTitle,
    busy,
    error,
    onConfirm,
    onOpenChange,
}: DecideApprovalDialogProps) => {
    const [reason, setReason] = useState('');
    const approving = decision === 'approve';
    return (
        <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
            <DialogContent className="max-w-md">
                <DialogHeader>
                    <DialogTitle>{approving ? 'Aprobar solicitud' : 'Rechazar solicitud'}</DialogTitle>
                    <DialogDescription>
                        <span className="font-medium text-foreground">{leadTitle}</span>
                        {' · '}
                        {summary}
                    </DialogDescription>
                </DialogHeader>
                {approving && (
                    <p className="text-sm text-muted-foreground">
                        Antes de aplicarla revisamos que el lead siga como cuando se pidió. Si cambió, la solicitud queda como «Ya no aplica» y no se mueve nada.
                    </p>
                )}
                <div className="space-y-2">
                    <Label htmlFor="approval-reason">Motivo (opcional)</Label>
                    <Textarea
                        id="approval-reason"
                        value={reason}
                        onChange={(event) => setReason(event.target.value.slice(0, MAX_REASON))}
                        placeholder={approving ? 'Una nota para quien lo pidió' : 'Por qué no se aprueba'}
                        rows={3}
                        disabled={busy}
                    />
                </div>
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
                        Cancelar
                    </Button>
                    <Button
                        type="button"
                        variant={approving ? 'default' : 'destructive'}
                        onClick={() => onConfirm(reason.trim())}
                        disabled={busy}
                    >
                        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {approving ? 'Aprobar' : 'Rechazar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
