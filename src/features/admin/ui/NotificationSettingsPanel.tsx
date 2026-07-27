import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { adminUpdateNotificationEmails, getNotificationEmails } from "@/infrastructure/supabase/AdminPortalClient";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const NotificationSettingsPanel = () => {
    const queryKey = ["admin", "notification-emails"];
    const query = useQuery({ queryKey, queryFn: getNotificationEmails });
    const [emails, setEmails] = useState<string[]>([]);
    const [draft, setDraft] = useState("");
    const queryClient = useQueryClient();

    useEffect(() => {
        if (query.data) setEmails(query.data);
    }, [query.data]);

    const mutation = useMutation({
        mutationFn: (next: string[]) => adminUpdateNotificationEmails(next),
        onSuccess: () => {
            toast.success("Correos de notificación guardados.");
            void queryClient.invalidateQueries({ queryKey });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudieron guardar los correos."),
    });

    const addEmail = () => {
        const value = draft.trim();
        if (!value) return;
        if (!EMAIL_PATTERN.test(value)) {
            toast.error(`Correo inválido: ${value}`);
            return;
        }
        if (emails.includes(value)) {
            setDraft("");
            return;
        }
        setEmails((prev) => [...prev, value]);
        setDraft("");
    };

    const removeEmail = (email: string) => setEmails((prev) => prev.filter((item) => item !== email));

    if (query.isLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Cargando...
            </div>
        );
    }

    if (query.error) {
        return (
            <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No se pudieron cargar los correos de notificación</AlertTitle>
                <AlertDescription>{query.error instanceof Error ? query.error.message : String(query.error)}</AlertDescription>
            </Alert>
        );
    }

    return (
        <Card className="max-w-xl">
            <CardHeader>
                <CardTitle className="text-lg">Correos de notificación interna</CardTitle>
                <CardDescription>
                    A estos correos llegan los avisos internos de Simplia (ej. "negocio listo para configuración
                    final"). Puedes agregar varios.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                    {emails.length === 0 && <p className="text-sm text-muted-foreground">Todavía no hay correos configurados.</p>}
                    {emails.map((email) => (
                        <Badge key={email} variant="secondary" className="gap-1 py-1 pl-3 pr-1 text-sm">
                            {email}
                            <button
                                type="button"
                                onClick={() => removeEmail(email)}
                                className="rounded-full p-0.5 hover:bg-muted-foreground/20"
                                aria-label={`Quitar ${email}`}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </Badge>
                    ))}
                </div>
                <div className="flex gap-2">
                    <Input
                        type="email"
                        placeholder="nuevo-correo@simpliaconsulting.com"
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                addEmail();
                            }
                        }}
                    />
                    <Button type="button" variant="outline" onClick={addEmail}>
                        <Plus className="mr-2 h-4 w-4" />
                        Agregar
                    </Button>
                </div>
                <Button
                    disabled={mutation.isPending || emails.length === 0}
                    onClick={() => mutation.mutate(emails)}
                >
                    {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Guardar correos
                </Button>
            </CardContent>
        </Card>
    );
};

export default NotificationSettingsPanel;
