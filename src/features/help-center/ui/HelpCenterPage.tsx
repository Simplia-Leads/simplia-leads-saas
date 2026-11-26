import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    BookOpen, CircleHelp, Clock3, ExternalLink, FileQuestion, LifeBuoy, Loader2,
    MessageCircle, Paperclip, Play, Search, Send, Video, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { supportClient } from '@/infrastructure/supabase/SupportClient';
import {
    filterHelpFaqs, filterHelpVideos, formatVideoDuration, HELP_CATEGORY_LABELS,
    MY_TICKET_STATUS_LABELS, SUPPORT_CATEGORY_LABELS,
    supportTicketRequiresInitialAttachment,
} from '@/domain/support/supportRules';
import type { HelpCategory, HelpFaqItem, HelpVideo, MySupportTicket, SupportAttachment, SupportTicketCategory, SupportTicketUpdate } from '@/domain/support/types';
import { helpVideoPlayerKind, toEmbeddableHelpVideoUrl } from '@/domain/support/helpVideoUrl';
import { SupportAttachmentGallery } from '@/shared/ui/support/SupportAttachmentGallery';
import { SupportFilePicker } from '@/shared/ui/support/SupportFilePicker';
import { PageHeader } from '@/shared/ui/brand';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';

const CATEGORY_ORDER: HelpCategory[] = ['start', 'onboarding', 'integrations', 'campaigns', 'dashboard', 'zero_data', 'sql', 'billing', 'team', 'settings', 'support'];
const SUPPORT_MODULES = ['Acceso', 'Dashboard', 'Seguimiento', 'Conversaciones', 'Reportes', 'Facturación', 'Equipo', 'Integraciones', 'Onboarding', 'Otro'];
const TICKET_CATEGORIES = Object.keys(SUPPORT_CATEGORY_LABELS) as SupportTicketCategory[];
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const MOCK_VIDEO_GROUPS = [
    { title: 'Primeros pasos', description: 'Acceso, navegación y recorrido inicial.' },
    { title: 'Onboarding', description: 'Configuración del negocio y del asistente.' },
    { title: 'Integraciones', description: 'Meta Ads, Meta CAPI y Google Calendar.' },
    { title: 'Dashboard', description: 'Lectura y uso de cada módulo operativo.' },
    { title: 'Facturación y equipo', description: 'Datos fiscales, pagos, usuarios y permisos.' },
    { title: 'Soporte', description: 'Cómo preparar y enviar una solicitud.' },
];
const MOCK_FAQS = [
    { id: 'mock-faq-1', question: '¿Cómo empiezo a utilizar SimpliaLeads?' },
    { id: 'mock-faq-2', question: '¿Por qué algunos indicadores aparecen en cero?' },
    { id: 'mock-faq-3', question: '¿Dónde puedo actualizar mis datos de facturación?' },
    { id: 'mock-faq-4', question: '¿Cómo solicito soporte técnico?' },
];

// (URL host allowlist and embed logic now live in @/domain/support/helpVideoUrl)

const priorityLabel: Record<HelpVideo['priority'], string> = {
    critical: 'Esencial',
    high: 'Alta prioridad',
    medium: 'Recomendado',
    low: 'Complementario',
};

const WhatsAppButton = ({ url }: { url: string }) => (
    <a
        href={url}
        target="_blank"
        rel="noreferrer"
        onClick={() => void supportClient.recordHelpEvent('support_contact_clicked', { channelType: 'whatsapp' })}
        className="flex items-center gap-3 rounded-lg border border-green-200 bg-green-50 p-4 transition hover:bg-green-100"
    >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-600 text-white">
            <MessageCircle className="h-5 w-5" />
        </div>
        <div>
            <p className="font-semibold text-green-900">Escribir por WhatsApp</p>
            <p className="text-xs text-green-800">Respuesta directa del equipo de Simplia · lun-vie 09:00-18:00</p>
        </div>
    </a>
);

const SupportContact = ({ whatsappUrl }: {
    whatsappUrl: string | null;
}) => {
    const queryClient = useQueryClient();
    const [module, setModule] = useState('Dashboard');
    const [category, setCategory] = useState<SupportTicketCategory>('platform_usage');
    const [urgency, setUrgency] = useState('Media');
    const [problem, setProblem] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const submitMutation = useMutation({
        mutationFn: async () => {
            const { ticketId, ticketNumber } = await supportClient.submitSupportRequest({ module, urgency, problem, category, initialAttachmentCount: files.length });
            let attachmentsFailed = 0;
            for (const file of files) {
                try {
                    await supportClient.uploadMyAttachment(ticketId, file);
                } catch {
                    attachmentsFailed += 1;
                }
            }
            return { ticketNumber, attachmentsFailed };
        },
        onSuccess: ({ ticketNumber, attachmentsFailed }) => {
            setProblem('');
            setFiles([]);
            void queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
            toast.success(`Tu solicitud fue enviada. Código de seguimiento: ${ticketNumber}.`);
            if (attachmentsFailed > 0) toast.error('No se pudieron adjuntar algunos archivos. Puedes intentar de nuevo desde "Mis solicitudes".');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar la solicitud.'),
    });

    const addFiles = (selected: FileList | null) => {
        if (!selected) return;
        const next = [...files];
        for (const file of Array.from(selected)) {
            if (next.length >= MAX_ATTACHMENTS) {
                toast.error(`Puedes adjuntar hasta ${MAX_ATTACHMENTS} archivos.`);
                break;
            }
            if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
                toast.error(`${file.name}: usa PNG, JPG, WEBP o PDF.`);
                continue;
            }
            if (file.size > MAX_ATTACHMENT_BYTES) {
                toast.error(`${file.name}: supera los 10 MB.`);
                continue;
            }
            next.push(file);
        }
        setFiles(next);
    };

    const contact = () => {
        if (problem.trim().length < 8) {
            toast.error('Describe el problema con un poco más de detalle.');
            return;
        }
        if (supportTicketRequiresInitialAttachment(category) && files.length === 0) {
            toast.error('Adjunta una captura del error para que soporte pueda revisarlo.');
            return;
        }
        submitMutation.mutate();
    };

    return (
        <section id="soporte" className="space-y-6">
            <div className="grid gap-7 lg:grid-cols-[0.8fr_1.2fr]">
                <div>
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#071D4F] text-white">
                        <LifeBuoy className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#071D4F]">¿Cómo podemos ayudarte?</h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                        Selecciona el tema relacionado y cuéntanos qué ocurrió para que nuestro equipo pueda ayudarte.
                    </p>
                    {whatsappUrl && <div className="mt-5 max-w-md"><WhatsAppButton url={whatsappUrl} /></div>}
                </div>
                <div className="rounded-2xl border border-border bg-white shadow-card p-5 shadow-sm">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label>Módulo</Label>
                            <Select value={module} onValueChange={setModule}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{SUPPORT_MODULES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
                            <Label>Categoría</Label>
                            <Select value={category} onValueChange={(value) => setCategory(value as SupportTicketCategory)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{TICKET_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{SUPPORT_CATEGORY_LABELS[item]}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Urgencia</Label>
                            <Select value={urgency} onValueChange={setUrgency}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Baja">Baja</SelectItem>
                                    <SelectItem value="Media">Media</SelectItem>
                                    <SelectItem value="Alta">Alta</SelectItem>
                                    <SelectItem value="Crítica">Crítica</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                            <Label htmlFor="support-problem">¿Qué está ocurriendo?</Label>
                            <Textarea id="support-problem" rows={4} value={problem} onChange={(event) => setProblem(event.target.value)} placeholder="Indica qué intentabas hacer, qué sucedió y desde cuándo." />
                        </div>
                        <div className="space-y-2 sm:col-span-2">
                            <Label>Adjuntos {supportTicketRequiresInitialAttachment(category) ? '(obligatorio)' : '(opcional)'}</Label>
                            <div className="flex flex-wrap items-center gap-2">
                                {files.map((file, index) => (
                                    <Badge key={`${file.name}-${index}`} variant="secondary" className="gap-1.5 py-1.5 pl-2.5 pr-1.5">
                                        {file.name}
                                        <button type="button" onClick={() => setFiles(files.filter((_, i) => i !== index))} className="rounded-full p-0.5 hover:bg-muted-foreground/20">
                                            <X className="h-3 w-3" />
                                        </button>
                                    </Badge>
                                ))}
                                {files.length < MAX_ATTACHMENTS && (
                                    <Label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent">
                                        <Paperclip className="h-3.5 w-3.5" />Adjuntar captura
                                        <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,application/pdf" multiple onChange={(event) => { addFiles(event.target.files); event.target.value = ''; }} />
                                    </Label>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="mt-4 flex justify-end">
                        {/* El envío NUNCA se bloquea por configuración interna de
                            enrutamiento: el backend siempre registra el ticket y cae a un
                            destino por defecto si no hay canal de correo cargado. Antes esto
                            estaba atado a `channel.email`, así que un canal faltante dejaba al
                            cliente sin poder pedir soporte ("El servicio de soporte no está
                            disponible en este momento") pese a que el sistema funcionaba. */}
                        <Button onClick={contact} disabled={submitMutation.isPending}>
                            {submitMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            {submitMutation.isPending ? 'Enviando...' : 'Enviar solicitud'}
                        </Button>
                    </div>
                </div>
            </div>
            <MyTicketsPanel />
        </section>
    );
};

const ticketStatusVariant = (status: MySupportTicket['status']) => {
    if (status === 'closed' || status === 'resolved') return 'secondary' as const;
    if (status.startsWith('escalated')) return 'destructive' as const;
    return 'outline' as const;
};

const formatTicketDate = (value: string | null) => value
    ? new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
    : 'Sin fecha';

const UPDATE_AUTHOR_LABEL: Record<string, string> = {
    created: 'Tu solicitud',
    customer_reply: 'Tú',
    agent_reply: 'Equipo de Simplia',
    resolution: 'Equipo de Simplia',
    reminder: 'Recordatorio automático',
    auto_close: 'Cierre automático',
};

const TicketThreadItem = ({ update, attachments }: {
    update: SupportTicketUpdate;
    attachments: SupportAttachment[];
}) => (
    <div className="rounded-2xl border border-border bg-white shadow-card p-3">
        <p className="text-xs font-semibold text-[#071D4F]">
            {UPDATE_AUTHOR_LABEL[update.updateType] ?? 'Actualización'} · {formatTicketDate(update.createdAt)}
        </p>
        {update.body && <p className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{update.body}</p>}
        {attachments.length > 0 && (
            <div className="mt-3">
                <SupportAttachmentGallery
                    attachments={attachments}
                    resolveUrl={(attachmentId) => supportClient.openMyAttachment(attachmentId)}
                />
            </div>
        )}
    </div>
);

const TicketDetailDialog = ({ ticketId, onClose }: { ticketId: string; onClose: () => void }) => {
    const queryClient = useQueryClient();
    const [message, setMessage] = useState('');
    const [replyFiles, setReplyFiles] = useState<File[]>([]);
    const detailQuery = useQuery({
        queryKey: ['my-ticket', ticketId],
        queryFn: () => supportClient.getMyTicket(ticketId),
    });
    const replyMutation = useMutation({
        mutationFn: async () => {
            // Los archivos se cuelgan del mensaje recién creado para que
            // aparezcan dentro de esa burbuja del hilo, no sueltos en el ticket.
            const { updateId } = await supportClient.replyToTicket(ticketId, message);
            let failed = 0;
            for (const file of replyFiles) {
                try {
                    await supportClient.uploadMyAttachment(ticketId, file, updateId || undefined);
                } catch {
                    failed += 1;
                }
            }
            return { failed };
        },
        onSuccess: ({ failed }) => {
            setMessage('');
            setReplyFiles([]);
            void queryClient.invalidateQueries({ queryKey: ['my-ticket', ticketId] });
            void queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
            if (failed > 0) toast.error('Tu respuesta se envió, pero no se pudieron adjuntar algunos archivos.');
            else toast.success('Respuesta enviada.');
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar tu respuesta.'),
    });

    const ticket = detailQuery.data?.ticket;
    const wasClosed = ticket ? (ticket.status === 'resolved' || ticket.status === 'closed') : false;

    // Los adjuntos sin `updateId` son los de la solicitud original y van arriba;
    // el resto se muestra dentro del mensaje que acompañan.
    const allAttachments = detailQuery.data?.attachments ?? [];
    const ticketAttachments = allAttachments.filter((attachment) => !attachment.updateId);
    const attachmentsByUpdate = new Map<string, SupportAttachment[]>();
    for (const attachment of allAttachments) {
        if (!attachment.updateId) continue;
        attachmentsByUpdate.set(attachment.updateId, [...(attachmentsByUpdate.get(attachment.updateId) ?? []), attachment]);
    }

    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
                {detailQuery.isLoading && <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
                {ticket && (
                    <>
                        <DialogHeader>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm">{ticket.ticketNumber}</span>
                                <Badge variant={ticketStatusVariant(ticket.status)}>{MY_TICKET_STATUS_LABELS[ticket.status]}</Badge>
                            </div>
                            <DialogTitle>{ticket.title}</DialogTitle>
                            <DialogDescription>{ticket.module} · Enviado {formatTicketDate(ticket.createdAt)}</DialogDescription>
                        </DialogHeader>
                        <p className="whitespace-pre-wrap rounded-lg border bg-muted/30 p-4 text-sm leading-6">{ticket.description}</p>
                        {ticketAttachments.length > 0 && (
                            <div className="space-y-2">
                                <h3 className="text-sm font-semibold">Archivos de tu solicitud</h3>
                                <SupportAttachmentGallery
                                    attachments={ticketAttachments}
                                    resolveUrl={(attachmentId) => supportClient.openMyAttachment(attachmentId)}
                                />
                            </div>
                        )}
                        <div className="space-y-2">
                            <h3 className="text-sm font-semibold">Conversación</h3>
                            <div className="space-y-2">
                                {(detailQuery.data?.updates ?? []).map((update) => (
                                    <TicketThreadItem
                                        key={update.id}
                                        update={update}
                                        attachments={attachmentsByUpdate.get(update.id) ?? []}
                                    />
                                ))}
                            </div>
                        </div>
                        <div className="space-y-2 border-t pt-4">
                            <Label htmlFor="ticket-reply">{wasClosed ? 'Este caso está cerrado — responde para reabrirlo' : 'Responder'}</Label>
                            <Textarea id="ticket-reply" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Escribe tu mensaje" />
                            <SupportFilePicker
                                files={replyFiles}
                                onChange={setReplyFiles}
                                onReject={(error) => toast.error(error)}
                                disabled={replyMutation.isPending}
                                label="Adjuntar imagen o PDF"
                            />
                            <div className="flex justify-end">
                                <Button onClick={() => replyMutation.mutate()} disabled={replyMutation.isPending || message.trim().length < 2}>
                                    {replyMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                    {wasClosed ? 'Reabrir y responder' : 'Enviar'}
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};

const MyTicketsPanel = () => {
    const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
    const [page, setPage] = useState(1);
    const ticketsQuery = useQuery({ queryKey: ['my-tickets'], queryFn: () => supportClient.listMyTickets() });
    // Las solicitudes se acumulan para siempre: se paginan como el resto de la app.
    const windowed = buildWindowedListState(ticketsQuery.data ?? [], page);

    return (
        <div className="space-y-3">
            <h3 className="text-lg font-bold text-[#071D4F]">Mis solicitudes</h3>
            {ticketsQuery.isLoading && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
            {ticketsQuery.data && ticketsQuery.data.length === 0 && (
                <p className="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">Todavía no has enviado ninguna solicitud.</p>
            )}
            {ticketsQuery.data && ticketsQuery.data.length > 0 && (
                <div className="divide-y rounded-2xl border border-border bg-white shadow-card">
                    {windowed.visibleItems.map((ticket) => (
                        <button
                            key={ticket.id}
                            type="button"
                            onClick={() => setSelectedTicketId(ticket.id)}
                            className="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-muted/40"
                        >
                            <div className="min-w-0">
                                <p className="flex items-center gap-2 text-sm font-semibold text-[#071D4F]">
                                    <span className="font-mono text-xs text-muted-foreground">{ticket.ticketNumber}</span>
                                    {ticket.title}
                                </p>
                                <p className="mt-0.5 text-xs text-muted-foreground">{ticket.module} · Enviado {formatTicketDate(ticket.createdAt)}</p>
                            </div>
                            <Badge variant={ticketStatusVariant(ticket.status)} className="shrink-0">{MY_TICKET_STATUS_LABELS[ticket.status]}</Badge>
                        </button>
                    ))}
                    <TablePaginationControls pageState={windowed} onPageChange={setPage} />
                </div>
            )}
            {selectedTicketId && <TicketDetailDialog ticketId={selectedTicketId} onClose={() => setSelectedTicketId(null)} />}
        </div>
    );
};

const VideoGuideMockup = () => (
    <div className="space-y-5">
        <Alert className="border-blue-200 bg-blue-50/70">
            <BookOpen className="h-4 w-4 text-[#071D4F]" />
            <AlertTitle>Videos guía</AlertTitle>
            <AlertDescription>Muy pronto encontrarás tutoriales breves para conocer y utilizar cada sección de SimpliaLeads.</AlertDescription>
        </Alert>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {MOCK_VIDEO_GROUPS.map((group) => (
                <div key={group.title} className="rounded-2xl border border-border bg-white shadow-card p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#F1EDFF] text-[#071D4F]">
                            <Video className="h-4 w-4" />
                        </div>
                        <Badge variant="secondary">Próximamente</Badge>
                    </div>
                    <h3 className="mt-4 font-semibold text-[#071D4F]">{group.title}</h3>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">{group.description}</p>
                </div>
            ))}
        </div>
    </div>
);

const FaqMockup = () => (
    <div className="space-y-5">
        <Alert className="border-blue-200 bg-blue-50/70">
            <FileQuestion className="h-4 w-4 text-[#071D4F]" />
            <AlertTitle>Preguntas frecuentes</AlertTitle>
            <AlertDescription>Muy pronto encontrarás respuestas rápidas a las dudas más comunes.</AlertDescription>
        </Alert>
        <Accordion type="single" collapsible className="rounded-2xl border border-border bg-white shadow-card px-4">
            {MOCK_FAQS.map((faq) => (
                <AccordionItem key={faq.id} value={faq.id}>
                    <AccordionTrigger className="text-left">{faq.question}</AccordionTrigger>
                    <AccordionContent className="leading-6 text-muted-foreground">
                        Esta respuesta estará disponible próximamente.
                    </AccordionContent>
                </AccordionItem>
            ))}
        </Accordion>
    </div>
);

const VideoCard = ({ video, onOpen }: { video: HelpVideo; onOpen: (video: HelpVideo) => void }) => (
    <Card className="flex h-full flex-col overflow-hidden rounded-lg">
        <div className="flex aspect-video items-center justify-center bg-[#071D4F] text-white">
            {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" className="h-full w-full object-cover" /> : <Play className="h-9 w-9" />}
        </div>
        <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{HELP_CATEGORY_LABELS[video.category]}</Badge>
                <Badge variant="outline">{priorityLabel[video.priority]}</Badge>
            </div>
            <CardTitle className="text-base leading-6">{video.title}</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 pb-3">
            <p className="text-sm leading-6 text-muted-foreground">{video.description}</p>
        </CardContent>
        <CardFooter className="flex items-center justify-between border-t py-3">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />{formatVideoDuration(video.durationSeconds)}</span>
            <Button size="sm" onClick={() => onOpen(video)} disabled={!video.videoUrl}>
                <Play className="mr-2 h-4 w-4" />Ver tutorial
            </Button>
        </CardFooter>
    </Card>
);

const HelpCenterPage = () => {
    const helpQuery = useQuery({
        queryKey: ['help-center'],
        queryFn: () => supportClient.getHelpCenter(),
        staleTime: 0,
        refetchOnMount: 'always',
    });
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<HelpCategory | 'all'>('all');
    const [selectedVideo, setSelectedVideo] = useState<HelpVideo | null>(null);
    const viewRecorded = useRef(false);

    const someContentEnabled = Boolean(helpQuery.data?.faqsEnabled || helpQuery.data?.videosEnabled);
    useEffect(() => {
        if (someContentEnabled && !viewRecorded.current) {
            viewRecorded.current = true;
            void supportClient.recordHelpEvent('help_center_viewed');
        }
    }, [someContentEnabled]);

    const videos = useMemo(() => filterHelpVideos(helpQuery.data?.videos ?? [], query, category), [category, helpQuery.data?.videos, query]);
    const faqs = useMemo(() => filterHelpFaqs(helpQuery.data?.faqs ?? [], query, category), [category, helpQuery.data?.faqs, query]);
    const startVideos = useMemo(() => (helpQuery.data?.videos ?? []).filter((video) => video.isStartHere), [helpQuery.data?.videos]);
    const faqGroups = useMemo(() => CATEGORY_ORDER.map((item) => ({ category: item, items: faqs.filter((faq) => faq.category === item) })).filter((group) => group.items.length), [faqs]);

    const changeCategory = (next: HelpCategory | 'all') => {
        setCategory(next);
        if (next !== 'all') void supportClient.recordHelpEvent('faq_category_opened', { category: next });
    };

    const openVideo = (video: HelpVideo) => {
        if (!video.videoUrl) return;
        setSelectedVideo(video);
        void supportClient.recordHelpEvent('tutorial_video_clicked', { videoId: video.id, videoSlug: video.slug, category: video.category });
    };

    const openFaq = (value: string) => {
        const faq = faqs.find((item) => item.id === value);
        if (faq) void supportClient.recordHelpEvent('faq_item_opened', { faqId: faq.id, faqSlug: faq.slug, category: faq.category });
    };

    if (helpQuery.isLoading) return <div className="flex min-h-[55vh] items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Cargando ayuda...</div>;
    if (helpQuery.isError) return <Alert variant="destructive"><CircleHelp className="h-4 w-4" /><AlertTitle>No se pudo cargar el Centro de Ayuda</AlertTitle><AlertDescription>{helpQuery.error.message}</AlertDescription></Alert>;

    const data = helpQuery.data;
    if (!data) return null;

    return (
        <div className="mx-auto max-w-6xl space-y-8">
            <PageHeader
                eyebrow="Aprende y resuelve"
                title="Centro de Ayuda"
                description="Videos guía, preguntas frecuentes y soporte para trabajar con SimpliaLeads."
            />

            <Tabs defaultValue="videos" className="space-y-6">
                <TabsList className="grid h-auto w-full max-w-2xl grid-cols-3 border bg-background p-1">
                    <TabsTrigger value="videos" className="min-h-10 gap-2 px-2 text-xs sm:text-sm">
                        <Video className="h-4 w-4" />
                        <span>Videos guía</span>
                    </TabsTrigger>
                    <TabsTrigger value="faqs" className="min-h-10 gap-2 px-2 text-xs sm:text-sm">
                        <FileQuestion className="h-4 w-4" />
                        <span>Preguntas FAQ</span>
                    </TabsTrigger>
                    <TabsTrigger value="support" className="min-h-10 gap-2 px-2 text-xs sm:text-sm">
                        <LifeBuoy className="h-4 w-4" />
                        <span>Contactarnos</span>
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="videos" className="space-y-6">
                    {!data.videosEnabled ? (
                        <VideoGuideMockup />
                    ) : (
                        <>
                            <div className="relative max-w-2xl">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Buscar video o módulo" />
                            </div>
                            {startVideos.length > 0 && (
                                <section className="space-y-4">
                                    <div><h2 className="text-xl font-bold text-[#071D4F]">Empieza aquí</h2><p className="text-sm text-muted-foreground">Ruta recomendada para tu primer recorrido.</p></div>
                                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{startVideos.map((video) => <VideoCard key={video.id} video={video} onOpen={openVideo} />)}</div>
                                </section>
                            )}
                            <section className="space-y-5">
                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant={category === 'all' ? 'default' : 'outline'} onClick={() => changeCategory('all')}>Todo</Button>
                                    {CATEGORY_ORDER.map((item) => <Button key={item} size="sm" variant={category === item ? 'default' : 'outline'} onClick={() => changeCategory(item)}>{HELP_CATEGORY_LABELS[item]}</Button>)}
                                </div>
                                <div><h2 className="text-xl font-bold text-[#071D4F]">Videos guía</h2><p className="text-sm text-muted-foreground">Tutoriales breves organizados por módulo.</p></div>
                                {videos.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{videos.map((video) => <VideoCard key={video.id} video={video} onOpen={openVideo} />)}</div> : <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">No encontramos videos con esos filtros.</div>}
                            </section>
                        </>
                    )}
                </TabsContent>

                <TabsContent value="faqs" className="space-y-6">
                    {!data.faqsEnabled ? (
                        <FaqMockup />
                    ) : (
                        <>
                            <div className="relative max-w-2xl">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Buscar una pregunta o módulo" />
                            </div>
                            <section className="space-y-5">
                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant={category === 'all' ? 'default' : 'outline'} onClick={() => changeCategory('all')}>Todo</Button>
                                    {CATEGORY_ORDER.map((item) => <Button key={item} size="sm" variant={category === item ? 'default' : 'outline'} onClick={() => changeCategory(item)}>{HELP_CATEGORY_LABELS[item]}</Button>)}
                                </div>
                                <div><h2 className="text-xl font-bold text-[#071D4F]">Preguntas frecuentes</h2><p className="text-sm text-muted-foreground">Respuestas directas a dudas comunes.</p></div>
                                {faqGroups.length ? faqGroups.map((group) => (
                                    <div key={group.category} className="space-y-2">
                                        <h3 className="text-sm font-semibold text-foreground">{HELP_CATEGORY_LABELS[group.category]}</h3>
                                        <Accordion type="single" collapsible onValueChange={openFaq} className="rounded-2xl border border-border bg-white shadow-card px-4">
                                            {group.items.map((faq: HelpFaqItem) => <AccordionItem key={faq.id} value={faq.id}><AccordionTrigger className="text-left">{faq.question}</AccordionTrigger><AccordionContent className="leading-6 text-muted-foreground">{faq.answer}</AccordionContent></AccordionItem>)}
                                        </Accordion>
                                    </div>
                                )) : <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">No encontramos preguntas con esos filtros.</div>}
                            </section>
                        </>
                    )}
                </TabsContent>

                <TabsContent value="support">
                    <SupportContact whatsappUrl={data.channel.whatsapp?.destination ?? null} />
                </TabsContent>
            </Tabs>

            <Dialog open={Boolean(selectedVideo)} onOpenChange={(open) => { if (!open) setSelectedVideo(null); }}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle>{selectedVideo?.title}</DialogTitle>
                        <DialogDescription>{selectedVideo?.description}</DialogDescription>
                    </DialogHeader>
                    {selectedVideo?.videoUrl && (
                        <>
                            <div className="aspect-video overflow-hidden rounded-lg border bg-black">
                                {helpVideoPlayerKind(selectedVideo.videoUrl) === 'file' ? (
                                    <video
                                        src={selectedVideo.videoUrl}
                                        title={selectedVideo.title}
                                        className="h-full w-full"
                                        controls
                                        preload="metadata"
                                    />
                                ) : (
                                    <iframe src={toEmbeddableHelpVideoUrl(selectedVideo.videoUrl)} title={selectedVideo.title} className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen />
                                )}
                            </div>
                            {helpVideoPlayerKind(selectedVideo.videoUrl) === 'loom' && (
                                <div className="flex justify-end"><Button variant="outline" size="sm" asChild><a href={selectedVideo.videoUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir en Loom</a></Button></div>
                            )}
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default HelpCenterPage;
