import type { ApprovalCategory } from "./leadWorkflowRules";

/**
 * «Qué llega aquí» de cada lista de leads (decisión del dueño, 2026-12-22: «no se sabe el listado, qué va a llegar
 * ahí»). Una sola fuente para Aprobaciones, Conversaciones y Seguimiento, para que la misma bandeja no se explique de
 * dos formas. Cada texto describe la regla viva:
 *   - Aprobaciones: `APPROVAL_CATEGORY_OF_TYPE` y `decideLeadWorkflowRoute` (`leadWorkflowRules.ts`).
 *   - Leads por atender: `public.leads_to_attend` v4 (`tiene_dudas` y `gestion_humana`; fuera de horario y fallas del
 *     modelo ya no entran).
 *   - Historial y regreso: `newMessageBehavior` (cita, venta y venta perdida no se reabren).
 *   - Seguimiento: `DEFAULT_TAG_CONFIG` (`seguimiento_humano` en la Cola, `cita_agendada` en Citas Agendadas).
 * Habla en el idioma del negocio: nunca nombres de etiqueta ni «Chatwoot» (`inboxDescriptions.test.mjs`).
 */

export const APPROVALS_INTRO =
    "Aquí llega solo lo que pide un asesor y necesita tu visto bueno. Lo que hace un administrador se aplica al momento y "
    + "queda en Ajustes → Actividad. Antes de aplicar cada solicitud revisamos que el lead siga como cuando se pidió.";

const APPROVAL_CATEGORY_DESCRIPTION: Record<ApprovalCategory, string> = {
    listado: "Un asesor pide quedarse con un lead del Listado de conversaciones. Al aprobar, pasa a sus «Leads por atender».",
    leads_por_atender:
        "Un asesor pide mandar un lead suyo al Listado o a otro asesor. Al aprobar, el lead se mueve; al rechazar, se queda con él.",
    historial:
        "Citas agendadas por una persona que están en el Historial: un asesor pide la cita de otro asesor, o pide pasar la "
        + "suya a otro. Al aprobar, el lead pasa a «Leads por atender» de quien lo recibe.",
    cola: "Un asesor pide el seguimiento de un lead de la Cola de Trabajo Diaria. Al aprobar, pasa a sus «Leads por atender».",
    citas_agendadas:
        "Un asesor registra el resultado de una cita que agendó el asistente: venta exitosa (con monto y fecha) o venta "
        + "perdida. Al aprobar, el lead pasa a su Historial.",
    venta_manual:
        "Ventas que un asesor cargó a mano, una sola o un Excel completo. Al aprobar, se guardan y cada una entra al "
        + "Historial de su responsable.",
    importar_leads:
        "Leads que un asesor importó de un Excel. Al aprobar, cada uno entra a «Leads por atender» del asesor elegido, "
        + "salvo los que ya tienen otro asesor, una cita o una venta.",
    disponibilidad:
        "Un asesor pide dejar de recibir leads. Para aprobar, repartes sus «Leads por atender» entre el equipo y queda como No disponible.",
};

export const approvalCategoryDescription = (category: ApprovalCategory): string => APPROVAL_CATEGORY_DESCRIPTION[category];

/** Las tres vistas de Conversaciones (`CONVERSATIONS_VIEWS`). */
export type ConversationsViewKey = "listado" | "atender" | "historial";

/** Quien ve todo el negocio (`seesEverything`) o el asesor, que solo ve lo suyo. */
export interface AudienceText {
    admin: string;
    advisor: string;
}

export const CONVERSATIONS_VIEW_DESCRIPTION: Record<ConversationsViewKey, AudienceText> = {
    listado: {
        admin: "Todas las conversaciones del negocio. Mientras un lead está aquí lo atiende el asistente; desde aquí lo "
            + "asignas a un asesor.",
        advisor: "Solo lectura: todas las conversaciones del negocio, que atiende el asistente. Si quieres un lead, ábrelo y "
            + "pídelo: un administrador lo aprueba.",
    },
    atender: {
        admin: "La bandeja de cada asesor, una fila por conversación. Llega aquí quien pidió hablar con una persona o el "
            + "asistente pasó a tu equipo según tus preguntas; lo que un administrador asignó o se tomó de la Cola de "
            + "Trabajo; lo importado de un Excel; las respuestas a una campaña de un asesor; y lo que vuelve del Historial "
            + "cuando el cliente escribe de nuevo. Sale con «Resuelto», «Enviar al Listado» o «Enviar a otro asesor». "
            + "Primero lo más urgente.",
        advisor: "Tus leads: los que el asistente te pasó, los que un administrador te asignó o te aprobó, y los que volvieron "
            + "de tu Historial porque el cliente escribió de nuevo. Primero lo más urgente; respóndeles y, al terminar, "
            + "márcalos como «Resuelto».",
    },
    historial: {
        admin: "Lo que cerró una persona, en las fechas de arriba: resuelto (con el estado que se eligió), cita agendada por "
            + "una persona, venta exitosa o venta perdida, con quién y cuándo. Si el cliente vuelve a escribir, regresa a "
            + "«Leads por atender» o al Listado según cómo salió; una cita o una venta no se reabren: llega como lead nuevo.",
        advisor: "Los leads que ya cerraste, en las fechas de arriba. Si el cliente vuelve a escribir, regresa a tus «Leads por "
            + "atender»; una cita o una venta no se reabren. Aquí también puedes consultar y pedir las citas de otro asesor.",
    },
};

export const conversationsViewDescription = (view: ConversationsViewKey, seesEverything: boolean): string =>
    CONVERSATIONS_VIEW_DESCRIPTION[view][seesEverything ? "admin" : "advisor"];

/** Las tres secciones de Seguimiento. */
export const FOLLOWUP_SECTION_DESCRIPTION = {
    cola: {
        admin: "Leads que el seguimiento automático de Campañas pasó al equipo y todavía no tienen asesor. Quédate con uno o "
            + "asígnalo: pasa a «Leads por atender».",
        advisor: "Leads que el seguimiento automático de Campañas pasó al equipo y todavía no tienen asesor. Pide el "
            + "seguimiento de uno: un administrador lo aprueba y pasa a tu «Leads por atender».",
    },
    citas: {
        admin: "Leads con una cita o reunión que agendó el asistente. Cuando se concreta, registra la venta exitosa o la venta "
            + "perdida: el lead pasa al Historial.",
        advisor: "Leads con una cita o reunión que agendó el asistente. Cuando se concreta, registra la venta exitosa o la "
            + "venta perdida: un administrador la aprueba y el lead pasa a tu Historial.",
    },
    ventas: {
        admin: "Todas las ventas marcadas como exitosas: las registradas desde Citas Agendadas o desde el Historial de leads, "
            + "y las ventas manuales. Fíltralas y expórtalas.",
        advisor: "Todas las ventas marcadas como exitosas: las registradas desde Citas Agendadas o desde el Historial de leads, "
            + "y las ventas manuales. Fíltralas y expórtalas.",
    },
} satisfies Record<"cola" | "citas" | "ventas", AudienceText>;

export const followupSectionDescription = (section: keyof typeof FOLLOWUP_SECTION_DESCRIPTION, isLeadAdmin: boolean): string =>
    FOLLOWUP_SECTION_DESCRIPTION[section][isLeadAdmin ? "admin" : "advisor"];
