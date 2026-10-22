import { WhatsAppChatPreview, type ChatPreviewMessage } from "./WhatsAppChatPreview";

/**
 * How the assistant would ask for the data the business just selected, so it
 * can see the cost of each extra question. Wording is illustrative: the real
 * assistant phrases each request itself and never repeats a datum it has.
 */
export type LeadFieldPreviewItem = { label: string; required: boolean; atStart: boolean; conditionLabel?: string | null };

export const LeadFieldsChatPreview = ({
    fields,
    businessName,
    isMeeting = false,
}: {
    fields: LeadFieldPreviewItem[];
    /** The business's own name: this preview is live, built from its real choices. */
    businessName?: string;
    isMeeting?: boolean;
}) => {
    const atStart = fields.filter((field) => field.atStart);
    const whenScheduling = fields.filter((field) => !field.atStart && !field.conditionLabel);
    const conditional = fields.filter((field) => Boolean(field.conditionLabel));
    const ask = (field: LeadFieldPreviewItem) => `¿Me compartes tu ${field.label.trim().toLowerCase()}?`;
    const booking = isMeeting ? "reunión" : "cita";
    const messages: ChatPreviewMessage[] = [
        { from: "client", text: `Hola, quiero agendar una ${booking}` },
        ...atStart.flatMap((field) => [{ from: "bot" as const, text: ask(field) }, { from: "client" as const, text: "…" }]),
        { from: "bot", text: "¡Perfecto! Tengo espacio el jueves a las 10:00. ¿Te sirve?" },
        { from: "client", text: "Sí" },
        ...whenScheduling.flatMap((field) => [{ from: "bot" as const, text: ask(field) }, { from: "client" as const, text: "…" }]),
        ...conditional.flatMap((field) => [
            { from: "bot" as const, text: `Como elegiste ${field.conditionLabel?.split(": ").slice(1).join(": ") || "esa opción"}, ${ask(field).replace(/^¿/, "¿")}` },
            { from: "client" as const, text: "…" },
        ]),
        { from: "bot", text: `Listo, tu ${booking} quedó agendada ✅` },
    ];
    return (
        <WhatsAppChatPreview
            messages={messages}
            businessName={businessName?.trim() || undefined}
            caption={`Tu asistente pedirá ${atStart.length + whenScheduling.length} dato(s) siempre y ${conditional.length} según las respuestas filtro. Los datos opcionales no bloquean el agendamiento.`}
        />
    );
};
