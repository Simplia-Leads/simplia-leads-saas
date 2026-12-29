import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Eye, FileText, History, Loader2, Pencil } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { compareTermsVersions } from "@/domain/legal/termsEditor";
import { APP_ENVIRONMENT } from "@/lib/appEnvironment";
import { formatDateTime } from "@/lib/leadDisplay";
import {
    getTermsVersion,
    LEGAL_DOCUMENTS_QUERY_KEY,
    listLegalDocuments,
    syncTermsDocument,
    syncTermsStepUpPayload,
    type LegalDocumentEntry,
    type LegalSyncStatus,
    type SyncTermsInput,
    type TermsVersionSummary,
} from "@/infrastructure/supabase/LegalDocumentsAdminClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { TermsDocumentEditorDialog } from "./TermsDocumentEditorDialog";
import { TermsDocumentPreview } from "./TermsDocumentPreview";

const ENVIRONMENT_LABEL = APP_ENVIRONMENT === "staging" ? "pruebas" : "producción";
const PEER_LABEL = APP_ENVIRONMENT === "staging" ? "producción" : "pruebas";

const environmentName = (value: string | null): string | null =>
    value === "production" ? "producción" : value === "staging" ? "pruebas" : null;

interface VersionViewerProps {
    entry: LegalDocumentEntry;
    version: TermsVersionSummary;
    onClose: () => void;
}

/** Una versión (vigente o archivada) tal como la vio el cliente. */
const VersionViewer = ({ entry, version, onClose }: VersionViewerProps) => {
    const content = useQuery({
        queryKey: [...LEGAL_DOCUMENTS_QUERY_KEY, "version", version.id],
        queryFn: () => getTermsVersion(version.id),
    });
    return (
        <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
                <DialogHeader className="border-b px-6 py-4 text-left">
                    <DialogTitle className="font-display text-xl text-[#071D4F]">{entry.label} · versión {version.version}</DialogTitle>
                    <DialogDescription>
                        {version.status === "active" ? "Vigente" : "Archivada"} · rige desde {formatDateTime(version.effectiveAt)}
                        {version.reason ? ` · ${version.reason}` : ""}
                    </DialogDescription>
                </DialogHeader>
                <div className="min-h-0 flex-1 overflow-y-auto bg-muted/50 px-4">
                    {content.isLoading && <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Cargando…</p>}
                    {content.error && <p className="p-6 text-sm text-red-700">{content.error instanceof Error ? content.error.message : "No se pudo abrir esa versión."}</p>}
                    {content.data && (
                        <TermsDocumentPreview
                            document={entry}
                            title={content.data.title}
                            version={content.data.version}
                            contentMd={content.data.contentMd}
                            effectiveAt={content.data.effectiveAt}
                        />
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};

/** Cómo se publicó la versión vigente. */
const publishedLabel = (active: TermsVersionSummary): string => {
    const copiedFrom = environmentName(active.syncedFrom);
    if (copiedFrom) return `Copiada desde ${copiedFrom}`;
    if (active.publishedFromAdmin) return `Desde /admin${active.publishedBy ? ` por ${active.publishedBy}` : ""}`;
    return "Con el código (migración)";
};

interface SyncRowProps {
    entry: LegalDocumentEntry;
    onSync: (input: SyncTermsInput) => void;
}

/** El mismo documento en el otro entorno: igual, distinto (con cómo igualarlo) o todavía sin crear. */
const SyncRow = ({ entry, onSync }: SyncRowProps) => {
    const { active, peer } = entry;
    if (!active || !peer) return null;
    if (peer.state === "same") {
        return (
            <p className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />Igual en {PEER_LABEL}: rige la misma versión {active.version}.
            </p>
        );
    }
    if (peer.state === "missing" || !peer.version) {
        return (
            <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Todavía no existe en {PEER_LABEL}. Su primera versión llega con la migración del repositorio, al subir a producción;
                desde ahí se mantienen iguales solos.
            </p>
        );
    }
    const peerVersion = peer.version;
    const order = compareTermsVersions(active.version, peerVersion);
    return (
        <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                    Distinto en {PEER_LABEL}: allá rige la versión {peerVersion}
                    {peer.effectiveAt ? ` (desde ${formatDateTime(peer.effectiveAt)})` : ""} y aquí la {active.version}.
                    {order === 0 && " Las dos tienen el mismo número con textos distintos: edita aquí y publica una versión mayor; se copia sola."}
                </span>
            </p>
            {order !== 0 && (
                <div className="flex flex-wrap gap-2">
                    {order > 0 && (
                        <Button type="button" size="sm" variant="outline" className="bg-white"
                            onClick={() => onSync({ code: entry.code, direction: "push", version: active.version, contentHash: active.contentHash })}>
                            <ArrowUpFromLine className="mr-1.5 h-4 w-4" />Copiar a {PEER_LABEL} la {active.version}
                        </Button>
                    )}
                    {order < 0 && peer.contentHash && (
                        <Button type="button" size="sm" variant="outline" className="bg-white"
                            onClick={() => onSync({ code: entry.code, direction: "pull", version: peerVersion, contentHash: peer.contentHash ?? "" })}>
                            <ArrowDownToLine className="mr-1.5 h-4 w-4" />Traer de {PEER_LABEL} la {peerVersion}
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
};

interface LegalDocumentCardProps {
    entry: LegalDocumentEntry;
    onEdit: () => void;
    onView: (version: TermsVersionSummary) => void;
    onSync: (input: SyncTermsInput) => void;
}

const LegalDocumentCard = ({ entry, onEdit, onView, onSync }: LegalDocumentCardProps) => {
    const [showHistory, setShowHistory] = useState(false);
    const active = entry.active;
    const archived = entry.history.filter((version) => version.id !== active?.id);
    return (
        <Card>
            <CardHeader className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <CardTitle className="flex items-center gap-2 text-lg text-[#071D4F]">
                        <FileText className="h-5 w-5 text-[#773AFB]" />{entry.label}
                    </CardTitle>
                    <Badge variant="outline">{entry.controlCode}</Badge>
                </div>
                <dl className="grid gap-2 text-sm leading-6 text-[#5F6F8C]">
                    <div><dt className="inline font-semibold text-[#071D4F]">Para qué sirve: </dt><dd className="inline">{entry.purpose}</dd></div>
                    <div><dt className="inline font-semibold text-[#071D4F]">Quién lo acepta: </dt><dd className="inline">{entry.acceptedWhen}</dd></div>
                    <div><dt className="inline font-semibold text-[#071D4F]">Dónde se ve: </dt><dd className="inline">{entry.shownIn}.</dd></div>
                </dl>
            </CardHeader>
            <CardContent className="space-y-4">
                {active ? (
                    <dl className="grid gap-3 text-sm sm:grid-cols-3">
                        <div><dt className="text-muted-foreground">Versión vigente</dt><dd className="font-semibold text-foreground">{active.version}</dd></div>
                        <div><dt className="text-muted-foreground">Última actualización</dt><dd className="font-semibold text-foreground">{formatDateTime(active.effectiveAt)}</dd></div>
                        <div><dt className="text-muted-foreground">Publicada</dt><dd className="font-semibold text-foreground">{publishedLabel(active)}</dd></div>
                    </dl>
                ) : (
                    <p className="text-sm text-red-700">No tiene una versión vigente en {ENVIRONMENT_LABEL}.</p>
                )}
                <SyncRow entry={entry} onSync={onSync} />
                <div className="flex flex-wrap gap-2">
                    <Button type="button" onClick={onEdit} disabled={!active}><Pencil className="mr-2 h-4 w-4" />Editar</Button>
                    {active && <Button type="button" variant="outline" onClick={() => onView(active)}><Eye className="mr-2 h-4 w-4" />Ver como el cliente</Button>}
                    {archived.length > 0 && (
                        <Button type="button" variant="ghost" onClick={() => setShowHistory((value) => !value)}>
                            <History className="mr-2 h-4 w-4" />{showHistory ? "Ocultar versiones anteriores" : `Versiones anteriores (${archived.length})`}
                        </Button>
                    )}
                </div>
                {showHistory && (
                    <ul className="divide-y rounded-lg border">
                        {archived.map((version) => (
                            <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                                <span>
                                    <span className="font-semibold">v{version.version}</span>
                                    <span className="text-muted-foreground"> · desde {formatDateTime(version.effectiveAt)}</span>
                                    {version.reason && <span className="text-muted-foreground"> · {version.reason}</span>}
                                    {version.publishedBy && <span className="text-muted-foreground"> · {version.publishedBy}</span>}
                                </span>
                                <Button type="button" size="sm" variant="outline" onClick={() => onView(version)}><Eye className="mr-1.5 h-4 w-4" />Ver</Button>
                            </li>
                        ))}
                    </ul>
                )}
            </CardContent>
        </Card>
    );
};

/** Por qué no se pudo comparar con el otro entorno, en palabras del dueño. */
const syncUnavailableText = (sync: LegalSyncStatus): string => {
    if (sync.reason === "not_deployed") {
        return `${PEER_LABEL[0].toUpperCase()}${PEER_LABEL.slice(1)} todavía no tiene la copia de textos legales: llega cuando esta versión de la app suba a producción. Hasta entonces, lo que publiques aquí rige solo en ${ENVIRONMENT_LABEL}; al subir, cada tarjeta dirá si quedaron iguales y, si no, te dejará igualarlos.`;
    }
    if (sync.reason === "not_configured") {
        return `La copia a ${PEER_LABEL} no está configurada en este entorno (${sync.message ?? "falta su secreto"}). Lo que publiques aquí rige solo en ${ENVIRONMENT_LABEL}.`;
    }
    return `No se pudo comparar con ${PEER_LABEL} (${sync.message ?? "sin respuesta"}). Lo que publiques aquí rige en ${ENVIRONMENT_LABEL}; cuando ${PEER_LABEL} responda, cada tarjeta te dejará igualarlos.`;
};

/**
 * /admin → Legal (decisión del dueño, 2026-12-23): ver y editar los textos legales que aceptan los clientes.
 * Cada guardado publica una versión nueva al instante, aquí y en el otro entorno, y archiva la anterior. Nunca se
 * avisa a los clientes.
 */
export const LegalDocumentsPanel = () => {
    const queryClient = useQueryClient();
    const documents = useQuery({ queryKey: LEGAL_DOCUMENTS_QUERY_KEY, queryFn: listLegalDocuments });
    const [editing, setEditing] = useState<LegalDocumentEntry | null>(null);
    const [viewing, setViewing] = useState<{ entry: LegalDocumentEntry; version: TermsVersionSummary } | null>(null);
    const [syncRequest, setSyncRequest] = useState<{ entry: LegalDocumentEntry; input: SyncTermsInput } | null>(null);
    const [syncConfirmed, setSyncConfirmed] = useState(false);

    const sync = useMutation({
        mutationFn: ({ input, challengeId }: { input: SyncTermsInput; challengeId: string }) => syncTermsDocument(input, challengeId),
        onSuccess: (result, { input }) => {
            const where = input.direction === "push" ? PEER_LABEL : ENVIRONMENT_LABEL;
            toast.success(result.status === "unchanged"
                ? `Ya estaban iguales: en ${where} rige la versión ${result.version}.`
                : `Listo: en ${where} ya rige la versión ${result.version}. Los dos entornos quedaron iguales.`);
            void queryClient.invalidateQueries({ queryKey: LEGAL_DOCUMENTS_QUERY_KEY });
            setSyncRequest(null);
            setSyncConfirmed(false);
        },
        onError: (err: unknown) => {
            setSyncRequest(null);
            setSyncConfirmed(false);
            toast.error(err instanceof Error ? err.message : "No se pudo igualar el documento.");
        },
    });

    const syncStatus = documents.data?.sync ?? null;
    const pendingSync = syncRequest;

    return (
        <div className="space-y-4">
            <div className="space-y-2 rounded-lg border border-[#DFDDED] bg-white p-4 text-sm leading-6 text-[#5F6F8C]">
                <p className="font-display text-base font-semibold text-[#071D4F]">Textos legales</p>
                <p>
                    Aquí están los documentos que aceptan los clientes de SimpliaLeads: el contrato, el de FUNDADOR100, las reglas
                    de SQL calificado y las de la prueba gratuita. Cada tarjeta dice para qué sirve, quién lo acepta y dónde lo lee.
                </p>
                <p>
                    Lo que guardes aquí rige <strong className="text-[#071D4F]">al instante en pruebas y en producción</strong>:
                    se publica en {ENVIRONMENT_LABEL} y se copia sola a {PEER_LABEL}, para que los dos tengan siempre el mismo texto.
                    <strong className="text-[#071D4F]"> No se avisa a los clientes.</strong> Cada cambio pide tu código de doble
                    autenticación y crea una versión nueva; la anterior queda archivada, porque es la evidencia de lo que aceptó
                    cada cliente.
                </p>
            </div>
            {syncStatus && !syncStatus.available && (
                <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900">
                    <AlertTriangle className="mt-1 h-4 w-4 shrink-0" />{syncUnavailableText(syncStatus)}
                </p>
            )}
            {documents.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Cargando documentos…</p>}
            {documents.error && <p className="text-sm text-red-700">{documents.error instanceof Error ? documents.error.message : "No se pudieron cargar los documentos."}</p>}
            {documents.data?.documents.map((entry) => (
                <LegalDocumentCard
                    key={entry.code}
                    entry={entry}
                    onEdit={() => setEditing(entry)}
                    onView={(version) => setViewing({ entry, version })}
                    onSync={(input) => { setSyncConfirmed(false); setSyncRequest({ entry, input }); }}
                />
            ))}
            {editing && <TermsDocumentEditorDialog key={editing.active?.id ?? editing.code} entry={editing} onClose={() => setEditing(null)} />}
            {viewing && <VersionViewer entry={viewing.entry} version={viewing.version} onClose={() => setViewing(null)} />}

            <AlertDialog open={Boolean(pendingSync) && !syncConfirmed} onOpenChange={(open) => { if (!open) setSyncRequest(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            {pendingSync?.input.direction === "push" ? `¿Copiar a ${PEER_LABEL}?` : `¿Traer de ${PEER_LABEL}?`}
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingSync && (pendingSync.input.direction === "push"
                                ? `La versión ${pendingSync.input.version} de «${pendingSync.entry.label}» pasa a regir en ${PEER_LABEL}, al instante y sin avisar a los clientes. La que rige allá queda archivada.`
                                : `La versión ${pendingSync.input.version} de «${pendingSync.entry.label}» que rige en ${PEER_LABEL} pasa a regir aquí, en ${ENVIRONMENT_LABEL}, al instante y sin avisar a los clientes. La de aquí queda archivada.`)}
                            {" "}Después te pediremos tu código de doble autenticación.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        {/* preventDefault: sin él, Radix cierra el diálogo después del clic, su
                            onOpenChange(false) borra la solicitud y el código nunca se pide. */}
                        <AlertDialogAction onClick={(event) => { event.preventDefault(); setSyncConfirmed(true); }}>Sí, igualar</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {pendingSync && syncConfirmed && (
                <StepUpDialog
                    open
                    onOpenChange={(open) => { if (!open && !sync.isPending) { setSyncRequest(null); setSyncConfirmed(false); } }}
                    title="Confirma con tu código de doble autenticación"
                    description={pendingSync.input.direction === "push"
                        ? `Copiar a ${PEER_LABEL} la versión ${pendingSync.input.version} de «${pendingSync.entry.label}».`
                        : `Traer de ${PEER_LABEL} la versión ${pendingSync.input.version} de «${pendingSync.entry.label}».`}
                    target={{
                        actionType: "sync_terms_document",
                        resourceType: "terms_document",
                        resourceId: pendingSync.input.code,
                        payload: syncTermsStepUpPayload(pendingSync.input),
                    }}
                    onVerified={(challengeId) => sync.mutate({ input: pendingSync.input, challengeId })}
                />
            )}
        </div>
    );
};
