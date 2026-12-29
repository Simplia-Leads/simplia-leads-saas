// Parser puro de markdown simple (headings/listas/párrafos) para el contenido de
// terms_documents.content_md. Vive en `domain/` porque lo leen tres superficies de dos features
// distintas: el modal del checkout (TermsDocumentDialog), la página pública /terminos y el cuadro
// de SL-LEGAL-002 que la app muestra al guardar preguntas y datos. Sin React ni navegador.

export type TermsRenderBlock =
    | { type: "heading"; level: number; text: string }
    | { type: "paragraph"; text: string }
    | { type: "list"; items: string[] };

export interface TermsInlineSegment {
    text: string;
    bold: boolean;
}

const normalizeTermsContent = (content: string) =>
    content
        .replace(/\\n/g, "\n")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

const stripEmphasis = (text: string) =>
    text
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .trim();

const stripInlineEmphasis = (text: string) => text.replace(/\*(.*?)\*/g, "$1");

const stripBlockPrefix = (text: string) => text.replace(/^\s*#+\s*/, "").trim();

// El texto de los párrafos y de los ítems conserva los marcadores **negrita**: el
// contrato SL-LEGAL-001 define sus términos como "**Cliente**: persona que…", y sin
// negrita ese bloque de definiciones se lee como un muro. Los headings sí se limpian,
// porque ya se pintan con su propio estilo.
export const parseTermsInline = (text: string): TermsInlineSegment[] => {
    const segments: TermsInlineSegment[] = [];
    const pattern = /\*\*(.+?)\*\*/g;
    let cursor = 0;
    let match = pattern.exec(text);

    while (match) {
        // Sin trim en los tramos normales: "**Versión:**  1.0" perdería el espacio
        // que separa la etiqueta de su valor y se leería "Versión:1.0".
        if (match.index > cursor) segments.push({ text: stripInlineEmphasis(text.slice(cursor, match.index)), bold: false });
        segments.push({ text: match[1].trim(), bold: true });
        cursor = match.index + match[0].length;
        match = pattern.exec(text);
    }

    if (cursor < text.length) segments.push({ text: stripInlineEmphasis(text.slice(cursor)), bold: false });
    return segments.filter((segment) => segment.text.trim().length > 0);
};

export const parseTermsBlocks = (content: string): TermsRenderBlock[] => {
    const lines = normalizeTermsContent(content).split("\n");
    const blocks: TermsRenderBlock[] = [];
    let paragraph: string[] = [];
    let listItems: string[] = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push({ type: "paragraph", text: stripBlockPrefix(paragraph.join(" ")) });
        paragraph = [];
    };

    const flushList = () => {
        if (!listItems.length) return;
        blocks.push({ type: "list", items: listItems });
        listItems = [];
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
            // Una línea en blanco cierra el párrafo, pero NO la lista: el documento
            // legal separa cada ítem numerado con una línea vacía, y cortar ahí
            // producía 49 listas de un solo elemento, todas renumeradas como "1.".
            flushParagraph();
            continue;
        }

        const heading = line.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            flushList();
            blocks.push({ type: "heading", level: heading[1].length, text: stripEmphasis(heading[2]) });
            continue;
        }

        const listItem = line.match(/^(\d+\.|-)\s+(.+)$/);
        if (listItem) {
            flushParagraph();
            listItems.push(listItem[2].trim());
            continue;
        }

        flushList();
        paragraph.push(line);
    }

    flushParagraph();
    flushList();
    return blocks;
};
