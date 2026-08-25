import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import type { OrganizationMember } from '@/infrastructure/supabase/TeamClient';

/**
 * Eliminar un miembro, decidiendo qué pasa con sus leads.
 *
 * Se OBLIGA a elegir destino cuando tiene leads abiertos, en vez de resolverlo
 * por defecto: son conversaciones vivas con clientes reales esperando respuesta,
 * y dejarlas caer en silencio a una bandeja que nadie mira es la peor de las
 * opciones. Sin leads abiertos, el diálogo es una confirmación simple.
 */
const BACK_TO_POOL = '__reparto__';

interface RemoveMemberDialogProps {
    member: OrganizationMember | null;
    /** Candidatos a recibir el traspaso: el resto de miembros activos. */
    candidates: OrganizationMember[];
    onClose: () => void;
    onConfirm: (userId: string, transferTo: string | null) => Promise<void>;
}

export const RemoveMemberDialog = ({ member, candidates, onClose, onConfirm }: RemoveMemberDialogProps) => {
    const [destination, setDestination] = useState<string>(BACK_TO_POOL);
    const [working, setWorking] = useState(false);

    useEffect(() => {
        setDestination(BACK_TO_POOL);
    }, [member]);

    const openLeads = member?.openLeads ?? 0;

    const handleConfirm = async () => {
        if (!member) return;
        setWorking(true);
        try {
            await onConfirm(member.user_id, destination === BACK_TO_POOL ? null : destination);
        } finally {
            setWorking(false);
        }
    };

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !working) onClose(); }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Eliminar a {member?.displayName || member?.email}</DialogTitle>
                    <DialogDescription>
                        {openLeads > 0
                            ? `Tiene ${openLeads} ${openLeads === 1 ? 'lead abierto' : 'leads abiertos'} en seguimiento humano. Elige qué hacer con ${openLeads === 1 ? 'él' : 'ellos'} antes de continuar.`
                            : 'No tiene leads abiertos. Perderá el acceso al negocio y dejará de recibir leads.'}
                    </DialogDescription>
                </DialogHeader>

                {openLeads > 0 ? (
                    <div className="space-y-2">
                        <Label className="text-sm">¿A dónde van sus leads?</Label>
                        <Select value={destination} onValueChange={setDestination} disabled={working}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={BACK_TO_POOL}>
                                    Devolverlos al reparto automático
                                </SelectItem>
                                {candidates.map((candidate) => (
                                    <SelectItem key={candidate.user_id} value={candidate.user_id}>
                                        Pasarlos a {candidate.displayName || candidate.email}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-[#5F6F8C]">
                            {destination === BACK_TO_POOL
                                ? 'Se repartirán entre los demás asesores que cubran cada producto. Los que no cubra nadie quedarán en tu bandeja "Sin asignar".'
                                : 'Ese asesor los recibirá todos, cubra o no esos productos.'}
                        </p>
                    </div>
                ) : null}

                <DialogFooter>
                    <Button variant="outline" onClick={onClose} disabled={working}>Cancelar</Button>
                    <Button variant="destructive" onClick={handleConfirm} disabled={working}>
                        {working
                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Eliminando…</>
                            : 'Eliminar del equipo'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
