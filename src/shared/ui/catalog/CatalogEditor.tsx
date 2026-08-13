import { useRef } from "react";
import { FileText, Loader2, Plus, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";

/**
 * Editor del catálogo de productos y servicios: fichas estructuradas + carga de
 * documentos.
 *
 * Presentacional a propósito (vive en `shared/ui`): no valida, no llama a la
 * API y no sabe de proyectos. Recibe los datos, los errores ya calculados por el
 * dominio y los intents; así lo comparten el paso del onboarding y el módulo de
 * Ajustes sin duplicar nada.
 */

export interface CatalogEditorItem {
    name: string;
    kind: "producto" | "servicio";
    category?: string | null;
    description?: string | null;
    priceAmount?: number | null;
    priceAmountMax?: number | null;
    priceCurrency?: string | null;
    priceNote?: string | null;
    isActive?: boolean;
}

export interface CatalogEditorDocument {
    id: string;
    fileName: string;
    sizeBytes: number;
    status: "uploaded" | "queued" | "processing" | "indexed" | "partial" | "failed" | "skipped";
    chunkCount: number;
    errorMessage: string | null;
}

interface CatalogEditorProps {
    items: CatalogEditorItem[];
    onItemsChange: (items: CatalogEditorItem[]) => void;
    documents: CatalogEditorDocument[];
    limits: { maxFiles: number; maxFileBytes: number; maxTotalBytes: number; allowedExtensions: string[] };
    usage: { files: number; totalBytes: number };
    onUpload: (file: File) => void;
    onDeleteDocument: (documentId: string) => void;
    uploadingFileName?: string | null;
    deletingDocumentId?: string | null;
    disabled?: boolean;
}

const CURRENCIES = ["USD", "EUR", "COP", "MXN", "PEN", "CLP", "ARS", "BRL"];

const formatBytes = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
};

/** Estado de indexación en lenguaje del negocio, no del sistema. */
const DOCUMENT_STATUS: Record<CatalogEditorDocument["status"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    uploaded: { label: "En cola", variant: "secondary" },
    queued: { label: "En cola", variant: "secondary" },
    processing: { label: "Procesando…", variant: "secondary" },
    indexed: { label: "Listo", variant: "default" },
    partial: { label: "Parcial", variant: "outline" },
    failed: { label: "Con error", variant: "destructive" },
    skipped: { label: "Omitido", variant: "outline" },
};

const emptyItem = (): CatalogEditorItem => ({
    name: "",
    kind: "producto",
    category: "",
    description: "",
    priceAmount: null,
    priceAmountMax: null,
    priceCurrency: "USD",
    priceNote: "",
    isActive: true,
});

export const CatalogEditor = ({
    items,
    onItemsChange,
    documents,
    limits,
    usage,
    onUpload,
    onDeleteDocument,
    uploadingFileName,
    deletingDocumentId,
    disabled,
}: CatalogEditorProps) => {
    const fileInputRef = useRef<HTMLInputElement>(null);

    const updateItem = (index: number, patch: Partial<CatalogEditorItem>) => {
        onItemsChange(items.map((item, position) => (position === index ? { ...item, ...patch } : item)));
    };

    const removeItem = (index: number) => onItemsChange(items.filter((_, position) => position !== index));

    const filesLeft = Math.max(limits.maxFiles - usage.files, 0);
    const bytesLeft = Math.max(limits.maxTotalBytes - usage.totalBytes, 0);
    const accept = limits.allowedExtensions.map((extension) => `.${extension}`).join(",");

    return (
        <div className="space-y-8">
            <section className="space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-[#071D4F]">Productos y servicios</h3>
                    <p className="text-sm text-[#5F6F8C]">
                        Lo que el asistente debe saber que vendes. Con esto responde qué ofreces y orienta al cliente
                        antes de agendar.
                    </p>
                </div>

                {items.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-[#DFDDED] p-6 text-center text-sm text-[#5F6F8C]">
                        Aún no agregaste ningún producto o servicio.
                    </p>
                ) : null}

                <div className="space-y-4">
                    {items.map((item, index) => (
                        <Card key={index} className="border-[#DFDDED]">
                            <CardContent className="space-y-4 pt-6">
                                <div className="grid gap-4 md:grid-cols-[2fr,1fr,1fr]">
                                    <div className="space-y-2">
                                        <Label>Nombre</Label>
                                        <Input
                                            value={item.name}
                                            disabled={disabled}
                                            placeholder="Ej. Crédito automotriz"
                                            onChange={(event) => updateItem(index, { name: event.target.value })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Tipo</Label>
                                        <Select
                                            value={item.kind}
                                            disabled={disabled}
                                            onValueChange={(value) => updateItem(index, { kind: value as CatalogEditorItem["kind"] })}
                                        >
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="producto">Producto</SelectItem>
                                                <SelectItem value="servicio">Servicio</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Categoría</Label>
                                        <Input
                                            value={item.category || ""}
                                            disabled={disabled}
                                            placeholder="Ej. Créditos"
                                            onChange={(event) => updateItem(index, { category: event.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="grid gap-4 md:grid-cols-4">
                                    <div className="space-y-2">
                                        <Label>Moneda</Label>
                                        <Select
                                            value={item.priceCurrency || "USD"}
                                            disabled={disabled}
                                            onValueChange={(value) => updateItem(index, { priceCurrency: value })}
                                        >
                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                {CURRENCIES.map((currency) => (
                                                    <SelectItem key={currency} value={currency}>{currency}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Precio desde</Label>
                                        <Input
                                            type="number" min={0} inputMode="decimal"
                                            value={item.priceAmount ?? ""}
                                            disabled={disabled}
                                            onChange={(event) => updateItem(index, {
                                                priceAmount: event.target.value === "" ? null : Number(event.target.value),
                                            })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Precio hasta <span className="text-xs text-[#5F6F8C]">(opcional)</span></Label>
                                        <Input
                                            type="number" min={0} inputMode="decimal"
                                            value={item.priceAmountMax ?? ""}
                                            disabled={disabled}
                                            onChange={(event) => updateItem(index, {
                                                priceAmountMax: event.target.value === "" ? null : Number(event.target.value),
                                            })}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Nota de precio</Label>
                                        <Input
                                            value={item.priceNote || ""}
                                            disabled={disabled}
                                            placeholder="Ej. desde, por sesión"
                                            onChange={(event) => updateItem(index, { priceNote: event.target.value })}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label>Detalle</Label>
                                    <Textarea
                                        value={item.description || ""}
                                        disabled={disabled}
                                        rows={3}
                                        placeholder="Requisitos, condiciones, características. El asistente lo consulta cuando el cliente pregunta por el detalle."
                                        onChange={(event) => updateItem(index, { description: event.target.value })}
                                    />
                                </div>

                                <div className="flex justify-end">
                                    <Button
                                        type="button" variant="ghost" size="sm" disabled={disabled}
                                        className="text-destructive hover:text-destructive"
                                        onClick={() => removeItem(index)}
                                    >
                                        <Trash2 className="mr-2 h-4 w-4" /> Quitar
                                    </Button>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>

                <Button type="button" variant="outline" disabled={disabled} onClick={() => onItemsChange([...items, emptyItem()])}>
                    <Plus className="mr-2 h-4 w-4" /> Agregar producto o servicio
                </Button>
            </section>

            <section className="space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-[#071D4F]">Documentos</h3>
                    <p className="text-sm text-[#5F6F8C]">
                        Sube catálogos, listas de precios o fichas técnicas. El asistente los consulta para responder
                        con datos exactos, sin que tengas que escribirlos uno por uno.
                    </p>
                    <p className="mt-1 text-xs text-[#5F6F8C]">
                        {limits.allowedExtensions.join(", ").toUpperCase()} · hasta {formatBytes(limits.maxFileBytes)} por archivo ·
                        te quedan {filesLeft} de {limits.maxFiles} archivos y {formatBytes(bytesLeft)} de espacio.
                    </p>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept={accept}
                    className="hidden"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) onUpload(file);
                        // Se limpia para que subir el MISMO archivo otra vez
                        // vuelva a disparar el change.
                        event.target.value = "";
                    }}
                />

                <Button
                    type="button" variant="outline"
                    disabled={disabled || Boolean(uploadingFileName) || filesLeft === 0}
                    onClick={() => fileInputRef.current?.click()}
                >
                    {uploadingFileName
                        ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Subiendo {uploadingFileName}…</>
                        : <><Upload className="mr-2 h-4 w-4" /> Subir documento</>}
                </Button>

                {documents.length ? (
                    <ul className="space-y-2">
                        {documents.map((document) => {
                            const status = DOCUMENT_STATUS[document.status];
                            return (
                                <li key={document.id} className="flex items-start gap-3 rounded-lg border border-[#DFDDED] bg-white p-3">
                                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#773AFB]" />
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium text-[#071D4F]">{document.fileName}</p>
                                        <p className="text-xs text-[#5F6F8C]">
                                            {formatBytes(document.sizeBytes)}
                                            {document.status === "indexed" || document.status === "partial"
                                                ? ` · ${document.chunkCount} fragmentos indexados`
                                                : ""}
                                        </p>
                                        {document.errorMessage ? (
                                            <p className="mt-1 text-xs text-destructive">{document.errorMessage}</p>
                                        ) : null}
                                    </div>
                                    <Badge variant={status.variant}>{status.label}</Badge>
                                    <Button
                                        type="button" variant="ghost" size="sm"
                                        disabled={disabled || deletingDocumentId === document.id}
                                        className="text-destructive hover:text-destructive"
                                        onClick={() => onDeleteDocument(document.id)}
                                    >
                                        {deletingDocumentId === document.id
                                            ? <Loader2 className="h-4 w-4 animate-spin" />
                                            : <Trash2 className="h-4 w-4" />}
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                ) : null}
            </section>
        </div>
    );
};
