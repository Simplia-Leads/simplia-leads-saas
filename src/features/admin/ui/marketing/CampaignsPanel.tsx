import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    createCampaign,
    listCampaigns,
    listSegments,
    listSenderDomains,
    listTemplates,
    type CampaignStatus,
} from "@/infrastructure/supabase/MarketingClient";
import { CampaignDetailDialog } from "./CampaignDetailDialog";

const STATUS_LABELS: Record<CampaignStatus, string> = {
    draft: "Borrador", pending_approval: "Pendiente de aprobación", approved: "Aprobada",
    scheduled: "Programada", sending: "Enviando", sent: "Enviada", paused: "Pausada", canceled: "Cancelada", failed: "Falló",
};
const STATUS_VARIANT: Record<CampaignStatus, "default" | "secondary" | "destructive" | "outline"> = {
    draft: "outline", pending_approval: "secondary", approved: "secondary", scheduled: "secondary",
    sending: "default", sent: "default", paused: "outline", canceled: "outline", failed: "destructive",
};

const CreateCampaignDialog = ({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: (campaignId: string) => void }) => {
    const { data: templates } = useQuery({ queryKey: ["marketing", "templates"], queryFn: listTemplates });
    const { data: segments } = useQuery({ queryKey: ["marketing", "segments"], queryFn: listSegments });
    const { data: senders } = useQuery({ queryKey: ["marketing", "senders"], queryFn: listSenderDomains });
    const [name, setName] = useState("");
    const [templateId, setTemplateId] = useState("");
    const [segmentId, setSegmentId] = useState("");
    const [senderDomainId, setSenderDomainId] = useState("");

    const mutation = useMutation({
        mutationFn: () => createCampaign({ name: name.trim(), templateId, segmentId, senderDomainId }),
        onSuccess: (result) => {
            toast.success("Campaña creada en borrador");
            setName("");
            onOpenChange(false);
            onSaved(result.campaignId);
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo crear la campaña."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Nueva campaña</DialogTitle>
                    <DialogDescription>Se crea en borrador — podrás enviar una prueba y solicitar el envío real después.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <div className="space-y-2">
                        <Label htmlFor="campaign-name">Nombre</Label>
                        <Input id="campaign-name" value={name} onChange={(e) => setName(e.target.value)} disabled={mutation.isPending} />
                    </div>
                    <div className="space-y-2">
                        <Label>Plantilla</Label>
                        <Select value={templateId} onValueChange={setTemplateId} disabled={mutation.isPending}>
                            <SelectTrigger><SelectValue placeholder="Selecciona una plantilla" /></SelectTrigger>
                            <SelectContent>{templates?.filter((t) => t.is_active).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label>Segmento</Label>
                        <Select value={segmentId} onValueChange={setSegmentId} disabled={mutation.isPending}>
                            <SelectTrigger><SelectValue placeholder="Selecciona un segmento" /></SelectTrigger>
                            <SelectContent>{segments?.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label>Remitente</Label>
                        <Select value={senderDomainId} onValueChange={setSenderDomainId} disabled={mutation.isPending}>
                            <SelectTrigger><SelectValue placeholder="Selecciona un remitente" /></SelectTrigger>
                            <SelectContent>{senders?.map((s) => <SelectItem key={s.id} value={s.id}>{s.from_address} {!s.is_verified && "(sin verificar)"}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                </div>
                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button disabled={!name.trim() || !templateId || !segmentId || !senderDomainId || mutation.isPending} onClick={() => mutation.mutate()}>
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Crear
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export const CampaignsPanel = () => {
    const queryClient = useQueryClient();
    const queryKey = ["marketing", "campaigns"];
    const query = useQuery({ queryKey, queryFn: listCampaigns });
    const [createOpen, setCreateOpen] = useState(false);
    const [detailCampaignId, setDetailCampaignId] = useState<string | null>(null);
    const refresh = () => queryClient.invalidateQueries({ queryKey });

    return (
        <div className="space-y-4">
            <div className="flex justify-end">
                <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="mr-2 h-4 w-4" />Nueva campaña</Button>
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
                                    <TableHead>Plantilla</TableHead>
                                    <TableHead>Segmento</TableHead>
                                    <TableHead>Estado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {(query.data?.length ?? 0) === 0 && (
                                    <TableRow><TableCell colSpan={4} className="text-center text-sm text-muted-foreground">No hay campañas.</TableCell></TableRow>
                                )}
                                {query.data?.map((campaign) => (
                                    <TableRow key={campaign.id} className="cursor-pointer" onClick={() => setDetailCampaignId(campaign.id)}>
                                        <TableCell className="font-medium">{campaign.name}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{campaign.mkt_email_templates?.name ?? "—"}</TableCell>
                                        <TableCell className="text-sm text-muted-foreground">{campaign.mkt_segments?.name ?? "—"}</TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-1">
                                                <Badge variant={STATUS_VARIANT[campaign.status]} className="text-[10px]">{STATUS_LABELS[campaign.status]}</Badge>
                                                {campaign.is_mass && <Badge variant="outline" className="text-[10px]">Masiva</Badge>}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </CardContent>
            </Card>
            <CreateCampaignDialog open={createOpen} onOpenChange={setCreateOpen} onSaved={(campaignId) => { refresh(); setDetailCampaignId(campaignId); }} />
            {detailCampaignId && (
                <CampaignDetailDialog campaignId={detailCampaignId} onOpenChange={(open) => { if (!open) { setDetailCampaignId(null); refresh(); } }} />
            )}
        </div>
    );
};

export default CampaignsPanel;
