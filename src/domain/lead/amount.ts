import { cleanText } from "../common/types";

export const parseAmount = (value: unknown) => {
    const raw = cleanText(value);
    if (!raw) return 0;

    let normalized = raw.replace(/[^0-9,.-]/g, "");
    const lastComma = normalized.lastIndexOf(",");
    const lastDot = normalized.lastIndexOf(".");

    if (lastComma >= 0 && lastDot >= 0) {
        // El separador mas a la derecha es el decimal: 2.379,99 o 2,379.99.
        const decimalSeparator = lastComma > lastDot ? "," : ".";
        const groupingSeparator = decimalSeparator === "," ? "." : ",";
        normalized = normalized.split(groupingSeparator).join("");
        normalized = normalized.replace(decimalSeparator, ".");
    } else if (lastComma >= 0 || lastDot >= 0) {
        const separator = lastComma >= 0 ? "," : ".";
        const separatorIndex = Math.max(lastComma, lastDot);
        const decimalDigits = normalized.length - separatorIndex - 1;
        const occurrences = normalized.split(separator).length - 1;

        // Un solo separador seguido de exactamente 3 digitos es separador de
        // miles en los formatos que acepta el dashboard (10.000 / 10,000).
        if (occurrences > 1 || decimalDigits === 3) {
            normalized = normalized.split(separator).join("");
        } else {
            normalized = normalized.replace(separator, ".");
        }
    }

    const parsed = Number.parseFloat(normalized);

    return Number.isFinite(parsed) ? parsed : 0;
};
