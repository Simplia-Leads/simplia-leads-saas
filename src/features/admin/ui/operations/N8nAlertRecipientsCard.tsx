import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bell, Loader2, Mail, MessageCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
    ALERT_CHANNEL_LABELS,
    channelsWithoutRecipients,
    validateAlertDestination,
    type AlertChannel,
} from "@/domain/alerts/n8nAlertRecipients";
import {
    addAlertRecipient,
    deleteAlertRecipient,
    fetchAlertRecipients,
    setAlertRecipientEnabled,
} from "@/infrastructure/supabase/N8nAlertRecipientsClient";

const QUERY_KEY = ["admin", "n8n-alert-recipients"];

const PLACEHOLDER: Record<AlertChannel, string> = {
    email: "persona@simpliaconsulting.com",
    whatsapp: "+593980267544",
};

/**
 * Quién recibe los avisos cuando un workflow de n8n falla.
 *
 * Vive en /admin (no en el dashboard del negocio) porque es una lista de
 * Simplia: el mensaje de un error lleva trazas, nombres de nodo y el payload
 * interno de la ejecución.
 */
export const N8nAlertRecipientsCard = () => {
    const queryClient = useQueryClient();
    const [channel, setChannel] = useState<AlertChannel>("email");
    const [destination, setDestination] = useState("");
    const [label, setLabel] = useState("");

    const query = useQuery({ queryKey: QUERY_KEY, queryFn: fetchAlertRecipients });
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

    const add = useMutation({
        mutationFn: () => addAlertRecipient(channel, destination, label),
        onSuccess: () => {
            setDestination("");
            setLabel("");
            toast.success("Destinatario agregado.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo agregar."),
    });

    const toggle = useMutation({
        mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => setAlertRecipientEnabled(id, enabled),
        onSuccess: () => void refresh(),
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cambiar."),
    });

    const remove = useMutation({
        mutationFn: (id: string) => deleteAlertRecipient(id),
        onSuccess: () => {
            toast.success("Destinatario eliminado.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo eliminar."),
    });

    const recipients = query.data ?? [];
    const problem = destination.trim() ? validateAlertDestination(channel, destination) : null;
    const missing = channelsWithoutRecipients(recipients);

    const renderList = (target: AlertChannel) => {
        const items = recipients.filter((item) => item.channel === target);
        if (items.length === 0) {
            return <p className="text-sm text-muted-foreground">Todavía no hay nadie en esta lista.</p>;
        }
        return (
            <div className="space-y-2">
                {items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                        {target === "email"
                            ? <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                            : <MessageCircle className="h-4 w-4 shrink-0 text-muted-foreground" />}
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{item.destination}</p>
                            {item.label && <p className="truncate text-xs text-muted-foreground">{item.label}</p>}
                        </div>
                        <Badge variant={item.enabled ? "default" : "secondary"} className="text-[10px]">
                            {item.enabled ? "Recibe avisos" : "Pausado"}
                        </Badge>
                        <Switch
                            checked={item.enabled}
                            disabled={toggle.isPending}
                            onCheckedChange={(enabled) => toggle.mutate({ id: item.id, enabled })}
                        />
                        <Button
                            variant="ghost"
                            size="icon"
                            disabled={remove.isPending}
                            onClick={() => remove.mutate(item.id)}
                            aria-label={`Eliminar ${item.destination}`}
                        >
                            <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                    </div>
                ))}
            </div>
        );
    };

    return (
        <Card>
            <CardHeader>
                <div className="flex items-center gap-2">
                    <Bell className="h-5 w-5 text-[#152252]" />
                    <CardTitle className="text-lg">Avisos de errores de n8n</CardTitle>
                </div>
                <CardDescription>
                    Cuando un workflow falla, el manejador de errores registra el fallo y avisa a esta gente por
                    correo y por WhatsApp. Vale para todos los flujos: el aviso dice cuál falló.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Cargando destinatarios...
                    </div>
                )}

                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : "No se pudieron cargar los destinatarios."}
                    </p>
                )}

                {!query.isLoading && !query.isError && (
                    <>
                        {missing.length > 0 && (
                            <Alert>
                                <AlertTriangle className="h-4 w-4" />
                                <AlertDescription className="text-sm">
                                    No hay nadie activo en{" "}
                                    {missing.map((item) => ALERT_CHANNEL_LABELS[item].toLowerCase()).join(" ni en ")}.
                                    Los avisos <strong>no se pierden</strong>: van al destinatario por defecto de
                                    Simplia. Aun así, si querías apagarlos, no es la forma.
                                </AlertDescription>
                            </Alert>
                        )}

                        <Tabs value={channel} onValueChange={(value) => setChannel(value as AlertChannel)}>
                            <TabsList>
                                <TabsTrigger value="email" className="gap-2">
                                    <Mail className="h-4 w-4" /> Correo
                                </TabsTrigger>
                                <TabsTrigger value="whatsapp" className="gap-2">
                                    <MessageCircle className="h-4 w-4" /> WhatsApp
                                </TabsTrigger>
                            </TabsList>
                            <TabsContent value="email" className="pt-4">{renderList("email")}</TabsContent>
                            <TabsContent value="whatsapp" className="pt-4">{renderList("whatsapp")}</TabsContent>
                        </Tabs>

                        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
                            <p className="text-sm font-medium">
                                Agregar a {ALERT_CHANNEL_LABELS[channel].toLowerCase()}
                            </p>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label htmlFor="alert-destination" className="text-xs">
                                        {channel === "email" ? "Correo" : "Número con código de país"}
                                    </Label>
                                    <Input
                                        id="alert-destination"
                                        value={destination}
                                        placeholder={PLACEHOLDER[channel]}
                                        onChange={(event) => setDestination(event.target.value)}
                                    />
                                    {problem && <p className="text-xs text-destructive">{problem}</p>}
                                </div>
                                <div className="space-y-1">
                                    <Label htmlFor="alert-label" className="text-xs">Nombre (opcional)</Label>
                                    <Input
                                        id="alert-label"
                                        value={label}
                                        placeholder="Para saber de quién es"
                                        onChange={(event) => setLabel(event.target.value)}
                                    />
                                </div>
                            </div>
                            <Button
                                size="sm"
                                disabled={add.isPending || !destination.trim() || Boolean(problem)}
                                onClick={() => add.mutate()}
                            >
                                {add.isPending
                                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    : <Plus className="mr-2 h-4 w-4" />}
                                Agregar
                            </Button>
                        </div>

                        <p className="text-xs text-muted-foreground">
                            El WhatsApp usa la plantilla aprobada <code>aviso_crash</code> y llega desde el número de
                            Simplia. Cada número de la lista recibe su propio mensaje.
                        </p>
                    </>
                )}
            </CardContent>
        </Card>
    );
};
