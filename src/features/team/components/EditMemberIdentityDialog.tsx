import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { OrganizationMember } from '@/infrastructure/supabase/TeamClient';

interface EditMemberIdentityDialogProps {
    member: OrganizationMember | null;
    /** Por qué no se puede cambiar el correo desde aquí (propietario, uno mismo); null = se puede. */
    emailLockedReason: string | null;
    onClose: () => void;
    /** Guarda lo que cambió. `email` es null si no cambió. Un error se muestra en el diálogo, que queda abierto. */
    onConfirm: (member: OrganizationMember, change: { displayName: string | null; email: string | null }) => Promise<void>;
}

/**
 * «Editar nombre y correo» (2026-12-23): la MISMA persona, con otro nombre u otro correo. Que otra persona ocupe el
 * grupo es «Actualizar contacto».
 *
 * Decisiones del dueño (2026-12-22): lo que ya hizo conserva el nombre y el correo de su momento; el correo cambia
 * solo cuando la persona confirma desde el correo nuevo (si nunca entró, se corrige y se le invita al nuevo).
 */
export const EditMemberIdentityDialog = ({ member, emailLockedReason, onClose, onConfirm }: EditMemberIdentityDialogProps) => {
    const [displayName, setDisplayName] = useState('');
    const [email, setEmail] = useState('');
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setDisplayName(member?.displayName ?? '');
        setEmail(member?.email ?? '');
        setError('');
    }, [member]);

    const handleConfirm = async () => {
        if (!member) return;
        const name = displayName.trim();
        const nextEmail = email.trim().toLowerCase();
        const nameChanged = name !== (member.displayName ?? '').trim();
        const emailChanged = !emailLockedReason && nextEmail !== (member.email ?? '').trim().toLowerCase();
        if (!name) {
            setError('Escribe el nombre.');
            return;
        }
        if (emailChanged && !nextEmail.includes('@')) {
            setError('Escribe un correo válido.');
            return;
        }
        if (!nameChanged && !emailChanged) {
            onClose();
            return;
        }
        setError('');
        setWorking(true);
        try {
            await onConfirm(member, { displayName: nameChanged ? name : null, email: emailChanged ? nextEmail : null });
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar.');
        } finally {
            setWorking(false);
        }
    };

    const neverEntered = member?.accessConfirmed === false;

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !working) onClose(); }}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Editar nombre y correo</DialogTitle>
                    <DialogDescription>
                        Para corregir el nombre o el correo de esta misma persona. Si otra persona toma su lugar, usa
                        «Actualizar contacto».
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3">
                    <div className="space-y-1">
                        <Label htmlFor="editMemberName">Nombre</Label>
                        <Input
                            id="editMemberName"
                            value={displayName}
                            onChange={(event) => setDisplayName(event.target.value)}
                            maxLength={120}
                            disabled={working}
                        />
                    </div>
                    <div className="space-y-1">
                        <Label htmlFor="editMemberEmail">Correo</Label>
                        <Input
                            id="editMemberEmail"
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            disabled={working || Boolean(emailLockedReason)}
                        />
                        {emailLockedReason ? <p className="text-xs text-[#5F6F8C]">{emailLockedReason}</p> : null}
                    </div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-[#5F6F8C]">
                        <li>Lo que ya hizo (Actividad, Aprobaciones, Historial) conserva el nombre y el correo de ese momento. Desde ahora se usa el nuevo.</li>
                        {emailLockedReason ? null : neverEntered ? (
                            <li>Aún no entra a la app: si cambias el correo, lo corregimos y le mandamos la invitación al nuevo.</li>
                        ) : (
                            <li>
                                El correo no cambia hasta que la persona abra el enlace que le llegará al correo nuevo
                                (vence en 48 horas). Mientras tanto sigue entrando con el actual.
                            </li>
                        )}
                    </ul>
                    {error ? (
                        <div className="rounded-md border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>
                    ) : null}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={working}>Cancelar</Button>
                    <Button type="button" onClick={handleConfirm} disabled={working}>
                        {working ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando…</> : 'Guardar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
