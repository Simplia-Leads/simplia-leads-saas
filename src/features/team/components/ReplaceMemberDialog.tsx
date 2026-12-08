import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { roleLabel } from '@/domain/auth/roleLabels';
import type { OrganizationMember } from '@/infrastructure/supabase/TeamClient';

interface ReplaceMemberDialogProps {
    member: OrganizationMember | null;
    onClose: () => void;
    onConfirm: (userId: string, email: string, displayName: string) => Promise<void>;
}

/**
 * «Actualizar contacto» (2026-12-08): cuando alguien se va, otra persona entra a su grupo. Se le envía la
 * invitación con el mismo rol; recibe lo que la anterior tenía en «Leads por atender» y cómo recibía leads. La
 * anterior pierde el acceso, y su historial, ventas, citas y registros siguen a su nombre.
 */
export const ReplaceMemberDialog = ({ member, onClose, onConfirm }: ReplaceMemberDialogProps) => {
    const [displayName, setDisplayName] = useState('');
    const [email, setEmail] = useState('');
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setDisplayName('');
        setEmail('');
        setError('');
    }, [member]);

    const handleConfirm = async () => {
        if (!member) return;
        const name = displayName.trim();
        const nextEmail = email.trim().toLowerCase();
        if (!name) {
            setError('Escribe el nombre de la persona nueva.');
            return;
        }
        if (!nextEmail.includes('@')) {
            setError('Escribe un correo válido.');
            return;
        }
        setError('');
        setWorking(true);
        try {
            await onConfirm(member.user_id, nextEmail, name);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo actualizar el contacto.');
        } finally {
            setWorking(false);
        }
    };

    const current = member?.displayName || member?.email || '';
    const openLeads = member?.openLeads ?? 0;

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !working) onClose(); }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Actualizar contacto de «{member?.groupName}»</DialogTitle>
                    <DialogDescription>
                        Hoy está {current}. Escribe el nombre y el correo de quien toma su lugar: le llegará la
                        invitación como {member ? roleLabel(member.role) : ''}.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    <div className="space-y-1">
                        <Label htmlFor="replaceName">Nombre</Label>
                        <Input
                            id="replaceName"
                            value={displayName}
                            onChange={(event) => setDisplayName(event.target.value)}
                            maxLength={120}
                            disabled={working}
                            placeholder="Nombre de la persona nueva"
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="replaceEmail">Correo</Label>
                        <Input
                            id="replaceEmail"
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            disabled={working}
                            placeholder="correo@negocio.com"
                        />
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-[#5F6F8C]">
                        <li>
                            {openLeads > 0
                                ? `Sus ${openLeads} ${openLeads === 1 ? 'lead' : 'leads'} de «Leads por atender» pasan a la persona nueva.`
                                : 'No tiene leads en «Leads por atender».'}
                        </li>
                        <li>La persona nueva recibe sus productos, su peso y su turno del reparto.</li>
                        <li>{current} pierde el acceso. Su historial y lo que registró siguen a su nombre.</li>
                    </ul>
                    {error ? (
                        <div className="rounded-md border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>
                    ) : null}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={working}>Cancelar</Button>
                    <Button type="button" onClick={handleConfirm} disabled={working}>
                        {working
                            ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Enviando invitación…</>
                            : 'Invitar y actualizar contacto'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
