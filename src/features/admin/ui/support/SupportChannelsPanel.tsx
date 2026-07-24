import { useState } from 'react';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { supportClient } from '@/infrastructure/supabase/SupportClient';
import type { SupportChannel, SupportOrganizationOption } from '@/domain/support/types';

const EMPTY: Partial<SupportChannel> = { organizationId: null, channelType: 'whatsapp_group', label: '', destination: '', status: 'active', notes: '' };

export const SupportChannelsPanel = ({ channels, organizations, onSaved }: {
    channels: SupportChannel[];
    organizations: SupportOrganizationOption[];
    onSaved: () => Promise<void>;
}) => {
    const [editor, setEditor] = useState<Partial<SupportChannel> | null>(null);
    const [saving, setSaving] = useState(false);

    const save = async () => {
        if (!editor?.label?.trim() || !editor.destination?.trim() || !editor.channelType || !editor.status) {
            toast.error('Completa tipo, nombre y destino del canal.');
            return;
        }
        setSaving(true);
        try {
            await supportClient.saveChannel({
                ...editor,
                channelType: editor.channelType,
                label: editor.label,
                destination: editor.destination,
                status: editor.status,
            });
            await onSaved();
            setEditor(null);
            toast.success('Canal guardado.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo guardar el canal.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex justify-end"><Button onClick={() => setEditor({ ...EMPTY })}><Plus className="mr-2 h-4 w-4" />Nuevo canal</Button></div>
            <div className="overflow-hidden rounded-lg border">
                <Table>
                    <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Tipo</TableHead><TableHead>Nombre</TableHead><TableHead>Destino</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Acción</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {channels.map((channel) => (
                            <TableRow key={channel.id}>
                                <TableCell>{channel.organizationName ?? 'Global'}</TableCell>
                                <TableCell>{channel.channelType.replace(/_/g, ' ')}</TableCell>
                                <TableCell className="font-medium">{channel.label}</TableCell>
                                <TableCell className="max-w-64 truncate">{channel.destination}</TableCell>
                                <TableCell><Badge variant={channel.status === 'active' ? 'default' : 'secondary'}>{channel.status}</Badge></TableCell>
                                <TableCell className="text-right"><Button variant="ghost" size="icon" title="Editar canal" onClick={() => setEditor(channel)}><Pencil className="h-4 w-4" /></Button></TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>

            <Dialog open={Boolean(editor)} onOpenChange={(open) => { if (!open) setEditor(null); }}>
                <DialogContent>
                    <DialogHeader><DialogTitle>{editor?.id ? 'Editar canal' : 'Nuevo canal'}</DialogTitle></DialogHeader>
                    {editor && <div className="grid gap-4 py-2">
                        <div className="space-y-2"><Label>Empresa</Label><Select value={editor.organizationId ?? 'global'} onValueChange={(value) => setEditor({ ...editor, organizationId: value === 'global' ? null : value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="global">Canal global</SelectItem>{organizations.map((org) => <SelectItem key={org.id} value={org.id}>{org.name}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Tipo</Label><Select value={editor.channelType} onValueChange={(value) => setEditor({ ...editor, channelType: value as SupportChannel['channelType'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="whatsapp_group">Grupo de WhatsApp</SelectItem><SelectItem value="whatsapp_general">WhatsApp general</SelectItem><SelectItem value="email">Correo</SelectItem></SelectContent></Select></div>
                        <div className="space-y-2"><Label>Nombre</Label><Input value={editor.label ?? ''} onChange={(event) => setEditor({ ...editor, label: event.target.value })} /></div>
                        <div className="space-y-2"><Label>Destino</Label><Input value={editor.destination ?? ''} onChange={(event) => setEditor({ ...editor, destination: event.target.value })} placeholder={editor.channelType === 'email' ? 'soporte@empresa.com' : 'https://chat.whatsapp.com/...'} /></div>
                        <div className="space-y-2"><Label>Estado</Label><Select value={editor.status} onValueChange={(value) => setEditor({ ...editor, status: value as SupportChannel['status'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Activo</SelectItem><SelectItem value="migrated">Migrado</SelectItem><SelectItem value="archived">Archivado</SelectItem></SelectContent></Select></div>
                        <div className="space-y-2"><Label>Notas internas</Label><Textarea value={editor.notes ?? ''} onChange={(event) => setEditor({ ...editor, notes: event.target.value })} /></div>
                    </div>}
                    <DialogFooter><Button variant="outline" onClick={() => setEditor(null)}>Cancelar</Button><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar</Button></DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};
