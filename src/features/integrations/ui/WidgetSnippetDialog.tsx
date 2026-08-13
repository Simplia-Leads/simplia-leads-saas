import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { buildWebsiteWidgetSnippet } from "../model/integrationsModel";

interface WidgetSnippetDialogProps {
    /** null cuando no hay nada que mostrar; el diálogo se abre al recibirlo. */
    snippet: { baseUrl: string; websiteToken: string } | null;
    onOpenChange: (open: boolean) => void;
}

// Muestra el snippet de instalación tras conectar el canal de Sitio web. El
// negocio lo pega antes de </body> en su propia página — Chatwoot ya sabe
// aceptar mensajes de ese inbox apenas el widget carga, sin pasos adicionales.
export const WidgetSnippetDialog = ({ snippet: source, onOpenChange }: WidgetSnippetDialogProps) => {
    const open = Boolean(source);
    const snippet = source ? buildWebsiteWidgetSnippet(source.baseUrl, source.websiteToken) : "";

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(snippet);
            toast.success("Snippet copiado.");
        } catch {
            toast.error("No se pudo copiar automáticamente. Selecciona el texto y copia manualmente.");
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-lg">
                <DialogHeader>
                    <DialogTitle>Canal de Sitio web conectado</DialogTitle>
                    <DialogDescription>
                        Pega este código antes de <code>&lt;/body&gt;</code> en tu sitio web para activar el chat.
                    </DialogDescription>
                </DialogHeader>
                <Textarea
                    readOnly
                    value={snippet}
                    onFocus={(event) => event.target.select()}
                    className="h-48 font-mono text-xs"
                />
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>
                        Cerrar
                    </Button>
                    <Button onClick={() => void handleCopy()}>
                        <Copy className="mr-1 h-4 w-4" />
                        Copiar código
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
