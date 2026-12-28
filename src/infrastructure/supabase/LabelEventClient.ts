import type { ConversationLabelEvent } from "../../domain/conversation";
import { supabase } from "../../lib/supabase";
import { CW_DATA_PLANE } from "./cwDataPlane";
import { readAllPages } from "./readAllPages";

/**
 * Lectura del historial de etiquetas (`cw.conversation_label_events_v2`).
 *
 * Solo lectura a propósito. Tenía además `recordConversationLabelChange`, que escribía desde el navegador y fallaba
 * SIEMPRE: `authenticated` solo tiene SELECT sobre esa tabla (0 de 665 filas con event_source = 'dashboard',
 * comprobado). Se quitó el 2026-12-01: el evento lo escribe el webhook de Chatwoot, y quién hizo el cambio queda en
 * `organization_action_log`, escrito por chatwoot-proxy con la identidad del JWT.
 */
export const labelEventClient = {
    /**
     * Todo el historial, por páginas. Sin paginar se cortaba en la fila 1000 y, como el orden es del más viejo al más
     * nuevo, perdía justo los cambios recientes: el dashboard mostraba etiquetas viejas en un negocio con historia.
     * Sin `raw_payload` (el webhook entero, varios KB por evento): ninguna pantalla lo lee.
     */
    async fetchLabelEvents(): Promise<ConversationLabelEvent[]> {
        return readAllPages<ConversationLabelEvent>((from, to) => supabase
            .schema("cw")
            .from(CW_DATA_PLANE.labelEvents)
            .select("id, chatwoot_conversation_id, previous_labels, next_labels, added_labels, removed_labels, event_source, occurred_at, detected_at, event_key")
            .order("occurred_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to));
    },
};

export const LabelEventService = labelEventClient;
