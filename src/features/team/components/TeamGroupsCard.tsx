import { useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { GROUP_NAME_MAX_LENGTH, groupNameError, isGroupFree, type TeamGroup } from '@/domain/team/memberGroups';

interface TeamGroupsCardProps {
    groups: TeamGroup[];
    loading: boolean;
    onCreate: (name: string) => Promise<void>;
    onRename: (groupId: string, name: string) => Promise<void>;
    onDelete: (groupId: string) => Promise<void>;
}

/**
 * Grupos del equipo (2026-12-08). Primero se crea el grupo y después se invita a alguien a él. Hoy cabe una sola
 * persona activa por grupo: cuando se va, «Actualizar contacto» pone a otra en su lugar.
 */
export const TeamGroupsCard = ({ groups, loading, onCreate, onRename, onDelete }: TeamGroupsCardProps) => {
    const [newName, setNewName] = useState('');
    const [creating, setCreating] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState('');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState('');

    const run = async (key: string | null, task: () => Promise<void>) => {
        setError('');
        setBusyId(key);
        try {
            await task();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el grupo.');
        } finally {
            setBusyId(null);
        }
    };

    const handleCreate = async (event: React.FormEvent) => {
        event.preventDefault();
        const problem = groupNameError(newName, groups);
        if (problem) {
            setError(problem);
            return;
        }
        setCreating(true);
        await run(null, async () => {
            await onCreate(newName.trim());
            setNewName('');
        });
        setCreating(false);
    };

    const handleRename = async (groupId: string) => {
        const problem = groupNameError(editingName, groups, groupId);
        if (problem) {
            setError(problem);
            return;
        }
        await run(groupId, async () => {
            await onRename(groupId, editingName.trim());
            setEditingId(null);
        });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-lg">Grupos</CardTitle>
                <CardDescription>
                    Cada persona del equipo pertenece a un grupo (por ejemplo «Operador 1»). Crea el grupo antes de
                    invitar. Si alguien se va, usa «Actualizar contacto» en su fila: la persona nueva entra a su
                    grupo y recibe sus «Leads por atender», y lo que hizo la anterior sigue a su nombre. Por ahora
                    cabe una persona por grupo.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {error ? (
                    <div className="rounded-md border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-600">{error}</div>
                ) : null}
                <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row">
                    <Input
                        placeholder="Nombre del grupo (ej. Operador 2)"
                        value={newName}
                        onChange={(event) => setNewName(event.target.value)}
                        maxLength={GROUP_NAME_MAX_LENGTH}
                        disabled={creating}
                        aria-label="Nombre del grupo nuevo"
                    />
                    <Button type="submit" disabled={creating || !newName.trim()}>
                        {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
                        Crear grupo
                    </Button>
                </form>
                {loading ? (
                    <div className="flex justify-center py-6">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : groups.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Todavía no hay grupos.</p>
                ) : (
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Grupo</TableHead>
                                <TableHead>Quién está</TableHead>
                                <TableHead className="text-right">Acciones</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {groups.map((group) => {
                                const editing = editingId === group.id;
                                const busy = busyId === group.id;
                                const canDelete = isGroupFree(group) && !group.hasHistory;
                                return (
                                    <TableRow key={group.id}>
                                        <TableCell>
                                            {editing ? (
                                                <Input
                                                    value={editingName}
                                                    onChange={(event) => setEditingName(event.target.value)}
                                                    maxLength={GROUP_NAME_MAX_LENGTH}
                                                    className="h-8"
                                                    aria-label={`Nuevo nombre de ${group.name}`}
                                                    autoFocus
                                                />
                                            ) : (
                                                <span className="font-medium">{group.name}</span>
                                            )}
                                        </TableCell>
                                        <TableCell>
                                            {group.memberUserId ? (
                                                <div>
                                                    <span className="text-sm">{group.memberName || 'Sin nombre'}</span>
                                                    <div className="text-xs text-muted-foreground">{group.memberEmail}</div>
                                                </div>
                                            ) : group.pendingInvitationEmail ? (
                                                <span className="text-xs text-muted-foreground">
                                                    Invitación pendiente: {group.pendingInvitationEmail}
                                                </span>
                                            ) : (
                                                <Badge variant="outline" className="font-normal">Libre</Badge>
                                            )}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            {editing ? (
                                                <>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={busy}
                                                        onClick={() => setEditingId(null)}
                                                    >
                                                        Cancelar
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        disabled={busy || !editingName.trim()}
                                                        onClick={() => handleRename(group.id)}
                                                    >
                                                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}
                                                    </Button>
                                                </>
                                            ) : (
                                                <>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="ghost"
                                                        onClick={() => {
                                                            setError('');
                                                            setEditingId(group.id);
                                                            setEditingName(group.name);
                                                        }}
                                                    >
                                                        <Pencil className="mr-1 h-3.5 w-3.5" />
                                                        Renombrar
                                                    </Button>
                                                    {canDelete ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="ghost"
                                                            disabled={busy}
                                                            onClick={() => run(group.id, () => onDelete(group.id))}
                                                        >
                                                            {busy ? (
                                                                <Loader2 className="h-4 w-4 animate-spin" />
                                                            ) : (
                                                                <>
                                                                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                                                                    Borrar
                                                                </>
                                                            )}
                                                        </Button>
                                                    ) : null}
                                                </>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                )}
            </CardContent>
        </Card>
    );
};
