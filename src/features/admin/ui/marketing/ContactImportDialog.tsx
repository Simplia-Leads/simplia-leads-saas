import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Download, FileWarning, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
    CONTACT_IMPORT_TARGETS,
    MAX_CONTACT_IMPORT_ROWS,
    buildContactImportPreview,
    createDefaultContactImportMapping,
    type ContactImportMapping,
    type ContactImportPreview,
} from "@/domain/marketing/contactImport";
import { bulkImportContacts, listContactSources, type ContactImportSummary } from "@/infrastructure/supabase/MarketingClient";

/** Ruta pública estática, sin versión en el nombre a propósito — mismo patrón que Plantilla_Catalogo_SimpliaLeads.xlsx (CatalogEditor.tsx). */
const TEMPLATE_URL = "/plantillas/Plantilla_Contactos_Marketing_SimpliaLeads.xlsx";

type WizardStep = "file" | "mapping" | "preview" | "done";

interface ParsedFile {
    fileName: string;
    headerRowIndex: number;
    columns: { id: string; index: number; header: string; normalizedHeader: string; sampleValues: string[] }[];
    rows: unknown[][];
}

const OUTCOME_LABEL: Record<string, string> = {
    invalid_email: "Correo con formato inválido",
    missing_email: "Sin correo",
    duplicate_in_file: "Correo repetido dentro del mismo archivo",
};

export const ContactImportDialog = ({ open, onOpenChange, onImported }: { open: boolean; onOpenChange: (open: boolean) => void; onImported: () => void }) => {
    const [step, setStep] = useState<WizardStep>("file");
    const [sourceId, setSourceId] = useState<string>("");
    const [parsing, setParsing] = useState(false);
    const [parsed, setParsed] = useState<ParsedFile | null>(null);
    const [mapping, setMapping] = useState<ContactImportMapping>({});
    const [result, setResult] = useState<ContactImportSummary | null>(null);

    const sourcesQuery = useQuery({ queryKey: ["marketing", "contact-sources"], queryFn: listContactSources });

    const preview: ContactImportPreview | null = useMemo(() => {
        if (!parsed) return null;
        return buildContactImportPreview(parsed.rows, parsed.columns, mapping, parsed.headerRowIndex);
    }, [parsed, mapping]);

    const reset = () => { setStep("file"); setSourceId(""); setParsed(null); setMapping({}); setResult(null); };
    const close = () => { onOpenChange(false); reset(); };

    const handleFile = async (file: File) => {
        setParsing(true);
        try {
            // Carga diferida: xlsx pesa ~490 kB y hoy no forma parte del
            // bundle de /admin. Se descarga solo al abrir este diálogo, no
            // al entrar a Marketing — `readLeadImportFile` ya resuelve la
            // parte difícil (encoding CSV, detección de cabecera, columnas
            // con muestras), reutilizado igual que ya hacen
            // ManualSaleDialog.tsx/ManualSaleRepository.ts fuera del wizard
            // de leads.
            const { readLeadImportFile } = await import("@/features/import/model/importParser");
            const parsedFile = await readLeadImportFile(file);
            const columns = parsedFile.columns.map((c) => ({ id: c.id, index: c.index, header: c.header, normalizedHeader: c.normalizedHeader, sampleValues: c.sampleValues }));
            setParsed({ fileName: parsedFile.fileName, headerRowIndex: parsedFile.headerRowIndex, columns, rows: parsedFile.rows });
            setMapping(createDefaultContactImportMapping(columns));
            setStep("mapping");
        } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo leer el archivo.");
        } finally {
            setParsing(false);
        }
    };

    const importMutation = useMutation({
        mutationFn: () => {
            if (!preview) throw new Error("No hay datos para importar.");
            return bulkImportContacts(
                sourceId,
                preview.validRows.map((row) => ({
                    email: row.email,
                    firstName: row.firstName ?? undefined,
                    lastName: row.lastName ?? undefined,
                    companyName: row.companyName ?? undefined,
                    tags: row.tags.length ? row.tags : undefined,
                    notes: row.notes ?? undefined,
                })),
            );
        },
        onSuccess: (summary) => { setResult(summary); setStep("done"); onImported(); },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo importar."),
    });

    const canGoToPreview = Boolean(mapping.email);

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Importar contactos</DialogTitle>
                    <DialogDescription>
                        {step === "file" && "Sube un archivo Excel (.xlsx) o CSV con tus contactos."}
                        {step === "mapping" && "Confirma qué columna de tu archivo corresponde a cada dato."}
                        {step === "preview" && "Revisa cuántos contactos se van a crear o actualizar antes de confirmar."}
                        {step === "done" && "Importación terminada."}
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                    {step === "file" && (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label>Fuente de estos contactos</Label>
                                <Select value={sourceId} onValueChange={setSourceId}>
                                    <SelectTrigger><SelectValue placeholder="Selecciona una fuente" /></SelectTrigger>
                                    <SelectContent>
                                        {sourcesQuery.data?.map((s) => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            </div>
                            <a href={TEMPLATE_URL} download className="inline-flex items-center gap-2 text-sm text-primary underline underline-offset-2">
                                <Download className="h-4 w-4" />Descargar la plantilla de Excel
                            </a>
                            <div className="rounded-lg border border-dashed border-border p-6 text-center">
                                <input
                                    id="contact-import-file"
                                    type="file"
                                    accept=".csv,.xlsx,.xls"
                                    className="hidden"
                                    disabled={!sourceId || parsing}
                                    onChange={(e) => { const file = e.target.files?.[0]; if (file) void handleFile(file); }}
                                />
                                <Label htmlFor="contact-import-file" className={!sourceId ? "cursor-not-allowed opacity-50" : "cursor-pointer"}>
                                    {parsing ? (
                                        <span className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Leyendo archivo...</span>
                                    ) : (
                                        <span className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
                                            <Upload className="h-6 w-6" />
                                            {sourceId ? "Haz clic para elegir un archivo (.xlsx, .xls o .csv)" : "Primero elige una fuente"}
                                        </span>
                                    )}
                                </Label>
                            </div>
                            <p className="text-xs text-muted-foreground">Máximo {MAX_CONTACT_IMPORT_ROWS.toLocaleString("es-EC")} contactos por archivo. Sólo el correo es obligatorio.</p>
                        </div>
                    )}

                    {step === "mapping" && parsed && (
                        <div className="space-y-3">
                            <p className="text-xs text-muted-foreground">Archivo: <span className="font-medium text-foreground">{parsed.fileName}</span> · {parsed.rows.length} filas detectadas.</p>
                            {CONTACT_IMPORT_TARGETS.map((target) => (
                                <div key={target.field} className="grid grid-cols-[140px_1fr] items-start gap-3">
                                    <div className="pt-2">
                                        <Label className="text-sm">{target.label}{target.required && <span className="text-destructive"> *</span>}</Label>
                                        <p className="text-[11px] text-muted-foreground">{target.description}</p>
                                    </div>
                                    <Select value={mapping[target.field] ?? "__none__"} onValueChange={(value) => setMapping((prev) => ({ ...prev, [target.field]: value === "__none__" ? null : value }))}>
                                        <SelectTrigger><SelectValue placeholder="No mapear" /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="__none__">No mapear</SelectItem>
                                            {parsed.columns.map((c) => <SelectItem key={c.id} value={c.id}>{c.header}{c.sampleValues[0] ? ` (ej: ${c.sampleValues[0]})` : ""}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            ))}
                        </div>
                    )}

                    {step === "preview" && preview && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center dark:border-emerald-900 dark:bg-emerald-950">
                                    <p className="text-lg font-semibold text-emerald-700 dark:text-emerald-400">{preview.counts.ok}</p>
                                    <p className="text-[10px] uppercase text-muted-foreground">Se van a importar</p>
                                </div>
                                {(["missing_email", "invalid_email", "duplicate_in_file"] as const).map((key) => (
                                    <div key={key} className="rounded-lg border p-3 text-center">
                                        <p className="text-lg font-semibold">{preview.counts[key]}</p>
                                        <p className="text-[10px] uppercase text-muted-foreground">{OUTCOME_LABEL[key]}</p>
                                    </div>
                                ))}
                            </div>
                            {preview.exceedsMaxRows && (
                                <p className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                                    <FileWarning className="h-4 w-4 shrink-0" />Este archivo supera el máximo de {MAX_CONTACT_IMPORT_ROWS.toLocaleString("es-EC")} — divídelo en lotes más pequeños.
                                </p>
                            )}
                            {preview.rows.some((r) => r.outcome !== "ok") && (
                                <div>
                                    <p className="mb-2 text-xs font-medium">Filas con problema (no se importan)</p>
                                    <Table>
                                        <TableHeader><TableRow><TableHead>Fila</TableHead><TableHead>Correo</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
                                        <TableBody>
                                            {preview.rows.filter((r) => r.outcome !== "ok").slice(0, 20).map((r) => (
                                                <TableRow key={r.rowNumber}>
                                                    <TableCell className="text-xs">{r.rowNumber}</TableCell>
                                                    <TableCell className="font-mono text-xs">{r.email || "(vacío)"}</TableCell>
                                                    <TableCell className="text-xs">{OUTCOME_LABEL[r.outcome]}</TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            )}
                        </div>
                    )}

                    {step === "done" && result && (
                        <div className="space-y-4">
                            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-5 w-5" />
                                <p className="text-sm font-medium">Importación terminada.</p>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div className="rounded-lg border p-3 text-center"><p className="text-lg font-semibold">{result.created}</p><p className="text-[10px] uppercase text-muted-foreground">Nuevos</p></div>
                                <div className="rounded-lg border p-3 text-center"><p className="text-lg font-semibold">{result.updated}</p><p className="text-[10px] uppercase text-muted-foreground">Actualizados</p></div>
                                <div className="rounded-lg border p-3 text-center"><p className="text-lg font-semibold">{result.suppressed}</p><p className="text-[10px] uppercase text-muted-foreground">Ya dados de baja</p></div>
                            </div>
                            {result.suppressed > 0 && <p className="text-xs text-muted-foreground">Los contactos dados de baja no se reactivan importando — hay que quitarlos de la supresión a mano si de verdad quieren volver a recibir correo.</p>}
                            {result.error > 0 && <Badge variant="destructive">{result.error} fila(s) con error real de base de datos</Badge>}
                        </div>
                    )}
                </div>

                <DialogFooter>
                    {step === "mapping" && <Button variant="outline" onClick={() => setStep("file")}>Atrás</Button>}
                    {step === "mapping" && <Button disabled={!canGoToPreview} onClick={() => setStep("preview")}>Siguiente</Button>}
                    {step === "preview" && <Button variant="outline" onClick={() => setStep("mapping")}>Atrás</Button>}
                    {step === "preview" && (
                        <Button disabled={!preview?.validRows.length || preview.exceedsMaxRows || importMutation.isPending} onClick={() => importMutation.mutate()}>
                            {importMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Importar {preview?.validRows.length ?? 0} contacto(s)
                        </Button>
                    )}
                    {step === "done" && <Button onClick={close}>Cerrar</Button>}
                    {step === "file" && <Button variant="outline" onClick={close}>Cancelar</Button>}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default ContactImportDialog;
