/**
 * Ejemplos de conversación de los dos avisos de un canal (Integraciones → Canales, 2026-12-15).
 *
 * Los muestra el icono de información de cada interruptor, como la vista simulada del onboarding. Los textos son
 * los reales: el del aviso «asistente apagado» es `BOT_OFF_NOTICE_TEXT` y el de fuera de horario es el del nodo
 * `OUT_OF_HOURS_NOTICE` de n8n (`channelServiceNotices.test.mjs` los compara contra n8n). Pura: sin React ni red.
 */
import { BOT_OFF_NOTICE_TEXT, OFF_HOURS_NOTICE_LEAD } from "./channelServiceNotices";

export type ChannelNoticeExampleMessage = { from: "bot" | "client"; text: string };

export type ChannelNoticeExample = {
    /** Qué ve el cliente. Sin mensajes del asistente = no recibe nada. */
    messages: ChannelNoticeExampleMessage[];
    /** Qué pasa con el mensaje del cliente, dicho sin rodeos. */
    caption: string;
};

/** Con el asistente encendido y el negocio fuera de su horario. */
export const offHoursNoticeExample = (enabled: boolean): ChannelNoticeExample => {
    const client: ChannelNoticeExampleMessage = {
        from: "client",
        text: "Hola, quisiera saber si tienen disponibilidad esta semana.",
    };
    if (!enabled) {
        return {
            messages: [client],
            caption: "Sin aviso: el cliente no recibe ninguna respuesta. El mensaje queda en Conversaciones con la etiqueta «fuera_de_horario» para que tu equipo lo vea.",
        };
    }
    return {
        messages: [client, { from: "bot", text: `${OFF_HOURS_NOTICE_LEAD}Le responderemos a partir de mañana a las 09:00.` }],
        caption: "Es solo información. El asistente no guarda el mensaje para responderlo cuando abras: a esa hora nadie le escribe solo. El mensaje queda en Conversaciones con la etiqueta «fuera_de_horario» para que tu equipo lo retome.",
    };
};

/** Con el asistente apagado en el canal. */
export const botOffNoticeExample = (enabled: boolean): ChannelNoticeExample => {
    const client: ChannelNoticeExampleMessage = {
        from: "client",
        text: "Hola, buenas tardes. ¿Me pueden dar información?",
    };
    if (!enabled) {
        return {
            messages: [client],
            caption: "Sin aviso: el cliente no recibe ninguna respuesta automática. Lo atiende tu equipo desde Conversaciones.",
        };
    }
    return {
        messages: [client, { from: "bot", text: BOT_OFF_NOTICE_TEXT }],
        caption: "Es solo información: un único aviso por conversación cada 12 horas, aunque el cliente siga escribiendo. Después responde tu equipo desde Conversaciones.",
    };
};
