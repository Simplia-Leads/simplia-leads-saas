import type { ChatwootConversation } from "../../domain/conversation";
import type { UnknownRecord } from "../../domain/common/types";
import { asRecord } from "../../domain/common/types";
import type { ConversationMessage, Inbox } from "../../domain/lead";
import { invokeAuthenticatedFunction } from "@/infrastructure/supabase/EdgeFunctionClient";

export interface ChatwootRequestOptions {
    signal?: AbortSignal;
}

type ChatwootHttpMethod = "GET" | "POST" | "PUT" | "DELETE";

interface ChatwootProxyResponse {
    data: unknown;
    error?: string;
}

// The Chatwoot API token for this organization lives only in Supabase
// Vault; the browser never sees it. Every call goes through the
// chatwoot-proxy Edge Function, which resolves the caller's organization
// from their Supabase JWT and makes the real Chatwoot call server-side.
// Wrapping the response as { data } keeps every axios.get(...).data access
// below working unchanged.
const chatwootRequest = async (
    method: ChatwootHttpMethod,
    path: string,
    options: { params?: UnknownRecord; data?: UnknownRecord; leadConversationId?: number | string } = {},
): Promise<{ data: unknown }> => {
    const result = await invokeAuthenticatedFunction<ChatwootProxyResponse>("chatwoot-proxy", {
        method,
        path,
        params: options.params,
        data: options.data,
        // Las rutas de contacto no llevan la conversación: sin esto el proxy no sabe de qué lead era el cambio
        // ni a quién pasárselo (`describeLeadAction`, 2026-12-01).
        ...(options.leadConversationId !== undefined ? { leadConversationId: String(options.leadConversationId) } : {}),
    });
    return { data: result.data };
};

export interface ChatwootConversationFilters extends ChatwootRequestOptions {
    page?: number;
    status?: string;
    sort_by?: string;
    q?: string;
    since?: string;
    until?: string;
    labels?: string[];
    inbox_id?: string;
}

export interface ChatwootListResponse<TItem> {
    payload: TItem[];
    meta: UnknownRecord;
}

export interface ChatwootReportingEventFilters extends ChatwootRequestOptions {
    since: string;
    until: string;
    page?: number;
}

export interface ChatwootAccountReportFilters extends ChatwootRequestOptions {
    metric: string;
    since: string;
    until: string;
}

const unwrapBody = (body: unknown) => {
    const record = asRecord(body);
    return record.data ?? body;
};

const readPayloadArray = (body: unknown): UnknownRecord[] => {
    const rawBody = unwrapBody(body);
    if (Array.isArray(rawBody)) return rawBody.filter((item): item is UnknownRecord => typeof item === "object" && item !== null && !Array.isArray(item));

    const record = asRecord(rawBody);
    const payload = record.payload;
    return Array.isArray(payload)
        ? payload.filter((item): item is UnknownRecord => typeof item === "object" && item !== null && !Array.isArray(item))
        : [];
};

const readMeta = (body: unknown, fallbackCount: number): UnknownRecord => {
    const rawBody = unwrapBody(body);
    const record = asRecord(rawBody);
    const meta = asRecord(record.meta);
    return Object.keys(meta).length > 0
        ? meta
        : { all_count: fallbackCount, total_count: fallbackCount };
};

const readPayloadOrBody = (body: unknown) => {
    const rawBody = unwrapBody(body);
    if (Array.isArray(rawBody)) return rawBody;

    const record = asRecord(rawBody);
    return record.payload ?? rawBody;
};

const toConversationArray = (items: UnknownRecord[]): ChatwootConversation[] =>
    items.map((item) => item as unknown as ChatwootConversation);

const toInboxArray = (items: UnknownRecord[]): Inbox[] =>
    items
        .map((item) => ({
            ...item,
            id: Number(item.id),
        }) as Inbox)
        .filter((inbox) => Number.isFinite(inbox.id));

const toMessageArray = (items: UnknownRecord[]): ConversationMessage[] =>
    items.map((item) => item as ConversationMessage);

export const chatwootClient = {
    async getConversations(params: ChatwootConversationFilters = {}): Promise<ChatwootListResponse<ChatwootConversation>> {
        try {
            if (params.q) {
                const contactsResponse = await chatwootRequest("GET", "/contacts/search", { params: { q: params.q } });
                const contacts = readPayloadArray(contactsResponse.data);

                if (contacts.length === 0) {
                    return { payload: [], meta: { count: 0, all_count: 0 } };
                }

                const conversationResults = await Promise.all(contacts.map(async (contact) => {
                    try {
                        const response = await chatwootRequest("GET", `/contacts/${contact.id}/conversations`);
                        return readPayloadArray(response.data);
                    } catch (error) {
                        console.error(`Error fetching conversations for contact ${String(contact.id)}`, error);
                        return [];
                    }
                }));

                let conversations = conversationResults.flat();
                if (params.labels && params.labels.length > 0) {
                    conversations = conversations.filter((conversation) => {
                        const labels = Array.isArray(conversation.labels) ? conversation.labels.map(String) : [];
                        return labels.some((label) => params.labels?.includes(label));
                    });
                }

                return {
                    payload: toConversationArray(conversations),
                    meta: {
                        count: conversations.length,
                        all_count: conversations.length,
                    },
                };
            }

            const response = await chatwootRequest("GET", "/conversations", {
                params: {
                    page: params.page || 1,
                    status: params.status || "all",
                    assignee_type: "all",
                    sort_by: params.sort_by || "last_activity_at_desc",
                    since: params.since,
                    until: params.until,
                    labels: params.labels ? params.labels.join(",") : undefined,
                    inbox_id: params.inbox_id,
                },
            });

            const conversations = readPayloadArray(response.data);
            return {
                payload: toConversationArray(conversations),
                meta: readMeta(response.data, conversations.length),
            };
        } catch (error) {
            console.error("Error fetching Chatwoot conversations:", error);
            throw error;
        }
    },

    async getLabels(_params?: ChatwootRequestOptions): Promise<string[]> {
        try {
            const response = await chatwootRequest("GET", "/labels");
            return readPayloadArray(response.data)
                .map((label) => String(label.title || "").trim())
                .filter(Boolean);
        } catch (error) {
            console.error("Error fetching Chatwoot labels:", error);
            throw error;
        }
    },

    async getInboxes(_params?: ChatwootRequestOptions): Promise<Inbox[]> {
        try {
            const response = await chatwootRequest("GET", "/inboxes");
            return toInboxArray(readPayloadArray(response.data));
        } catch (error) {
            console.error("Error fetching Chatwoot inboxes:", error);
            return [];
        }
    },

    async getContacts(params: { page?: number } = {}): Promise<UnknownRecord[]> {
        try {
            const response = await chatwootRequest("GET", "/contacts", { params: { page: params.page || 1 } });
            return readPayloadArray(response.data);
        } catch (error) {
            console.error("Error fetching Chatwoot contacts:", error);
            return [];
        }
    },

    // Solo la página más reciente (~20 mensajes), sin recorrer hacia atrás.
    // Uso: completar lo que la BD todavía no sincronizó (lo de hoy), no
    // reconstruir el historial completo — para eso está `getMessages`.
    async getLatestMessages(conversationId: number, _params?: ChatwootRequestOptions): Promise<ConversationMessage[]> {
        try {
            const response = await chatwootRequest("GET", `/conversations/${conversationId}/messages`);
            return toMessageArray(readPayloadArray(response.data));
        } catch (error) {
            console.error(`Error fetching latest messages for conversation ${conversationId}:`, error);
            return [];
        }
    },

    async getMessages(conversationId: number, _params?: ChatwootRequestOptions): Promise<ConversationMessage[]> {
        // Chatwoot pagina /messages en páginas de ~20, más recientes primero
        // (ascendente DENTRO de cada página) — sin recorrer hacia atrás con
        // `before`, una conversación con más actividad que eso (cada cambio de
        // etiqueta también cuenta como mensaje) se cortaba a la mitad y el
        // historial nunca llegaba a su inicio real. Tope de páginas como
        // salvaguarda, no como límite esperado.
        const MAX_PAGES = 25;
        const allMessages: ConversationMessage[] = [];
        let before: number | undefined;

        for (let page = 0; page < MAX_PAGES; page += 1) {
            try {
                const response = await chatwootRequest("GET", `/conversations/${conversationId}/messages`, {
                    params: before ? { before } : undefined,
                });
                const items = toMessageArray(readPayloadArray(response.data));
                if (items.length === 0) break;

                allMessages.unshift(...items);

                const oldestId = Number(items[0]?.id);
                if (!Number.isFinite(oldestId) || oldestId === before) break;
                before = oldestId;
            } catch (error) {
                console.error(`Error fetching messages for conversation ${conversationId} (page ${page}):`, error);
                break;
            }
        }

        return allMessages;
    },

    async getConversationDetails(conversationId: number, _params?: ChatwootRequestOptions): Promise<unknown | null> {
        try {
            const response = await chatwootRequest("GET", `/conversations/${conversationId}`);
            return readPayloadOrBody(response.data);
        } catch (error) {
            console.error(`Error fetching conversation details for ${conversationId}:`, error);
            return null;
        }
    },

    async getAttributeDefinitions(_params?: ChatwootRequestOptions): Promise<UnknownRecord[]> {
        const requestVariants: Array<UnknownRecord | undefined> = [
            undefined,
            { attribute_model: 1 },
            { attribute_model: "contact" },
            { attribute_scope: "contact" },
        ];
        const byKey = new Map<string, UnknownRecord>();

        try {
            const results = await Promise.allSettled(
                requestVariants.map((requestParams) =>
                    chatwootRequest("GET", "/custom_attribute_definitions", { params: requestParams }),
                ),
            );

            results.forEach((result) => {
                if (result.status !== "fulfilled") return;

                readPayloadArray(result.value.data).forEach((definition) => {
                    const key = String(definition.attribute_key || definition.key || definition.id || "").trim();
                    if (!key) return;

                    byKey.set(key, {
                        ...(byKey.get(key) || {}),
                        ...definition,
                    });
                });
            });

            return Array.from(byKey.values());
        } catch (error) {
            console.error("Error fetching Chatwoot attribute definitions:", error);
            return [];
        }
    },

    async getReportingEvents(params: ChatwootReportingEventFilters): Promise<UnknownRecord[]> {
        try {
            const response = await chatwootRequest("GET", "/reporting_events", {
                params: {
                    since: params.since,
                    until: params.until,
                    page: params.page || 1,
                },
            });
            return readPayloadArray(response.data);
        } catch (error) {
            console.error("Error fetching Chatwoot reporting events:", error);
            return [];
        }
    },

    async getAccountReports(params: ChatwootAccountReportFilters): Promise<unknown | null> {
        try {
            const response = await chatwootRequest("GET", "/reports/summary", {
                params: {
                    since: params.since,
                    until: params.until,
                },
            });
            return readPayloadOrBody(response.data);
        } catch (error) {
            console.error("Error fetching Chatwoot account reports:", error);
            return null;
        }
    },

    // Responde al lead desde el dashboard (pestaña Conversaciones).
    // `message_type: "outgoing"` + `private: false` es lo que hace que el
    // mensaje llegue de verdad al cliente — y también lo que cuenta
    // public.count_whatsapp_messages para la cuota del plan, así que esto NO
    // es gratis para el negocio. Un `private: true` sería una nota interna
    // (fuera de alcance). El envío está bloqueado server-side para
    // organizaciones en prueba gratuita (ver chatwoot-proxy).
    async sendMessage(conversationId: number, content: string): Promise<unknown> {
        const response = await chatwootRequest("POST", `/conversations/${conversationId}/messages`, {
            data: { content, message_type: "outgoing", private: false },
        });
        return unwrapBody(response.data);
    },

    async updateConversationLabels(conversationId: number, labels: string[]): Promise<unknown> {
        try {
            const response = await chatwootRequest("POST", `/conversations/${conversationId}/labels`, {
                data: { labels },
            });
            return response.data;
        } catch (error) {
            console.error(`Error updating labels for conversation ${conversationId}:`, error);
            throw error;
        }
    },

    async updateConversationCustomAttributes(
        conversationId: number,
        customAttributes: UnknownRecord,
    ): Promise<unknown> {
        try {
            const response = await chatwootRequest("POST", `/conversations/${conversationId}/custom_attributes`, {
                data: { custom_attributes: customAttributes },
            });
            return response.data;
        } catch (error) {
            console.error(`Error updating custom attributes for conversation ${conversationId}:`, error);
            throw error;
        }
    },

    async updateContact(
        contactId: number,
        data: UnknownRecord,
        context: { leadConversationId?: number | string } = {},
    ): Promise<unknown> {
        try {
            const response = await chatwootRequest("PUT", `/contacts/${contactId}`, { data, leadConversationId: context.leadConversationId });
            return response.data;
        } catch (error) {
            console.error(`Error updating contact ${contactId}:`, error);
            throw error;
        }
    },
};
