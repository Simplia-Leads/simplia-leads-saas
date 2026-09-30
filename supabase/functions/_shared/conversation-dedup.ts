/**
 * Reconciliación de conversaciones duplicadas creadas por Chatwoot.
 *
 * Origen (2026-09-30, Bolsa De Valores Quito / chatwoot-test4): un mismo
 * contacto de Telegram envió varios mensajes casi simultáneos (dos /start
 * seguidos de "info", todos dentro del mismo segundo) ANTES de tener ninguna
 * conversación abierta. Chatwoot resuelve "¿existe ya una conversación abierta
 * para este contact_inbox?" con un find-or-create que no es atómico — cada
 * mensaje llegó a un worker distinto, ninguno vio todavía el INSERT de los
 * otros, y los tres crearon su propia conversación nueva. El bot respondió
 * correctamente una vez por conversación (eso SÍ funcionó bien), pero el
 * cliente recibió el flujo de bienvenida completo 3 veces porque había 3
 * conversaciones reales, no una. No es la colisión de `chatwoot_account_id`
 * documentada en INCIDENTE_COLISION_ACCOUNT_ID_2026-09-24.md (test3/test4
 * usan hosts distintos) y no depende de nada que n8n decida: Chatwoot ya
 * había creado las 3 conversaciones antes de que nuestro webhook o el bot las
 * vieran.
 *
 * No existe una condición de carrera que podamos arreglar del lado de
 * Chatwoot (no es código de este repo). Lo que SÍ podemos garantizar es el
 * invariante de producto: como mucho una conversación ABIERTA por
 * contacto+inbox. `chatwoot-label-webhook` ya recibe `conversation_created`
 * para cada conversación nueva — este módulo, llamado desde ahí, resuelve
 * (cierra) cualquier conversación abierta que no sea la más antigua del
 * mismo contacto en el mismo inbox. Corre en cuanto Chatwoot crea la
 * conversación, muy por delante del buffer de ~90s (`Wait_0s`) que el bot de
 * n8n usa antes de responder, así que en la práctica el bot nunca llega a
 * contestar dentro de un duplicado.
 */

type UnknownRecord = Record<string, unknown>;

export interface ChatwootAccess {
    baseUrl: string;
    accountId: number;
    apiToken: string;
}

export interface ReconcileDuplicateConversationInput {
    chatwoot: ChatwootAccess;
    contactId: number;
    inboxId: number;
    conversationId: number;
    /** `conversation.created_at` tal como llega en el payload del webhook (epoch seconds). */
    conversationCreatedAt: number;
}

export interface ReconcileDuplicateConversationResult {
    action: "kept_canonical" | "resolved_duplicate" | "skipped";
    canonicalConversationId?: number;
    reason?: string;
}

const asArray = (value: unknown): UnknownRecord[] =>
    Array.isArray(value) ? value.filter((row): row is UnknownRecord => Boolean(row) && typeof row === "object") : [];

/**
 * Deja como mucho UNA conversación abierta por (contacto, inbox): si esta
 * conversación no es la más antigua entre las abiertas, la resuelve y deja
 * una nota privada apuntando a la que sí queda activa.
 *
 * Best-effort por diseño — igual que el resto de efectos secundarios de este
 * webhook (ver `syncLeadAssignment`): si Chatwoot no responde o el contacto ya
 * no tiene más conversaciones abiertas, no debe romper el procesamiento del
 * evento principal, que alimenta todo el dashboard.
 */
export const reconcileDuplicateOpenConversation = async (
    input: ReconcileDuplicateConversationInput,
): Promise<ReconcileDuplicateConversationResult> => {
    const { chatwoot, contactId, inboxId, conversationId, conversationCreatedAt } = input;
    if (!Number.isFinite(contactId) || contactId <= 0) return { action: "skipped", reason: "sin contact id" };
    if (!Number.isFinite(inboxId) || inboxId <= 0) return { action: "skipped", reason: "sin inbox id" };
    if (!Number.isFinite(conversationId) || conversationId <= 0) return { action: "skipped", reason: "sin conversation id" };

    const listResponse = await fetch(
        `${chatwoot.baseUrl}/api/v1/accounts/${chatwoot.accountId}/contacts/${contactId}/conversations`,
        {
            headers: { api_access_token: chatwoot.apiToken },
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!listResponse.ok) {
        throw new Error(`Chatwoot rechazó listar conversaciones del contacto ${contactId} (HTTP ${listResponse.status})`);
    }
    const listPayload = await listResponse.json();
    const conversations = asArray(listPayload?.payload);

    const openSiblings = conversations.filter((row) =>
        Number(row.inbox_id) === inboxId
        && row.status === "open"
        && Number(row.id) !== conversationId
    );
    if (openSiblings.length === 0) return { action: "kept_canonical" };

    const oldestSibling = openSiblings.reduce((oldest, row) =>
        Number(row.created_at) < Number(oldest.created_at) ? row : oldest
    );
    const oldestSiblingCreatedAt = Number(oldestSibling.created_at);

    // Esta conversación sigue siendo la canónica si es la más antigua (o
    // empata): no tocar nada, que la resuelva el otro lado cuando le toque.
    if (Number.isFinite(oldestSiblingCreatedAt) && oldestSiblingCreatedAt >= conversationCreatedAt) {
        return { action: "kept_canonical" };
    }

    const canonicalConversationId = Number(oldestSibling.id);

    const resolveResponse = await fetch(
        `${chatwoot.baseUrl}/api/v1/accounts/${chatwoot.accountId}/conversations/${conversationId}/toggle_status`,
        {
            method: "POST",
            headers: { api_access_token: chatwoot.apiToken, "Content-Type": "application/json" },
            body: JSON.stringify({ status: "resolved" }),
            signal: AbortSignal.timeout(10000),
        },
    );
    if (!resolveResponse.ok) {
        throw new Error(`No se pudo resolver la conversación duplicada #${conversationId} (HTTP ${resolveResponse.status})`);
    }

    try {
        await fetch(
            `${chatwoot.baseUrl}/api/v1/accounts/${chatwoot.accountId}/conversations/${conversationId}/messages`,
            {
                method: "POST",
                headers: { api_access_token: chatwoot.apiToken, "Content-Type": "application/json" },
                body: JSON.stringify({
                    content: `Conversación duplicada: el mismo contacto escribió casi al mismo tiempo en otra conversación de este canal. Fusionada automáticamente — la activa es la #${canonicalConversationId}.`,
                    private: true,
                }),
                signal: AbortSignal.timeout(10000),
            },
        );
    } catch {
        // La nota es solo contexto para un humano; nunca debe impedir que el
        // duplicado quede cerrado.
    }

    return { action: "resolved_duplicate", canonicalConversationId };
};
