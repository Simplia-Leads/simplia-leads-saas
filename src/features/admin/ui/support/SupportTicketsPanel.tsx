import { useMemo, useState } from 'react';
import { AlertTriangle, FileUp, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import type {
    SupportAttachment,
    SupportOrganizationOption,
    SupportStaffOption,
    SupportTicket,
    SupportTicketCategory,
    SupportTicketPriority,
    SupportTicketStatus,
    SupportTicketUpdate,
} from '@/domain/support/types';
import { SUPPORT_CATEGORY_LABELS, SUPPORT_STATUS_LABELS, supportTicketRequiresInitialAttachment } from '@/domain/support/supportRules';
import { supportClient } from '@/infrastructure/supabase/SupportClient';
import { SupportAttachmentGallery } from '@/shared/ui/support/SupportAttachmentGallery';
import { SupportFilePicker } from '@/shared/ui/support/SupportFilePicker';

const STATUS_LABELS = SUPPORT_STATUS_LABELS;
const CATEGORY_LABELS = SUPPORT_CATEGORY_LABELS;

const MODULES = ['Acceso', 'Dashboard', 'Seguimiento', 'Conversaciones', 'Reportes', 'Facturación', 'Equipo', 'Integraciones', 'Onboarding', 'Otro'];
const PRIORITIES: SupportTicketPriority[] = ['p0', 'p1', 'p2', 'p3'];
const STATUSES = Object.keys(STATUS_LABELS) as SupportTicketStatus[];
const CATEGORIES = Object.keys(CATEGORY_LABELS) as SupportTicketCategory[];

interface TicketDraft {
    organizationId: string;
    module: string;
    category: SupportTicketCategory;
    priority: SupportTicketPriority;
    sourceChannel: string;
    title: string;
    description: string;
    contactName: string;
    contactEmail: string;
    contactPhone: string;
    assignedTo: string;
    files: File[];
}

interface TicketEditDraft {
    status: SupportTicketStatus;
    priority: SupportTicketPriority;
    assignedTo: string;
    resolutionNotes: string;
    shouldBeFaq: boolean;
    shouldBeVideo: boolean;
    shouldBeBug: boolean;
    shouldBeImprovement: boolean;
    markFirstResponded: boolean;
}

const EMPTY_TICKET: TicketDraft = {
    organizationId: '',
    module: 'Dashboard',
    category: 'platform_usage',
    priority: 'p2',
    sourceChannel: 'internal',
    title: '',
    description: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    assignedTo: '',
    files: [],
};

const formatDate = (value: string | null) => value
    ? new Intl.DateTimeFormat('es-EC', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value))
    : 'Sin fecha';

const isClosed = (status: SupportTicketStatus) => status === 'resolved' || status === 'closed';

const statusVariant = (status: SupportTicketStatus) => {
    if (status === 'closed' || status === 'resolved') return 'secondary' as const;
    if (status.startsWith('escalated')) return 'destructive' as const;
    return 'outline' as const;
};

export const SupportTicketsPanel = ({ tickets, organizations, staff, updates, attachments, onSaved }: {
    tickets: SupportTicket[];
    organizations: SupportOrganizationOption[];
    staff: SupportStaffOption[];
    updates: SupportTicketUpdate[];
    attachments: SupportAttachment[];
    onSaved: () => Promise<void>;
}) => {
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('open');
    const [priorityFilter, setPriorityFilter] = useState('all');
    const [createOpen, setCreateOpen] = useState(false);
    const [draft, setDraft] = useState<TicketDraft>(EMPTY_TICKET);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [edit, setEdit] = useState<TicketEditDraft | null>(null);
    const [note, setNote] = useState('');
    const [reply, setReply] = useState('');
    const [replyFiles, setReplyFiles] = useState<File[]>([]);
    const [resolutionFiles, setResolutionFiles] = useState<File[]>([]);
    const [replying, setReplying] = useState(false);
    const [saving, setSaving] = useState(false);

    const selected = tickets.find((ticket) => ticket.id === selectedId) ?? null;
    const selectedUpdates = updates.filter((item) => item.ticketId === selectedId);
    const selectedAttachments = attachments.filter((item) => item.ticketId === selectedId);
    // Los adjuntos sin `updateId` son los sueltos del ticket; los demás se
    // muestran dentro del mensaje del historial que acompañan.
    const ticketLevelAttachments = selectedAttachments.filter((item) => !item.updateId);
    const attachmentsByUpdate = new Map<string, SupportAttachment[]>();
    for (const attachment of selectedAttachments) {
        if (!attachment.updateId) continue;
        attachmentsByUpdate.set(attachment.updateId, [...(attachmentsByUpdate.get(attachment.updateId) ?? []), attachment]);
    }
    const filtered = useMemo(() => {
        const needle = query.trim().toLocaleLowerCase('es');
        return tickets.filter((ticket) => {
            if (statusFilter === 'open' && isClosed(ticket.status)) return false;
            if (statusFilter !== 'all' && statusFilter !== 'open' && ticket.status !== statusFilter) return false;
            if (priorityFilter !== 'all' && ticket.priority !== priorityFilter) return false;
            if (!needle) return true;
            return [ticket.ticketNumber, ticket.organizationName, ticket.title, ticket.module, ticket.contactEmail]
                .some((value) => value?.toLocaleLowerCase('es').includes(needle));
        });
    }, [priorityFilter, query, statusFilter, tickets]);

    const openTicket = (ticket: SupportTicket) => {
        setSelectedId(ticket.id);
        setEdit({
            status: ticket.status,
            priority: ticket.priority,
            assignedTo: ticket.assignedTo ?? '',
            resolutionNotes: ticket.resolutionNotes ?? '',
            shouldBeFaq: ticket.shouldBeFaq,
            shouldBeVideo: ticket.shouldBeVideo,
            shouldBeBug: ticket.shouldBeBug,
            shouldBeImprovement: ticket.shouldBeImprovement,
            markFirstResponded: false,
        });
        setNote('');
        setReply('');
    };

    const create = async () => {
        if (!draft.organizationId || draft.title.trim().length < 4 || draft.description.trim().length < 4) {
            toast.error('Selecciona una empresa y completa título y descripción.');
            return;
        }
        if (supportTicketRequiresInitialAttachment(draft.category) && draft.files.length === 0) {
            toast.error('Adjunta una captura del error para crear un ticket técnico.');
            return;
        }
        setSaving(true);
        try {
            const { id } = await supportClient.createTicket({
                ...draft,
                initialAttachmentCount: draft.files.length,
                assignedTo: draft.assignedTo || null,
                contactName: draft.contactName || null,
                contactEmail: draft.contactEmail || null,
                contactPhone: draft.contactPhone || null,
            });
            let failed = 0;
            for (const file of draft.files) {
                try {
                    await supportClient.uploadAttachment(id, file);
                } catch {
                    failed += 1;
                }
            }
            await onSaved();
            setCreateOpen(false);
            setDraft(EMPTY_TICKET);
            // Se abre el ticket recién creado: el caso típico (registrar algo que
            // llegó por WhatsApp) sigue con adjuntar las capturas, y eso solo se
            // puede hacer desde el detalle. Sin esto había que buscarlo a mano en
            // la tabla antes de poder subir una sola foto.
            if (id) setSelectedId(id);
            toast.success(failed > 0 ? 'Ticket creado, pero no se pudieron cargar algunos adjuntos.' : 'Ticket creado.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo crear el ticket.');
        } finally {
            setSaving(false);
        }
    };

    const save = async () => {
        if (!selected || !edit) return;
        if ((edit.status === 'resolved' || edit.status === 'closed') && edit.resolutionNotes.trim().length < 4) {
            toast.error('Agrega una nota de resolución antes de resolver o cerrar el ticket.');
            return;
        }
        setSaving(true);
        try {
            const { updateId } = await supportClient.updateTicket(selected.id, { ...edit, assignedTo: edit.assignedTo || null });
            // Los archivos de la resolución van dentro de esa nota, para que el
            // cliente los vea junto al mensaje de cierre y no sueltos.
            let failed = 0;
            for (const file of resolutionFiles) {
                try {
                    await supportClient.uploadAttachment(selected.id, file, updateId || undefined);
                } catch {
                    failed += 1;
                }
            }
            setResolutionFiles([]);
            await onSaved();
            toast.success(failed > 0
                ? 'Ticket actualizado, pero no se pudieron adjuntar algunos archivos.'
                : 'Ticket actualizado.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el ticket.');
        } finally {
            setSaving(false);
        }
    };

    const addNote = async () => {
        if (!selected || note.trim().length < 2) return;
        setSaving(true);
        try {
            await supportClient.addTicketNote(selected.id, note);
            setNote('');
            await onSaved();
            toast.success('Nota agregada.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo agregar la nota.');
        } finally {
            setSaving(false);
        }
    };

    const sendReply = async () => {
        if (!selected || reply.trim().length < 2) return;
        setReplying(true);
        try {
            const { emailSent, updateId } = await supportClient.adminReplyToTicket(selected.id, reply);
            let failed = 0;
            for (const file of replyFiles) {
                try {
                    await supportClient.uploadAttachment(selected.id, file, updateId || undefined);
                } catch {
                    failed += 1;
                }
            }
            setReply('');
            setReplyFiles([]);
            await onSaved();
            if (failed > 0) toast.error('La respuesta se envió, pero no se pudieron adjuntar algunos archivos.');
            else toast.success(emailSent ? 'Respuesta enviada al cliente.' : 'Respuesta guardada, pero no se pudo notificar por correo.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo enviar la respuesta.');
        } finally {
            setReplying(false);
        }
    };

    const upload = async (file: File | undefined) => {
        if (!selected || !file) return;
        setSaving(true);
        try {
            await supportClient.uploadAttachment(selected.id, file);
            await onSaved();
            toast.success('Adjunto cargado.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo cargar el adjunto.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Buscar por ticket, empresa, título o módulo" /></div>
                <Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-full lg:w-48"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="open">Abiertos</SelectItem><SelectItem value="all">Todos los estados</SelectItem>{STATUSES.map((status) => <SelectItem key={status} value={status}>{STATUS_LABELS[status]}</SelectItem>)}</SelectContent></Select>
                <Select value={priorityFilter} onValueChange={setPriorityFilter}><SelectTrigger className="w-full lg:w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Toda prioridad</SelectItem>{PRIORITIES.map((priority) => <SelectItem key={priority} value={priority}>{priority.toUpperCase()}</SelectItem>)}</SelectContent></Select>
                <Button onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Nuevo ticket</Button>
            </div>

            <div className="overflow-hidden rounded-lg border">
                <Table>
                    <TableHeader><TableRow><TableHead>Ticket</TableHead><TableHead>Empresa</TableHead><TableHead>Asunto</TableHead><TableHead>Prioridad</TableHead><TableHead>Estado</TableHead><TableHead>Vence</TableHead></TableRow></TableHeader>
                    <TableBody>
                        {filtered.map((ticket) => {
                            const nextDueAt = ticket.firstRespondedAt ? ticket.resolutionDueAt : ticket.firstResponseDueAt;
                            const overdue = !isClosed(ticket.status) && Boolean(nextDueAt && new Date(nextDueAt).getTime() < Date.now());
                            return <TableRow key={ticket.id} className="cursor-pointer" onClick={() => openTicket(ticket)}>
                                <TableCell className="font-mono text-xs font-semibold">{ticket.ticketNumber}</TableCell>
                                <TableCell>{ticket.organizationName}</TableCell>
                                <TableCell><p className="max-w-72 truncate font-medium">{ticket.title}</p><p className="text-xs text-muted-foreground">{ticket.module}</p></TableCell>
                                <TableCell><Badge variant={ticket.priority === 'p0' || ticket.priority === 'p1' ? 'destructive' : 'outline'}>{ticket.priority.toUpperCase()}</Badge></TableCell>
                                <TableCell><Badge variant={statusVariant(ticket.status)}>{STATUS_LABELS[ticket.status]}</Badge></TableCell>
                                <TableCell className={overdue ? 'font-semibold text-destructive' : ''}>{overdue && <AlertTriangle className="mr-1 inline h-4 w-4" />}{formatDate(nextDueAt)}</TableCell>
                            </TableRow>;
                        })}
                        {!filtered.length && <TableRow><TableCell colSpan={6} className="h-28 text-center text-muted-foreground">No hay tickets con esos filtros.</TableCell></TableRow>}
                    </TableBody>
                </Table>
            </div>

            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>Nuevo ticket de soporte</DialogTitle></DialogHeader>
                    <div className="grid gap-4 py-2 sm:grid-cols-2">
                        <div className="space-y-2 sm:col-span-2"><Label>Empresa</Label><Select value={draft.organizationId} onValueChange={(value) => setDraft({ ...draft, organizationId: value })}><SelectTrigger><SelectValue placeholder="Selecciona una empresa" /></SelectTrigger><SelectContent>{organizations.map((org) => <SelectItem key={org.id} value={org.id}>{org.name}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Módulo</Label><Select value={draft.module} onValueChange={(value) => setDraft({ ...draft, module: value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{MODULES.map((module) => <SelectItem key={module} value={module}>{module}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Categoría</Label><Select value={draft.category} onValueChange={(value) => setDraft({ ...draft, category: value as SupportTicketCategory })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((category) => <SelectItem key={category} value={category}>{CATEGORY_LABELS[category]}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Prioridad</Label><Select value={draft.priority} onValueChange={(value) => setDraft({ ...draft, priority: value as SupportTicketPriority })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{PRIORITIES.map((priority) => <SelectItem key={priority} value={priority}>{priority.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2"><Label>Responsable</Label><Select value={draft.assignedTo || 'unassigned'} onValueChange={(value) => setDraft({ ...draft, assignedTo: value === 'unassigned' ? '' : value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unassigned">Sin asignar</SelectItem>{staff.map((person) => <SelectItem key={person.id} value={person.id}>{person.displayName || person.email}</SelectItem>)}</SelectContent></Select></div>
                        <div className="space-y-2">
                            <Label>Canal de origen</Label>
                            <Select value={draft.sourceChannel} onValueChange={(value) => setDraft({ ...draft, sourceChannel: value })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                {/* Solo los valores que admite el CHECK de support_tickets.source_channel. */}
                                <SelectContent>
                                    <SelectItem value="whatsapp_group">WhatsApp del negocio</SelectItem>
                                    <SelectItem value="internal">Interno (detectado por Simplia)</SelectItem>
                                    <SelectItem value="email">Correo</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Queda registrado en el ticket y el cliente lo ve en "Mis solicitudes".</p>
                        </div>
                        <div className="space-y-2 sm:col-span-2"><Label>Título</Label><Input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></div>
                        <div className="space-y-2 sm:col-span-2"><Label>Descripción</Label><Textarea rows={4} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></div>
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Captura del error {supportTicketRequiresInitialAttachment(draft.category) ? '(obligatoria)' : '(opcional)'}</Label>
                            <SupportFilePicker
                                files={draft.files}
                                onChange={(files) => setDraft({ ...draft, files })}
                                onReject={(error) => toast.error(error)}
                                disabled={saving}
                                label="Adjuntar captura"
                            />
                        </div>
                        <div className="space-y-2"><Label>Nombre de contacto</Label><Input value={draft.contactName} onChange={(event) => setDraft({ ...draft, contactName: event.target.value })} /></div>
                        <div className="space-y-2"><Label>Correo de contacto</Label><Input type="email" value={draft.contactEmail} onChange={(event) => setDraft({ ...draft, contactEmail: event.target.value })} /></div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button><Button onClick={() => void create()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Crear ticket</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) { setSelectedId(null); setEdit(null); } }}>
                <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
                    {selected && edit && <div className="space-y-7 pb-8">
                        <SheetHeader><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm">{selected.ticketNumber}</span><Badge variant={selected.priority === 'p0' || selected.priority === 'p1' ? 'destructive' : 'outline'}>{selected.priority.toUpperCase()}</Badge></div><SheetTitle>{selected.title}</SheetTitle><SheetDescription>{selected.organizationName} · {selected.module} · Creado {formatDate(selected.createdAt)}</SheetDescription></SheetHeader>

                        <section className="space-y-3"><h3 className="text-sm font-semibold">Caso</h3><p className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm leading-6">{selected.description}</p>{(selected.contactName || selected.contactEmail || selected.contactPhone) && <p className="text-xs text-muted-foreground">Contacto: {[selected.contactName, selected.contactEmail, selected.contactPhone].filter(Boolean).join(' · ')}</p>}</section>

                        <section className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2"><Label>Estado</Label><Select value={edit.status} onValueChange={(value) => setEdit({ ...edit, status: value as SupportTicketStatus })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{STATUSES.map((status) => <SelectItem key={status} value={status}>{STATUS_LABELS[status]}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-2"><Label>Prioridad</Label><Select value={edit.priority} onValueChange={(value) => setEdit({ ...edit, priority: value as SupportTicketPriority })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{PRIORITIES.map((priority) => <SelectItem key={priority} value={priority}>{priority.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-2 sm:col-span-2"><Label>Responsable</Label><Select value={edit.assignedTo || 'unassigned'} onValueChange={(value) => setEdit({ ...edit, assignedTo: value === 'unassigned' ? '' : value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="unassigned">Sin asignar</SelectItem>{staff.map((person) => <SelectItem key={person.id} value={person.id}>{person.displayName || person.email}</SelectItem>)}</SelectContent></Select></div>
                            <div className="space-y-2 sm:col-span-2">
                                <Label>Notas de resolución</Label>
                                <p className="text-xs text-muted-foreground">Al resolver o cerrar el ticket, esto se envía al cliente por correo y queda visible en "Mis solicitudes" — no es una nota interna.</p>
                                <Textarea rows={4} value={edit.resolutionNotes} onChange={(event) => setEdit({ ...edit, resolutionNotes: event.target.value })} placeholder="Qué se hizo, resultado y próximos pasos (esto lo verá el cliente)" />
                                <SupportFilePicker
                                    files={resolutionFiles}
                                    onChange={setResolutionFiles}
                                    onReject={(error) => toast.error(error)}
                                    disabled={saving}
                                    label="Adjuntar evidencia"
                                />
                            </div>
                            {!selected.firstRespondedAt && <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={edit.markFirstResponded} onCheckedChange={(checked) => setEdit({ ...edit, markFirstResponded: checked === true })} />Marcar primera respuesta</label>}
                        </section>

                        <section className="space-y-3"><h3 className="text-sm font-semibold">Aprendizaje del cierre</h3><div className="grid gap-3 sm:grid-cols-2">{([
                            ['shouldBeFaq', 'Candidato a FAQ'], ['shouldBeVideo', 'Candidato a video'], ['shouldBeBug', 'Registrar como bug'], ['shouldBeImprovement', 'Registrar como mejora'],
                        ] as const).map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={edit[key]} onCheckedChange={(checked) => setEdit({ ...edit, [key]: checked === true })} />{label}</label>)}</div></section>
                        <div className="flex justify-end"><Button onClick={() => void save()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar cambios</Button></div>

                        <section className="space-y-3 border-t pt-6">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-sm font-semibold">Adjuntos</h3>
                                    <p className="text-xs text-muted-foreground">Lo que subas aquí también lo ve el cliente en "Mis solicitudes".</p>
                                </div>
                                <Label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent"><FileUp className="mr-2 h-4 w-4" />Adjuntar<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,application/pdf,video/mp4" onChange={(event) => void upload(event.target.files?.[0])} /></Label>
                            </div>
                            <SupportAttachmentGallery
                                attachments={ticketLevelAttachments}
                                resolveUrl={(attachmentId) => supportClient.openAttachment(attachmentId)}
                                emptyLabel="Sin adjuntos sueltos. Los archivos enviados dentro de un mensaje se ven en el historial."
                            />
                        </section>

                        <section className="space-y-3 border-t pt-6">
                            <h3 className="text-sm font-semibold">Responder al cliente</h3>
                            <p className="text-xs text-muted-foreground">A diferencia de una nota interna, esto queda visible en "Mis solicitudes" del cliente y le llega por correo.</p>
                            <Textarea rows={3} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Escribe la respuesta que verá el cliente" />
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SupportFilePicker
                                    files={replyFiles}
                                    onChange={setReplyFiles}
                                    onReject={(error) => toast.error(error)}
                                    disabled={replying}
                                    label="Adjuntar imagen o PDF"
                                />
                                <Button onClick={() => void sendReply()} disabled={replying || reply.trim().length < 2}>{replying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enviar</Button>
                            </div>
                        </section>

                        <section className="space-y-3 border-t pt-6">
                            <h3 className="text-sm font-semibold">Historial</h3>
                            <div className="flex gap-2">
                                <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Agregar nota interna (no la ve el cliente)" />
                                <Button variant="outline" onClick={() => void addNote()} disabled={saving || note.trim().length < 2}>Agregar</Button>
                            </div>
                            <div className="space-y-3">
                                {selectedUpdates.map((item) => {
                                    const itemAttachments = attachmentsByUpdate.get(item.id) ?? [];
                                    return (
                                        <div key={item.id} className={`border-l-2 pl-3 ${item.isInternal ? '' : 'border-l-blue-400'}`}>
                                            <p className="text-xs font-medium">
                                                {item.updateType.replace(/_/g, ' ')} · {formatDate(item.createdAt)} ·{' '}
                                                <span className={item.isInternal ? 'text-muted-foreground' : 'text-blue-600'}>
                                                    {item.isInternal ? 'Interno' : 'Visible para el cliente'}
                                                </span>
                                            </p>
                                            {item.body && <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{item.body}</p>}
                                            {itemAttachments.length > 0 && (
                                                <div className="mt-2">
                                                    <SupportAttachmentGallery
                                                        attachments={itemAttachments}
                                                        resolveUrl={(attachmentId) => supportClient.openAttachment(attachmentId)}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    </div>}
                </SheetContent>
            </Sheet>
        </div>
    );
};
