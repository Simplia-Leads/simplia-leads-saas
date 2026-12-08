import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isGroupFree, type TeamGroup } from '@/domain/team/memberGroups';
import type { OrganizationMember } from '@/infrastructure/supabase/TeamClient';

export type MemberGroupDialogMode = 'assign' | 'reactivate';

interface MemberGroupDialogProps {
    member: OrganizationMember | null;
    mode: MemberGroupDialogMode;
    groups: TeamGroup[];
    onClose: () => void;
    onConfirm: (userId: string, groupId: string) => Promise<void>;
}

/**
 * Elegir el grupo de una persona: «Asignar grupo» a quien no tiene (el propietario de un negocio nuevo) o
 * «Devolver acceso» a alguien desactivado. Solo se ofrecen grupos libres; su propio grupo cuenta como libre si
 * nadie lo ocupó mientras no estaba.
 */
export const MemberGroupDialog = ({ member, mode, groups, onClose, onConfirm }: MemberGroupDialogProps) => {
    const [groupId, setGroupId] = useState('');
    const [working, setWorking] = useState(false);
    const [error, setError] = useState('');

    const options = useMemo(
        () => groups.filter((group) => isGroupFree(group) || group.memberUserId === member?.user_id),
        [groups, member],
    );

    useEffect(() => {
        setError('');
        const own = options.find((group) => group.id === member?.groupId);
        setGroupId(own?.id ?? '');
    }, [member, options]);

    const handleConfirm = async () => {
        if (!member || !groupId) {
            setError('Elige un grupo.');
            return;
        }
        setError('');
        setWorking(true);
        try {
            await onConfirm(member.user_id, groupId);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el grupo.');
        } finally {
            setWorking(false);
        }
    };

    const name = member?.displayName || member?.email || '';
    const ownGroupTaken = mode === 'reactivate' && Boolean(member?.groupId) && !options.some((group) => group.id === member?.groupId);

    return (
        <Dialog open={Boolean(member)} onOpenChange={(open) => { if (!open && !working) onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{mode === 'reactivate' ? `Devolver acceso a ${name}` : `Grupo de ${name}`}</DialogTitle>
                    <DialogDescription>
                        {mode === 'reactivate'
                            ? 'Vuelve sin productos asignados: asígnaselos para que reciba leads.'
                            : 'Cada persona del equipo pertenece a un grupo. Elige uno libre.'}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-2">
                    <Label>Grupo</Label>
                    <Select value={groupId} onValueChange={setGroupId} disabled={working || options.length === 0}>
                        <SelectTrigger>
                            <SelectValue placeholder={options.length === 0 ? 'No hay grupos libres' : 'Elige un grupo'} />
                        </SelectTrigger>
                        <SelectContent>
                            {options.map((group) => (
                                <SelectItem key={group.id} value={group.id}>{group.name}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {ownGroupTaken ? (
                        <p className="text-xs text-[#5F6F8C]">
                            Su grupo, «{member?.groupName}», ya tiene a otra persona. Elige otro.
                        </p>
                    ) : null}
                    {options.length === 0 ? (
                        <p className="text-xs text-[#5F6F8C]">Crea un grupo en «Grupos» y vuelve aquí.</p>
                    ) : null}
                    {error ? (
                        <div className="rounded-md border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>
                    ) : null}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={onClose} disabled={working}>Cancelar</Button>
                    <Button type="button" onClick={handleConfirm} disabled={working || !groupId}>
                        {working ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === 'reactivate' ? 'Devolver acceso' : 'Guardar'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
