import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BookOpen, CircleHelp, Clock3, ExternalLink, FileQuestion, LifeBuoy, Loader2, Play, Search, Send, Video } from 'lucide-react';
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
import { filterHelpFaqs, filterHelpVideos, formatVideoDuration, HELP_CATEGORY_LABELS } from '@/domain/support/supportRules';
import type { HelpCategory, HelpFaqItem, HelpVideo } from '@/domain/support/types';

const CATEGORY_ORDER: HelpCategory[] = ['start', 'onboarding', 'integrations', 'dashboard', 'billing', 'team', 'settings', 'support'];
const SUPPORT_MODULES = ['Acceso', 'Dashboard', 'Seguimiento', 'Conversaciones', 'Reportes', 'Facturación', 'Equipo', 'Integraciones', 'Otro'];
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

const toLoomEmbedUrl = (url: string) => url.replace('/share/', '/embed/');

const priorityLabel: Record<HelpVideo['priority'], string> = {
    critical: 'Esencial',
    high: 'Alta prioridad',
    medium: 'Recomendado',
    low: 'Complementario',
};

const SupportContact = ({ email }: {
    email: string | null;
}) => {
    const [module, setModule] = useState('Dashboard');
    const [urgency, setUrgency] = useState('Media');
    const [problem, setProblem] = useState('');
    const submitMutation = useMutation({
        mutationFn: () => supportClient.submitSupportRequest({ module, urgency, problem }),
        onSuccess: ({ ticketNumber }) => {
            setProblem('');
            toast.success(`Tu solicitud fue enviada. Código de seguimiento: ${ticketNumber}.`);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : 'No se pudo enviar la solicitud.'),
    });

    const contact = () => {
        if (problem.trim().length < 8) {
            toast.error('Describe el problema con un poco más de detalle.');
            return;
        }
        submitMutation.mutate();
    };

    return (
        <section id="soporte">
            <div className="grid gap-7 lg:grid-cols-[0.8fr_1.2fr]">
                <div>
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#152252] text-white">
                        <LifeBuoy className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#152252]">¿Cómo podemos ayudarte?</h2>
                    <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                        Selecciona el tema relacionado y cuéntanos qué ocurrió para que nuestro equipo pueda ayudarte.
                    </p>
                </div>
                <div className="rounded-lg border bg-background p-5 shadow-sm">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2">
                            <Label>Módulo</Label>
                            <Select value={module} onValueChange={setModule}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>{SUPPORT_MODULES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-2">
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
                    </div>
                    <div className="mt-4 flex justify-end">
                        <Button onClick={contact} disabled={!email || submitMutation.isPending}>
                            {submitMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                            {submitMutation.isPending ? 'Enviando...' : 'Enviar solicitud'}
                        </Button>
                    </div>
                    {!email && <p className="mt-3 text-right text-xs text-muted-foreground">El servicio de soporte no está disponible en este momento.</p>}
                </div>
            </div>
        </section>
    );
};

const VideoGuideMockup = () => (
    <div className="space-y-5">
        <Alert className="border-blue-200 bg-blue-50/70">
            <BookOpen className="h-4 w-4 text-[#152252]" />
            <AlertTitle>Videos guía</AlertTitle>
            <AlertDescription>Muy pronto encontrarás tutoriales breves para conocer y utilizar cada sección de SimpliaLeads.</AlertDescription>
        </Alert>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {MOCK_VIDEO_GROUPS.map((group) => (
                <div key={group.title} className="rounded-lg border bg-background p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[#eef2ff] text-[#203885]">
                            <Video className="h-4 w-4" />
                        </div>
                        <Badge variant="secondary">Próximamente</Badge>
                    </div>
                    <h3 className="mt-4 font-semibold text-[#152252]">{group.title}</h3>
                    <p className="mt-1 text-sm leading-5 text-muted-foreground">{group.description}</p>
                </div>
            ))}
        </div>
    </div>
);

const FaqMockup = () => (
    <div className="space-y-5">
        <Alert className="border-blue-200 bg-blue-50/70">
            <FileQuestion className="h-4 w-4 text-[#152252]" />
            <AlertTitle>Preguntas frecuentes</AlertTitle>
            <AlertDescription>Muy pronto encontrarás respuestas rápidas a las dudas más comunes.</AlertDescription>
        </Alert>
        <Accordion type="single" collapsible className="rounded-lg border bg-background px-4">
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
        <div className="flex aspect-video items-center justify-center bg-[#152252] text-white">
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
    const helpQuery = useQuery({ queryKey: ['help-center'], queryFn: () => supportClient.getHelpCenter() });
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<HelpCategory | 'all'>('all');
    const [selectedVideo, setSelectedVideo] = useState<HelpVideo | null>(null);
    const viewRecorded = useRef(false);

    useEffect(() => {
        if (helpQuery.data?.enabled && !viewRecorded.current) {
            viewRecorded.current = true;
            void supportClient.recordHelpEvent('help_center_viewed');
        }
    }, [helpQuery.data?.enabled]);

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
            <header>
                <div>
                    <h2 className="font-display text-2xl font-bold text-[#152252]">Centro de Ayuda</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Videos guía, preguntas frecuentes y soporte para trabajar con SimpliaLeads.</p>
                </div>
            </header>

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
                        <span>Soporte</span>
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="videos" className="space-y-6">
                    {!data.enabled ? (
                        <VideoGuideMockup />
                    ) : (
                        <>
                            <div className="relative max-w-2xl">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Buscar video o módulo" />
                            </div>
                            {startVideos.length > 0 && (
                                <section className="space-y-4">
                                    <div><h2 className="text-xl font-bold text-[#152252]">Empieza aquí</h2><p className="text-sm text-muted-foreground">Ruta recomendada para tu primer recorrido.</p></div>
                                    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{startVideos.map((video) => <VideoCard key={video.id} video={video} onOpen={openVideo} />)}</div>
                                </section>
                            )}
                            <section className="space-y-5">
                                <div className="flex flex-wrap gap-2">
                                    <Button size="sm" variant={category === 'all' ? 'default' : 'outline'} onClick={() => changeCategory('all')}>Todo</Button>
                                    {CATEGORY_ORDER.map((item) => <Button key={item} size="sm" variant={category === item ? 'default' : 'outline'} onClick={() => changeCategory(item)}>{HELP_CATEGORY_LABELS[item]}</Button>)}
                                </div>
                                <div><h2 className="text-xl font-bold text-[#152252]">Videos guía</h2><p className="text-sm text-muted-foreground">Tutoriales breves organizados por módulo.</p></div>
                                {videos.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{videos.map((video) => <VideoCard key={video.id} video={video} onOpen={openVideo} />)}</div> : <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">No encontramos videos con esos filtros.</div>}
                            </section>
                        </>
                    )}
                </TabsContent>

                <TabsContent value="faqs" className="space-y-6">
                    {!data.enabled ? (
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
                                <div><h2 className="text-xl font-bold text-[#152252]">Preguntas frecuentes</h2><p className="text-sm text-muted-foreground">Respuestas directas a dudas comunes.</p></div>
                                {faqGroups.length ? faqGroups.map((group) => (
                                    <div key={group.category} className="space-y-2">
                                        <h3 className="text-sm font-semibold text-slate-700">{HELP_CATEGORY_LABELS[group.category]}</h3>
                                        <Accordion type="single" collapsible onValueChange={openFaq} className="rounded-lg border bg-background px-4">
                                            {group.items.map((faq: HelpFaqItem) => <AccordionItem key={faq.id} value={faq.id}><AccordionTrigger className="text-left">{faq.question}</AccordionTrigger><AccordionContent className="leading-6 text-muted-foreground">{faq.answer}</AccordionContent></AccordionItem>)}
                                        </Accordion>
                                    </div>
                                )) : <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">No encontramos preguntas con esos filtros.</div>}
                            </section>
                        </>
                    )}
                </TabsContent>

                <TabsContent value="support">
                    <SupportContact email={data.channel.email?.destination ?? null} />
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
                                <iframe src={toLoomEmbedUrl(selectedVideo.videoUrl)} title={selectedVideo.title} className="h-full w-full" allow="fullscreen; picture-in-picture" allowFullScreen />
                            </div>
                            <div className="flex justify-end"><Button variant="outline" size="sm" asChild><a href={selectedVideo.videoUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir en Loom</a></Button></div>
                        </>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default HelpCenterPage;
