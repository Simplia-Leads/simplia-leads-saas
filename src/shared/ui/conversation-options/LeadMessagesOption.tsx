import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { LEAD_MESSAGE_MAX_FIELDS } from "@/domain/bre/leadMessages";

/**
 * «Pedir los datos en varios mensajes» (Plan 7, 2026-11-19): solo un interruptor. El reparto lo decide el código
 * igual para todos (`leadMessageChunks`); aquí se explica y se recomienda según lo que pide la ruta más larga.
 * Lo usan Ajustes → Datos del lead y el subpaso «Cómo conversa el asistente» del onboarding.
 */
export const LeadMessagesOption = ({
    checked,
    onCheckedChange,
    largestRequest,
    disabled = false,
}: {
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    /** Cuántos datos pide la ruta que más pide (`largestDataRequest`). */
    largestRequest: number;
    disabled?: boolean;
}) => {
    const recommended = largestRequest > LEAD_MESSAGE_MAX_FIELDS;
    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-[#071D4F]">Pedir los datos en varios mensajes</p>
                {recommended && <Badge>Recomendado para ti</Badge>}
            </div>
            <p className="text-sm leading-6 text-muted-foreground">
                Si el asistente tiene que pedir más de {LEAD_MESSAGE_MAX_FIELDS} datos, los reparte en mensajes cortos:
                primero los de contacto y después los de la respuesta que eligió el cliente, hasta {LEAD_MESSAGE_MAX_FIELDS}{" "}
                por mensaje. El reparto lo hace el asistente; tú solo lo enciendes o lo apagas. Lo que el cliente adelante
                de otro mensaje se guarda igual.
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
                {recommended
                    ? `Una de tus rutas pide ${largestRequest} datos: en un solo mensaje es una lista larga y muchos clientes la dejan a medias.`
                    : `Tus rutas piden ${largestRequest || "pocos"} datos como máximo: con esta opción encendida, igual irían en un solo mensaje.`}
            </p>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-[#071D4F]">
                <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
                {checked ? "Activado: con muchos datos, los pide en varios mensajes" : "Desactivado: todos los datos van en un mensaje"}
            </label>
        </div>
    );
};
