/**
 * «Sinónimos» de una respuesta del filtro (bre.qualifying_options.aliases), del lado del editor.
 *
 * El campo se llamaba «Otras formas de decirlo» y no se entendía (pedido del dueño, 2026-11-19). La frase de
 * ejemplo le muestra al negocio, con sus propias palabras, qué va a entender el asistente: un sinónimo cuenta
 * igual que el nombre de la respuesta (`_shared/qualifying-runtime.ts`, `optionNames`).
 */
import { QUALIFYING_MAX_ALIASES } from "./qualifyingTree";

/** Sin espacios de más, sin vacíos y sin repetidos, como los guarda onboarding-bre-api. */
export const cleanAliases = (aliases: readonly unknown[] | null | undefined): string[] =>
    [...new Set((aliases ?? []).map((alias) => String(alias ?? "").trim()).filter(Boolean))];

const quoteList = (words: string[]): string => {
    const quoted = words.map((word) => `«${word}»`);
    return quoted.length <= 1 ? quoted.join("") : `${quoted.slice(0, -1).join(", ")} o ${quoted[quoted.length - 1]}`;
};

/** «Si el cliente escribe «carro» o «auto», el asistente lo entiende como «Seguro Vehicular».» */
export const aliasExampleSentence = (label: string, aliases: readonly unknown[] | null | undefined): string | null => {
    const name = String(label ?? "").trim();
    const words = cleanAliases(aliases);
    if (!name || !words.length) return null;
    const shown = words.slice(0, 3);
    const more = words.length - shown.length;
    return `Si el cliente escribe ${quoteList(shown)}${more > 0 ? ` (y ${more} más)` : ""}, el asistente lo entiende como «${name}».`;
};

/** «2/12»: cuántos sinónimos lleva la respuesta frente al tope. */
export const aliasCountLabel = (aliases: readonly unknown[] | null | undefined): string =>
    `${cleanAliases(aliases).length}/${QUALIFYING_MAX_ALIASES}`;
