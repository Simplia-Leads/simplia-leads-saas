import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, FlaskConical, KeyRound, Link2, Loader2, MessageCircle, Settings2 } from "lucide-react";
import { toast } from "sonner";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import {
    adminRemoveQaOpenAiKey,
    adminRemoveWhatsappGroup,
    adminSaveAppOpenAiKey,
    adminSaveQaOpenAiKey,
    adminSaveWhatsappGroup,
    getOrganizationStatus,
} from "@/infrastructure/supabase/AdminPortalClient";
import { ChatwootConnectionSection } from "@/features/admin/ui/ChatwootConnectionSection";

interface OrganizationConnectionsSectionProps {
    organizationId: string;
    organizationName: string;
    onChanged: () => void;
}

const statusQueryKey = (organizationId: string) => ["admin", "organization-status", organizationId];

const StatusBadge = ({ configured, label }: { configured: boolean; label: string }) => (
    <Badge variant={configured ? "default" : "secondary"}>
        {configured ? `${label} configurada` : `${label} pendiente`}
    </Badge>
);

const OpenAiAppConnection = ({ organizationId, organizationName, onChanged }: OrganizationConnectionsSectionProps) => {
    const queryClient = useQueryClient();
    const queryKey = statusQueryKey(organizationId);
    const statusQuery = useQuery({ queryKey, queryFn: () => getOrganizationStatus(organizationId) });
    const [apiKey, setApiKey] = useState("");
    const mutation = useMutation({
        mutationFn: () => adminSaveAppOpenAiKey(organizationId, apiKey.trim()),
        onSuccess: () => {
            setApiKey("");
            void queryClient.invalidateQueries({ queryKey });
            onChanged();
            toast.success(`API key de OpenAI actualizada para ${organizationName}`);
        },
    });
    const valid = apiKey.trim().startsWith("sk-") && apiKey.trim().length >= 20;

    return (
        <Card>
            <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3">
                        <div className="rounded-md bg-primary/10 p-2 text-primary"><KeyRound className="h-4 w-4" /></div>
                        <div>
                            <CardTitle className="text-sm">OpenAI de Simplia</CardTitle>
                            <CardDescription>Clave de la aplicación para reportes y Asistente de Ventas.</CardDescription>
                        </div>
                    </div>
                    {statusQuery.data && <StatusBadge configured={statusQuery.data.openaiAppConfigured} label="Clave" />}
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                {statusQuery.isLoading && <p className="text-xs text-muted-foreground">Cargando estado...</p>}
                {statusQuery.error && <ConnectionError error={statusQuery.error} />}
                {statusQuery.data && (
                    <>
                        <p className="text-xs text-muted-foreground">
                            {statusQuery.data.openaiAppConfigured
                                ? "Ya existe una clave guardada. Al guardar aquí se reemplazará por la nueva."
                                : "Todavía no hay una clave guardada para este negocio."}
                        </p>
                        <div className="space-y-2">
                            <Label htmlFor={`app-openai-key-${organizationId}`}>Nueva API key de OpenAI</Label>
                            <PasswordInput
                                id={`app-openai-key-${organizationId}`}
                                autoComplete="off"
                                placeholder="sk-..."
                                value={apiKey}
                                onChange={(event) => setApiKey(event.target.value)}
                                disabled={mutation.isPending}
                                revealLabel="Mostrar API key"
                                hideLabel="Ocultar API key"
                            />
                        </div>
                        {mutation.error && <ConnectionError error={mutation.error} />}
                        <Button size="sm" disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}>
                            {mutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {statusQuery.data.openaiAppConfigured ? "Cambiar API key" : "Guardar API key"}
                        </Button>
                    </>
                )}
            </CardContent>
        </Card>
    );
};

const WhatsappGroupConnection = ({ organizationId, organizationName, onChanged }: OrganizationConnectionsSectionProps) => {
    const queryClient = useQueryClient();
    const queryKey = statusQueryKey(organizationId);
    const statusQuery = useQuery({ queryKey, queryFn: () => getOrganizationStatus(organizationId) });
    const [destination, setDestination] = useState("");
    const saveMutation = useMutation({
        mutationFn: () => adminSaveWhatsappGroup(organizationId, destination.trim()),
        onSuccess: () => {
            setDestination("");
            void queryClient.invalidateQueries({ queryKey });
            onChanged();
            toast.success(`Grupo de WhatsApp actualizado para ${organizationName}`);
        },
    });
    const removeMutation = useMutation({
        mutationFn: () => adminRemoveWhatsappGroup(organizationId),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey });
            onChanged();
            toast.success("Grupo de WhatsApp retirado");
        },
    });
    const group = statusQuery.data?.whatsappGroup;
    const valid = /^https:\/\//i.test(destination.trim());

    return (
        <Card>
            <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3">
                        <div className="rounded-md bg-primary/10 p-2 text-primary"><MessageCircle className="h-4 w-4" /></div>
                        <div>
                            <CardTitle className="text-sm">Grupo de WhatsApp</CardTitle>
                            <CardDescription>Canal de acompañamiento de Simplia para este negocio.</CardDescription>
                        </div>
                    </div>
                    {statusQuery.data && <StatusBadge configured={Boolean(group)} label="Grupo" />}
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                {statusQuery.isLoading && <p className="text-xs text-muted-foreground">Cargando estado...</p>}
                {statusQuery.error && <ConnectionError error={statusQuery.error} />}
                {statusQuery.data && (
                    <>
                        {group ? (
                            <div className="rounded-md border bg-muted/30 p-3 text-xs">
                                <p className="font-medium">{group.label}</p>
                                <p className="mt-1 break-all text-muted-foreground">{group.destination}</p>
                            </div>
                        ) : (
                            <p className="text-xs text-muted-foreground">No hay un grupo activo registrado.</p>
                        )}
                        <div className="space-y-2">
                            <Label htmlFor={`whatsapp-group-${organizationId}`}>{group ? "Nuevo enlace del grupo" : "Enlace del grupo"}</Label>
                            <Input
                                id={`whatsapp-group-${organizationId}`}
                                type="url"
                                placeholder="https://chat.whatsapp.com/..."
                                value={destination}
                                onChange={(event) => setDestination(event.target.value)}
                                disabled={saveMutation.isPending || removeMutation.isPending}
                            />
                            <p className="text-xs text-muted-foreground">Debe ser un enlace HTTPS de invitación de WhatsApp.</p>
                        </div>
                        {(saveMutation.error || removeMutation.error) && <ConnectionError error={saveMutation.error || removeMutation.error} />}
                        <div className="flex flex-wrap gap-2">
                            <Button size="sm" disabled={!valid || saveMutation.isPending || removeMutation.isPending} onClick={() => saveMutation.mutate()}>
                                {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {group ? "Cambiar grupo" : "Agregar grupo"}
                            </Button>
                            {group && (
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button size="sm" variant="outline" disabled={saveMutation.isPending || removeMutation.isPending}>Retirar grupo</Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>¿Retirar el grupo de WhatsApp?</AlertDialogTitle>
                                            <AlertDialogDescription>
                                                El grupo se archivará para conservar el historial, pero dejará de aparecer como canal activo de este negocio.
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                            <AlertDialogAction onClick={() => removeMutation.mutate()}>Retirar grupo</AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            )}
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
};

/**
 * Clave de OpenAI de QA (2026-12-13, pedido del dueño). La tercera y última clave de OpenAI de un negocio. Existe
 * porque una corrida de la batería conversacional le cobraba al negocio: el arnés nunca llama a OpenAI por su
 * cuenta, paga la clave que el negocio tiene en su vault. Desde el 2026-12-14 **toda** corrida de QA la paga esta,
 * en negocios de prueba y en reales, y el arnés no arranca si falta (`scripts/qa/widget-multi-business-suite.mjs`).
 */
const OpenAiQaConnection = ({ organizationId, organizationName, onChanged }: OrganizationConnectionsSectionProps) => {
    const queryClient = useQueryClient();
    const queryKey = statusQueryKey(organizationId);
    const statusQuery = useQuery({ queryKey, queryFn: () => getOrganizationStatus(organizationId) });
    const [apiKey, setApiKey] = useState("");
    const afterChange = (message: string) => {
        setApiKey("");
        void queryClient.invalidateQueries({ queryKey });
        onChanged();
        toast.success(message);
    };
    const saveMutation = useMutation({
        mutationFn: () => adminSaveQaOpenAiKey(organizationId, apiKey.trim()),
        onSuccess: () => afterChange(`API key de QA actualizada para ${organizationName}`),
    });
    const removeMutation = useMutation({
        mutationFn: () => adminRemoveQaOpenAiKey(organizationId),
        onSuccess: () => afterChange(`API key de QA quitada de ${organizationName}`),
    });
    const busy = saveMutation.isPending || removeMutation.isPending;
    const valid = apiKey.trim().startsWith("sk-") && apiKey.trim().length >= 20;

    return (
        <Card>
            <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3">
                        <div className="rounded-md bg-primary/10 p-2 text-primary"><FlaskConical className="h-4 w-4" /></div>
                        <div>
                            <CardTitle className="text-sm">API key de QA</CardTitle>
                            <CardDescription>
                                Clave para las pruebas automatizadas por código.
                            </CardDescription>
                        </div>
                    </div>
                    {statusQuery.data && (
                        <Badge variant={statusQuery.data.openaiQaConfigured ? "default" : "destructive"}>
                            {statusQuery.data.openaiQaConfigured ? "Clave configurada" : "Sin clave: la QA no corre"}
                        </Badge>
                    )}
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                <p className="text-xs text-muted-foreground">
                    La usa el asistente en <strong>toda</strong> conversación que cree la batería de QA, así una prueba
                    sobre este negocio nunca le cobra su clave del asistente. Todo lo demás —clientes reales
                    incluidos— sigue pagando con la clave del negocio. <strong>Sin esta clave la batería no corre:</strong>{" "}
                    se detiene antes de mandar el primer mensaje.
                </p>
                <p className="text-xs text-muted-foreground">
                    Conviene que sea de un Project propio de OpenAI, con su límite de gasto mensual. Cada corrida pide
                    aprobación antes de gastar y tiene tope de turnos.
                </p>
                {statusQuery.isLoading && <p className="text-xs text-muted-foreground">Cargando estado...</p>}
                {statusQuery.error && <ConnectionError error={statusQuery.error} />}
                {statusQuery.data && (
                    <>
                        <p className="text-xs text-muted-foreground">
                            {statusQuery.data.openaiQaConfigured
                                ? "Ya existe una clave de QA guardada. Al guardar aquí se reemplazará por la nueva."
                                : "Sin clave de QA no se puede correr la batería sobre este negocio."}
                        </p>
                        <div className="space-y-2">
                            <Label htmlFor={`qa-openai-key-${organizationId}`}>Nueva API key de QA</Label>
                            <PasswordInput
                                id={`qa-openai-key-${organizationId}`}
                                autoComplete="off"
                                placeholder="sk-..."
                                value={apiKey}
                                onChange={(event) => setApiKey(event.target.value)}
                                disabled={busy}
                                revealLabel="Mostrar API key"
                                hideLabel="Ocultar API key"
                            />
                        </div>
                        {saveMutation.error && <ConnectionError error={saveMutation.error} />}
                        {removeMutation.error && <ConnectionError error={removeMutation.error} />}
                        <div className="flex flex-wrap gap-2">
                            <Button size="sm" disabled={!valid || busy} onClick={() => saveMutation.mutate()}>
                                {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                {statusQuery.data.openaiQaConfigured ? "Cambiar API key" : "Guardar API key"}
                            </Button>
                            {statusQuery.data.openaiQaConfigured && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={busy}
                                    onClick={() => removeMutation.mutate()}
                                >
                                    {removeMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Quitar clave de QA
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
};

const ConnectionError = ({ error }: { error: unknown }) => (
    <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>No se pudo actualizar</AlertTitle>
        <AlertDescription>{error instanceof Error ? error.message : String(error)}</AlertDescription>
    </Alert>
);

export const OrganizationConnectionsSection = (props: OrganizationConnectionsSectionProps) => {
    const [open, setOpen] = useState(false);

    return (
        <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold"><Settings2 className="h-4 w-4" /> Conexiones técnicas</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Chatwoot, OpenAI de Simplia, API key de QA y grupo de WhatsApp se administran por separado.</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setOpen((current) => !current)}>
                    <Link2 className="mr-2 h-4 w-4" />
                    {open ? "Cerrar conexiones" : "Cambiar conexiones"}
                </Button>
            </div>
            {open && (
                <div className="space-y-4 rounded-lg border bg-muted/10 p-4">
                    <ChatwootConnectionSection {...props} />
                    <OpenAiAppConnection {...props} />
                    <OpenAiQaConnection {...props} />
                    <WhatsappGroupConnection {...props} />
                </div>
            )}
        </section>
    );
};
