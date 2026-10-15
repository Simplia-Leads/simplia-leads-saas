import { cn } from "@/lib/utils";

/**
 * A simulated WhatsApp conversation, used to show the business what its
 * customers would actually read. Always fictitious data; never a real chat.
 */
export type ChatPreviewMessage = { from: "bot" | "client"; text: string };

export const WhatsAppChatPreview = ({
    messages,
    businessName = "Clínica Buena Vida",
    caption,
    className,
}: {
    messages: ChatPreviewMessage[];
    businessName?: string;
    caption?: string;
    className?: string;
}) => (
    <figure className={cn("overflow-hidden rounded-2xl border border-border", className)}>
        <div className="flex items-center gap-3 bg-[#075E54] px-4 py-2.5 text-white">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-sm font-bold text-[#075E54]" aria-hidden>
                {businessName.charAt(0)}
            </span>
            <span className="text-sm font-semibold">{businessName}</span>
        </div>
        <div className="flex flex-col gap-2 bg-[#EFE7DE] p-3" role="log" aria-label="Conversación de ejemplo">
            {messages.map((message, index) => (
                <p
                    key={index}
                    className={cn(
                        "max-w-[85%] whitespace-pre-line break-words rounded-xl px-3 py-2 text-sm leading-snug text-[#111B21] shadow-sm",
                        message.from === "bot" ? "self-start rounded-tl-sm bg-white" : "self-end rounded-tr-sm bg-[#D9FDD3]",
                    )}
                >
                    <span className="sr-only">{message.from === "bot" ? "Asistente: " : "Cliente: "}</span>
                    {message.text}
                </p>
            ))}
        </div>
        {caption && <figcaption className="bg-white px-3 py-2 text-xs text-muted-foreground">{caption}</figcaption>}
    </figure>
);
