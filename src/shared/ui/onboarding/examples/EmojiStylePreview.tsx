import { WhatsAppChatPreview, type ChatPreviewMessage } from "./WhatsAppChatPreview";

/**
 * How the same short conversation reads with each emoji setting. Mirrors what
 * each option really does (EMOJI_MODE_OPTIONS): "moderate" puts at least one
 * emoji per message, "none" strips all of them, "commercial_only" uses them
 * only in the welcome and commercial messages.
 */
export type EmojiStyleMode = "moderate" | "none" | "commercial_only";

const SAMPLES: Record<EmojiStyleMode, ChatPreviewMessage[]> = {
    moderate: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "¡Hola! 👋 Soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito 📍" },
        { from: "bot", text: "La limpieza dental cuesta USD 40 🦷 ¿Te agendo una cita?" },
    ],
    none: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "Hola, soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito." },
        { from: "bot", text: "La limpieza dental cuesta USD 40. ¿Te agendo una cita?" },
    ],
    commercial_only: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "¡Hola! 👋 Soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito." },
        { from: "bot", text: "La limpieza dental cuesta USD 40 ✨ ¿Te agendo una cita?" },
    ],
};

const CAPTIONS: Record<EmojiStyleMode, string> = {
    moderate: "Moderado: al menos un emoji por mensaje, sin saturar.",
    none: "Sin emojis: todos los mensajes salen limpios.",
    commercial_only: "Solo en bienvenida y mensajes comerciales: la dirección sale sin emojis.",
};

export const EmojiStylePreview = ({ mode }: { mode: EmojiStyleMode }) => (
    <WhatsAppChatPreview messages={SAMPLES[mode]} caption={`Ejemplo con datos ficticios. ${CAPTIONS[mode]}`} />
);
