// Barra de formato del editor de textos legales (/admin → Legal, 2026-12-23). Funciones puras sobre el texto y la
// selección del <textarea>: la pantalla solo aplica el resultado. El formato es el que entiende `parseTermsBlocks`
// (src/domain/legal/termsBlocks.ts): **negrita**, «## » título de sección, «# » título principal, «- » o «1. » listas,
// y una línea en blanco entre párrafos.

export interface TextSelection {
    text: string;
    start: number;
    end: number;
}

const BLOCK_PREFIX = /^(#{1,6}\s+|-\s+|\d+\.\s+)/;

/** Pone o quita la negrita de lo seleccionado. Sin selección, inserta un ejemplo seleccionado para escribir encima. */
export const toggleBold = ({ text, start, end }: TextSelection): TextSelection => {
    const selected = text.slice(start, end);
    if (!selected) {
        const sample = "texto en negrita";
        const next = `${text.slice(0, start)}**${sample}**${text.slice(end)}`;
        return { text: next, start: start + 2, end: start + 2 + sample.length };
    }
    // Ya estaba en negrita (con los ** dentro o justo alrededor de la selección): se quita.
    if (selected.length >= 4 && selected.startsWith("**") && selected.endsWith("**")) {
        const inner = selected.slice(2, -2);
        return { text: `${text.slice(0, start)}${inner}${text.slice(end)}`, start, end: start + inner.length };
    }
    if (text.slice(start - 2, start) === "**" && text.slice(end, end + 2) === "**") {
        return { text: `${text.slice(0, start - 2)}${selected}${text.slice(end + 2)}`, start: start - 2, end: end - 2 };
    }
    // Los espacios de los bordes quedan fuera: «** hola**» no es negrita para el lector.
    const leading = selected.length - selected.trimStart().length;
    const trailing = selected.length - selected.trimEnd().length;
    const core = selected.trim();
    if (!core) return { text, start, end };
    const wrapped = `${selected.slice(0, leading)}**${core}**${selected.slice(selected.length - trailing)}`;
    return { text: `${text.slice(0, start)}${wrapped}${text.slice(end)}`, start, end: start + wrapped.length };
};

export type LineFormat = "section" | "title" | "bullet" | "numbered" | "paragraph";

const lineBounds = (text: string, start: number, end: number) => {
    const from = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
    const searchEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
    const newline = text.indexOf("\n", searchEnd);
    return { from, to: newline === -1 ? text.length : newline };
};

/**
 * Da formato de bloque a las líneas tocadas por la selección: título de sección («## »), título principal («# »),
 * viñeta («- »), lista numerada («1. », «2. »…) o párrafo (sin prefijo). Reemplaza el prefijo que tuvieran.
 */
export const formatLines = ({ text, start, end }: TextSelection, format: LineFormat): TextSelection => {
    const { from, to } = lineBounds(text, start, end);
    const lines = text.slice(from, to).split("\n");
    let counter = 0;
    const formatted = lines.map((line) => {
        const bare = line.replace(BLOCK_PREFIX, "");
        if (!bare.trim()) return line;
        counter += 1;
        if (format === "section") return `## ${bare}`;
        if (format === "title") return `# ${bare}`;
        if (format === "bullet") return `- ${bare}`;
        if (format === "numbered") return `${counter}. ${bare}`;
        return bare;
    }).join("\n");
    const next = `${text.slice(0, from)}${formatted}${text.slice(to)}`;
    return { text: next, start: from, end: from + formatted.length };
};

/** Separa en un párrafo nuevo desde el cursor: una línea en blanco es lo que el lector entiende como «párrafo». */
export const insertParagraphBreak = ({ text, start, end }: TextSelection): TextSelection => {
    const before = text.slice(0, start).replace(/[ \t]+$/, "");
    const after = text.slice(end).replace(/^[ \t]+/, "");
    const glue = before.endsWith("\n\n") || before === "" ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    const next = `${before}${glue}${after}`;
    const cursor = before.length + glue.length;
    return { text: next, start: cursor, end: cursor };
};
