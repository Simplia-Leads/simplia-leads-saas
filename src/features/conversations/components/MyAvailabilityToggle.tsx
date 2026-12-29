import { useState } from 'react';
import { Clock, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useMyLeadAvailability } from '@/hooks/useMyLeadAvailability';

const RECENT_DECISION_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * «Disponible para recibir leads», del propio asesor (decisión del dueño, 2026-12-01).
 *
 * Apagarlo ya no es directo: abre «Pedir dejar de recibir leads» y la solicitud llega a los administradores, que
 * al aprobarla eligen a quién pasan sus «Leads por atender». Mientras tanto sigue disponible. Prenderse es directo.
 * Solo se pinta para quien de verdad recibe leads.
 */
export const MyAvailabilityToggle = ({ isAdvisor }: { isAdvisor: boolean }) => {
    const { available, pendingRequest, lastDecision, loading, saving, error, turnOn, requestOff, cancelRequest } =
        useMyLeadAvailability(isAdvisor);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [note, setNote] = useState('');
    const [sendError, setSendError] = useState<string | null>(null);
    if (!isAdvisor) return null;

    const recentlyRejected = available && !pendingRequest && lastDecision?.status === 'rejected'
        && lastDecision.decided_at && Date.now() - new Date(lastDecision.decided_at).getTime() < RECENT_DECISION_MS;

    const submitRequest = async () => {
        setSendError(null);
        try {
            await requestOff(note.trim());
            setDialogOpen(false);
            setNote('');
        } catch (requestError) {
            setSendError(requestError instanceof Error ? requestError.message : 'No se pudo enviar la solicitud.');
        }
    };

    if (pendingRequest) {
        return (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm">
                <Clock className="h-4 w-4 text-amber-700" />
                <span className="text-amber-800">Pediste dejar de recibir leads. Sigues disponible hasta que un administrador lo apruebe.</span>
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={saving} onClick={cancelRequest}>
                    Cancelar solicitud
                </Button>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
            </div>
        );
    }

    return (
        <>
            <div
                className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 ${available ? 'border-[#DFDDED]' : 'border-amber-300 bg-amber-50'}`}
                title={available
                    ? 'Te llegan leads nuevos según tus productos, tu turno y tu peso. Para dejar de recibirlos, un administrador tiene que aprobarlo.'
                    : 'No disponible: no te llega ningún lead nuevo.'}
            >
                <Switch
                    id="my-lead-availability"
                    checked={available}
                    disabled={loading || saving}
                    onCheckedChange={(checked) => {
                        if (checked) turnOn();
                        else setDialogOpen(true);
                    }}
                />
                <Label htmlFor="my-lead-availability" className="cursor-pointer text-sm">
                    {available ? 'Disponible para recibir leads' : 'No disponible: no recibo leads nuevos'}
                </Label>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
                {error ? <span className="text-xs text-destructive">{error}</span> : null}
                {recentlyRejected ? (
                    <span className="text-xs text-muted-foreground">
                        Un administrador no aprobó tu solicitud{lastDecision?.decision_note ? `: ${lastDecision.decision_note}` : '.'}
                    </span>
                ) : null}
            </div>

            <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setSendError(null); }}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Pedir dejar de recibir leads</DialogTitle>
                        <DialogDescription>
                            Le llega a los administradores del negocio. Al aprobarla pasan tus leads por atender a otros asesores y
                            quedas como No disponible. Mientras tanto sigues disponible.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor="availability-request-note">Motivo (opcional)</Label>
                        <Textarea
                            id="availability-request-note"
                            value={note}
                            maxLength={500}
                            placeholder="Vacaciones del 5 al 12, cita médica…"
                            onChange={(event) => setNote(event.target.value)}
                        />
                        {sendError ? <p className="text-xs text-destructive">{sendError}</p> : null}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                        <Button type="button" disabled={saving} onClick={() => void submitRequest()}>
                            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Enviar solicitud
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
};
