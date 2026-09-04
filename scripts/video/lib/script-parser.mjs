// Parses one video fiche out of
// docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md into a
// structured shot list. The Markdown fiche is the single source of truth for
// a video's content — this module never invents narration, it only extracts
// what a human already wrote and approved.
//
// Fiche shape (see the doc itself for real examples):
//
//   ### Video N. Title
//
//   - **Seccion:** ...
//   - **Estado:** ...
//   - **Duracion objetivo:** ...
//   - **Audiencia:** ...
//   - **Objetivo:** ...
//   - **Descripcion:** ...
//   - **Pantalla o flujo:** ...
//
//   #### Guion con timestamps
//
//   | Tiempo | Voz en off | Pantalla / accion |
//   | --- | --- | --- |
//   | 0:00-0:20 | narration text | on-screen action text |
//   ...
//
//   **Dudas que cubre:** ...
//
//   **Nota para ajuste comercial:** ...

import { readFile } from "node:fs/promises";

/** "0:00-0:25" -> { startSeconds: 0, endSeconds: 25 } */
export const parseTimeRange = (raw) => {
    const match = /^(\d+):(\d{2})\s*-\s*(\d+):(\d{2})$/.exec(raw.trim());
    if (!match) throw new Error(`Rango de tiempo con formato inesperado: "${raw}"`);
    const [, m1, s1, m2, s2] = match;
    return {
        startSeconds: Number(m1) * 60 + Number(s1),
        endSeconds: Number(m2) * 60 + Number(s2),
    };
};

const stripMd = (text) => text.replace(/\*\*/g, "").trim();

/** Splits a Markdown table row "| a | b | c |" into ["a", "b", "c"], respecting escaped pipes. */
const splitTableRow = (line) => {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((cell) => cell.trim());
};

/**
 * Extracts video N's fiche from the plan Markdown and returns a structured
 * object. Throws if the video number isn't found, so a typo in a script
 * invocation fails loudly instead of silently producing an empty video.
 */
export const parseVideoScript = async (markdownPath, videoNumber) => {
    const raw = await readFile(markdownPath, "utf-8");
    const lines = raw.split(/\r?\n/);

    const headingRegex = new RegExp(`^### Video ${videoNumber}\\. (.+)$`);
    const startIndex = lines.findIndex((line) => headingRegex.test(line));
    if (startIndex === -1) {
        throw new Error(`No se encontró "### Video ${videoNumber}." en ${markdownPath}`);
    }
    const title = headingRegex.exec(lines[startIndex])[1].trim();

    // The fiche ends at the next "### " or "## " heading (whichever comes first).
    let endIndex = lines.length;
    for (let i = startIndex + 1; i < lines.length; i += 1) {
        if (/^#{2,3} /.test(lines[i])) {
            endIndex = i;
            break;
        }
    }
    const body = lines.slice(startIndex + 1, endIndex);

    const meta = {};
    const metaRegex = /^-\s+\*\*(.+?):\*\*\s*(.+)$/;
    for (const line of body) {
        const match = metaRegex.exec(line);
        if (match) meta[match[1].trim()] = match[2].trim();
    }

    // Locate the timestamp table: a header row containing "Tiempo", then a
    // separator row, then data rows until the first blank line or non-table line.
    const tableHeaderIndex = body.findIndex(
        (line) => line.trim().startsWith("|") && line.includes("Tiempo") && line.includes("Voz en off"),
    );
    if (tableHeaderIndex === -1) {
        throw new Error(`Video ${videoNumber}: no se encontró la tabla "Guion con timestamps".`);
    }

    const shots = [];
    for (let i = tableHeaderIndex + 2; i < body.length; i += 1) {
        const line = body[i];
        if (!line.trim().startsWith("|")) break;
        const cells = splitTableRow(line);
        if (cells.length < 3) break;
        const { startSeconds, endSeconds } = parseTimeRange(cells[0]);
        shots.push({
            index: shots.length,
            startSeconds,
            endSeconds,
            durationSeconds: endSeconds - startSeconds,
            timeRangeLabel: cells[0].trim(),
            narration: stripMd(cells[1]),
            screenAction: stripMd(cells[2]),
        });
    }
    if (shots.length === 0) {
        throw new Error(`Video ${videoNumber}: la tabla de guion no tiene filas de tomas.`);
    }

    const dudasLine = body.find((line) => line.startsWith("**Dudas que cubre:**"));
    const notaLine = body.find((line) => line.startsWith("**Nota para ajuste comercial:**"));

    return {
        videoNumber,
        title,
        section: meta["Seccion"] ?? null,
        status: meta["Estado"] ?? null,
        targetDuration: meta["Duracion objetivo"] ?? null,
        audience: meta["Audiencia"] ?? null,
        objective: meta["Objetivo"] ?? null,
        description: meta["Descripcion"] ?? null,
        screenOrFlow: meta["Pantalla o flujo"] ?? null,
        shots,
        totalNarratedSeconds: shots.at(-1).endSeconds,
        dudasQueCubre: dudasLine ? dudasLine.replace("**Dudas que cubre:**", "").trim() : null,
        notaAjusteComercial: notaLine ? notaLine.replace("**Nota para ajuste comercial:**", "").trim() : null,
    };
};
