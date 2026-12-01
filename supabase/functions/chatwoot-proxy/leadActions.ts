/**
 * Qué acción sobre un lead representa una petición que pasa por este proxy.
 *
 * Por qué aquí: `chatwoot-proxy` es un passthrough genérico, y es **el único punto del sistema que
 * sabe qué persona hizo clic** — aguas abajo todo sale con el token de Chatwoot del negocio. Hasta
 * hoy ninguna acción sobre un lead quedaba registrada: de las 20 acciones que hay en
 * `organization_action_log` en producción, todas son de configuración, integraciones y campañas.
 *
 * No se intentó registrar desde el navegador a propósito: el cliente elegiría el valor del actor y
 * sería falsificable. (Y de hecho no podría: `authenticated` solo tiene SELECT sobre
 * `cw.conversation_label_events_v2`, que es por lo que `LabelEventClient` lleva fallando en silencio.)
 *
 * Puro y sin dependencias, para poder probarlo sin SES, sin Supabase y sin Chatwoot.
 */

export type LeadActionName =
    | "reply_to_lead"
    | "change_lead_stage"
    | "schedule_human_appointment"
    | "register_sale"
    | "toggle_agent_handoff"
    | "update_lead_attributes"
    | "update_lead_contact";

/**
 * Las etiquetas con las que una persona registra una cita o una venta (`DEFAULT_TAG_CONFIG`:
 * `humanAppointmentTargetLabel` / `humanSaleTargetLabel`). Con ellas, «cambió la etapa» pasa a ser la acción que
 * cuenta en Operación (fase 2 del rediseño, 2026-12-01). Hasta entonces «Agendó cita» no quedaba en ninguna
 * parte: el registro desde el navegador (`LabelEventClient`) fallaba siempre.
 */
export const HUMAN_APPOINTMENT_LABEL = "cita_agendada_humano";
export const HUMAN_SALE_LABEL = "venta_exitosa";

export interface LeadActionDescriptor {
    action: LeadActionName;
    /** Id de la conversación cuando la ruta lo lleva; null en las rutas de contacto. */
    conversationId: string | null;
    /** Resumen seguro para `new_value`. Nunca el cuerpo completo: la regla del log prohíbe secretos. */
    summary: Record<string, unknown>;
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

const asStringArray = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((item) => String(item ?? "").trim()).filter(Boolean) : [];

/**
 * Traduce método + ruta + cuerpo a una acción auditable, o `null` si la petición no toca a un lead
 * (lecturas, búsquedas, etc.: la inmensa mayoría del tráfico de este proxy).
 */
export const describeLeadAction = (
    method: string,
    path: string,
    data: unknown,
    /**
     * La conversación desde la que se tocó un contacto (el navegador la manda como `leadConversationId`). Las rutas
     * de contacto no la llevan, y sin ella no se puede saber de qué lead era ni pasárselo a quien lo tocó.
     */
    contextConversationId: string | null = null,
): LeadActionDescriptor | null => {
    const contextConversation = /^\d+$/.test(String(contextConversationId ?? "")) ? String(contextConversationId) : null;
    const verb = String(method || "").toUpperCase();
    const body = asRecord(data);

    const messages = path.match(/^\/conversations\/(\d+)\/messages\/?$/);
    if (verb === "POST" && messages) {
        // Una nota privada no es una respuesta al cliente: no cuenta como atención.
        if (body.private === true) return null;
        return {
            action: "reply_to_lead",
            conversationId: messages[1],
            summary: { caracteres: String(body.content ?? "").length },
        };
    }

    const labels = path.match(/^\/conversations\/(\d+)\/labels\/?$/);
    if (verb === "POST" && labels) {
        const nextLabels = asStringArray(body.labels);
        // La venta gana sobre la cita si vinieran juntas: es el resultado final.
        const action: LeadActionName = nextLabels.includes(HUMAN_SALE_LABEL)
            ? "register_sale"
            : nextLabels.includes(HUMAN_APPOINTMENT_LABEL)
                ? "schedule_human_appointment"
                : "change_lead_stage";
        return {
            action,
            conversationId: labels[1],
            summary: { etiquetas: nextLabels },
        };
    }

    const conversationAttrs = path.match(/^\/conversations\/(\d+)\/custom_attributes\/?$/);
    if (verb === "POST" && conversationAttrs) {
        const attrs = asRecord(body.custom_attributes);
        return {
            action: "update_lead_attributes",
            conversationId: conversationAttrs[1],
            // Solo los NOMBRES de los campos tocados: los valores pueden ser datos del cliente.
            summary: { campos: Object.keys(attrs) },
        };
    }

    const contact = path.match(/^\/contacts\/(\d+)\/?$/);
    if (verb === "PUT" && contact) {
        const attrs = asRecord(body.custom_attributes);
        // **`agente` significa dos cosas distintas** (ver CLAUDE.md): en el CONTACTO es el checkbox
        // de «Seguimiento manual» que silencia al asistente, y en la CONVERSACIÓN es el nombre del
        // responsable de una venta manual. Esta rama es la del contacto, así que es el checkbox.
        if ("agente" in attrs) {
            return {
                action: "toggle_agent_handoff",
                conversationId: contextConversation,
                summary: { contacto: contact[1], seguimiento_manual: attrs.agente === true },
            };
        }
        return {
            action: "update_lead_contact",
            conversationId: contextConversation,
            summary: { contacto: contact[1], campos: Object.keys(attrs) },
        };
    }

    return null;
};

/**
 * Una cita o una venta registrada por una persona saca al lead de «Leads por atender» y lo pasa al «Historial de
 * leads» (`public.close_lead_to_history`, 2026-12-01). También cierra su asignación: hasta entonces una derivación
 * nunca se cerraba y el asesor seguía «cargado» en el reparto con leads ya resueltos.
 */
export type LeadAttendOutcome = "appointment" | "sale";

export const leadAttendOutcome = (action: LeadActionName): LeadAttendOutcome | null =>
    action === "schedule_human_appointment" ? "appointment" : action === "register_sale" ? "sale" : null;

/** Lo que se muestra en Ajustes → Actividad. Sin esto la columna diría el nombre interno. */
export const LEAD_ACTION_LABEL: Record<LeadActionName, string> = {
    reply_to_lead: "Respondió a un lead",
    change_lead_stage: "Cambió la etapa de un lead",
    schedule_human_appointment: "Registró una cita",
    register_sale: "Registró una venta",
    toggle_agent_handoff: "Cambió el seguimiento manual",
    update_lead_attributes: "Editó los datos de un lead",
    update_lead_contact: "Editó el contacto de un lead",
};
