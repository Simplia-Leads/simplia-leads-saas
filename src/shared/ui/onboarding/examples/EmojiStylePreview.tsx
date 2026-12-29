import { applyAddressForm, DEFAULT_ADDRESS_FORM, type AddressForm } from "@/domain/bre/addressForm";
import { WhatsAppChatPreview, type ChatPreviewMessage } from "./WhatsAppChatPreview";

/**
 * How the same short conversation reads with each emoji setting. Mirrors what
 * each option really does (EMOJI_MODE_OPTIONS): "moderate" puts at least one
 * emoji per message, "none" strips all of them, "commercial_only" uses them
 * only in the welcome and commercial messages.
 *
 * El ejemplo se escribe en «usted» —como el texto fijo del asistente— y el trato de tú sale del mismo
 * catálogo que usan el compilador y el motor (`src/domain/bre/addressForm.ts`): así la vista previa no
 * puede prometer un trato distinto del que el cliente va a leer.
 */
export type EmojiStyleMode = "moderate" | "none" | "commercial_only";

const SAMPLES: Record<EmojiStyleMode, ChatPreviewMessage[]> = {
    moderate: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "¡Hola! 👋 Soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito 📍" },
        { from: "bot", text: "La limpieza dental cuesta USD 40 🦷 ¿Le agendo una cita?" },
    ],
    none: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "Hola, soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito." },
        { from: "bot", text: "La limpieza dental cuesta USD 40. ¿Le agendo una cita?" },
    ],
    commercial_only: [
        { from: "client", text: "Hola, ¿dónde están ubicados?" },
        { from: "bot", text: "¡Hola! 👋 Soy el asistente de Clínica Buena Vida." },
        { from: "bot", text: "Estamos en Av. Amazonas N34-120, Quito." },
        { from: "bot", text: "La limpieza dental cuesta USD 40 ✨ ¿Le agendo una cita?" },
    ],
};

const CAPTIONS: Record<EmojiStyleMode, string> = {
    moderate: "Moderado: al menos un emoji por mensaje, sin saturar.",
    none: "Sin emojis: todos los mensajes salen limpios.",
    commercial_only: "Solo en bienvenida y mensajes comerciales: la dirección sale sin emojis.",
};

const ADDRESS_FORM_CAPTIONS: Record<AddressForm, string> = {
    usted: "Trato de usted.",
    tu: "Trato de tú.",
};

/** La misma conversación en el trato elegido: solo cambia el trato del asistente, nunca lo del cliente. */
export const emojiStyleSample = (mode: EmojiStyleMode, addressForm: AddressForm): ChatPreviewMessage[] =>
    SAMPLES[mode].map((message) => message.from === "bot"
        ? { ...message, text: applyAddressForm(message.text, addressForm) }
        : message);

export const EmojiStylePreview = ({ mode, addressForm = DEFAULT_ADDRESS_FORM }: {
    mode: EmojiStyleMode;
    addressForm?: AddressForm;
}) => (
    <WhatsAppChatPreview
        messages={emojiStyleSample(mode, addressForm)}
        caption={`Ejemplo con datos ficticios. ${CAPTIONS[mode]} ${ADDRESS_FORM_CAPTIONS[addressForm]}`}
    />
);
