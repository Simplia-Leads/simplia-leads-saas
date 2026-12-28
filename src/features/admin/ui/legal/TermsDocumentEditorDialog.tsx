import { useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Bold, Eye, Heading1, Heading2, List, ListOrdered, Loader2, Pilcrow, Save, Type } from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { TERMS_ACCEPTANCE_CHECKBOX_TEXT } from "@/domain/billing/termsAcceptance";
import { nextTermsVersionAfter, termsDraftError, termsDraftWarnings } from "@/domain/legal/termsEditor";
import { APP_ENVIRONMENT } from "@/lib/appEnvironment";
import {
    LEGAL_DOCUMENTS_QUERY_KEY,
    publishTermsDocument,
    publishTermsStepUpPayload,
    type LegalDocumentEntry,
    type PublishTermsInput,
} from "@/infrastructure/supabase/LegalDocumentsAdminClient";
import { StepUpDialog } from "@/features/admin/ui/security/StepUpDialog";
import { formatLines, insertParagraphBreak, toggleBold, type LineFormat, type TextSelection } from "../../model/termsEditorFormatting";
import { TermsDocumentPreview } from "./TermsDocumentPreview";

const ENVIRONMENT_LABEL = APP_ENVIRONMENT === "staging" ? "el entorno de pruebas" : "producción";
/** El otro entorno, al que se copia lo que se publica aquí (pruebas y producción, siempre iguales). */
const PEER_LABEL = APP_ENVIRONMENT === "staging" ? "producción" : "pruebas";

interface ToolbarButtonProps {
    label: string;
    help: string;
    icon: ReactNode;
    onClick: () => void;
}

const ToolbarButton = ({ label, help, icon, onClick }: ToolbarButtonProps) => (
    <Tooltip>
        <TooltipTrigger asChild>
            <Button type="button" variant="outline" size="sm" onClick={onClick} aria-label={label} className="gap-1.5">
                {icon}
                <span className="hidden lg:inline">{label}</span>
            </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs text-xs leading-5">{help}</TooltipContent>
    </Tooltip>
);

interface TermsDocumentEditorDialogProps {
    entry: LegalDocumentEntry;
    onClose: () => void;
}

/**
 * Editar un texto legal (decisión del dueño, 2026-12-23). Guardar → «¿Estás seguro?» → código 2FA → se publica una
 * versión nueva al instante en el entorno de esta app y se copia al otro; la anterior queda archivada, nunca se
 * sobrescribe. Nunca se avisa a los clientes.
 */
export const TermsDocumentEditorDialog = ({ entry, onClose }: TermsDocumentEditorDialogProps) => {
    const queryClient = useQueryClient();
    const active = entry.active;
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [title, setTitle] = useState(active?.title ?? entry.label);
    // La siguiente de la mayor entre los dos entornos: la misma versión no puede tener dos textos.
    const [version, setVersion] = useState(nextTermsVersionAfter(active?.version, entry.peer?.version));
    const [reason, setReason] = useState("");
    const [contentMd, setContentMd] = useState(active?.contentMd ?? "");
    const [tab, setTab] = useState<"edit" | "preview">("edit");
    const [confirming, setConfirming] = useState(false);
    const [pending, setPending] = useState<PublishTermsInput | null>(null);

    const current = useMemo(
        () => ({ version: active?.version ?? "0", title: active?.title ?? "", contentMd: active?.contentMd ?? "" }),
        [active],
    );
    const draft = { code: entry.code, version, title, contentMd, reason };
    const error = active ? termsDraftError(draft, current, TERMS_ACCEPTANCE_CHECKBOX_TEXT) : "Este documento no tiene una versión vigente.";
    const warnings = termsDraftWarnings({ contentMd }, current);
    const dirty = contentMd !== current.contentMd || title !== current.title;

    const publish = useMutation({
        mutationFn: ({ input, challengeId }: { input: PublishTermsInput; challengeId: string }) => publishTermsDocument(input, challengeId),
        onSuccess: (result) => {
            if (result.copy && !result.copy.ok) {
                toast.warning(
                    `Publicada la versión ${result.version} en ${ENVIRONMENT_LABEL}, pero no se copió a ${PEER_LABEL}: ${result.copy.message ?? "no respondió"}. Cuando se pueda, usa «Copiar a ${PEER_LABEL}» en la tarjeta del documento.`,
                    { duration: 15000 },
                );
            } else {
                toast.success(`Publicada la versión ${result.version}. Ya rige en ${ENVIRONMENT_LABEL} y en ${PEER_LABEL}.`);
            }
            void queryClient.invalidateQueries({ queryKey: LEGAL_DOCUMENTS_QUERY_KEY });
            setPending(null);
            onClose();
        },
        onError: (err: unknown) => {
            setPending(null);
            toast.error(err instanceof Error ? err.message : "No se pudo publicar la versión.");
        },
    });

    const apply = (transform: (selection: TextSelection) => TextSelection) => {
        const area = textareaRef.current;
        const selection = { text: contentMd, start: area?.selectionStart ?? contentMd.length, end: area?.selectionEnd ?? contentMd.length };
        const next = transform(selection);
        setContentMd(next.text);
        requestAnimationFrame(() => {
            if (!textareaRef.current) return;
            textareaRef.current.focus();
            textareaRef.current.setSelectionRange(next.start, next.end);
        });
    };
    const lineFormat = (format: LineFormat) => apply((selection) => formatLines(selection, format));

    const requestClose = () => {
        if (publish.isPending) return;
        if (dirty && !window.confirm("¿Salir sin guardar? Se perderán los cambios.")) return;
        onClose();
    };

    const startSave = () => {
        if (error) {
            toast.error(error);
            return;
        }
        setConfirming(true);
    };

    return (
        <TooltipProvider delayDuration={200}>
            <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
                <DialogContent className="flex max-h-[94dvh] max-w-6xl flex-col gap-0 overflow-hidden p-0">
                    <DialogHeader className="space-y-2 border-b px-6 py-4 text-left">
                        <div className="flex flex-wrap items-center gap-2">
                            <DialogTitle className="font-display text-xl text-[#071D4F]">Editar: {entry.label}</DialogTitle>
                            <Badge variant="outline">{entry.controlCode}</Badge>
                            <Badge className={APP_ENVIRONMENT === "staging" ? "bg-amber-100 text-amber-900 hover:bg-amber-100" : "bg-red-100 text-red-800 hover:bg-red-100"}>
                                Se publica en {ENVIRONMENT_LABEL} y se copia a {PEER_LABEL}
                            </Badge>
                        </div>
                        <DialogDescription>
                            Versión vigente {active?.version ?? "—"}. Al guardar se publica una versión nueva al instante, aquí y en
                            {" "}{PEER_LABEL}, sin avisar a los clientes; la anterior queda archivada como evidencia de lo que
                            aceptaron. Se muestra en: {entry.shownIn}.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3 border-b bg-muted/30 px-6 py-3 md:grid-cols-[1fr_120px_1fr]">
                        <div className="space-y-1">
                            <Label htmlFor="terms-title">Título</Label>
                            <Input id="terms-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="terms-version">Versión nueva</Label>
                            <Input id="terms-version" value={version} onChange={(event) => setVersion(event.target.value)} maxLength={11} />
                        </div>
                        <div className="space-y-1">
                            <Label htmlFor="terms-reason">Qué cambió (queda en la auditoría)</Label>
                            <Input
                                id="terms-reason"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                maxLength={500}
                                placeholder="Ej.: se aclara la sección 13 sobre el cobro de SQLs"
                            />
                        </div>
                    </div>

                    <Tabs value={tab} onValueChange={(value) => setTab(value as "edit" | "preview")} className="flex min-h-0 flex-1 flex-col">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-6 py-2">
                            <TabsList>
                                <TabsTrigger value="edit"><Type className="mr-1.5 h-4 w-4" />Editar</TabsTrigger>
                                <TabsTrigger value="preview"><Eye className="mr-1.5 h-4 w-4" />Vista previa</TabsTrigger>
                            </TabsList>
                            {tab === "edit" && (
                                <div className="flex flex-wrap gap-1.5">
                                    <ToolbarButton label="Negrita" icon={<Bold className="h-4 w-4" />} onClick={() => apply(toggleBold)}
                                        help="Selecciona palabras y pulsa aquí: quedan entre ** ** y el cliente las ve en negrita. Pulsa otra vez para quitarla." />
                                    <ToolbarButton label="Título de sección" icon={<Heading2 className="h-4 w-4" />} onClick={() => lineFormat("section")}
                                        help="Convierte la línea en un título de sección (empieza con «## »). En los contratos se escribe «## 7. Nombre de la sección»." />
                                    <ToolbarButton label="Título principal" icon={<Heading1 className="h-4 w-4" />} onClick={() => lineFormat("title")}
                                        help="Un título más grande (empieza con «# »). Úsalo para bloques especiales, no para cada sección." />
                                    <ToolbarButton label="Lista numerada" icon={<ListOrdered className="h-4 w-4" />} onClick={() => lineFormat("numbered")}
                                        help="Cada línea seleccionada pasa a ser un punto numerado (1., 2., 3.…)." />
                                    <ToolbarButton label="Viñetas" icon={<List className="h-4 w-4" />} onClick={() => lineFormat("bullet")}
                                        help="Cada línea seleccionada pasa a ser un punto de lista (empieza con «- »)." />
                                    <ToolbarButton label="Texto normal" icon={<Pilcrow className="h-4 w-4" />} onClick={() => lineFormat("paragraph")}
                                        help="Quita el formato de título o de lista de las líneas seleccionadas." />
                                    <ToolbarButton label="Párrafo nuevo" icon={<Pilcrow className="h-4 w-4 rotate-180" />} onClick={() => apply(insertParagraphBreak)}
                                        help="Separa el texto en un párrafo nuevo desde el cursor. Un solo salto de línea no basta: hace falta una línea en blanco." />
                                </div>
                            )}
                        </div>

                        <TabsContent value="edit" className="mt-0 min-h-0 flex-1 overflow-y-auto px-6 py-4">
                            <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
                                <Textarea
                                    ref={textareaRef}
                                    value={contentMd}
                                    onChange={(event) => setContentMd(event.target.value)}
                                    spellCheck
                                    className="min-h-[52dvh] resize-y font-mono text-[13px] leading-6"
                                    aria-label="Texto del documento"
                                />
                                <aside className="space-y-3 rounded-lg border bg-muted/30 p-4 text-xs leading-5 text-muted-foreground">
                                    <p className="font-semibold text-foreground">Cómo se escribe</p>
                                    <p><code className="rounded bg-white px-1">**texto**</code> → <strong className="text-foreground">texto</strong> en negrita.</p>
                                    <p><code className="rounded bg-white px-1">## 7. Pagos</code> → título de sección.</p>
                                    <p><code className="rounded bg-white px-1">1. </code> o <code className="rounded bg-white px-1">- </code> al inicio → punto de lista.</p>
                                    <p>Una <strong className="text-foreground">línea en blanco</strong> separa un párrafo del siguiente.</p>
                                    <p>Pasa a <strong className="text-foreground">Vista previa</strong> para ver exactamente cómo lo verá el cliente.</p>
                                    {entry.requiresCheckoutPhrase && (
                                        <p className="rounded-md border border-amber-200 bg-amber-50 p-2 text-amber-900">
                                            Este contrato debe conservar, al pie de la letra, la frase de la casilla del checkout: es la evidencia de lo que el cliente aceptó.
                                        </p>
                                    )}
                                </aside>
                            </div>
                        </TabsContent>

                        <TabsContent value="preview" className="mt-0 min-h-0 flex-1 overflow-y-auto bg-muted/50 px-4">
                            <TermsDocumentPreview
                                document={entry}
                                title={title}
                                version={version}
                                contentMd={contentMd}
                                effectiveAt={new Date().toISOString()}
                            />
                        </TabsContent>
                    </Tabs>

                    {(error || warnings.length > 0) && (
                        <div className="space-y-1 border-t bg-white px-6 py-2 text-sm">
                            {error && dirty && <p className="flex items-center gap-2 text-red-700"><AlertTriangle className="h-4 w-4" />{error}</p>}
                            {warnings.map((warning) => (
                                <p key={warning} className="flex items-center gap-2 text-amber-700"><AlertTriangle className="h-4 w-4" />{warning}</p>
                            ))}
                        </div>
                    )}

                    <DialogFooter className="gap-2 border-t bg-white px-6 py-3 sm:justify-between">
                        <Button type="button" variant="outline" onClick={() => setTab(tab === "edit" ? "preview" : "edit")}>
                            {tab === "edit" ? <><Eye className="mr-2 h-4 w-4" />Vista previa</> : <><Type className="mr-2 h-4 w-4" />Seguir editando</>}
                        </Button>
                        <div className="flex gap-2">
                            <Button type="button" variant="ghost" onClick={requestClose} disabled={publish.isPending}>Cancelar</Button>
                            <Button type="button" onClick={startSave} disabled={publish.isPending || !dirty}>
                                {publish.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                Guardar y publicar
                            </Button>
                        </div>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>¿Estás seguro de guardar los cambios?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Se publica la versión {version} de «{entry.label}» al instante en {ENVIRONMENT_LABEL} y se copia a
                            {" "}{PEER_LABEL}: desde ahora es el texto que leen los clientes en los dos. No se les avisa. La versión
                            {" "}{current.version} queda archivada. Después te pediremos tu código de doble autenticación.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => {
                                if (!active) return;
                                setPending({ code: entry.code, baseDocumentId: active.id, version, title, contentMd, reason });
                            }}
                        >
                            Sí, guardar
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {pending && (
                <StepUpDialog
                    open={Boolean(pending)}
                    onOpenChange={(open) => { if (!open && !publish.isPending) setPending(null); }}
                    title="Confirma con tu código de doble autenticación"
                    description={`Publicar la versión ${pending.version} de «${entry.label}» en ${ENVIRONMENT_LABEL} y copiarla a ${PEER_LABEL}.`}
                    target={{
                        actionType: "publish_terms_document",
                        resourceType: "terms_document",
                        resourceId: pending.code,
                        payload: publishTermsStepUpPayload(pending),
                    }}
                    onVerified={(challengeId) => publish.mutate({ input: pending, challengeId })}
                />
            )}
        </TooltipProvider>
    );
};
