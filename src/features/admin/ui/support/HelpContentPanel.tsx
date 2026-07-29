import { useEffect, useState } from 'react';
import { ExternalLink, Eye, Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { HELP_CATEGORY_LABELS, HELP_FAQ_MINIMUM_CATEGORIES, HELP_FAQ_MINIMUM_PER_CATEGORY } from '@/domain/support/supportRules';
import type { HelpCenterSettings, HelpFaqItem, HelpVideo } from '@/domain/support/types';
import type { UserRole } from '@/context/authContextValue';
import { supportClient } from '@/infrastructure/supabase/SupportClient';

const ALL_ROLES: UserRole[] = ['company_owner', 'company_admin', 'project_admin', 'marketing', 'operator', 'viewer'];
const CATEGORY_VALUES = Object.keys(HELP_CATEGORY_LABELS) as HelpVideo['category'][];

const slugify = (value: string) => value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const emptyVideo = (order: number): Partial<HelpVideo> => ({
    slug: '', title: '', description: '', category: 'dashboard', priority: 'medium',
    durationSeconds: 240, videoUrl: '', thumbnailUrl: '', transcript: '',
    audienceRoles: ALL_ROLES, displayOrder: order, isStartHere: false,
    status: 'draft', contentVersion: 1,
});

const emptyFaq = (order: number): Partial<HelpFaqItem> => ({
    slug: '', question: '', answer: '', category: 'dashboard', relatedVideoId: null,
    audienceRoles: ALL_ROLES, displayOrder: order, status: 'draft', contentVersion: 1,
});

const StatusBadge = ({ status }: { status: string }) => <Badge variant={status === 'published' ? 'default' : status === 'draft' ? 'secondary' : 'outline'}>{status}</Badge>;

export const HelpContentPanel = ({ settings, videos, faqs, onSaved }: {
    settings: HelpCenterSettings;
    videos: HelpVideo[];
    faqs: HelpFaqItem[];
    onSaved: () => Promise<void>;
}) => {
    const [localSettings, setLocalSettings] = useState(settings);
    const [videoEditor, setVideoEditor] = useState<Partial<HelpVideo> | null>(null);
    const [faqEditor, setFaqEditor] = useState<Partial<HelpFaqItem> | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => setLocalSettings(settings), [settings]);

    const publishedCount = videos.filter((video) => video.status === 'published').length;
    const publishedFaqCategoryCounts = faqs
        .filter((faq) => faq.status === 'published')
        .reduce<Record<string, number>>((acc, faq) => {
            acc[faq.category] = (acc[faq.category] ?? 0) + 1;
            return acc;
        }, {});
    const missingFaqCategories = HELP_FAQ_MINIMUM_CATEGORIES
        .filter((category) => (publishedFaqCategoryCounts[category] ?? 0) < HELP_FAQ_MINIMUM_PER_CATEGORY);

    const saveSettings = async () => {
        setSaving(true);
        try {
            await supportClient.updateSettings(localSettings);
            await onSaved();
            toast.success('Configuración de Ayuda actualizada.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la configuración.');
        } finally {
            setSaving(false);
        }
    };

    const saveVideo = async () => {
        if (!videoEditor?.title?.trim() || !videoEditor.category || !videoEditor.status) return toast.error('Completa título, categoría y estado.');
        setSaving(true);
        try {
            const slug = videoEditor.slug?.trim() || slugify(videoEditor.title);
            await supportClient.saveVideo({
                ...videoEditor,
                slug,
                title: videoEditor.title,
                category: videoEditor.category,
                status: videoEditor.status,
            });
            await onSaved();
            setVideoEditor(null);
            toast.success('Video guardado.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo guardar el video.');
        } finally {
            setSaving(false);
        }
    };

    const saveFaq = async () => {
        if (!faqEditor?.question?.trim() || !faqEditor.answer?.trim() || !faqEditor.category || !faqEditor.status) return toast.error('Completa pregunta, respuesta, categoría y estado.');
        setSaving(true);
        try {
            const slug = faqEditor.slug?.trim() || slugify(faqEditor.question);
            await supportClient.saveFaq({
                ...faqEditor,
                slug,
                question: faqEditor.question,
                answer: faqEditor.answer,
                category: faqEditor.category,
                status: faqEditor.status,
            });
            await onSaved();
            setFaqEditor(null);
            toast.success('FAQ guardada.');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo guardar la FAQ.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="rounded-lg border bg-card p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="space-y-3">
                        <div className="flex items-center gap-3"><Switch checked={localSettings.faqsEnabled} onCheckedChange={(value) => setLocalSettings({ ...localSettings, faqsEnabled: value })} /><div><p className="font-medium">Preguntas frecuentes públicas</p><p className="text-xs text-muted-foreground">Independiente de Videos guía — solo exige cobertura mínima de FAQs.</p></div></div>
                        <div className="flex items-center gap-3"><Switch checked={localSettings.videosEnabled} onCheckedChange={(value) => setLocalSettings({ ...localSettings, videosEnabled: value })} /><div><p className="font-medium">Videos guía públicos</p><p className="text-xs text-muted-foreground">Exige el mínimo de videos con URL de Loom.</p></div></div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1"><Label>Mínimo de videos</Label><Input type="number" min={12} value={localSettings.minimumPublishedVideos} onChange={(event) => setLocalSettings({ ...localSettings, minimumPublishedVideos: Math.max(12, Number(event.target.value) || 12) })} /></div>
                            <div className="space-y-1"><Label>Correo fallback</Label><Input type="email" value={localSettings.supportEmail ?? ''} onChange={(event) => setLocalSettings({ ...localSettings, supportEmail: event.target.value || null })} /></div>
                        </div>
                    </div>
                    <Button onClick={() => void saveSettings()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar configuración</Button>
                </div>
                {localSettings.videosEnabled && publishedCount < localSettings.minimumPublishedVideos && <Alert variant="destructive" className="mt-4"><AlertTitle>Publicación de videos incompleta</AlertTitle><AlertDescription>Hay {publishedCount} de {localSettings.minimumPublishedVideos} videos mínimos publicados. La API impedirá activar Videos guía.</AlertDescription></Alert>}
                {localSettings.faqsEnabled && missingFaqCategories.length > 0 && <Alert variant="destructive" className="mt-4"><AlertTitle>Cobertura de FAQs incompleta</AlertTitle><AlertDescription>Faltan al menos {HELP_FAQ_MINIMUM_PER_CATEGORY} preguntas publicadas en: {missingFaqCategories.map((category) => HELP_CATEGORY_LABELS[category]).join(', ')}. La API impedirá activar FAQs.</AlertDescription></Alert>}
            </div>

            <Tabs defaultValue="videos">
                <div className="flex flex-wrap items-center justify-between gap-3"><TabsList><TabsTrigger value="videos">Videos ({videos.length})</TabsTrigger><TabsTrigger value="faqs">FAQs ({faqs.length})</TabsTrigger></TabsList><Button variant="outline" onClick={() => setPreviewOpen(true)}><Eye className="mr-2 h-4 w-4" />Previsualizar borradores</Button></div>
                <TabsContent value="videos" className="space-y-4 pt-4">
                    <div className="flex justify-end"><Button onClick={() => setVideoEditor(emptyVideo(videos.length + 1))}><Plus className="mr-2 h-4 w-4" />Nuevo video</Button></div>
                    <div className="overflow-hidden rounded-lg border"><Table><TableHeader><TableRow><TableHead>Orden</TableHead><TableHead>Título</TableHead><TableHead>Categoría</TableHead><TableHead>Duración</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Acciones</TableHead></TableRow></TableHeader><TableBody>{videos.map((video) => <TableRow key={video.id}><TableCell>{video.displayOrder}</TableCell><TableCell className="font-medium">{video.title}</TableCell><TableCell>{HELP_CATEGORY_LABELS[video.category]}</TableCell><TableCell>{video.durationSeconds ? `${Math.ceil(video.durationSeconds / 60)} min` : '-'}</TableCell><TableCell><StatusBadge status={video.status} /></TableCell><TableCell className="text-right"><div className="inline-flex gap-1">{video.videoUrl && <Button variant="ghost" size="icon" title="Abrir video" asChild><a href={video.videoUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button>}<Button variant="ghost" size="icon" title="Editar video" onClick={() => setVideoEditor(video)}><Pencil className="h-4 w-4" /></Button></div></TableCell></TableRow>)}</TableBody></Table></div>
                </TabsContent>
                <TabsContent value="faqs" className="space-y-4 pt-4">
                    <div className="flex justify-end"><Button onClick={() => setFaqEditor(emptyFaq(faqs.length + 1))}><Plus className="mr-2 h-4 w-4" />Nueva FAQ</Button></div>
                    <div className="overflow-hidden rounded-lg border"><Table><TableHeader><TableRow><TableHead>Orden</TableHead><TableHead>Pregunta</TableHead><TableHead>Categoría</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Acción</TableHead></TableRow></TableHeader><TableBody>{faqs.map((faq) => <TableRow key={faq.id}><TableCell>{faq.displayOrder}</TableCell><TableCell className="font-medium">{faq.question}</TableCell><TableCell>{HELP_CATEGORY_LABELS[faq.category]}</TableCell><TableCell><StatusBadge status={faq.status} /></TableCell><TableCell className="text-right"><Button variant="ghost" size="icon" title="Editar FAQ" onClick={() => setFaqEditor(faq)}><Pencil className="h-4 w-4" /></Button></TableCell></TableRow>)}</TableBody></Table></div>
                </TabsContent>
            </Tabs>

            <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
                    <DialogHeader><DialogTitle>Previsualización interna del Centro de Ayuda</DialogTitle></DialogHeader>
                    <Alert><AlertTitle>Vista interna</AlertTitle><AlertDescription>Incluye borradores y contenido futuro. Esta vista no cambia lo que reciben los clientes.</AlertDescription></Alert>
                    <div className="grid gap-4 md:grid-cols-2">
                        {videos.map((video) => <div key={video.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{HELP_CATEGORY_LABELS[video.category]}</Badge><StatusBadge status={video.status} /></div><h3 className="mt-3 font-semibold">{video.title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{video.description}</p>{video.videoUrl && <Button variant="link" className="mt-2 h-auto p-0" asChild><a href={video.videoUrl} target="_blank" rel="noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir Loom</a></Button>}</div>)}
                    </div>
                    <div className="space-y-3 border-t pt-5"><h3 className="font-semibold">Preguntas frecuentes</h3>{faqs.map((faq) => <div key={faq.id} className="rounded-lg border p-4"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{HELP_CATEGORY_LABELS[faq.category]}</Badge><StatusBadge status={faq.status} /></div><p className="mt-3 font-medium">{faq.question}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{faq.answer}</p></div>)}</div>
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(videoEditor)} onOpenChange={(open) => { if (!open) setVideoEditor(null); }}>
                <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>{videoEditor?.id ? 'Editar video' : 'Nuevo video'}</DialogTitle></DialogHeader>{videoEditor && <div className="grid gap-4 py-2 sm:grid-cols-2">
                    <div className="space-y-1 sm:col-span-2"><Label>Título</Label><Input value={videoEditor.title ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, title: event.target.value })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>Slug</Label><Input value={videoEditor.slug ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, slug: event.target.value })} placeholder="Se genera desde el título si queda vacío" /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>Descripción</Label><Textarea value={videoEditor.description ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, description: event.target.value })} /></div>
                    <div className="space-y-1"><Label>Categoría</Label><Select value={videoEditor.category} onValueChange={(value) => setVideoEditor({ ...videoEditor, category: value as HelpVideo['category'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORY_VALUES.map((value) => <SelectItem key={value} value={value}>{HELP_CATEGORY_LABELS[value]}</SelectItem>)}</SelectContent></Select></div>
                    <div className="space-y-1"><Label>Prioridad</Label><Select value={videoEditor.priority} onValueChange={(value) => setVideoEditor({ ...videoEditor, priority: value as HelpVideo['priority'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="critical">Crítica</SelectItem><SelectItem value="high">Alta</SelectItem><SelectItem value="medium">Media</SelectItem><SelectItem value="low">Baja</SelectItem></SelectContent></Select></div>
                    <div className="space-y-1"><Label>Duración en segundos</Label><Input type="number" min={1} max={300} value={videoEditor.durationSeconds ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, durationSeconds: event.target.value ? Number(event.target.value) : null })} /></div>
                    <div className="space-y-1"><Label>Orden</Label><Input type="number" value={videoEditor.displayOrder ?? 0} onChange={(event) => setVideoEditor({ ...videoEditor, displayOrder: Number(event.target.value) })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>URL de Loom</Label><Input value={videoEditor.videoUrl ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, videoUrl: event.target.value })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>Miniatura</Label><Input value={videoEditor.thumbnailUrl ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, thumbnailUrl: event.target.value })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>Transcripción</Label><Textarea rows={5} value={videoEditor.transcript ?? ''} onChange={(event) => setVideoEditor({ ...videoEditor, transcript: event.target.value })} /></div>
                    <div className="space-y-1 sm:col-span-2"><Label>Roles, separados por coma</Label><Input value={(videoEditor.audienceRoles ?? []).join(', ')} onChange={(event) => setVideoEditor({ ...videoEditor, audienceRoles: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) as UserRole[] })} /></div>
                    <div className="space-y-1"><Label>Estado</Label><Select value={videoEditor.status} onValueChange={(value) => setVideoEditor({ ...videoEditor, status: value as HelpVideo['status'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="draft">Borrador</SelectItem><SelectItem value="published">Publicado</SelectItem><SelectItem value="future">Futuro</SelectItem><SelectItem value="archived">Archivado</SelectItem></SelectContent></Select></div>
                    <label className="flex items-center gap-2 self-end pb-2 text-sm"><Checkbox checked={videoEditor.isStartHere} onCheckedChange={(value) => setVideoEditor({ ...videoEditor, isStartHere: value === true })} />Mostrar en Empieza aquí</label>
                </div>}<DialogFooter><Button variant="outline" onClick={() => setVideoEditor(null)}>Cancelar</Button><Button onClick={() => void saveVideo()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar</Button></DialogFooter></DialogContent>
            </Dialog>

            <Dialog open={Boolean(faqEditor)} onOpenChange={(open) => { if (!open) setFaqEditor(null); }}>
                <DialogContent className="max-w-2xl"><DialogHeader><DialogTitle>{faqEditor?.id ? 'Editar FAQ' : 'Nueva FAQ'}</DialogTitle></DialogHeader>{faqEditor && <div className="grid gap-4 py-2">
                    <div className="space-y-1"><Label>Pregunta</Label><Input value={faqEditor.question ?? ''} onChange={(event) => setFaqEditor({ ...faqEditor, question: event.target.value })} /></div>
                    <div className="space-y-1"><Label>Slug</Label><Input value={faqEditor.slug ?? ''} onChange={(event) => setFaqEditor({ ...faqEditor, slug: event.target.value })} /></div>
                    <div className="space-y-1"><Label>Respuesta</Label><Textarea rows={6} value={faqEditor.answer ?? ''} onChange={(event) => setFaqEditor({ ...faqEditor, answer: event.target.value })} /></div>
                    <div className="grid gap-4 sm:grid-cols-3"><div className="space-y-1"><Label>Categoría</Label><Select value={faqEditor.category} onValueChange={(value) => setFaqEditor({ ...faqEditor, category: value as HelpFaqItem['category'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORY_VALUES.map((value) => <SelectItem key={value} value={value}>{HELP_CATEGORY_LABELS[value]}</SelectItem>)}</SelectContent></Select></div><div className="space-y-1"><Label>Estado</Label><Select value={faqEditor.status} onValueChange={(value) => setFaqEditor({ ...faqEditor, status: value as HelpFaqItem['status'] })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="draft">Borrador</SelectItem><SelectItem value="published">Publicado</SelectItem><SelectItem value="future">Futuro</SelectItem><SelectItem value="archived">Archivado</SelectItem></SelectContent></Select></div><div className="space-y-1"><Label>Orden</Label><Input type="number" value={faqEditor.displayOrder ?? 0} onChange={(event) => setFaqEditor({ ...faqEditor, displayOrder: Number(event.target.value) })} /></div></div>
                    <div className="space-y-1"><Label>Video relacionado</Label><Select value={faqEditor.relatedVideoId ?? 'none'} onValueChange={(value) => setFaqEditor({ ...faqEditor, relatedVideoId: value === 'none' ? null : value })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Sin video</SelectItem>{videos.map((video) => <SelectItem key={video.id} value={video.id}>{video.title}</SelectItem>)}</SelectContent></Select></div>
                    <div className="space-y-1"><Label>Roles, separados por coma</Label><Input value={(faqEditor.audienceRoles ?? []).join(', ')} onChange={(event) => setFaqEditor({ ...faqEditor, audienceRoles: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) as UserRole[] })} /></div>
                </div>}<DialogFooter><Button variant="outline" onClick={() => setFaqEditor(null)}>Cancelar</Button><Button onClick={() => void saveFaq()} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Guardar</Button></DialogFooter></DialogContent>
            </Dialog>
        </div>
    );
};
