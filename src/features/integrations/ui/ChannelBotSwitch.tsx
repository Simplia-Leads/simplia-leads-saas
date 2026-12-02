import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { setChannelBotEnabled, type ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";

interface ChannelBotSwitchProps {
    channel: Pick<ChatwootChannel, "id" | "name" | "botEnabled">;
    onChanged: () => void;
}

/**
 * Asistente de Ventas encendido o apagado en UN canal (2026-12-02). Apagado, los mensajes de ese
 * canal no llegan al asistente y Campañas → Seguimiento automático no escribe ahí: lo atiende el
 * equipo. El interruptor general sigue en Ajustes → Asistente de Ventas → Disponibilidad.
 */
export const ChannelBotSwitch = ({ channel, onChanged }: ChannelBotSwitchProps) => {
    const switchId = useId();
    const [enabled, setEnabled] = useState(channel.botEnabled);
    const [saving, setSaving] = useState(false);

    // Si la lista se recarga con otro valor (otra pestaña, otro administrador), manda el servidor.
    useEffect(() => { setEnabled(channel.botEnabled); }, [channel.botEnabled]);

    const handleChange = async (next: boolean) => {
        setEnabled(next);
        setSaving(true);
        try {
            await setChannelBotEnabled(channel.id, next, channel.name);
            toast.success(next
                ? `El asistente vuelve a responder en «${channel.name}».`
                : `El asistente ya no responde en «${channel.name}». Ahí atiende tu equipo.`);
            onChanged();
        } catch (error) {
            setEnabled(!next);
            toast.error(error instanceof Error ? error.message : "No se pudo cambiar el asistente en este canal.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex items-center gap-2">
            <label htmlFor={switchId} className="flex flex-col text-right leading-tight">
                <span className="text-xs font-medium text-[#071D4F]">Asistente de Ventas</span>
                <span className="text-[11px] text-muted-foreground">
                    {enabled ? "Responde en este canal" : "Apagado: responde tu equipo"}
                </span>
            </label>
            {saving
                ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
                : null}
            <Switch
                id={switchId}
                checked={enabled}
                disabled={saving}
                onCheckedChange={(next) => { void handleChange(next); }}
                aria-label={`Asistente de Ventas en ${channel.name}`}
            />
        </div>
    );
};
