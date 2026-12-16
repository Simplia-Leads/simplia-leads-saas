import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useLeadImportBulkUpload } from "../hooks/useLeadImportBulkUpload";
import { downloadLeadImportTemplate } from "../model/leadImportTemplate";
import { LEAD_IMPORT_MAX_FILE_SIZE_BYTES, LEAD_IMPORT_MAX_ROWS } from "../domain/leadImportTypes";

interface LeadImportBulkPanelProps {
    callingCode: string;
    onSuccess?: () => void;
    onClose: () => void;
}

const STATUS_LABEL: Record<string, string> = {
    created: "Nuevo",
    updated: "Actualizado",
    moved: "Pasó a Leads por atender",
    approval: "En aprobación",
    skipped: "Sin cambios",
    failed: "Con error",
};

export function LeadImportBulkPanel({ callingCode, onSuccess, onClose }: LeadImportBulkPanelProps) {
    const bulk = useLeadImportBulkUpload(callingCode, onSuccess);
    const problems = bulk.results.filter((row) => row.status === "failed" || row.status === "skipped");

    return (
        <div className="space-y-5 py-2">
            {bulk.step === "upload" && (
                <div className="space-y-4">
                    <Alert>
                        <FileSpreadsheet className="h-4 w-4" />
                        <AlertTitle>Importa varios leads de una vez</AlertTitle>
                        <AlertDescription>
                            Descarga la plantilla, complétala y súbela. Cada fila debe traer el asesor que la atenderá, el
                            canal, la última interacción y un teléfono o un correo. Una fila con un dato obligatorio vacío o
                            inválido no se carga, pero el resto del archivo sigue adelante. Máximo {LEAD_IMPORT_MAX_ROWS} filas
                            y {Math.round(LEAD_IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB por archivo.
                        </AlertDescription>
                    </Alert>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <Button type="button" variant="outline" className="gap-2" onClick={() => downloadLeadImportTemplate(bulk.bulkMembers)}>
                            <Download className="h-4 w-4" />
                            Descargar plantilla
                        </Button>
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed px-4 py-2 text-sm font-medium hover:bg-muted/40">
                            {bulk.loadingFile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                            Subir archivo completado
                            <input
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                className="hidden"
                                disabled={bulk.loadingFile}
                                onChange={bulk.handleFileChange}
                            />
                        </label>
                    </div>

                    {bulk.goesToApproval && (
                        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            Estos leads no entran al momento: un administrador los revisa en Aprobaciones y, cuando los aprueba,
                            quedan en Leads por atender del asesor elegido.
                        </p>
                    )}
                </div>
            )}

            {bulk.step === "preview" && bulk.parsed && (
                <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-lg border bg-muted/20 p-3">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">Filas en el archivo</p>
                            <p className="text-2xl font-bold">{bulk.parsed.totalRows}</p>
                        </div>
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                            <p className="text-[10px] font-bold uppercase text-emerald-700">Válidas</p>
                            <p className="text-2xl font-bold text-emerald-700">{bulk.validRows.length}</p>
                        </div>
                        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                            <p className="text-[10px] font-bold uppercase text-rose-700">Con error</p>
                            <p className="text-2xl font-bold text-rose-700">{bulk.invalidRows.length}</p>
                        </div>
                    </div>

                    {bulk.invalidRows.length > 0 && (
                        <div className="max-h-56 overflow-y-auto rounded-lg border">
                            <table className="w-full text-left text-xs">
                                <thead className="sticky top-0 bg-muted/60">
                                    <tr>
                                        <th className="px-3 py-2">Fila</th>
                                        <th className="px-3 py-2">Nombre</th>
                                        <th className="px-3 py-2">Motivo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bulk.invalidRows.map((row) => (
                                        <tr key={row.rowNumber} className="border-t">
                                            <td className="px-3 py-2 font-semibold">{row.rowNumber}</td>
                                            <td className="px-3 py-2">{row.values.nombre || "—"}</td>
                                            <td className="px-3 py-2 text-rose-700">{row.errors.join(" ")}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {bulk.validRows.length === 0 ? (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Ninguna fila quedó lista para importar</AlertTitle>
                            <AlertDescription>Corrige los errores de arriba y vuelve a subir el archivo.</AlertDescription>
                        </Alert>
                    ) : (
                        <Alert className="border-emerald-200 bg-emerald-50/70">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            <AlertTitle className="text-emerald-900">
                                {bulk.goesToApproval ? "Listo para enviar" : "Listo para importar"} {bulk.validRows.length} leads
                            </AlertTitle>
                            <AlertDescription className="text-emerald-900">
                                Las {bulk.invalidRows.length} filas con error no se cargarán.{" "}
                                {bulk.goesToApproval
                                    ? "Se enviarán a aprobación."
                                    : "Los leads nuevos entran a Leads por atender de su asesor; los que ya existían se reconocen por teléfono o correo y no se duplican."}
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="outline" onClick={bulk.reset}>Subir otro archivo</Button>
                        <Button type="button" disabled={bulk.validRows.length === 0} onClick={bulk.handleProcess}>
                            {bulk.goesToApproval ? "Enviar a aprobación" : "Importar"} {bulk.validRows.length} leads
                        </Button>
                    </div>
                </div>
            )}

            {(bulk.step === "processing" || bulk.step === "done") && bulk.parsed && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-muted/20 p-4">
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold">{bulk.step === "processing" ? "Procesando…" : "Carga terminada"}</span>
                            <span className="text-muted-foreground">{bulk.processedCount} de {bulk.validRows.length}</span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${bulk.validRows.length ? (bulk.processedCount / bulk.validRows.length) * 100 : 0}%` }}
                            />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-4 text-xs">
                            {bulk.importedCount > 0 && <span className="text-emerald-700">{bulk.importedCount} importados</span>}
                            {bulk.approvalCount > 0 && <span className="text-amber-700">{bulk.approvalCount} enviados a aprobación</span>}
                            {bulk.skippedCount > 0 && <span className="text-muted-foreground">{bulk.skippedCount} sin cambios</span>}
                            {bulk.failedCount > 0 && <span className="text-rose-700">{bulk.failedCount} con error</span>}
                        </div>
                    </div>

                    {bulk.step === "done" && problems.length > 0 && (
                        <div className="max-h-48 overflow-y-auto rounded-lg border">
                            <table className="w-full text-left text-xs">
                                <thead className="sticky top-0 bg-muted/60">
                                    <tr>
                                        <th className="px-3 py-2">Fila</th>
                                        <th className="px-3 py-2">Nombre</th>
                                        <th className="px-3 py-2">Resultado</th>
                                        <th className="px-3 py-2">Motivo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {problems.map((row) => (
                                        <tr key={row.rowNumber} className="border-t">
                                            <td className="px-3 py-2 font-semibold">{row.rowNumber}</td>
                                            <td className="px-3 py-2">{row.values.nombre || "—"}</td>
                                            <td className="px-3 py-2">{STATUS_LABEL[row.status]}</td>
                                            <td className={row.status === "failed" ? "px-3 py-2 text-rose-700" : "px-3 py-2 text-muted-foreground"}>{row.detail}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {bulk.step === "done" && (
                        <div className="flex justify-end gap-2 border-t pt-4">
                            <Button type="button" variant="outline" onClick={bulk.reset}>Subir otro archivo</Button>
                            <Button type="button" onClick={onClose}>Cerrar</Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
