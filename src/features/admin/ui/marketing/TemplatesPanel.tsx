import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { variableToken } from "@/domain/marketing/templateVariables";
import {
    deleteTemplate,
    listTemplates,
    type TemplateRow,
} from "@/infrastructure/supabase/MarketingClient";
import { TemplateEditorDialog } from "./TemplateEditorDialog";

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
                                    <TableHead>Personalización</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Acciones</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(query.data?.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground">No hay plantillas.</TableCell></TableRow>
                                )}
                                {query.data?.map((template) => (
                                    <TableRow key={template.id}>
                                        <TableCell className="font-medium">{template.name}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{template.subject}</TableCell>
                                        <TableCell>
                                            {(template.variables?.length ?? 0) === 0
                                                ? <span className="text-xs text-muted-foreground">Sin variables</span>
                                                : (
                                                    <div className="flex flex-wrap gap-1">
                                                        {template.variables.map((variable) => (
                                                            <Badge key={variable} variant="secondary" className="font-mono text-[10px]">{variableToken(variable)}</Badge>
                                                        ))}
                                                    </div>
                                                )}
                                        </TableCell>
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
                <TemplateEditorDialog template={dialogState.template} open={dialogState.open} onOpenChange={(open) => setDialogState((prev) => ({ ...prev, open }))} onSaved={refresh} />
            )}
        </div>
    );
};

export default TemplatesPanel;
