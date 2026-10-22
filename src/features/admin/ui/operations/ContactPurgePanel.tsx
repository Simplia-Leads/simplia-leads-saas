import { FormEvent, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Database, Loader2, Search, ShieldAlert, Trash2, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import type { AdminContactPurgeCandidate } from "@/features/admin/model/types";
import {
    adminPreviewContactPurge,
    adminRequestContactPurge,
    adminSearchContactPurgeCandidates,
} from "@/infrastructure/supabase/AdminPortalClient";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";

const formatDate = (value: string | null) => value
    ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "Sin actividad registrada";

const displayName = (candidate: AdminContactPurgeCandidate) =>
    candidate.contactName?.trim() || candidate.phoneNumber?.trim() || candidate.email?.trim() || `Contacto ${candidate.chatwootContactId}`;

export const ContactPurgePanel = () => {
    const { internalRoles } = useAuth();
    const canPurge = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "manage_clients");
    const [query, setQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const [selected, setSelected] = useState<AdminContactPurgeCandidate | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [stepUpOpen, setStepUpOpen] = useState(false);
    const [confirmation, setConfirmation] = useState("");
    const [reason, setReason] = useState("");

    const searchQuery = useQuery({
        queryKey: ["admin", "contact-purge-search", submittedQuery],
        queryFn: () => adminSearchContactPurgeCandidates(submittedQuery),
        enabled: submittedQuery.length >= 2,
    });
    const previewQuery = useQuery({
        queryKey: ["admin", "contact-purge-preview", selected?.organizationId, selected?.chatwootContactId],
        queryFn: () => adminPreviewContactPurge(selected!.organizationId, selected!.chatwootContactId),
        enabled: Boolean(selected),
    });
    const requestPurge = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminRequestContactPurge(
            selected!.organizationId,
            selected!.chatwootContactId,
            confirmation,
            stepUpChallengeId,
            reason,
        ),
        onSuccess: () => {
            toast.success("Solicitud creada. Otra persona debe aprobarla en Seguridad.");
            setConfirmOpen(false);
            setStepUpOpen(false);
            setConfirmation("");
            setReason("");
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo solicitar el borrado."),
    });

    const preview = previewQuery.data;
    const expectedConfirmation = selected ? `BORRAR ${selected.chatwootContactId}` : "";
    const affectedRows = useMemo(() => {
        if (!preview) return 0;
        return preview.conversations + preview.messages + preview.memoryRows + preview.appointments
            + preview.qualificationRequests + preview.operationalRows + preview.privateFiles + preview.paymentIntents;
    }, [preview]);
    const readyToVerify = confirmation === expectedConfirmation && reason.trim().length >= 10;

    const submitSearch = (event: FormEvent) => {
        event.preventDefault();
        const normalized = query.trim();
        if (normalized.length < 2) {
            toast.error("Escribe al menos 2 caracteres o un ID completo.");
            return;
        }
        setSelected(null);
        setSubmittedQuery(normalized);
    };

    const openConfirmation = () => {
        setConfirmation("");
        setReason("");
        setConfirmOpen(true);
    };

    return (
        <div className="space-y-6">
            <div className="space-y-1">
                <h2 className="text-2xl font-bold">Borrado integral de contactos</h2>
                <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                    Elimina un contacto de Chatwoot y sus datos operativos en SimpliaLeads. Si vuelve a escribir,
                    ingresará como un contacto nuevo, sin memoria ni conversación anterior.
                </p>
            </div>

            <Alert>
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Acción irreversible con control de dos personas</AlertTitle>
                <AlertDescription>
                    Requiere confirmación escrita, MFA y aprobación de otra persona. Los pagos finalizados y documentos emitidos
                    bloquean el proceso para proteger la trazabilidad contable.
                </AlertDescription>
            </Alert>

            <Card>
                <CardHeader>
                    <CardTitle className="text-lg">Buscar contacto</CardTitle>
                    <CardDescription>Busca por nombre, correo, teléfono, identificador, ID de contacto o ID de conversación de Chatwoot.</CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={submitSearch} className="flex flex-col gap-3 sm:flex-row">
                        <div className="flex-1 space-y-2">
                            <Label htmlFor="contact-purge-search">Contacto o conversación</Label>
                            <Input
                                id="contact-purge-search"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder="Ejemplo: María, correo, +593..., contacto 182 o conversación 904"
                                autoComplete="off"
                            />
                        </div>
                        <Button type="submit" className="self-end" disabled={searchQuery.isFetching || !canPurge}>
                            {searchQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                            Buscar
                        </Button>
                    </form>
                    {!canPurge && (
                        <p className="mt-3 text-sm text-destructive">Tu rol interno no permite buscar ni borrar contactos.</p>
                    )}
                </CardContent>
            </Card>

            {searchQuery.isError && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No se pudo completar la búsqueda</AlertTitle>
                    <AlertDescription>{searchQuery.error instanceof Error ? searchQuery.error.message : "Error desconocido."}</AlertDescription>
                </Alert>
            )}

            {submittedQuery && !searchQuery.isFetching && !searchQuery.isError && (searchQuery.data?.length ?? 0) === 0 && (
                <Card>
                    <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
                        <UserRoundX className="h-8 w-8 text-muted-foreground" />
                        <p className="font-medium">No encontramos contactos</p>
                        <p className="text-sm text-muted-foreground">Revisa el dato o prueba con el ID de conversación de Chatwoot.</p>
                    </CardContent>
                </Card>
            )}

            {(searchQuery.data?.length ?? 0) > 0 && (
                <div className="grid gap-3 lg:grid-cols-2">
                    {searchQuery.data?.map((candidate) => {
                        const active = selected?.organizationId === candidate.organizationId
                            && selected.chatwootContactId === candidate.chatwootContactId;
                        return (
                            <button
                                key={`${candidate.organizationId}:${candidate.chatwootContactId}`}
                                type="button"
                                className={`rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "border-primary bg-primary/5" : "bg-card hover:border-primary/40"}`}
                                onClick={() => setSelected(candidate)}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="truncate font-semibold">{displayName(candidate)}</p>
                                        <p className="truncate text-sm text-muted-foreground">{candidate.organizationName}</p>
                                    </div>
                                    <Badge variant="outline">ID {candidate.chatwootContactId}</Badge>
                                </div>
                                <div className="mt-3 space-y-1 text-sm">
                                    <p className="truncate">{candidate.phoneNumber || "Sin teléfono"}</p>
                                    <p className="truncate">{candidate.email || candidate.identifier || "Sin correo ni identificador"}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {candidate.conversationCount} conversaciones. Última actividad: {formatDate(candidate.lastActivityAt)}
                                    </p>
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {selected && (
                <Card className="border-destructive/30">
                    <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <CardTitle className="text-lg">Alcance del borrado</CardTitle>
                                <CardDescription>
                                    {displayName(selected)} en {selected.organizationName}. Contacto Chatwoot #{selected.chatwootContactId}.
                                </CardDescription>
                            </div>
                            <Database className="h-5 w-5 text-muted-foreground" />
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-5">
                        {previewQuery.isLoading && (
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                {[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-20 rounded-lg" />)}
                            </div>
                        )}
                        {previewQuery.isError && (
                            <p className="text-sm text-destructive">
                                {previewQuery.error instanceof Error ? previewQuery.error.message : "No se pudo calcular el alcance."}
                            </p>
                        )}
                        {preview && (
                            <>
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    {[
                                        ["Conversaciones", preview.conversations],
                                        ["Mensajes", preview.messages],
                                        ["Filas de memoria", preview.memoryRows],
                                        ["Citas", preview.appointments],
                                        ["Solicitudes de calificación", preview.qualificationRequests],
                                        ["Registros operativos", preview.operationalRows],
                                        ["Archivos privados", preview.privateFiles],
                                        ["Intentos de pago", preview.paymentIntents],
                                    ].map(([label, value]) => (
                                        <div key={String(label)} className="rounded-lg border bg-muted/20 p-3">
                                            <p className="text-xs font-medium text-muted-foreground">{label}</p>
                                            <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
                                        </div>
                                    ))}
                                </div>
                                {preview.blockedByFinancialRecords ? (
                                    <Alert variant="destructive">
                                        <AlertTriangle className="h-4 w-4" />
                                        <AlertTitle>Borrado bloqueado por registros contables</AlertTitle>
                                        <AlertDescription>
                                            Hay {preview.finalizedPayments} pagos finalizados y {preview.issuedDocuments} documentos emitidos.
                                            Este contacto requiere un proceso legal de anonimización, no un reinicio operativo.
                                        </AlertDescription>
                                    </Alert>
                                ) : (
                                    <div className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                                        <div>
                                            <p className="font-semibold text-destructive">Se eliminarán {affectedRows} registros y el contacto remoto.</p>
                                            <p className="text-sm text-muted-foreground">El siguiente mensaje del usuario iniciará una identidad y memoria nuevas.</p>
                                        </div>
                                        <Button variant="destructive" onClick={openConfirmation} disabled={!canPurge || requestPurge.isPending}>
                                            <Trash2 className="mr-2 h-4 w-4" /> Solicitar borrado
                                        </Button>
                                    </div>
                                )}
                            </>
                        )}
                    </CardContent>
                </Card>
            )}

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Confirmar solicitud de borrado</DialogTitle>
                        <DialogDescription>
                            La solicitud no se ejecutará todavía. Después del MFA quedará esperando la aprobación de otra persona.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="contact-purge-reason">Motivo</Label>
                            <Textarea
                                id="contact-purge-reason"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Ejemplo: prueba interna autorizada; el contacto debe iniciar desde cero."
                                rows={3}
                            />
                            <p className="text-xs text-muted-foreground">Mínimo 10 caracteres. El motivo queda en auditoría.</p>
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="contact-purge-confirmation">Escribe {expectedConfirmation}</Label>
                            <Input
                                id="contact-purge-confirmation"
                                value={confirmation}
                                onChange={(event) => setConfirmation(event.target.value)}
                                autoComplete="off"
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirmOpen(false)}>Cancelar</Button>
                        <Button
                            variant="destructive"
                            disabled={!readyToVerify}
                            onClick={() => {
                                setConfirmOpen(false);
                                setStepUpOpen(true);
                            }}
                        >
                            Verificar con MFA
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {selected && (
                <StepUpDialog
                    open={stepUpOpen}
                    onOpenChange={setStepUpOpen}
                    title="Autorizar solicitud de borrado"
                    description="Ingresa tu código 2FA. La eliminación seguirá requiriendo la aprobación de otra persona."
                    target={{
                        actionType: "purge_contact",
                        resourceType: "chatwoot_contact",
                        resourceId: `${selected.organizationId}:${selected.chatwootContactId}`,
                        payload: {
                            organizationId: selected.organizationId,
                            chatwootContactId: selected.chatwootContactId,
                        },
                    }}
                    onVerified={(challengeId) => requestPurge.mutate(challengeId)}
                />
            )}
        </div>
    );
};

