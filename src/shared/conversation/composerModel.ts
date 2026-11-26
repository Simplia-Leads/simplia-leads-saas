import type { NormalizedMessageTiming } from "@/domain/conversation";
import { getAttrs, getContactAttrs, getConversationMessageRole, toUnixSeconds } from "@/lib/leadDisplay";

// Puente entre las mil formas en que un mensaje llega (API viva de Chatwoot con
// `created_at` en unix segundos, archivo histórico de Supabase con
// `created_at_chatwoot` en ISO) y la forma normalizada que consume el dominio
// puro. Todo lo que sabe de esas formas vive aquí, no en src/domain.
export const toNormalizedMessageTimings = (messages: unknown[]): NormalizedMessageTiming[] =>
    (messages || []).map((message) => {
        const record = (message || {}) as { created_at?: unknown; created_at_chatwoot?: unknown };
        const unixSeconds = toUnixSeconds(record.created_at || record.created_at_chatwoot);
        return {
            role: getConversationMessageRole(message),
            createdAtMs: unixSeconds > 0 ? unixSeconds * 1000 : 0,
        };
    });

// `agente` es el checkbox (contact attribute) que ya existía y que el nodo IF
// "Agent?" de AMBOS workflows de n8n evalúa antes de dejar responder al bot:
// marcado = el bot no contesta a ese lead y la atención es 100% humana.
// Es un atributo del CONTACTO, así que aplica a todas las conversaciones de esa
// persona — que es justo lo que se quiere para un traspaso a un vendedor.
export const AGENT_HANDOFF_ATTRIBUTE_KEY = "agente";

// Chatwoot devuelve los checkbox como boolean, pero el snapshot histórico y
// algunos payloads los traen como "true"/"1". Se normaliza sin confiar en el tipo.
//
// Manda SIEMPRE el valor del contacto, que es el que escribe el toggle y el único
// que evalúa el IF "Agent?" de n8n. No se usa getAttrs() a secas porque mezcla las
// tres fuentes dando precedencia a la conversación, y ahí `agente` significa otra
// cosa: cw.save_manual_sale_v2 guarda en conversation_custom_attributes el NOMBRE
// del responsable de la venta ("Carlos Asesor"), que taparía el booleano real.
// El getAttrs() de respaldo cubre los snapshots viejos, aplanados en una sola
// columna, donde el contacto no trae la clave.
export const isAgentHandoffEnabled = (lead: unknown): boolean => {
    const contactAttrs = getContactAttrs(lead as never) || {};
    const value = AGENT_HANDOFF_ATTRIBUTE_KEY in contactAttrs
        ? contactAttrs[AGENT_HANDOFF_ATTRIBUTE_KEY]
        : getAttrs(lead)?.[AGENT_HANDOFF_ATTRIBUTE_KEY];
    if (typeof value === "boolean") return value;
    const text = String(value ?? "").trim().toLowerCase();
    return text === "true" || text === "1" || text === "si" || text === "sí";
};

// Burbuja optimista: se pinta al instante con el mismo shape que consume
// getDisplayMessages, y se reemplaza por el historial real al confirmar el envío.
export const buildOptimisticOutgoingMessage = (content: string) => ({
    id: `optimistic-${Date.now()}`,
    content,
    message_type: 1,
    message_direction: "outgoing",
    private: false,
    created_at: Math.floor(Date.now() / 1000),
});
