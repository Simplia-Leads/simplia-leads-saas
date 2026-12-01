import type { ConversationLabelEvent } from "../../domain/conversation";
import { supabase } from "../../lib/supabase";
import { CW_DATA_PLANE } from "./cwDataPlane";

/**
 * Lectura del historial de etiquetas (`cw.conversation_label_events_v2`).
 *
 * Solo lectura a propósito. Tenía además `recordConversationLabelChange`, que escribía desde el navegador y fallaba
 * SIEMPRE: `authenticated` solo tiene SELECT sobre esa tabla (0 de 665 filas con event_source = 'dashboard',
 * comprobado). Se quitó el 2026-12-01: el evento lo escribe el webhook de Chatwoot, y quién hizo el cambio queda en
 * `organization_action_log`, escrito por chatwoot-proxy con la identidad del JWT.
 */
export const labelEventClient = {
    async fetchLabelEvents(): Promise<ConversationLabelEvent[]> {
        const { data, error } = await supabase
            .schema("cw")
            .from(CW_DATA_PLANE.labelEvents)
            .select("*")
            .order("occurred_at", { ascending: true });

        if (error) throw error;
        return (data || []) as ConversationLabelEvent[];
    },
};

export const LabelEventService = labelEventClient;
