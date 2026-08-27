import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
    createSenderDomain,
    listSenderDomains,
    updateSenderDomain,
} from "@/infrastructure/supabase/MarketingClient";

const CreateSenderDialog = ({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) => {
    const [fromAddress, setFromAddress] = useState("");
    const [displayName, setDisplayName] = useState("");
    const mutation = useMutation({
        mutationFn: () => createSenderDomain(fromAddress.trim().toLowerCase(), displayName.trim()),
        onSuccess: () => { toast.success("Remitente creado"); setFromAddress(""); setDisplayName(""); onOpenChange(false); onSaved(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear el remitente."),
    });
    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Nuevo remitente</DialogTitle>
                    <DialogDescription>El dominio debe estar verificado en la cuenta de Resend de Simplia antes de marcarlo como verificado aquí — de lo contrario, los envíos fallarán.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label htmlFor="sender-address">Correo remitente</Label>
                        <Input id="sender-address" type="email" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} placeholder="marketing@simpliaconsulting.com" disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="sender-display">Nombre visible</Label>
                        <Input id="sender-display" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="SimpliaLeads" disabled={mutation.isPending} />
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!fromAddress.trim() || !displayName.trim() || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Crear
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

/** Solo manage_marketing llega aquí (MarketingTab la oculta a operate_marketing puro). */
export const SenderDomainsPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "senders"];
    const query = useQuery({ queryKey, queryFn: listSenderDomains });
    const [createOpen, setCreateOpen] = useState(false);
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    const verifyMutation = useMutation({
        mutationFn: ({ id, isVerified }: { id: string; isVerified: boolean }) => updateSenderDomain(id, isVerified),
        onSuccess: () => { toast.success("Remitente actualizado"); refresh(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo actualizar."),
    });

    return (
        <div className="space-y-4">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                    <div>
                        <CardTitle className="text-lg">Remitentes verificados</CardTitle>
                        <CardDescription>Marca "Verificado" solo después de confirmar el dominio en el dashboard de Resend — un envío con remitente sin verificar se rechaza antes de intentarlo.</CardDescription>
                    </div>
                    <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Nuevo remitente</Button>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                    {query.isLoading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando...</div>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Correo</TableHead>
                                    <TableHead>Nombre visible</TableHead>
                                    <TableHead>Estado</TableHead>
                                    <TableHead className="text-right">Verificado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(query.data?.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">No hay remitentes.</TableCell></TableRow>
                                )}
                                {query.data?.map((sender) => (
                                    <TableRow key={sender.id}>
                                        <TableCell className="font-medium">{sender.from_address}</TableCell>
                                        <TableCell>{sender.display_name}</TableCell>
                                        <TableCell><Badge variant={sender.is_verified ? "default" : "outline"} className="text-[10px]">{sender.is_verified ? "Verificado" : "Sin verificar"}</Badge></TableCell>
                                        <TableCell className="text-right">
                                            <Switch checked={sender.is_verified} disabled={verifyMutation.isPending} onCheckedChange={(checked) => verifyMutation.mutate({ id: sender.id, isVerified: checked })} />
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
            <CreateSenderDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={refresh} />
        </div>
    );
};

export default SenderDomainsPanel;
