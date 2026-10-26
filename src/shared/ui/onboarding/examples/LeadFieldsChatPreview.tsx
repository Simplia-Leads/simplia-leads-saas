import { WhatsAppChatPreview, type ChatPreviewMessage } from "./WhatsAppChatPreview";

/**
 * How the assistant would ask for the data the business just selected, so it
 * can see the cost of each extra question. The data asked when booking go in
 * ONE message, like the real assistant; it never repeats a datum it has.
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
        // Los datos para agendar van todos en un solo mensaje y sin «opcional»,
        // igual que el asistente real (2026-10-26).
        ...(whenScheduling.length + conditional.length ? [
            { from: "bot" as const, text: whenScheduling.length + conditional.length === 1
                ? ask([...whenScheduling, ...conditional][0])
                : ["Para continuar, compártame por favor:", ...[...whenScheduling, ...conditional].map((field) => `• ${field.label.trim()}`)].join("\n") },
            { from: "client" as const, text: "…" },
        ] : []),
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
