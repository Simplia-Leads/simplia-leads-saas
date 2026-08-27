import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, LogOut, Monitor, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { listMySessions, revokeMySession } from "@/infrastructure/supabase/InternalAdminClient";

const QUERY_KEY = ["admin", "my-sessions"];

/**
 * "Mis sesiones" — alcance deliberadamente propio (doc §8.3). Revocar la
 * sesión de OTRO usuario requeriría su propio JWT, que ningún admin tiene;
 * queda fuera de esta fase. Ver la nota en la migración 20260826130000.
 */
export const SessionsPanel = () => {
    const queryClient = useQueryClient();
    const query = useQuery({ queryKey: QUERY_KEY, queryFn: listMySessions });
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });

    const revoke = useMutation({
        mutationFn: (sessionId: string) => revokeMySession(sessionId),
        onSuccess: () => {
            toast.success("Sesión cerrada.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cerrar la sesión."),
    });

    const signOutOthers = useMutation({
        mutationFn: async () => {
            const { error } = await supabase.auth.signOut({ scope: "others" });
            if (error) throw error;
        },
        onSuccess: () => {
            toast.success("Se cerraron las demás sesiones.");
            void refresh();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo cerrar las demás sesiones."),
    });

    const sessions = query.data ?? [];

    return (
        <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div>
                    <CardTitle className="text-lg">Mis sesiones</CardTitle>
                    <CardDescription>Dispositivos donde tu cuenta tiene una sesión activa.</CardDescription>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    disabled={signOutOthers.isPending || sessions.length <= 1}
                    onClick={() => signOutOthers.mutate()}
                >
                    <LogOut className="mr-2 h-4 w-4" /> Cerrar las demás sesiones
                </Button>
            </CardHeader>
            <CardContent>
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : "No se pudieron cargar las sesiones."}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <div className="space-y-2">
                        {sessions.map((session) => (
                            <div key={session.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                                <Monitor className="h-4 w-4 shrink-0 text-muted-foreground" />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">{session.user_agent || "Dispositivo desconocido"}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                        {session.ip ? `${session.ip} · ` : ""}
                                        Última actividad: {session.updated_at ? new Date(session.updated_at).toLocaleString("es-EC") : "—"}
                                    </p>
                                </div>
                                <Badge variant={session.aal === "aal2" ? "default" : "secondary"} className="text-[10px]">
                                    {session.aal === "aal2" ? "2FA verificado" : "Sin 2FA en esta sesión"}
                                </Badge>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    disabled={revoke.isPending}
                                    onClick={() => revoke.mutate(session.id)}
                                    aria-label="Cerrar esta sesión"
                                >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
};
