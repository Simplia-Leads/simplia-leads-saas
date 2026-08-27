import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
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
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
    createTemplate,
    deleteTemplate,
    listTemplates,
    updateTemplate,
    type TemplateRow,
} from "@/infrastructure/supabase/MarketingClient";

interface TemplateDialogProps {
    template: TemplateRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

const TemplateDialog = ({ template, open, onOpenChange, onSaved }: TemplateDialogProps) => {
    const isEdit = template !== null;
    const [name, setName] = useState(template?.name ?? "");
    const [subject, setSubject] = useState(template?.subject ?? "");
    const [htmlBody, setHtmlBody] = useState(template?.html_body ?? "");
    const [variablesInput, setVariablesInput] = useState((template?.variables ?? ["firstName", "lastName", "companyName", "email"]).join(", "));
    const [isActive, setIsActive] = useState(template?.is_active ?? true);

    const mutation = useMutation({
        mutationFn: (): Promise<unknown> => {
            const variables = variablesInput.split(",").map((v) => v.trim()).filter(Boolean);
            return isEdit
                ? updateTemplate(template.id, { name, subject, htmlBody, variables, isActive })
                : createTemplate({ name, subject, htmlBody, variables });
        },
        onSuccess: () => {
            toast.success(isEdit ? "Plantilla actualizada" : "Plantilla creada");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo guardar la plantilla."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{isEdit ? "Editar plantilla" : "Nueva plantilla"}</DialogTitle>
                    <DialogDescription>Usa {"{{firstName}}"}, {"{{lastName}}"}, {"{{companyName}}"} o {"{{email}}"} en el asunto o el cuerpo para personalizar.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label htmlFor="template-name">Nombre interno</Label>
                        <Input id="template-name" value={name} onChange={(e) => setName(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="template-subject">Asunto</Label>
                        <Input id="template-subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="template-html">Cuerpo (HTML)</Label>
                        <Textarea id="template-html" rows={12} className="font-mono text-xs" value={htmlBody} onChange={(e) => setHtmlBody(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="template-vars">Variables disponibles</Label>
                        <Input id="template-vars" value={variablesInput} onChange={(e) => setVariablesInput(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    {isEdit && (
                        <div className="flex items-center justify-between">
                            <Label htmlFor="template-active">Activa</Label>
                            <Switch id="template-active" checked={isActive} onCheckedChange={setIsActive} disabled={mutation.isPending} />
                        </div>
                    )}
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!name.trim() || !subject.trim() || !htmlBody.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const TemplatesPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "templates"];
    const query = useQuery({ queryKey, queryFn: listTemplates });
    const [dialogState, setDialogState] = useState<{ open: boolean; template: TemplateRow | null }>({ open: false, template: null });
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const deleteMutation = useMutation({
        mutationFn: (templateId: string) => deleteTemplate(templateId),
        onSuccess: () => { toast.success("Plantilla borrada"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo borrar — si hay campañas usándola, desactívala en su lugar."),
    });

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button size="sm" onClick={() => setDialogState({ open: true, template: null })}><Plus className="mr-2 h-4 w-4" />Nueva plantilla</Button>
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
                                    <TableHead>Asunto</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(query.data?.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">No hay plantillas.</TableCell></TableRow>
                                )}
                                {query.data?.map((template) => (
                                    <TableRow key={template.id}>
                                        <TableCell className="font-medium">{template.name}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{template.subject}</TableCell>
                                        <TableCell><Badge variant={template.is_active ? "default" : "outline"} className="text-[10px]">{template.is_active ? "Activa" : "Inactiva"}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-1">
                                                <Button size="sm" variant="outline" onClick={() => setDialogState({ open: true, template })}>Editar</Button>
                                                <Button size="sm" variant="ghost" className="text-destructive" disabled={deleteMutation.isPending} onClick={() => deleteMutation.mutate(template.id)}><Trash2 className="h-4 w-4" /></Button>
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
                <TemplateDialog template={dialogState.template} open={dialogState.open} onOpenChange={(open) => setDialogState((prev) => ({ ...prev, open }))} onSaved={refresh} />
            )}
        </div>
    );
};

export default TemplatesPanel;
