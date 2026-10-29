import { useState, type ReactNode } from "react";
import { CalendarDays, CheckCircle2, Loader2, Mail, Save, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { IntegrationGuideButton } from "@/shared/ui/integration-guide/IntegrationGuideButton";

export type EmailCalendarProvider = "google" | "microsoft";

export interface GoogleCalendarIntegrationCardProps {
    objective: "appointments" | "meetings" | null;
    configured: boolean;
    credentialSaved: boolean;
    savedClientId: string | null;
    oauthRedirectUrl: string;
    canConnect: boolean;
    onSave: (clientId: string, clientSecret: string) => Promise<void>;
    onConnect: () => void;
}

export const GoogleCalendarIntegrationCard = ({
    objective,
    configured,
    credentialSaved,
    savedClientId,
    oauthRedirectUrl,
    canConnect,
    onSave,
    onConnect,
}: GoogleCalendarIntegrationCardProps) => {
    const [clientId, setClientId] = useState("");
    const [clientSecret, setClientSecret] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            await onSave(clientId.trim(), clientSecret.trim());
            setClientId("");
            setClientSecret("");
            toast.success("Credenciales de Google guardadas");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron guardar las credenciales de Google.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">{objective === "meetings" ? "Google Calendar y Gmail" : "Google Gmail"}</CardTitle>
                <CardDescription>
                    {objective === "meetings"
                        ? "Crea tu propio cliente OAuth2 de Google Cloud y comparte su Client ID y Client Secret. Habilita Google Calendar API y Gmail API en el mismo proyecto para que el asistente envíe correos desde Gmail a cualquier destinatario y, si eliges Google como calendario, cree eventos con Google Meet."
                        : "Crea tu propio cliente OAuth2 de Google Cloud y comparte su Client ID y Client Secret. Para este objetivo, Google se usa como cuenta de Gmail desde la que el asistente envia correos a cualquier destinatario."}
                </CardDescription>
                <IntegrationGuideButton guideId="gmail" className="self-start" />
            </CardHeader>
            <CardContent className="space-y-3">
                {configured && (
                    <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>Google conectado</AlertTitle>
                    </Alert>
                )}
                {objective === "meetings" && (
                    <Alert>
                        <CalendarDays className="h-4 w-4" />
                        <AlertTitle>Google Meet disponible</AlertTitle>
                        <AlertDescription>Si eliges Google como proveedor de calendario, el asistente creará reuniones en esta cuenta y generará el enlace de Google Meet.</AlertDescription>
                    </Alert>
                )}
                <div className="space-y-2">
                    <Label>OAuth Redirect URL</Label>
                    <Input readOnly value={oauthRedirectUrl} onFocus={(event) => event.target.select()} />
                    <p className="text-xs text-muted-foreground">
                        Pega esta URL tal cual en Google Cloud Console, dentro de URIs de redireccionamiento autorizados.
                    </p>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="gcal-client-id">Client ID</Label>
                    <Input id="gcal-client-id" value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder={savedClientId || undefined} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="gcal-client-secret">Client Secret</Label>
                    <PasswordInput id="gcal-client-secret" autoComplete="off" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} placeholder={credentialSaved ? "Reemplazar Client Secret" : undefined} disabled={saving} />
                </div>
                <Button size="sm" variant="outline" disabled={saving || !clientId.trim() || !clientSecret.trim()} onClick={handleSave}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar credenciales de Google
                </Button>
                {credentialSaved && !configured && (
                    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                        <p className="text-sm font-medium">Credencial guardada: falta conectar tu cuenta de Google.</p>
                        <Button size="sm" disabled={!canConnect} onClick={onConnect}>
                            Conectar con Google
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};

export interface MicrosoftIntegrationCardProps {
    objective: "appointments" | "meetings" | null;
    configured: boolean;
    credentialSaved: boolean;
    savedClientId: string | null;
    savedTenantId: string | null;
    connectedMailbox: string | null;
    connectedDisplayName: string | null;
    oauthRedirectUrl: string;
    canConnect: boolean;
    onSave: (tenantId: string, clientId: string, clientSecret: string) => Promise<void>;
    onConnect: () => void;
}

export const MicrosoftIntegrationCard = ({
    objective,
    configured,
    credentialSaved,
    savedClientId,
    savedTenantId,
    connectedMailbox,
    connectedDisplayName,
    oauthRedirectUrl,
    canConnect,
    onSave,
    onConnect,
}: MicrosoftIntegrationCardProps) => {
    const [tenantId, setTenantId] = useState("");
    const [clientId, setClientId] = useState("");
    const [clientSecret, setClientSecret] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            await onSave(tenantId.trim(), clientId.trim(), clientSecret.trim());
            setTenantId("");
            setClientId("");
            setClientSecret("");
            toast.success("Credenciales de Microsoft guardadas");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron guardar las credenciales de Microsoft.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">{objective === "meetings" ? "Microsoft 365 Outlook y Teams" : "Microsoft 365 Outlook"}</CardTitle>
                <CardDescription>
                    {objective === "meetings"
                        ? "Crea una aplicación en Azure como plataforma Web, registra el Redirect URL y pega el Tenant ID, Application Client ID y el Client Secret Value. El asistente puede enviar correos desde Outlook a cualquier destinatario y, si eliges Microsoft como calendario, crear reuniones con Teams."
                        : "Crea una aplicación en Azure como plataforma Web, registra el Redirect URL y pega el Tenant ID, Application Client ID y el Client Secret Value. Para este objetivo, Microsoft se usa como cuenta de Outlook desde la que el asistente envia correos a cualquier destinatario."}
                </CardDescription>
                <IntegrationGuideButton guideId="outlook" className="self-start" />
            </CardHeader>
            <CardContent className="space-y-3">
                {configured && (
                    <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>Microsoft conectado</AlertTitle>
                        <AlertDescription>
                            {connectedMailbox
                                ? `${connectedDisplayName ? `${connectedDisplayName} · ` : ""}${connectedMailbox}`
                                : "La cuenta de Microsoft 365 está conectada."}
                        </AlertDescription>
                    </Alert>
                )}
                {objective === "meetings" && (
                    <Alert>
                        <CalendarDays className="h-4 w-4" />
                        <AlertTitle>Teams requiere licencia</AlertTitle>
                        <AlertDescription>Para crear enlaces de Teams, el buzón conectado debe tener una licencia Microsoft 365 con Teams habilitado.</AlertDescription>
                    </Alert>
                )}
                <Alert>
                    <Mail className="h-4 w-4" />
                    <AlertTitle>Usa un dominio verificado para producción</AlertTitle>
                    <AlertDescription>
                        Una cuenta `onmicrosoft.com` sirve para probar OAuth, Outlook y Teams, pero la entrega final de correos debe validarse con un dominio propio del negocio configurado con SPF, DKIM y DMARC. Si un correo rebota con `550 5.7.708`, Microsoft aceptó el envío pero el destino rechazó la ruta por reputación o política.
                    </AlertDescription>
                </Alert>
                <div className="space-y-2">
                    <Label>OAuth Redirect URL</Label>
                    <Input readOnly value={oauthRedirectUrl} onFocus={(event) => event.target.select()} />
                    <p className="text-xs text-muted-foreground">
                        En Azure Portal, registra esta URL en Authentication como Redirect URI de tipo Web, no SPA.
                    </p>
                </div>
                <div className="space-y-2">
                    <Label htmlFor="ms-tenant-id">Tenant ID o dominio verificado</Label>
                    <Input id="ms-tenant-id" value={tenantId} onChange={(event) => setTenantId(event.target.value)} placeholder={savedTenantId || "contoso.onmicrosoft.com"} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="ms-client-id">Application (client) ID</Label>
                    <Input id="ms-client-id" value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder={savedClientId || undefined} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="ms-client-secret">Client Secret Value</Label>
                    <PasswordInput id="ms-client-secret" autoComplete="off" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} placeholder={credentialSaved ? "Reemplazar Client Secret Value" : undefined} disabled={saving} />
                </div>
                <Button size="sm" variant="outline" disabled={saving || !tenantId.trim() || !clientId.trim() || !clientSecret.trim()} onClick={handleSave}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar credenciales de Microsoft
                </Button>
                {credentialSaved && !configured && (
                    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                        <p className="text-sm font-medium">Credencial guardada: falta conectar tu cuenta de Microsoft.</p>
                        <Button size="sm" disabled={!canConnect} onClick={onConnect}>
                            Conectar con Microsoft
                        </Button>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};

interface EmailCalendarProviderCardProps {
    objective: "appointments" | "meetings" | null;
    googleConnected: boolean;
    microsoftConnected: boolean;
    emailProvider: EmailCalendarProvider;
    calendarProvider: EmailCalendarProvider;
    onChangeProviders: (providers: { emailProvider: EmailCalendarProvider; calendarProvider: EmailCalendarProvider }) => Promise<void>;
}

export const EmailCalendarProviderCard = ({
    objective,
    googleConnected,
    microsoftConnected,
    emailProvider,
    calendarProvider,
    onChangeProviders,
}: EmailCalendarProviderCardProps) => {
    const [nextEmailProvider, setNextEmailProvider] = useState<EmailCalendarProvider>(emailProvider);
    const [nextCalendarProvider, setNextCalendarProvider] = useState<EmailCalendarProvider>(calendarProvider);
    const [saving, setSaving] = useState(false);
    const providerEnabled = (provider: EmailCalendarProvider) => provider === "google" ? googleConnected : microsoftConnected;
    const dirty = nextEmailProvider !== emailProvider || nextCalendarProvider !== calendarProvider;

    const handleSave = async () => {
        setSaving(true);
        try {
            await onChangeProviders({ emailProvider: nextEmailProvider, calendarProvider: nextCalendarProvider });
            toast.success("Proveedores actualizados");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron cambiar los proveedores.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                    <Settings2 className="h-5 w-5" />
                    Proveedores activos
                </CardTitle>
                <CardDescription>
                    Elige qué cuenta usa el asistente para enviar correos y qué calendario usa para crear reuniones. El destinatario puede usar Gmail, Outlook u otro correo; esta selección solo define desde qué cuenta salen los mensajes y si las reuniones usan Meet o Teams.
                </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                    <Label className="flex items-center gap-2"><Mail className="h-4 w-4" /> Correo del asistente</Label>
                    <Select value={nextEmailProvider} onValueChange={(value) => setNextEmailProvider(value as EmailCalendarProvider)} disabled={saving}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="google" disabled={!providerEnabled("google")}>Google Gmail</SelectItem>
                            <SelectItem value="microsoft" disabled={!providerEnabled("microsoft")}>Microsoft Outlook</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                {objective === "meetings" ? (
                    <div className="space-y-2">
                        <Label className="flex items-center gap-2"><CalendarDays className="h-4 w-4" /> Calendario y reuniones</Label>
                        <Select value={nextCalendarProvider} onValueChange={(value) => setNextCalendarProvider(value as EmailCalendarProvider)} disabled={saving}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="google" disabled={!providerEnabled("google")}>Google Calendar</SelectItem>
                                <SelectItem value="microsoft" disabled={!providerEnabled("microsoft")}>Microsoft Outlook + Teams</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                ) : null}
                <div className="md:col-span-2">
                    <Button size="sm" disabled={saving || !dirty || !providerEnabled(nextEmailProvider) || (objective === "meetings" && !providerEnabled(nextCalendarProvider))} onClick={handleSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar proveedores
                    </Button>
                </div>
            </CardContent>
        </Card>
    );
};

interface EmailCalendarSetupPanelProps {
    objective: "appointments" | "meetings" | null;
    googleConnected: boolean;
    microsoftConnected: boolean;
    emailProvider: EmailCalendarProvider;
    calendarProvider: EmailCalendarProvider;
    googleCard: ReactNode;
    microsoftCard: ReactNode;
    onChangeProviders: (providers: { emailProvider: EmailCalendarProvider; calendarProvider: EmailCalendarProvider }) => Promise<void>;
    /** Credenciales ya guardadas aunque todavía no se haya conectado la cuenta: también se pueden borrar. */
    googleCredentialSaved?: boolean;
    microsoftCredentialSaved?: boolean;
    /** Último fallo al crear el evento del calendario; se muestra hasta reconectar o desconectar. */
    calendarFailure?: { provider: EmailCalendarProvider; at: string; message: string } | null;
    /** Sin esta función no se ofrece desconectar (por ejemplo, en el onboarding). */
    onDisconnect?: (provider: EmailCalendarProvider) => Promise<void>;
}

const DisconnectProviderButton = ({
    provider,
    objective,
    onDisconnect,
}: {
    provider: EmailCalendarProvider;
    objective: "appointments" | "meetings" | null;
    onDisconnect: (provider: EmailCalendarProvider) => Promise<void>;
}) => {
    const [busy, setBusy] = useState(false);
    const booking = objective === "meetings" ? "reuniones" : "citas";
    const name = provider === "google" ? "Gmail y Google Calendar" : "Outlook y Microsoft Teams";
    const handle = async () => {
        setBusy(true);
        try {
            await onDisconnect(provider);
            toast.success(`${name} desconectado`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo desconectar.");
        } finally {
            setBusy(false);
        }
    };
    return (
        <AlertDialog>
            <AlertDialogTrigger asChild>
                <Button size="sm" variant="outline" disabled={busy}>
                    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                    Desconectar {name}
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Desconectar {name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Borramos de nuestro sistema las credenciales de {name}. Tu asistente sigue atendiendo y agendando, pero sin enviar
                        correos{objective === "meetings" ? " ni crear el evento y el enlace de la reunión" : ""}: las {booking} quedan en el
                        dashboard y un asesor tendrá que confirmarlas con el cliente
                        {objective === "meetings" ? " y compartir el enlace" : ""}. Puedes volver a conectar cuando quieras. La clave de OpenAI
                        de tu asistente no se toca.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void handle()}>Sí, desconectar</AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

const providerLabel = (provider: EmailCalendarProvider) => provider === "google" ? "Google Gmail" : "Microsoft Outlook";
const calendarLabel = (provider: EmailCalendarProvider) => provider === "google" ? "Google Meet" : "Microsoft Teams";

export const EmailCalendarSetupPanel = ({
    objective,
    googleConnected,
    microsoftConnected,
    emailProvider,
    calendarProvider,
    googleCard,
    microsoftCard,
    onChangeProviders,
    googleCredentialSaved = false,
    microsoftCredentialSaved = false,
    calendarFailure = null,
    onDisconnect,
}: EmailCalendarSetupPanelProps) => {
    const [nextEmailProvider, setNextEmailProvider] = useState<EmailCalendarProvider>(emailProvider);
    const [nextCalendarProvider, setNextCalendarProvider] = useState<EmailCalendarProvider>(calendarProvider);
    const [saving, setSaving] = useState(false);
    const [showGoogleCredentials, setShowGoogleCredentials] = useState(false);
    const [showMicrosoftCredentials, setShowMicrosoftCredentials] = useState(false);
    const providerConnected = (provider: EmailCalendarProvider) => provider === "google" ? googleConnected : microsoftConnected;
    const needsGoogle = (nextEmailProvider === "google" || (objective === "meetings" && nextCalendarProvider === "google")) && !googleConnected;
    const needsMicrosoft = (nextEmailProvider === "microsoft" || (objective === "meetings" && nextCalendarProvider === "microsoft")) && !microsoftConnected;
    const showGoogleCard = needsGoogle || showGoogleCredentials;
    const showMicrosoftCard = needsMicrosoft || showMicrosoftCredentials;
    const emailReady = providerConnected(nextEmailProvider);
    const calendarReady = objective !== "meetings" || providerConnected(nextCalendarProvider);
    const dirty = nextEmailProvider !== emailProvider || (objective === "meetings" && nextCalendarProvider !== calendarProvider);

    const handleSave = async () => {
        setSaving(true);
        try {
            await onChangeProviders({
                emailProvider: nextEmailProvider,
                calendarProvider: objective === "meetings" ? nextCalendarProvider : calendarProvider,
            });
            toast.success("Proveedores actualizados");
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron cambiar los proveedores.");
        } finally {
            setSaving(false);
        }
    };

    const canDisconnectGoogle = Boolean(onDisconnect) && (googleConnected || googleCredentialSaved);
    const canDisconnectMicrosoft = Boolean(onDisconnect) && (microsoftConnected || microsoftCredentialSaved);

    return (
        <div className="space-y-4">
            {calendarFailure ? (
                <Alert variant="destructive">
                    <CalendarDays className="h-4 w-4" />
                    <AlertTitle>{calendarLabel(calendarFailure.provider)} no pudo crear el evento</AlertTitle>
                    <AlertDescription>
                        Pasó el {new Date(calendarFailure.at).toLocaleString("es-EC")}: tu cuenta de {providerLabel(calendarFailure.provider)} rechazó
                        la conexión (suele ser un permiso vencido, una suscripción cancelada o una cuenta sin buzón). Las {objective === "meetings" ? "reuniones" : "citas"} se
                        guardaron igual en el dashboard, pero un asesor tiene que compartir el enlace. Vuelve a conectar la cuenta o desconéctala abajo.
                    </AlertDescription>
                </Alert>
            ) : null}
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-lg">
                        <Settings2 className="h-5 w-5" />
                        Elige cómo operará el asistente
                    </CardTitle>
                    <CardDescription>
                        Primero selecciona por dónde salen los correos. {objective === "meetings" ? "Luego elige si las reuniones se agendan con Google Meet o Microsoft Teams." : "Para este objetivo no hace falta configurar Teams ni Meet."}
                    </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                        <Label className="flex items-center gap-2"><Mail className="h-4 w-4" /> Enviar correos por</Label>
                        <Select value={nextEmailProvider} onValueChange={(value) => setNextEmailProvider(value as EmailCalendarProvider)} disabled={saving}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="google">Gmail</SelectItem>
                                <SelectItem value="microsoft">Outlook</SelectItem>
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">
                            Los destinatarios pueden usar cualquier correo. Esto solo define la cuenta de salida: {providerLabel(nextEmailProvider)}.
                        </p>
                    </div>
                    {objective === "meetings" ? (
                        <div className="space-y-2">
                            <Label className="flex items-center gap-2"><CalendarDays className="h-4 w-4" /> Agendar reuniones con</Label>
                            <Select value={nextCalendarProvider} onValueChange={(value) => setNextCalendarProvider(value as EmailCalendarProvider)} disabled={saving}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="google">Google Meet</SelectItem>
                                    <SelectItem value="microsoft">Microsoft Teams</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">
                                Esto define dónde se crea el evento y qué enlace recibe el lead: {calendarLabel(nextCalendarProvider)}.
                            </p>
                        </div>
                    ) : null}
                    <div className="space-y-2 md:col-span-2">
                        {emailReady && calendarReady ? (
                            <Button size="sm" disabled={saving || !dirty} onClick={handleSave}>
                                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Guardar selección
                            </Button>
                        ) : (
                            <Alert>
                                <Settings2 className="h-4 w-4" />
                                <AlertTitle>Conecta el proveedor seleccionado</AlertTitle>
                                <AlertDescription>
                                    {needsGoogle && needsMicrosoft
                                        ? "Falta conectar Google y Microsoft para guardar esta combinación."
                                        : needsGoogle
                                            ? "Falta conectar Google para guardar esta selección."
                                            : "Falta conectar Microsoft para guardar esta selección."}
                                </AlertDescription>
                            </Alert>
                        )}
                    </div>
                </CardContent>
            </Card>
            {showGoogleCard ? googleCard : null}
            {showMicrosoftCard ? microsoftCard : null}
            {googleConnected && nextEmailProvider === "google" && !showGoogleCard ? (
                <Alert>
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Gmail listo para correos</AlertTitle>
                    <AlertDescription>
                        <Button variant="link" className="h-auto p-0 text-sm underline" onClick={() => setShowGoogleCredentials(true)}>
                            Cambiar credenciales
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {microsoftConnected && (nextEmailProvider === "microsoft" || (objective === "meetings" && nextCalendarProvider === "microsoft")) && !showMicrosoftCard ? (
                <Alert>
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Microsoft conectado</AlertTitle>
                    <AlertDescription>
                        No hace falta volver a pegar credenciales para usar Outlook y Teams con la misma cuenta.{" "}
                        <Button variant="link" className="h-auto p-0 text-sm underline" onClick={() => setShowMicrosoftCredentials(true)}>
                            Cambiar credenciales
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {onDisconnect && (canDisconnectGoogle || canDisconnectMicrosoft) ? (
                <Card className="shadow-card animate-fade-in">
                    <CardHeader>
                        <CardTitle className="text-lg">Desconectar correo y calendario</CardTitle>
                        <CardDescription>
                            El correo y el calendario son opcionales. Si desconectas una cuenta, tu asistente sigue funcionando y guarda las{" "}
                            {objective === "meetings" ? "reuniones" : "citas"} en el dashboard, pero sin enviar correos
                            {objective === "meetings" ? " ni crear el enlace de la reunión" : ""}. Cuando pase el problema (o cambies de cuenta) vuelves a conectar.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-wrap gap-2">
                        {canDisconnectGoogle ? <DisconnectProviderButton provider="google" objective={objective} onDisconnect={onDisconnect} /> : null}
                        {canDisconnectMicrosoft ? <DisconnectProviderButton provider="microsoft" objective={objective} onDisconnect={onDisconnect} /> : null}
                    </CardContent>
                </Card>
            ) : null}
        </div>
    );
};
