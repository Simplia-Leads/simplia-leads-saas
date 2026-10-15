import { WhatsAppChatPreview, type ChatPreviewMessage } from "./WhatsAppChatPreview";

/**
 * How the assistant would ask for the data the business just selected, so it
 * can see the cost of each extra question. Wording is illustrative: the real
 * assistant phrases each request itself and never repeats a datum it has.
 */
export type LeadFieldPreviewItem = { label: string; required: boolean; atStart: boolean };

export const LeadFieldsChatPreview = ({ fields }: { fields: LeadFieldPreviewItem[] }) => {
    const atStart = fields.filter((field) => field.atStart);
    const whenScheduling = fields.filter((field) => !field.atStart && field.required);
    const ask = (field: LeadFieldPreviewItem) => `¿Me compartes tu ${field.label.trim().toLowerCase()}?`;
    const messages: ChatPreviewMessage[] = [
        { from: "client", text: "Hola, quiero agendar una limpieza" },
        ...atStart.flatMap((field) => [{ from: "bot" as const, text: ask(field) }, { from: "client" as const, text: "…" }]),
        { from: "bot", text: "¡Perfecto! Tengo espacio el jueves a las 10:00. ¿Te sirve?" },
        { from: "client", text: "Sí" },
        ...whenScheduling.flatMap((field) => [{ from: "bot" as const, text: ask(field) }, { from: "client" as const, text: "…" }]),
        { from: "bot", text: "Listo, tu cita quedó agendada ✅" },
    ];
    return (
        <WhatsAppChatPreview
            messages={messages}
            caption={`Tu asistente pedirá ${atStart.length + whenScheduling.length} dato(s). Los opcionales que se piden al agendar no se preguntan solos.`}
        />
    );
};
