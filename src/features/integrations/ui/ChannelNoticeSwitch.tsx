import { useEffect, useId, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { botOffNoticeExample, offHoursNoticeExample } from "@/domain/channels/channelNoticeExamples";
import { setChannelNoticeEnabled, type ChatwootChannel } from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { WhatsAppChatPreview } from "@/shared/ui/onboarding/examples/WhatsAppChatPreview";

interface ChannelNoticeSwitchProps {
    channel: Pick<ChatwootChannel, "id" | "name" | "offHoursNoticeEnabled" | "botOffNoticeEnabled">;
    /** El interruptor del asistente, ya con el valor que acaba de elegir la persona. */
    assistantEnabled: boolean;
    onChanged: () => void;
}

const COPY = {
    off_hours: {
        label: "Avisar cuando estemos fuera de horario",
        on: "Activado: el cliente recibe un aviso con la hora en que atienden",
        off: "Desactivado: el asistente no responde nada fuera de horario",
        success: (name: string, enabled: boolean) => enabled
            ? `En «${name}» el cliente recibirá un aviso cuando escriba fuera de horario.`
            : `En «${name}» el cliente ya no recibe respuesta fuera de horario.`,
        explanation: [
            "Aplica cuando el asistente está encendido y tu negocio está fuera del horario que definiste en Ajustes → Asistente de Ventas → Disponibilidad.",
            "Es solo un aviso. El asistente no guarda el mensaje para responderlo cuando abras: a esa hora nadie le escribe solo. Si el cliente sigue escribiendo, el aviso sale una vez cada 12 horas.",
        ],
    },
    bot_off: {
        label: "Avisar que le responderemos pronto",
        on: "Activado: el cliente recibe «Gracias por tu mensaje. Te responderemos lo antes posible.»",
        off: "Desactivado: el cliente no recibe nada automático",
        success: (name: string, enabled: boolean) => enabled
            ? `En «${name}» el cliente recibirá un aviso de que le responderán pronto.`
            : `En «${name}» el cliente ya no recibe aviso automático.`,
        explanation: [
            "Aplica cuando el asistente está apagado en este canal: lo atiende tu equipo desde Conversaciones.",
            "Es solo un aviso. No se guarda el mensaje ni se responde después de forma automática: la respuesta la escribe una persona de tu equipo. El aviso sale una vez por conversación cada 12 horas.",
        ],
    },
} as const;

/**
 * El segundo interruptor de cada canal (2026-12-15). Cambia según el asistente:
 * - encendido → «Avisar cuando estemos fuera de horario» (`off_hours`);
 * - apagado → «Avisar que le responderemos pronto» (`bot_off`).
 * Cada uno lleva su icono de información con la explicación y una simulación de la conversación con el aviso
 * activado y desactivado. Los dos avisos son informativos: no retienen el mensaje del cliente.
 */
export const ChannelNoticeSwitch = ({ channel, assistantEnabled, onChanged }: ChannelNoticeSwitchProps) => {
    const kind = assistantEnabled ? "off_hours" : "bot_off";
    const copy = COPY[kind];
    const serverValue = kind === "off_hours" ? channel.offHoursNoticeEnabled : channel.botOffNoticeEnabled;
    const switchId = useId();
    const [enabled, setEnabled] = useState(serverValue);
    const [saving, setSaving] = useState(false);

    // Cambia el tipo de aviso o se recarga la lista con otro valor: manda el servidor.
    useEffect(() => { setEnabled(serverValue); }, [serverValue, kind]);

    const handleChange = async (next: boolean) => {
        setEnabled(next);
        setSaving(true);
        try {
            await setChannelNoticeEnabled(channel.id, kind, next, channel.name);
            toast.success(copy.success(channel.name, next));
            onChanged();
        } catch (error) {
            setEnabled(!next);
            toast.error(error instanceof Error ? error.message : "No se pudo cambiar el aviso de este canal.");
        } finally {
            setSaving(false);
        }
    };

    const example = (value: boolean) => kind === "off_hours" ? offHoursNoticeExample(value) : botOffNoticeExample(value);

    return (
        <div className="flex items-center gap-2">
            <Popover>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-[#071D4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`Qué hace «${copy.label}»`}
                    >
                        <Info className="h-4 w-4" aria-hidden />
                    </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="max-h-[80dvh] w-[min(24rem,92vw)] space-y-3 overflow-y-auto">
                    <p className="text-sm font-semibold text-[#071D4F]">{copy.label}</p>
                    {copy.explanation.map((paragraph) => (
                        <p key={paragraph} className="text-xs leading-5 text-muted-foreground">{paragraph}</p>
                    ))}
                    <p className="text-xs font-semibold text-[#071D4F]">Con el aviso activado</p>
                    <WhatsAppChatPreview messages={example(true).messages} businessName="Tu negocio" caption={example(true).caption} />
                    <p className="text-xs font-semibold text-[#071D4F]">Con el aviso desactivado</p>
                    <WhatsAppChatPreview messages={example(false).messages} businessName="Tu negocio" caption={example(false).caption} />
                </PopoverContent>
            </Popover>
            <label htmlFor={switchId} className="flex flex-col text-right leading-tight">
                <span className="text-xs font-medium text-[#071D4F]">{copy.label}</span>
                <span className="max-w-[16rem] text-[11px] text-muted-foreground">{enabled ? copy.on : copy.off}</span>
            </label>
            {saving
                ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
                : null}
            <Switch
                id={switchId}
                checked={enabled}
                disabled={saving}
                onCheckedChange={(next) => { void handleChange(next); }}
                aria-label={`${copy.label} en ${channel.name}`}
            />
        </div>
    );
};
