// Parser puro de markdown simple (headings/listas/párrafos) para el contenido de
// terms_documents.content_md. Compartido entre el modal del checkout (TermsDocumentDialog)
// y la página pública /terminos, para no duplicar la lógica de renderizado.

export type TermsRenderBlock =
    | { type: "heading"; level: number; text: string }
    | { type: "paragraph"; text: string }
    | { type: "list"; items: string[] };

const normalizeTermsContent = (content: string) =>
    content
        .replace(/\\n/g, "\n")
        .replace(/\r\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

const stripMarkdown = (text: string) =>
    text
        .replace(/^\s*#+\s*/, "")
        .replace(/\*\*(.*?)\*\*/g, "$1")
        .replace(/\*(.*?)\*/g, "$1")
        .trim();

export const parseTermsBlocks = (content: string): TermsRenderBlock[] => {
    const lines = normalizeTermsContent(content).split("\n");
    const blocks: TermsRenderBlock[] = [];
    let paragraph: string[] = [];
    let listItems: string[] = [];

    const flushParagraph = () => {
        if (!paragraph.length) return;
        blocks.push({ type: "paragraph", text: stripMarkdown(paragraph.join(" ")) });
        paragraph = [];
    };

    const flushList = () => {
        if (!listItems.length) return;
        blocks.push({ type: "list", items: listItems.map(stripMarkdown) });
        listItems = [];
    };

    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
            flushParagraph();
            flushList();
            continue;
        }

        const heading = line.match(/^(#{1,4})\s+(.+)$/);
        if (heading) {
            flushParagraph();
            flushList();
            blocks.push({ type: "heading", level: heading[1].length, text: stripMarkdown(heading[2]) });
            continue;
        }

        const listItem = line.match(/^(\d+\.|-)\s+(.+)$/);
        if (listItem) {
            flushParagraph();
            listItems.push(listItem[2]);
            continue;
        }

        flushList();
        paragraph.push(line);
    }

    flushParagraph();
    flushList();
    return blocks;
};
