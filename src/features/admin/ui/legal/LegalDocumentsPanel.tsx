import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, FileText, History, Loader2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { APP_ENVIRONMENT } from "@/lib/appEnvironment";
import { formatDateTime } from "@/lib/leadDisplay";
import {
    getTermsVersion,
    LEGAL_DOCUMENTS_QUERY_KEY,
    listLegalDocuments,
    type LegalDocumentEntry,
    type TermsVersionSummary,
} from "@/infrastructure/supabase/LegalDocumentsAdminClient";
import { TermsDocumentEditorDialog } from "./TermsDocumentEditorDialog";
import { TermsDocumentPreview } from "./TermsDocumentPreview";

const ENVIRONMENT_LABEL = APP_ENVIRONMENT === "staging" ? "el entorno de pruebas" : "producción";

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

const LegalDocumentCard = ({ entry, onEdit, onView }: { entry: LegalDocumentEntry; onEdit: () => void; onView: (version: TermsVersionSummary) => void }) => {
    const [showHistory, setShowHistory] = useState(false);
    const active = entry.active;
    const archived = entry.history.filter((version) => version.id !== active?.id);
    return (
        <Card>
            <CardHeader className="space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                        <CardTitle className="flex items-center gap-2 text-lg text-[#071D4F]">
                            <FileText className="h-5 w-5 text-[#773AFB]" />{entry.label}
                        </CardTitle>
                        <CardDescription>Se muestra en: {entry.shownIn}</CardDescription>
                    </div>
                    <Badge variant="outline">{entry.controlCode}</Badge>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {active ? (
                    <dl className="grid gap-3 text-sm sm:grid-cols-3">
                        <div><dt className="text-muted-foreground">Versión vigente</dt><dd className="font-semibold text-foreground">{active.version}</dd></div>
                        <div><dt className="text-muted-foreground">Última actualización</dt><dd className="font-semibold text-foreground">{formatDateTime(active.effectiveAt)}</dd></div>
                        <div>
                            <dt className="text-muted-foreground">Publicada</dt>
                            <dd className="font-semibold text-foreground">{active.publishedFromAdmin ? `Desde /admin${active.publishedBy ? ` por ${active.publishedBy}` : ""}` : "Con el código (migración)"}</dd>
                        </div>
                    </dl>
                ) : (
                    <p className="text-sm text-red-700">No tiene una versión vigente en {ENVIRONMENT_LABEL}.</p>
                )}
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

/**
 * /admin → Legal (decisión del dueño, 2026-12-23): ver y editar los textos legales que aceptan los clientes.
 * Cada guardado publica una versión nueva al instante en el entorno de esta app y archiva la anterior.
 */
export const LegalDocumentsPanel = () => {
    const documents = useQuery({ queryKey: LEGAL_DOCUMENTS_QUERY_KEY, queryFn: listLegalDocuments });
    const [editing, setEditing] = useState<LegalDocumentEntry | null>(null);
    const [viewing, setViewing] = useState<{ entry: LegalDocumentEntry; version: TermsVersionSummary } | null>(null);

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-[#DFDDED] bg-white p-4 text-sm leading-6 text-[#5F6F8C]">
                Lo que guardes aquí se publica <strong className="text-[#071D4F]">al instante en {ENVIRONMENT_LABEL}</strong>, con
                tu código de doble autenticación. Cada cambio crea una versión nueva y la anterior queda archivada: es la
                evidencia de lo que aceptó cada cliente.
            </div>
            {documents.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Cargando documentos…</p>}
            {documents.error && <p className="text-sm text-red-700">{documents.error instanceof Error ? documents.error.message : "No se pudieron cargar los documentos."}</p>}
            {documents.data?.documents.map((entry) => (
                <LegalDocumentCard
                    key={entry.code}
                    entry={entry}
                    onEdit={() => setEditing(entry)}
                    onView={(version) => setViewing({ entry, version })}
                />
            ))}
            {editing && <TermsDocumentEditorDialog key={editing.active?.id ?? editing.code} entry={editing} onClose={() => setEditing(null)} />}
            {viewing && <VersionViewer entry={viewing.entry} version={viewing.version} onClose={() => setViewing(null)} />}
        </div>
    );
};
