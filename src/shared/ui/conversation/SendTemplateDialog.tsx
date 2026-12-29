import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface SendTemplateDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    loading: boolean;
    loadError: string | null;
    /** Por qué no se puede enviar (sin WhatsApp Cloud, cliente dado de baja, sin plantillas). */
    blockedReason: string | null;
    templates: Array<{ id: string; name: string; detail: string }>;
    selectedTemplateId: string | null;
    onSelectTemplate: (id: string) => void;
    fields: Array<{ key: string; value: string; placeholder: string }>;
    onChangeValue: (key: string, value: string) => void;
    preview: string;
    priceLabel: string | null;
    missingCount: number;
    sending: boolean;
    error: string | null;
    canSend: boolean;
    onSend: () => void;
}

/**
 * «Enviar plantilla» (2026-12-26): con la ventana de 24 h de WhatsApp cerrada, elegir una plantilla aprobada, llenar
 * sus datos, ver lo que recibirá el cliente y su costo, y enviarla. Presentacional: las reglas y el envío viven en
 * `useConversationTemplateSend` y en `campaigns-api`.
 */
export const SendTemplateDialog = ({
    open,
    onOpenChange,
    loading,
    loadError,
    blockedReason,
    templates,
    selectedTemplateId,
    onSelectTemplate,
    fields,
    onChangeValue,
    preview,
    priceLabel,
    missingCount,
    sending,
    error,
    canSend,
    onSend,
}: SendTemplateDialogProps) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[92dvh] flex-col gap-0 p-0 sm:max-w-lg">
            <DialogHeader className="shrink-0 border-b px-4 py-3 sm:px-6">
                <DialogTitle>Enviar plantilla de WhatsApp</DialogTitle>
                <DialogDescription>
                    Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp solo deja escribirle con una
                    plantilla aprobada por Meta. Cada envío tiene costo de Meta y queda en Campañas → Historial.
                </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                {loading ? (
                    <div className="flex items-center gap-2 text-sm text-[#5F6F8C]">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando plantillas...
                    </div>
                ) : loadError ? (
                    <p className="text-sm text-destructive">{loadError}</p>
                ) : blockedReason ? (
                    <p className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm text-[#5F6F8C]">{blockedReason}</p>
                ) : (
                    <>
                        <div className="space-y-1.5" role="radiogroup" aria-label="Plantilla">
                            <Label>Plantilla</Label>
                            {templates.map((template) => (
                                <button
                                    key={template.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={selectedTemplateId === template.id}
                                    onClick={() => onSelectTemplate(template.id)}
                                    className={`flex w-full flex-col rounded-lg border px-3 py-2 text-left transition-colors ${
                                        selectedTemplateId === template.id
                                            ? "border-[#773AFB] bg-[#773AFB]/5"
                                            : "border-[#DFDDED] hover:bg-[#F5F5F8]"
                                    }`}
                                >
                                    <span className="text-sm font-medium text-[#071D4F]">{template.name}</span>
                                    {template.detail && <span className="text-xs text-[#5F6F8C]">{template.detail}</span>}
                                </button>
                            ))}
                        </div>
                        {fields.length > 0 && (
                            <div className="space-y-2">
                                <Label>Datos de la plantilla</Label>
                                {fields.map((field) => (
                                    <div key={field.key} className="space-y-1">
                                        <Label htmlFor={`template-value-${field.key}`} className="text-xs text-[#5F6F8C]">{field.key}</Label>
                                        <Input
                                            id={`template-value-${field.key}`}
                                            value={field.value}
                                            placeholder={field.placeholder}
                                            maxLength={1000}
                                            onChange={(event) => onChangeValue(field.key, event.target.value)}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                        {preview && (
                            <div className="space-y-1">
                                <Label>Lo que recibirá el cliente</Label>
                                <p className="whitespace-pre-wrap rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3 text-sm text-[#071D4F]">{preview}</p>
                                {priceLabel && <p className="text-xs text-[#5F6F8C]">Costo de Meta: {priceLabel}</p>}
                            </div>
                        )}
                    </>
                )}
                {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
            <DialogFooter className="shrink-0 flex-row flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-6">
                {missingCount > 0 && (
                    <p className="mr-auto self-center text-xs text-[#5F6F8C]">
                        Falta{missingCount === 1 ? "" : "n"} {missingCount} dato{missingCount === 1 ? "" : "s"}.
                    </p>
                )}
                <Button type="button" variant="ghost" disabled={sending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                <Button type="button" disabled={!canSend} onClick={onSend}>
                    {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Enviar plantilla
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
);
