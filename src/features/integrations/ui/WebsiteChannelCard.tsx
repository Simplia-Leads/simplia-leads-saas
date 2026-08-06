import { FormEvent, useState } from "react";
import { Globe, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import type { ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { createWebsiteChannel, deleteChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { PlanTier } from "@/domain/billing/planTier";
import { PlanLockedOverlay } from "@/shared/ui/PlanLockedOverlay";
import { isWebsiteChannelLocked } from "../model/integrationsModel";
import { WidgetSnippetDialog } from "./WidgetSnippetDialog";

interface WebsiteChannelCardProps {
    planTier: PlanTier;
    channels: ChatwootChannel[];
    onChanged: () => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

const WebsiteChannelCardContent = ({ channels, onChanged }: Omit<WebsiteChannelCardProps, "planTier">) => {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [name, setName] = useState("");
    const [websiteUrl, setWebsiteUrl] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [snippet, setSnippet] = useState<{ baseUrl: string; websiteToken: string } | null>(null);

    const openDialog = () => {
        setName("");
        setWebsiteUrl("");
        setError("");
        setDialogOpen(true);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            const channel = await createWebsiteChannel({ name: name.trim() || "Sitio web", websiteUrl: websiteUrl.trim() });
            toast.success("Canal de Sitio web conectado.");
            setDialogOpen(false);
            onChanged();
            if (channel.websiteToken && channel.baseUrl) {
                setSnippet({ baseUrl: channel.baseUrl, websiteToken: channel.websiteToken });
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (channel: ChatwootChannel) => {
        setDeletingId(channel.id);
        try {
            await deleteChannel(channel.id);
            toast.success(`Canal "${channel.name}" eliminado.`);
            onChanged();
        } catch (err) {
            toast.error(getErrorMessage(err));
        } finally {
            setDeletingId(null);
        }
    };

    return (
        <>
            <Card>
                <CardHeader>
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <Globe className="h-5 w-5 text-[#071D4F]" />
                            <CardTitle>Sitio web</CardTitle>
                        </div>
                        <Button size="sm" onClick={openDialog}>
                            <Plus className="mr-1 h-4 w-4" />
                            Conectar
                        </Button>
                    </div>
                    <CardDescription>
                        Widget de chat embebido en tu página web, conectado a tu asistente.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                    {channels.length === 0 && (
                        <p className="text-sm text-muted-foreground">Todavía no conectas ningún sitio web.</p>
                    )}
                    {channels.map((channel) => (
                        <div key={channel.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                            <div>
                                <p className="font-medium">{channel.name}</p>
                                {channel.websiteUrl && <p className="text-xs text-muted-foreground">{channel.websiteUrl}</p>}
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={deletingId === channel.id || !channel.createdBySimpliaLeads}
                                onClick={() => void handleDelete(channel)}
                            >
                                {deletingId === channel.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4 text-destructive" />}
                            </Button>
                        </div>
                    ))}
                </CardContent>

                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                    <DialogContent>
                        <form onSubmit={handleSubmit}>
                            <DialogHeader>
                                <DialogTitle>Conectar Sitio web</DialogTitle>
                                <DialogDescription>
                                    Ingresa la URL de tu sitio web. Te daremos un código para pegar en tu página.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-2">
                                <div className="space-y-2">
                                    <Label htmlFor="website-name">Nombre del canal</Label>
                                    <Input
                                        id="website-name"
                                        value={name}
                                        onChange={(event) => setName(event.target.value)}
                                        placeholder="Sitio web"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="website-url">URL de tu sitio web</Label>
                                    <Input
                                        id="website-url"
                                        value={websiteUrl}
                                        onChange={(event) => setWebsiteUrl(event.target.value)}
                                        placeholder="www.simpliaconsulting.com"
                                        required
                                    />
                                </div>
                                {error && (
                                    <Alert variant="destructive">
                                        <AlertDescription>{error}</AlertDescription>
                                    </Alert>
                                )}
                            </div>
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
                                    Cancelar
                                </Button>
                                <Button type="submit" disabled={saving || !websiteUrl.trim()}>
                                    {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Conectar
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </Card>

            {snippet && (
                <WidgetSnippetDialog
                    open={Boolean(snippet)}
                    onOpenChange={(open) => { if (!open) setSnippet(null); }}
                    baseUrl={snippet.baseUrl}
                    websiteToken={snippet.websiteToken}
                />
            )}
        </>
    );
};

export const WebsiteChannelCard = ({ planTier, channels, onChanged }: WebsiteChannelCardProps) => {
    if (isWebsiteChannelLocked(planTier)) {
        return (
            <PlanLockedOverlay
                title="Sitio web"
                description="Conectar el widget de chat a tu página web se habilita en el plan completo."
            >
                <WebsiteChannelCardContent channels={channels} onChanged={onChanged} />
            </PlanLockedOverlay>
        );
    }
    return <WebsiteChannelCardContent channels={channels} onChanged={onChanged} />;
};
