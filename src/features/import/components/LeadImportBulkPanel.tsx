import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, Upload, Users } from "lucide-react";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { assignImportRows, describeImportDistribution, summarizeImportDistribution } from "@/domain/assignment/importDistribution";
import { ResponsableSelect } from "@/shared/ui/team/ResponsableSelect";
import { useImportDistribution, type ImportDistributionKind } from "../hooks/useImportDistribution";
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
    skipped: "Sin cambios",
    failed: "Con error",
};

/** Las tres formas de repartir, en el orden en que se ofrecen (pedido del dueño, 2026-12-29). */
const IMPORT_DISTRIBUTION_OPTIONS: Array<{ value: ImportDistributionKind; title: string; description: string }> = [
    { value: "advisor", title: "A un asesor", description: "Todos los leads del archivo van a la persona que elijas." },
    { value: "team", title: "Repartir entre el equipo", description: "Parejo, como el asistente: va primero quien tiene menos leads abiertos." },
    { value: "product", title: "Por producto", description: "Parejo entre quienes tienen ese producto. Los leads nuevos quedan con él." },
];

const Step = ({ number, title, children }: { number: number; title: string; children: React.ReactNode }) => (
    <section className="space-y-3 rounded-xl border bg-background p-4" aria-label={title}>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{number}</span>
            {title}
        </h3>
        {children}
    </section>
);

/**
 * La carga masiva de «Importar leads», en tres pasos (pedido del dueño, 2026-12-29): primero a quién van los leads,
 * después la plantilla y al final el archivo. Antes de importar se ve el reparto exacto y se confirma; el resultado
 * dice cuántos recibió cada uno de verdad (un lead que ya tenía asesor se queda con el suyo).
 */
export function LeadImportBulkPanel({ callingCode, onSuccess, onClose }: LeadImportBulkPanelProps) {
    const bulk = useLeadImportBulkUpload(callingCode, onSuccess);
    const distribution = useImportDistribution();
    const [plan, setPlan] = useState<string[]>([]);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const problems = bulk.results.filter((row) => row.status === "failed" || row.status === "skipped");
    const validCount = bulk.validRows.length;

    // Cada carga se reparte con el equipo de ese momento: se vuelve a leer al leer el archivo y al terminar de importar.
    const { refresh } = distribution;
    useEffect(() => {
        if (bulk.step === "preview" || bulk.step === "done") void refresh();
    }, [bulk.step, refresh]);

    // El plan se calcula una vez por cada cambio de lo que lo decide, para que lo que se ve sea lo que se importa.
    const modeKey = JSON.stringify(distribution.mode);
    const candidatesKey = distribution.candidates.map((candidate) => `${candidate.userId}:${candidate.openLeads}:${candidate.weight}`).join("|");
    useEffect(() => {
        setPlan(distribution.ready ? assignImportRows(validCount, distribution.mode, distribution.candidates) : []);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [validCount, modeKey, candidatesKey, distribution.ready]);
    const shares = useMemo(() => summarizeImportDistribution(plan, distribution.names), [plan, distribution.names]);
    const planText = describeImportDistribution(shares);
    const canImport = validCount > 0 && plan.length === validCount && distribution.ready;

    const startImport = () => {
        setConfirmOpen(false);
        void bulk.handleProcess({
            assignees: plan,
            product: distribution.mode.kind === "product" ? distribution.mode.product : undefined,
            names: distribution.names,
        });
    };

    const choosing = bulk.step === "upload" || bulk.step === "preview";

    return (
        <div className="space-y-4 py-2">
            {choosing && (
                <Step number={1} title="¿A quién van estos leads?">
                    <RadioGroup
                        value={distribution.kind}
                        onValueChange={(value) => distribution.setKind(value as ImportDistributionKind)}
                        className="grid gap-2 sm:grid-cols-3"
                    >
                        {IMPORT_DISTRIBUTION_OPTIONS.map((option) => (
                            <Label
                                key={option.value}
                                htmlFor={`import-distribution-${option.value}`}
                                className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 ${distribution.kind === option.value ? "border-primary bg-primary/5" : "hover:bg-muted/40"}`}
                            >
                                <span className="flex items-center gap-2 font-semibold">
                                    <RadioGroupItem id={`import-distribution-${option.value}`} value={option.value} />
                                    {option.title}
                                </span>
                                <span className="text-xs font-normal text-muted-foreground">{option.description}</span>
                            </Label>
                        ))}
                    </RadioGroup>

                    {distribution.kind === "advisor" && (
                        <ResponsableSelect
                            options={distribution.responsableOptions}
                            value={distribution.advisorUserId || null}
                            onChange={(userId) => distribution.setAdvisorUserId(userId)}
                            ariaLabel="Asesor que recibirá los leads"
                            placeholder="Elige al asesor"
                            invalid={!distribution.advisorUserId}
                        />
                    )}

                    {distribution.kind === "product" && (
                        distribution.catalogProducts.length > 0 ? (
                            <Select value={distribution.product} onValueChange={distribution.setProduct}>
                                <SelectTrigger aria-label="Producto con el que se reparte">
                                    <SelectValue placeholder="Elige el producto" />
                                </SelectTrigger>
                                <SelectContent>
                                    {distribution.catalogProducts.map((product) => (
                                        <SelectItem key={product} value={product}>{product}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : (
                            <p className="text-xs text-muted-foreground">Tu catálogo todavía no tiene productos: elige otra forma de repartir.</p>
                        )
                    )}

                    {distribution.kind !== "advisor" && distribution.loading && (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Leyendo el equipo…
                        </p>
                    )}
                    {distribution.kind !== "advisor" && distribution.candidates.length > 0 && (
                        <p className="flex items-start gap-2 text-xs text-muted-foreground" data-testid="import-distribution-candidates">
                            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>
                                Se reparte entre:{" "}
                                {distribution.candidates.map((candidate) => `${candidate.name} (${candidate.openLeads} abiertos)`).join(" · ")}.
                                Quien está «No disponible» no recibe.
                                {distribution.specialistsLeftOut > 0 &&
                                    " Quien tiene productos asignados no entra, como con el asistente: recibe solo leads de su producto (para dárselos, elige «Por producto»)."}
                            </span>
                        </p>
                    )}
                    {distribution.problem && (
                        <Alert className="border-amber-300 bg-amber-50">
                            <AlertCircle className="h-4 w-4 text-amber-700" />
                            <AlertDescription className="text-amber-900">{distribution.problem}</AlertDescription>
                        </Alert>
                    )}
                </Step>
            )}

            {bulk.step === "upload" && (
                <>
                    <Step number={2} title="Descarga la plantilla y llénala">
                        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                            <li>Un lead por fila, debajo de la fila de EJEMPLO (esa fila no se importa).</li>
                            <li>Nombre, canal y última interacción (como 2026-12-10) son obligatorios; teléfono o correo, al menos uno.</li>
                            <li>El asesor no va en el archivo: es lo que elegiste en el paso 1. Todo está explicado en la hoja «Cómo llenarla».</li>
                        </ul>
                        <Button type="button" variant="outline" className="gap-2" onClick={() => downloadLeadImportTemplate()}>
                            <Download className="h-4 w-4" />
                            Descargar plantilla
                        </Button>
                    </Step>

                    <Step number={3} title="Sube el archivo">
                        <p className="text-xs text-muted-foreground">
                            Máximo {LEAD_IMPORT_MAX_ROWS} filas y {Math.round(LEAD_IMPORT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB. Antes de
                            importar vas a ver cuántos leads recibe cada asesor.
                        </p>
                        {!distribution.ready && !distribution.loading && (
                            <p className="text-xs font-medium text-amber-700">Primero elige a quién van los leads (paso 1).</p>
                        )}
                        <label
                            className={`flex items-center justify-center gap-2 rounded-md border border-dashed px-4 py-2 text-sm font-medium ${distribution.ready ? "cursor-pointer hover:bg-muted/40" : "cursor-not-allowed opacity-50"}`}
                        >
                            {bulk.loadingFile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                            Subir archivo completado
                            <input
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                className="hidden"
                                disabled={bulk.loadingFile || !distribution.ready}
                                onChange={bulk.handleFileChange}
                            />
                        </label>
                    </Step>
                </>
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
                            <p className="text-2xl font-bold text-emerald-700">{validCount}</p>
                        </div>
                        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                            <p className="text-[10px] font-bold uppercase text-rose-700">Con error</p>
                            <p className="text-2xl font-bold text-rose-700">{bulk.invalidRows.length}</p>
                        </div>
                    </div>

                    {(bulk.parsed.exampleRowsSkipped > 0 || bulk.parsed.ignoredColumns.length > 0) && (
                        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                            {bulk.parsed.exampleRowsSkipped > 0 && <li>La fila de EJEMPLO no se importa.</li>}
                            {bulk.parsed.ignoredColumns.length > 0 && (
                                <li>
                                    Tu archivo trae la columna {bulk.parsed.ignoredColumns.join(", ")} de la plantilla anterior: no se usa. Manda lo
                                    que elegiste en el paso 1.
                                </li>
                            )}
                        </ul>
                    )}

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

                    {validCount === 0 ? (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Ninguna fila quedó lista para importar</AlertTitle>
                            <AlertDescription>Corrige los errores de arriba y vuelve a subir el archivo.</AlertDescription>
                        </Alert>
                    ) : (
                        <Alert className="border-emerald-200 bg-emerald-50/70">
                            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                            <AlertTitle className="text-emerald-900">Listo para importar {validCount} leads</AlertTitle>
                            <AlertDescription className="text-emerald-900" data-testid="import-distribution-plan">
                                {planText
                                    ? `Se repartirán así: ${planText}.`
                                    : distribution.loading ? "Leyendo el equipo para repartir…" : "Elige a quién van los leads (paso 1)."}{" "}
                                {bulk.invalidRows.length > 0 && `Las ${bulk.invalidRows.length} filas con error no se cargarán. `}
                                Los que ya existían se reconocen por teléfono o correo y no se duplican; si ya tienen asesor, se quedan con el suyo.
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="flex justify-end gap-2 border-t pt-4">
                        <Button type="button" variant="outline" onClick={bulk.reset}>Subir otro archivo</Button>
                        <Button type="button" disabled={!canImport} onClick={() => setConfirmOpen(true)}>
                            Importar {validCount} leads
                        </Button>
                    </div>

                    <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>¿Importar {validCount} leads?</AlertDialogTitle>
                                <AlertDialogDescription>
                                    Se repartirán así: {planText}. Entran a «Leads por atender» de cada asesor.
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Revisar</AlertDialogCancel>
                                <AlertDialogAction onClick={startImport}>Sí, importar</AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
            )}

            {(bulk.step === "processing" || bulk.step === "done") && bulk.parsed && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-muted/20 p-4">
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold">{bulk.step === "processing" ? "Procesando…" : "Carga terminada"}</span>
                            <span className="text-muted-foreground">{bulk.processedCount} de {validCount}</span>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                            <div
                                className="h-full bg-primary transition-all"
                                style={{ width: `${validCount ? (bulk.processedCount / validCount) * 100 : 0}%` }}
                            />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-4 text-xs">
                            {bulk.importedCount > 0 && <span className="text-emerald-700">{bulk.importedCount} importados</span>}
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
