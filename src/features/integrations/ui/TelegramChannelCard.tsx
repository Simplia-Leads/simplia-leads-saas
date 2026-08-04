import { FormEvent, useState } from "react";
import { Loader2, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import type { ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { createTelegramChannel, deleteChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import type { PlanTier } from "@/domain/billing/planTier";
import { isTelegramQuotaReached } from "../model/integrationsModel";

interface TelegramChannelCardProps {
    planTier: PlanTier;
    channels: ChatwootChannel[];
    onChanged: () => void;
}

const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";

export const TelegramChannelCard = ({ planTier, channels, onChanged }: TelegramChannelCardProps) => {
    const [dialogOpen, setDialogOpen] = useState(false);
    const [name, setName] = useState("");
    const [botToken, setBotToken] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [deletingId, setDeletingId] = useState<number | null>(null);

    const quotaReached = isTelegramQuotaReached(planTier, channels);

    const openDialog = () => {
        setName("");
        setBotToken("");
        setError("");
        setDialogOpen(true);
    };

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        try {
            await createTelegramChannel(name.trim() || "Telegram", botToken.trim());
            toast.success("Canal de Telegram conectado.");
            setDialogOpen(false);
            onChanged();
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
        <Card>
            <CardHeader>
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Send className="h-5 w-5 text-[#152252]" />
                        <CardTitle>Telegram</CardTitle>
                    </div>
                    <Button size="sm" onClick={openDialog} disabled={quotaReached}>
                        <Plus className="mr-1 h-4 w-4" />
                        Conectar
                    </Button>
                </div>
                <CardDescription>
                    Tu asistente responde directamente en Telegram a través de tu propio bot.
                    {quotaReached && " La prueba gratuita permite un solo canal de Telegram."}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
                {channels.length === 0 && (
                    <p className="text-sm text-muted-foreground">Todavía no conectas ningún bot de Telegram.</p>
                )}
                {channels.map((channel) => (
                    <div key={channel.id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                        <div className="flex items-center gap-2">
                            <span className="font-medium">{channel.name}</span>
                            {!channel.createdBySimpliaLeads && (
                                <Badge variant="outline" className="text-[10px]">Creado fuera de SimpliaLeads</Badge>
                            )}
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
                            <DialogTitle>Conectar Telegram</DialogTitle>
                            <DialogDescription>
                                Crea un bot en{" "}
                                <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="underline">
                                    @BotFather
                                </a>{" "}
                                y pega aquí el token que te entrega (formato <code>123456:ABC-...</code>).
                            </DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-2">
                            <div className="space-y-2">
                                <Label htmlFor="telegram-name">Nombre del canal</Label>
                                <Input
                                    id="telegram-name"
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                    placeholder="Telegram"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="telegram-token">Token del bot</Label>
                                <Input
                                    id="telegram-token"
                                    value={botToken}
                                    onChange={(event) => setBotToken(event.target.value)}
                                    placeholder="8455651534:AAFa9XKEpO855M0TIne1OcQre0cqCBQ564s"
                                    autoComplete="off"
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
                            <Button type="submit" disabled={saving || !botToken.trim()}>
                                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Conectar
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </Card>
    );
};
