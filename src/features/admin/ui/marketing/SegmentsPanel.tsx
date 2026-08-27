import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
    createSegment,
    deleteSegment,
    listContactSources,
    listSegments,
    previewSegment,
    updateSegment,
    type SegmentRow,
    type SegmentRules,
} from "@/infrastructure/supabase/MarketingClient";

const STATUS_OPTIONS = ["active", "unsubscribed", "bounced", "complained"];
const STATUS_LABELS: Record<string, string> = { active: "Activo", unsubscribed: "Dado de baja", bounced: "Rebotado", complained: "Marcó como spam" };

interface SegmentDialogProps {
    segment: SegmentRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

const SegmentDialog = ({ segment, open, onOpenChange, onSaved }: SegmentDialogProps) => {
    const isEdit = segment !== null;
    const { data: sources } = useQuery({ queryKey: ["marketing", "sources"], queryFn: listContactSources });
    const [name, setName] = useState(segment?.name ?? "");
    const [description, setDescription] = useState(segment?.description ?? "");
    const [sourceIds, setSourceIds] = useState<string[]>(segment?.rules.sourceIds ?? []);
    const [statuses, setStatuses] = useState<string[]>(segment?.rules.statuses ?? []);
    const [tagsInput, setTagsInput] = useState((segment?.rules.tags ?? []).join(", "));
    const [search, setSearch] = useState(segment?.rules.search ?? "");
    const [preview, setPreview] = useState<{ count: number; isMass: boolean } | null>(null);

    const buildRules = (): SegmentRules => ({
        sourceIds: sourceIds.length ? sourceIds : undefined,
        statuses: statuses.length ? statuses : undefined,
        tags: tagsInput.trim() ? tagsInput.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
        search: search.trim() || undefined,
    });

    const previewMutation = useMutation({
        mutationFn: () => previewSegment(buildRules(), segment?.id),
        onSuccess: setPreview,
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo calcular la audiencia."),
    });

    const saveMutation = useMutation({
        mutationFn: (): Promise<unknown> => isEdit ? updateSegment(segment.id, { name, description, rules: buildRules() }) : createSegment(name, description || undefined, buildRules()),
        onSuccess: () => {
            toast.success(isEdit ? "Segmento actualizado" : "Segmento creado");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo guardar el segmento."),
    });

    const toggleSource = (id: string) => setSourceIds((prev) => prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]);
    const toggleStatus = (status: string) => setStatuses((prev) => prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!saveMutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{isEdit ? "Editar segmento" : "Nuevo segmento"}</DialogTitle>
                    <DialogDescription>Todas las reglas que actives se combinan con Y. Los contactos suprimidos o inactivos NUNCA aparecen, sin importar las reglas.</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="segment-name">Nombre</Label>
                        <Input id="segment-name" value={name} onChange={(e) => setName(e.target.value)} disabled={saveMutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="segment-description">Descripción</Label>
                        <Textarea id="segment-description" value={description} onChange={(e) => setDescription(e.target.value)} disabled={saveMutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label>Fuentes</Label>
                        <div className="flex flex-wrap gap-2">
                            {sources?.map((s) => (
                                <Badge key={s.id} variant={sourceIds.includes(s.id) ? "default" : "outline"} className="cursor-pointer" onClick={() => toggleSource(s.id)}>{s.label}</Badge>
                            ))}
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label>Estados</Label>
                        <div className="flex flex-wrap gap-2">
                            {STATUS_OPTIONS.map((status) => (
                                <Badge key={status} variant={statuses.includes(status) ? "default" : "outline"} className="cursor-pointer" onClick={() => toggleStatus(status)}>{STATUS_LABELS[status]}</Badge>
                            ))}
                        </div>
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="segment-tags">Etiquetas (coma-separadas)</Label>
                        <Input id="segment-tags" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} disabled={saveMutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="segment-search">Buscar texto (correo/nombre/empresa)</Label>
                        <Input id="segment-search" value={search} onChange={(e) => setSearch(e.target.value)} disabled={saveMutation.isPending} />
                    </div>
                    <Button type="button" variant="outline" size="sm" disabled={previewMutation.isPending} onClick={() => previewMutation.mutate()}>
                        {previewMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                        Previsualizar audiencia
                    </Button>
                    {preview && (
                        <p className="text-sm text-muted-foreground">
                            {preview.count} destinatario(s) activo(s), sin suprimidos. {preview.isMass && <span className="font-medium text-amber-600">Esto se consideraría una campaña MASIVA — requeriría aprobación de otra persona.</span>}
                        </p>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={saveMutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!name.trim() || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                        {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const SegmentsPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "segments"];
    const query = useQuery({ queryKey, queryFn: listSegments });
    const [dialogState, setDialogState] = useState<{ open: boolean; segment: SegmentRow | null }>({ open: false, segment: null });
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const deleteMutation = useMutation({
        mutationFn: (segmentId: string) => deleteSegment(segmentId),
        onSuccess: () => { toast.success("Segmento borrado"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo borrar."),
    });

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button size="sm" onClick={() => setDialogState({ open: true, segment: null })}><Plus className="mr-2 h-4 w-4" />Nuevo segmento</Button>
            </div>
            <Card>
                <CardContent className="overflow-x-auto pt-6">
                    {query.isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando...</div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Nombre</TableHead>
                                    <TableHead>Descripción</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(query.data?.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={3} className="text-center text-sm text-muted-foreground">No hay segmentos.</TableCell></TableRow>
                                )}
                                {query.data?.map((segment) => (
                                    <TableRow key={segment.id}>
                                        <TableCell className="font-medium">{segment.name}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{segment.description || "—"}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-1">
                                                <Button size="sm" variant="outline" onClick={() => setDialogState({ open: true, segment })}>Editar</Button>
                                                <Button size="sm" variant="ghost" className="text-destructive" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(segment.id)}><Trash2 className="h-4 w-4" /></Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
            {dialogState.open && (
                <SegmentDialog segment={dialogState.segment} open={dialogState.open} onOpenChange={(open) => setDialogState((prev) => ({ ...prev, open }))} onSaved={refresh} />
            )}
        </div>
    );
};

export default SegmentsPanel;
