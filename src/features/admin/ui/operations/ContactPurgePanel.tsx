import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Database, Inbox, Loader2, MessageSquareText, Search, ShieldAlert, Trash2, UserRoundX } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import type { AdminContactPurgeCandidate } from "@/features/admin/model/types";
import { adminExecuteContactPurge, adminPreviewContactPurge, adminSearchContactPurgeCandidates } from "@/infrastructure/supabase/AdminPortalClient";
import { getAdminViewTarget } from "@/lib/adminViewContext";
import { StepUpDialog } from "@/shared/ui/security/StepUpDialog";

const formatDate = (value: string | null) => value
    ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : "Sin actividad registrada";

const displayName = (candidate: AdminContactPurgeCandidate) =>
    candidate.contactName?.trim() || candidate.phoneNumber?.trim() || candidate.email?.trim() || `Contacto ${candidate.chatwootContactId}`;

const humanizeKey = (key: string) => key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (value) => value.toUpperCase());

const formatAttributeValue = (value: unknown): string | null => {
    if (value == null || value === "") return null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) return value.map(String).join(", ");
    try { return JSON.stringify(value); } catch { return null; }
};

const collectAttributes = (...sources: Array<Record<string, unknown> | undefined>) => {
    const entries = new Map<string, string>();
    for (const source of sources) {
        for (const [key, value] of Object.entries(source ?? {})) {
            const formatted = formatAttributeValue(value);
            if (formatted && !entries.has(key)) entries.set(key, formatted);
        }
    }
    return [...entries.entries()];
};

export const ContactPurgePanel = () => {
    const { internalRoles } = useAuth();
    const queryClient = useQueryClient();
    const canPurge = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "manage_clients");
    const organizationName = getAdminViewTarget()?.organizationName ?? "este negocio";
    const [query, setQuery] = useState("");
    const [submittedQuery, setSubmittedQuery] = useState("");
    const [selected, setSelected] = useState<AdminContactPurgeCandidate | null>(null);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [stepUpOpen, setStepUpOpen] = useState(false);
    const [confirmation, setConfirmation] = useState("");
    const [reason, setReason] = useState("");
    const loadMoreRef = useRef<HTMLDivElement | null>(null);

    const contactsQuery = useInfiniteQuery({
        queryKey: ["admin", "contact-purge-search", submittedQuery],
        queryFn: ({ pageParam }) => adminSearchContactPurgeCandidates(submittedQuery, pageParam),
        initialPageParam: 0,
        getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
        enabled: canPurge,
    });
    const previewQuery = useQuery({
        queryKey: ["admin", "contact-purge-preview", selected?.chatwootContactId],
        queryFn: () => adminPreviewContactPurge(selected!.chatwootContactId),
        enabled: Boolean(selected),
    });
    const executePurge = useMutation({
        mutationFn: (stepUpChallengeId: string) => adminExecuteContactPurge(
            selected!.chatwootContactId,
            confirmation,
            stepUpChallengeId,
            reason,
        ),
        onSuccess: () => {
            toast.success("Contacto eliminado de Chatwoot y de SimpliaLeads.");
            setConfirmOpen(false);
            setStepUpOpen(false);
            setConfirmation("");
            setReason("");
            setSelected(null);
            void queryClient.invalidateQueries({ queryKey: ["admin", "contact-purge-search"] });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo borrar el contacto."),
    });
    const { fetchNextPage, hasNextPage, isFetchingNextPage } = contactsQuery;

    useEffect(() => {
        const sentinel = loadMoreRef.current;
        if (!sentinel || !hasNextPage || isFetchingNextPage) return;
        const observer = new IntersectionObserver((entries) => {
            if (entries[0]?.isIntersecting) void fetchNextPage();
        }, { rootMargin: "240px" });
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

    const candidates = useMemo(() => contactsQuery.data?.pages.flatMap((page) => page.items) ?? [], [contactsQuery.data]);
    const preview = previewQuery.data;
    const expectedConfirmation = selected ? `BORRAR ${selected.chatwootContactId}` : "";
    const affectedRows = useMemo(() => {
        if (!preview) return 0;
        return preview.conversations + preview.messages + preview.memoryRows + preview.appointments
            + preview.qualificationRequests + preview.operationalRows + preview.privateFiles + preview.paymentIntents;
    }, [preview]);
    const extraAttributes = useMemo(() => collectAttributes(
        preview?.leadProfile?.customAttributes,
        preview?.leadProfile?.additionalAttributes,
        preview?.latestConversation?.contactCustomAttributes,
        preview?.latestConversation?.customAttributes,
        preview?.latestConversation?.additionalAttributes,
    ), [preview]);
    const readyToVerify = confirmation === expectedConfirmation && reason.trim().length >= 10;

    const submitSearch = (event: FormEvent) => {
        event.preventDefault();
        const normalized = query.trim();
        if (normalized.length === 1) {
            toast.error("Escribe al menos 2 caracteres o un ID completo.");
            return;
        }
        setSelected(null);
        setSubmittedQuery(normalized);
    };
    const clearSearch = () => { setQuery(""); setSubmittedQuery(""); setSelected(null); };
    const openConfirmation = () => { setConfirmation(""); setReason(""); setConfirmOpen(true); };

    return (
        <div className="space-y-6">
            <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-2xl font-bold">Borrado integral de contactos</h2>
                    <Badge variant="secondary">Solo equipo de Simplia</Badge>
                </div>
                <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
                    Revisa los contactos de <strong>{organizationName}</strong>, del más reciente al más antiguo. Al borrar,
                    se elimina la identidad de Chatwoot y toda su información operativa en SimpliaLeads.
                </p>
            </div>

            <Alert>
                <ShieldAlert className="h-4 w-4" />
                <AlertTitle>Acción irreversible</AlertTitle>
                <AlertDescription>
                    Requiere confirmación escrita y MFA; después se ejecuta de inmediato. Los pagos finalizados y documentos
                    emitidos bloquean el proceso para proteger la trazabilidad contable.
                </AlertDescription>
            </Alert>

            <Card>
                <CardContent className="pt-6">
                    <form onSubmit={submitSearch} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="flex-1 space-y-2">
                            <Label htmlFor="contact-purge-search">Buscar dentro de {organizationName}</Label>
                            <Input id="contact-purge-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre, correo, teléfono, identificador, ID de contacto o conversación" autoComplete="off" />
                        </div>
                        <div className="flex gap-2">
                            {submittedQuery && <Button type="button" variant="outline" onClick={clearSearch}>Limpiar</Button>}
                            <Button type="submit" disabled={contactsQuery.isFetching || !canPurge}>
                                {contactsQuery.isFetching && !contactsQuery.isFetchingNextPage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                                Buscar
                            </Button>
                        </div>
                    </form>
                    <p className="mt-3 text-xs text-muted-foreground">
                        {submittedQuery ? `Filtro activo: “${submittedQuery}”.` : "Mostrando los contactos con actividad más reciente."} Se cargan 20 por página al desplazarte.
                    </p>
                    {!canPurge && <p className="mt-3 text-sm text-destructive">Tu rol interno no permite consultar ni borrar contactos.</p>}
                </CardContent>
            </Card>

            {contactsQuery.isError && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No se pudo cargar el listado</AlertTitle>
                    <AlertDescription>{contactsQuery.error instanceof Error ? contactsQuery.error.message : "Error desconocido."}</AlertDescription>
                </Alert>
            )}

            <div className="grid min-h-[560px] gap-5 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.6fr)]">
                <Card className="overflow-hidden">
                    <CardHeader className="border-b pb-4">
                        <CardTitle className="flex items-center gap-2 text-lg"><Inbox className="h-5 w-5" /> Contactos y chats</CardTitle>
                        <CardDescription>{candidates.length} contactos cargados; cada contacto agrupa todos sus chats.</CardDescription>
                    </CardHeader>
                    <ScrollArea className="h-[620px]">
                        <div className="space-y-2 p-3">
                            {contactsQuery.isLoading && [0, 1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-28 rounded-lg" />)}
                            {!contactsQuery.isLoading && candidates.length === 0 && (
                                <div className="flex flex-col items-center gap-2 py-16 text-center">
                                    <UserRoundX className="h-8 w-8 text-muted-foreground" />
                                    <p className="font-medium">No encontramos contactos</p>
                                    <p className="max-w-xs text-sm text-muted-foreground">Prueba con otro dato o limpia el filtro para volver a los más recientes.</p>
                                </div>
                            )}
                            {candidates.map((candidate) => {
                                const active = selected?.chatwootContactId === candidate.chatwootContactId;
                                return (
                                    <button key={candidate.chatwootContactId} type="button" className={`w-full rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? "border-primary bg-primary/5" : "bg-card hover:border-primary/40 hover:bg-muted/20"}`} onClick={() => setSelected(candidate)}>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="truncate font-semibold">{displayName(candidate)}</p>
                                                <p className="truncate text-xs text-muted-foreground">{candidate.phoneNumber || candidate.email || candidate.identifier || "Sin dato de contacto visible"}</p>
                                            </div>
                                            <Badge variant="outline">#{candidate.chatwootContactId}</Badge>
                                        </div>
                                        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                            <span className="inline-flex items-center gap-1"><MessageSquareText className="h-3.5 w-3.5" /> {candidate.conversationCount} chat{candidate.conversationCount === 1 ? "" : "s"}</span>
                                            {candidate.latestChannel && <Badge variant="secondary" className="font-normal">{candidate.latestChannel}</Badge>}
                                            {candidate.latestConversationStatus && <Badge variant="outline" className="font-normal">{candidate.latestConversationStatus}</Badge>}
                                        </div>
                                        <p className="mt-2 text-xs text-muted-foreground">{formatDate(candidate.lastActivityAt)}</p>
                                    </button>
                                );
                            })}
                            <div ref={loadMoreRef} className="flex min-h-10 items-center justify-center py-2" aria-live="polite">
                                {contactsQuery.isFetchingNextPage && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}
                                {!contactsQuery.hasNextPage && candidates.length > 0 && <span className="text-xs text-muted-foreground">No hay más contactos.</span>}
                            </div>
                        </div>
                    </ScrollArea>
                </Card>

                <Card className={selected ? "border-destructive/30" : "border-dashed"}>
                    {!selected ? (
                        <CardContent className="flex h-full min-h-[420px] flex-col items-center justify-center gap-3 text-center">
                            <Database className="h-10 w-10 text-muted-foreground/60" />
                            <div>
                                <p className="font-semibold">Selecciona un contacto</p>
                                <p className="mt-1 max-w-md text-sm text-muted-foreground">Verás sus datos guardados y el alcance del borrado. Aquí no se carga el historial de mensajes.</p>
                            </div>
                        </CardContent>
                    ) : (
                        <>
                            <CardHeader className="border-b">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <CardTitle className="text-lg">{displayName(selected)}</CardTitle>
                                        <CardDescription>Contacto Chatwoot #{selected.chatwootContactId} · {selected.conversationCount} chats asociados</CardDescription>
                                    </div>
                                    <Badge variant="outline">Sin historial de mensajes</Badge>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-6 pt-6">
                                {previewQuery.isLoading && <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-20 rounded-lg" />)}</div>}
                                {previewQuery.isError && <p className="text-sm text-destructive">{previewQuery.error instanceof Error ? previewQuery.error.message : "No se pudo cargar la ficha."}</p>}
                                {preview && (
                                    <>
                                        <section className="space-y-3">
                                            <div><h3 className="font-semibold">Datos del lead</h3><p className="text-xs text-muted-foreground">Información actual de contacto y de su chat más reciente.</p></div>
                                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                                {[
                                                    ["Nombre", preview.leadProfile?.name], ["Teléfono", preview.leadProfile?.phoneNumber], ["Correo", preview.leadProfile?.email],
                                                    ["Identificador", preview.leadProfile?.identifier], ["Canal", preview.latestConversation?.channel], ["Bandeja", preview.latestConversation?.inboxName],
                                                    ["Estado del chat", preview.latestConversation?.status], ["Etapa comercial", preview.latestConversation?.businessStage],
                                                    ["Último chat", preview.latestConversation?.conversationId ? `#${preview.latestConversation.conversationId}` : null],
                                                ].map(([label, value]) => (
                                                    <div key={String(label)} className="rounded-lg border bg-muted/15 p-3">
                                                        <p className="text-xs font-medium text-muted-foreground">{label}</p>
                                                        <p className="mt-1 break-words text-sm font-medium">{value || "Sin dato"}</p>
                                                    </div>
                                                ))}
                                            </div>
                                            {preview.latestConversation?.labels?.length ? <div className="flex flex-wrap gap-2">{preview.latestConversation.labels.map((label) => <Badge key={label} variant="secondary">{label}</Badge>)}</div> : null}
                                            {extraAttributes.length > 0 && (
                                                <details className="rounded-lg border bg-muted/10 p-4">
                                                    <summary className="cursor-pointer text-sm font-semibold">Ver datos adicionales ({extraAttributes.length})</summary>
                                                    <div className="mt-3 grid max-h-64 gap-3 overflow-y-auto sm:grid-cols-2">
                                                        {extraAttributes.map(([key, value]) => <div key={key} className="min-w-0 border-b pb-2"><p className="text-xs font-medium text-muted-foreground">{humanizeKey(key)}</p><p className="break-words text-sm">{value}</p></div>)}
                                                    </div>
                                                </details>
                                            )}
                                        </section>

                                        <section className="space-y-3 border-t pt-5">
                                            <div><h3 className="font-semibold">Alcance del borrado</h3><p className="text-xs text-muted-foreground">Conteo previo en SaaS, bot y Chatwoot.</p></div>
                                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                                {[
                                                    ["Conversaciones", preview.conversations], ["Mensajes", preview.messages], ["Filas de memoria", preview.memoryRows], ["Citas", preview.appointments],
                                                    ["Calificación", preview.qualificationRequests], ["Datos operativos", preview.operationalRows], ["Archivos privados", preview.privateFiles], ["Intentos de pago", preview.paymentIntents],
                                                ].map(([label, value]) => <div key={String(label)} className="rounded-lg border bg-muted/20 p-3"><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div>)}
                                            </div>
                                        </section>

                                        {preview.blockedByFinancialRecords ? (
                                            <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertTitle>Borrado bloqueado por registros contables</AlertTitle><AlertDescription>Hay {preview.finalizedPayments} pagos finalizados y {preview.issuedDocuments} documentos emitidos. Este contacto requiere un proceso legal de anonimización, no un reinicio operativo.</AlertDescription></Alert>
                                        ) : (
                                            <div className="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                                                <div><p className="font-semibold text-destructive">Se eliminarán {affectedRows} registros y el contacto remoto.</p><p className="text-sm text-muted-foreground">Si vuelve a escribir, iniciará como un contacto completamente nuevo.</p></div>
                                                <Button variant="destructive" onClick={openConfirmation} disabled={!canPurge || executePurge.isPending}><Trash2 className="mr-2 h-4 w-4" /> Borrar contacto</Button>
                                            </div>
                                        )}
                                    </>
                                )}
                            </CardContent>
                        </>
                    )}
                </Card>
            </div>

            <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <DialogContent>
                    <DialogHeader><DialogTitle>Confirmar borrado integral</DialogTitle><DialogDescription>Después de verificar el MFA, el contacto y sus datos operativos se eliminarán de inmediato.</DialogDescription></DialogHeader>
                    <div className="space-y-4">
                        <div className="space-y-2"><Label htmlFor="contact-purge-reason">Motivo</Label><Textarea id="contact-purge-reason" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ejemplo: prueba interna autorizada; el contacto debe iniciar desde cero." rows={3} /><p className="text-xs text-muted-foreground">Mínimo 10 caracteres. El motivo queda en auditoría.</p></div>
                        <div className="space-y-2"><Label htmlFor="contact-purge-confirmation">Escribe {expectedConfirmation}</Label><Input id="contact-purge-confirmation" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" /></div>
                    </div>
                    <DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)}>Cancelar</Button><Button variant="destructive" disabled={!readyToVerify} onClick={() => { setConfirmOpen(false); setStepUpOpen(true); }}>Verificar con MFA</Button></DialogFooter>
                </DialogContent>
            </Dialog>

            {selected && (
                <StepUpDialog open={stepUpOpen} onOpenChange={setStepUpOpen} title="Autorizar borrado integral" description="Ingresa tu código 2FA. Al verificarlo, la eliminación se ejecutará de inmediato y no podrá deshacerse." target={{ actionType: "purge_contact", resourceType: "chatwoot_contact", resourceId: `${selected.organizationId}:${selected.chatwootContactId}`, payload: { organizationId: selected.organizationId, chatwootContactId: selected.chatwootContactId } }} onVerified={(challengeId) => executePurge.mutate(challengeId)} />
            )}
        </div>
    );
};
