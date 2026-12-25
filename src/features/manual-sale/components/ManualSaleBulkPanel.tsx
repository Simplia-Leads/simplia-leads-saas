import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { downloadManualSaleBulkTemplate } from "../model/manualSaleBulkTemplate";
import { useManualSaleBulkUpload } from "../hooks/useManualSaleBulkUpload";
import { MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES, MANUAL_SALE_BULK_MAX_ROWS } from "../domain/manualSaleBulkTypes";

interface ManualSaleBulkPanelProps {
    onSuccess?: () => void;
    onClose: () => void;
}

export function ManualSaleBulkPanel({ onSuccess, onClose }: ManualSaleBulkPanelProps) {
    const bulk = useManualSaleBulkUpload(onSuccess);

    return (
        <div className="space-y-5 py-2">
            {bulk.step === "upload" && (
                <div className="space-y-4">
                    <Alert>
                        <FileSpreadsheet className="h-4 w-4" />
                        <AlertTitle>Carga varias ventas de una vez</AlertTitle>
                        <AlertDescription>
                            Descarga la plantilla, complétala y súbela. Cada fila se valida antes de guardar: una fila
                            con un dato obligatorio vacío o inválido no se carga, pero el resto del archivo sigue
                            adelante. La columna «Responsable» es obligatoria: escribe a una persona del equipo (la hoja «Equipo» de la plantilla
                            las lista). Máximo {MANUAL_SALE_BULK_MAX_ROWS} filas y {Math.round(MANUAL_SALE_BULK_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB por archivo.
                        </AlertDescription>
                    </Alert>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <Button type="button" variant="outline" className="gap-2" onClick={() => downloadManualSaleBulkTemplate(bulk.bulkMembers)}>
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
                            Estas ventas no se guardan al momento: un administrador las revisa en Aprobaciones y, cuando las
                            aprueba, quedan registradas.
                        </p>
                    )}

                    <p className="text-xs text-muted-foreground">
                        Si el negocio tiene Meta CAPI conectado, cada venta guardada se envía a Meta como «venta» al
                        momento, en un solo envío por tanda (y, si pasa por aprobación, cuando un administrador la aprueba).
                    </p>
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
                                            <td className="px-3 py-2">{row.values.nombre_completo || "—"}</td>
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
                            <AlertTitle>Ninguna fila quedó lista para guardar</AlertTitle>
                            <AlertDescription>Corrige los errores de arriba y vuelve a subir el archivo.</AlertDescription>
                        </Alert>
                    ) : (
                        <Alert className="border-emerald-200 bg-emerald-50/70">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            <AlertTitle className="text-emerald-900">{bulk.goesToApproval ? "Listo para enviar" : "Listo para guardar"} {bulk.validRows.length} ventas</AlertTitle>
                            <AlertDescription className="text-emerald-900">
                                Las {bulk.invalidRows.length} filas con error no se cargarán. {bulk.goesToApproval
                                    ? "Se enviarán a aprobación y sumarán al dashboard cuando un administrador las apruebe."
                                    : "Sumarán directamente al dashboard."}
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="outline" onClick={bulk.reset}>Subir otro archivo</Button>
                        <Button
                            type="button"
                            className="bg-emerald-600 font-bold text-white hover:bg-emerald-700"
                            disabled={bulk.validRows.length === 0}
                            onClick={bulk.handleProcess}
                        >
                            {bulk.goesToApproval ? "Enviar a aprobación" : "Confirmar y guardar"} {bulk.validRows.length} ventas
                        </Button>
                    </div>
                </div>
            )}

            {(bulk.step === "processing" || bulk.step === "done") && bulk.parsed && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-muted/20 p-4">
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold">
                                {bulk.step === "processing" ? "Procesando…" : "Carga terminada"}
                            </span>
                            <span className="text-muted-foreground">
                                {bulk.processedCount} de {bulk.validRows.length}
                            </span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full bg-emerald-600 transition-all"
                                style={{ width: `${bulk.validRows.length ? (bulk.processedCount / bulk.validRows.length) * 100 : 0}%` }}
                            />
                        </div>
                        <div className="mt-3 flex gap-4 text-xs">
                            {bulk.savedCount > 0 && <span className="text-emerald-700">{bulk.savedCount} guardadas</span>}
                            {bulk.approvalCount > 0 && <span className="text-amber-700">{bulk.approvalCount} enviadas a aprobación</span>}
                            {bulk.skippedCount > 0 && <span className="text-muted-foreground">{bulk.skippedCount} sin cambios</span>}
                            {bulk.failedCount > 0 && <span className="text-rose-700">{bulk.failedCount} con error</span>}
                        </div>
                    </div>

                    {bulk.step === "done" && bulk.failedCount + bulk.skippedCount > 0 && (
                        <div className="max-h-48 overflow-y-auto rounded-lg border">
                            <table className="w-full text-left text-xs">
                                <thead className="sticky top-0 bg-muted/60">
                                    <tr>
                                        <th className="px-3 py-2">Fila</th>
                                        <th className="px-3 py-2">Nombre</th>
                                        <th className="px-3 py-2">Motivo</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bulk.results.filter((row) => row.status === "failed" || row.status === "skipped").map((row) => (
                                        <tr key={row.rowNumber} className="border-t">
                                            <td className="px-3 py-2 font-semibold">{row.rowNumber}</td>
                                            <td className="px-3 py-2">{row.values.nombre_completo || "—"}</td>
                                            <td className={row.status === "failed" ? "px-3 py-2 text-rose-700" : "px-3 py-2 text-muted-foreground"}>{row.saveError}</td>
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
