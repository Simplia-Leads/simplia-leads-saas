import { AlertTriangle, CircleHelp, CircleSlash, Clock, PlugZap, ShieldAlert } from "lucide-react";
import { StatusBadge } from "@/shared/ui/brand";
import { CHANNEL_HEALTH_LABELS, type ChannelHealth, type ChannelHealthStatus } from "@/domain/channels/channelHealth";

// Cada estado lleva SIEMPRE icono + etiqueta de texto: el color nunca es la
// única señal (regla de accesibilidad de docs/brand/BRAND_UI_V2.md).
const PRESENTATION: Record<ChannelHealthStatus, { tone: "neutral" | "success" | "warning" | "danger" | "info"; Icon: typeof AlertTriangle }> = {
    operativo: { tone: "success", Icon: PlugZap },
    requiere_reconexion: { tone: "danger", Icon: ShieldAlert },
    incidencia_proveedor: { tone: "warning", Icon: AlertTriangle },
    sin_actividad: { tone: "info", Icon: Clock },
    no_conectado: { tone: "neutral", Icon: CircleSlash },
    sin_verificar: { tone: "neutral", Icon: CircleHelp },
};

interface ChannelHealthBadgeProps {
    health: ChannelHealth;
}

export const ChannelHealthBadge = ({ health }: ChannelHealthBadgeProps) => {
    const { tone, Icon } = PRESENTATION[health.status];
    return (
        <StatusBadge tone={tone} title={health.reason}>
            <Icon className="h-3.5 w-3.5" aria-hidden />
            {CHANNEL_HEALTH_LABELS[health.status]}
        </StatusBadge>
    );
};
