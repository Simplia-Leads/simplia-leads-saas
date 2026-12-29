/**
 * Los datos de una plantilla del asistente —`[nombre]`, `[fecha]`, `{listado_agencias_con_formato}`— tratados como
 * una sola pieza en Asistente de Ventas → Configuración del asistente → Plantillas (pedido del dueño, 2026-12-28).
 *
 * Por qué: se editaban letra por letra, y un dato a medias (`[nomb`) deja de ser un dato y le llega al cliente tal
 * cual. Aquí vive la regla pura; el editor (`src/features/sales-assistant/ui/TemplateVariableEditor.tsx`) solo la aplica.
 *
 * Qué hace el asistente con un dato que no tiene: el prompt le ordena poner `[nombre]` solo si el cliente escribió su
 * nombre en la conversación y, si no, quitarlo junto con el espacio o la coma que lo acompaña; las plantillas que salen
 * sin modelo (bienvenida y «no le interesa», nodo `QUALIFICATION_DIRECT_REPLY` de n8n) lo quitan y limpian el espacio
 * antes de la puntuación. `previewTemplateText` reproduce ese resultado para la vista previa.
 * Doc: docs/ajustes/CATALOGO_PLANTILLAS_BOT_CITAS_Y_REUNIONES.md §«Datos de una plantilla».
 */

export type TemplateTokenStyle = 'bracket' | 'brace';

export interface TemplateToken {
    /** Posición del corchete (o la llave) de apertura. */
    start: number;
    /** Posición siguiente al corchete (o la llave) de cierre. */
    end: number;
    /** El dato tal como está escrito: `[nombre]`. */
    raw: string;
    /** El nombre del dato, en minúsculas y sin corchetes: `nombre`. */
    key: string;
    style: TemplateTokenStyle;
}

export interface TextSelection {
    start: number;
    end: number;
}

/** El dato que el negocio siempre puede poner: lo conoce el asistente en cualquier plantilla. */
export const CUSTOMER_NAME_VARIABLE = 'nombre';

// `[día]` existe en las plantillas por defecto (PLANTILLA_HORA_OCUPADA): las letras con tilde cuentan.
const BRACKET_TOKEN = /\[([a-záéíóúñü][a-z0-9_áéíóúñü]*)\]/gi;
// `{{ }}` no es un dato: es una expresión de n8n, prohibida en las plantillas (`templateContentIsValid`).
const BRACE_TOKEN = /\{([a-z][a-z0-9_]*)\}/gi;

/** Todos los datos del texto, en orden y sin solaparse. */
export const findTemplateTokens = (text: string): TemplateToken[] => {
    const source = String(text ?? '');
    const tokens: TemplateToken[] = [];
    for (const match of source.matchAll(BRACKET_TOKEN)) {
        const start = match.index ?? 0;
        tokens.push({ start, end: start + match[0].length, raw: match[0], key: match[1].toLowerCase(), style: 'bracket' });
    }
    for (const match of source.matchAll(BRACE_TOKEN)) {
        const start = match.index ?? 0;
        const end = start + match[0].length;
        if (source[start - 1] === '{' || source[end] === '}') continue;
        tokens.push({ start, end, raw: match[0], key: match[1].toLowerCase(), style: 'brace' });
    }
    return tokens.sort((a, b) => a.start - b.start);
};

/** El dato que contiene la posición por dentro (no en sus bordes), o null. */
const tokenAround = (tokens: TemplateToken[], position: number): TemplateToken | null =>
    tokens.find((token) => token.start < position && position < token.end) ?? null;

/**
 * Lleva un borde que cayó dentro de un dato a uno de sus extremos.
 * Si venía de la izquierda sigue hacia la derecha y al revés, para que las flechas atraviesen el dato en vez de quedar
 * atrapadas; sin movimiento conocido (un clic), `fallback` decide.
 */
const snapBoundary = (
    tokens: TemplateToken[],
    position: number,
    previous: number | undefined,
    fallback: 'start' | 'end' | 'nearest',
): number => {
    const token = tokenAround(tokens, position);
    if (!token) return position;
    if (previous !== undefined && previous !== position) return previous < position ? token.end : token.start;
    if (fallback === 'start') return token.start;
    if (fallback === 'end') return token.end;
    return position - token.start < token.end - position ? token.start : token.end;
};

/**
 * La selección corregida para que nunca corte un dato: el cursor no queda dentro de uno y una selección que toma una
 * parte de un dato lo toma entero. `previous` es la selección anterior, para saber hacia dónde se movía.
 */
export const snapSelectionToTokens = (
    text: string,
    selection: TextSelection,
    previous?: TextSelection | null,
): TextSelection => {
    const tokens = findTemplateTokens(text);
    if (!tokens.length) return selection;
    if (selection.start === selection.end) {
        const previousCaret = previous && previous.start === previous.end ? previous.start : undefined;
        const caret = snapBoundary(tokens, selection.start, previousCaret, 'nearest');
        return { start: caret, end: caret };
    }
    const start = snapBoundary(tokens, selection.start, previous?.start, 'start');
    const end = snapBoundary(tokens, selection.end, previous?.end, 'end');
    return start <= end ? { start, end } : { start: end, end: start };
};

/**
 * Lo que debe borrar «Borrar» (Backspace) o «Supr» (Delete) para que un dato se vaya entero: el dato justo antes del
 * cursor con Backspace, el de justo después con Delete, o la selección agrandada si corta uno. null = el navegador
 * borra como siempre.
 */
export const tokenRangeForDelete = (
    text: string,
    selection: TextSelection,
    key: 'Backspace' | 'Delete',
): TextSelection | null => {
    const tokens = findTemplateTokens(text);
    if (!tokens.length) return null;
    if (selection.start === selection.end) {
        const caret = selection.start;
        const token = key === 'Backspace'
            ? tokens.find((candidate) => candidate.end === caret)
            : tokens.find((candidate) => candidate.start === caret);
        if (token) return { start: token.start, end: token.end };
        const inside = tokenAround(tokens, caret);
        return inside ? { start: inside.start, end: inside.end } : null;
    }
    const expanded = {
        start: tokenAround(tokens, selection.start)?.start ?? selection.start,
        end: tokenAround(tokens, selection.end)?.end ?? selection.end,
    };
    return expanded.start === selection.start && expanded.end === selection.end ? null : expanded;
};

export interface TemplateEditRepair {
    text: string;
    caret: number;
}

/**
 * Lo que cambió entre dos textos: lo reemplazado en `previous` (`start`..`end`) y lo escrito en su lugar. `exact` dice si
 * la posición es segura: con el cursor, un cambio que solo borra o solo escribe se ubica sin dudas, aunque haya letras
 * iguales seguidas («[[a]»). Reemplazar texto no: «[fecha]» sobre «[nombre]» comparte «[» y «]», y no se sabe si se
 * cambió el dato entero o solo lo de adentro.
 */
const locateEdit = (previous: string, next: string, caret?: number | null) => {
    const delta = previous.length - next.length;
    const shortest = Math.min(previous.length, next.length);
    let prefix = 0;
    while (prefix < shortest && previous[prefix] === next[prefix]) prefix += 1;
    // Lo que sigue al cursor no cambió: el cambio termina ahí.
    if (typeof caret === 'number' && Number.isInteger(caret) && caret >= 0 && caret <= next.length) {
        const end = caret + delta;
        if (end >= 0 && end <= previous.length && previous.slice(end) === next.slice(caret)) {
            const start = Math.min(prefix, caret, end);
            const inserted = next.slice(start, caret);
            return { start, end, inserted, exact: start === end || inserted === '' };
        }
    }
    let suffix = 0;
    while (suffix < shortest - prefix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1;
    return { start: prefix, end: previous.length - suffix, inserted: next.slice(prefix, next.length - suffix), exact: false };
};

/** Si lo que quedó de cada dato partido está dentro de un dato entero del texto nuevo («[» + «fecha]» = «[fecha]»). */
const remnantsStayWhole = (
    next: string,
    edit: { start: number; end: number; inserted: string },
    touched: readonly TemplateToken[],
): boolean => {
    const shift = edit.start + edit.inserted.length - edit.end;
    const tokens = findTemplateTokens(next);
    const covered = (from: number, to: number) => to <= from || tokens.some((token) => token.start <= from && to <= token.end);
    return touched.every(
        (token) =>
            covered(token.start, Math.min(token.end, edit.start))
            && covered(Math.max(token.start, edit.end) + shift, token.end + shift),
    );
};

/**
 * Arregla un cambio que partió un dato sin pasar por «Borrar» o «Supr»: el teclado del celular (Gboard en Android
 * borra con una tecla «Unidentified» o dentro de una composición), el dictado o pegar encima de una parte.
 *   · Si el cambio borra parte de un dato, el dato se va entero y lo escrito se conserva: «Hola [nombre» → «Hola ».
 *   · Si algo se escribe dentro de un dato, va al borde más cercano, como el cursor: «[nom bre]» → «[nombre] ».
 *   · Un dato entero en lugar de otro (pegar «[fecha]» sobre «[nombre]», o un botón con el dato seleccionado) se
 *     guarda tal cual: cuando no se sabe con certeza qué cambió, solo se arregla si algo del dato anterior quedó
 *     fuera de un dato entero (Codex, PR #174).
 * Devuelve el texto y dónde queda el cursor, o null si el cambio no partió ningún dato. `caret` es la posición del
 * cursor después del cambio.
 */
export const repairTemplateEdit = (
    previous: string,
    next: string,
    caret?: number | null,
): TemplateEditRepair | null => {
    const before = String(previous ?? '');
    const after = String(next ?? '');
    if (before === after) return null;
    const tokens = findTemplateTokens(before);
    if (!tokens.length) return null;
    const edit = locateEdit(before, after, caret);
    const removes = edit.end > edit.start;
    const touched = tokens.filter((token) =>
        removes
            ? edit.start < token.end && edit.end > token.start && (edit.start > token.start || edit.end < token.end)
            : token.start < edit.start && edit.start < token.end,
    );
    if (!touched.length) return null;
    if (!edit.exact && remnantsStayWhole(after, edit, touched)) return null;
    if (removes) {
        const start = Math.min(edit.start, ...touched.map((token) => token.start));
        const end = Math.max(edit.end, ...touched.map((token) => token.end));
        return { text: before.slice(0, start) + edit.inserted + before.slice(end), caret: start + edit.inserted.length };
    }
    const inside = touched[0];
    const at = edit.start - inside.start < inside.end - edit.start ? inside.start : inside.end;
    return { text: before.slice(0, at) + edit.inserted + before.slice(at), caret: at + edit.inserted.length };
};

const OPENING_PUNCTUATION = /[\s¡¿([{"'«“]/;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/**
 * El texto que se escribe al tocar un dato: el dato con un espacio delante si va pegado a una palabra o a una coma,
 * y uno detrás si lo que sigue es una palabra. «Hola|!» → «Hola [nombre]!»; «¡|» → «¡[nombre]».
 */
export const buildVariableInsertion = (text: string, selection: TextSelection, raw: string): string => {
    const before = selection.start > 0 ? text[selection.start - 1] : '';
    const after = text[selection.end] ?? '';
    const prefix = before && !OPENING_PUNCTUATION.test(before) ? ' ' : '';
    const suffix = after && WORD_CHARACTER.test(after) ? ' ' : '';
    return `${prefix}${raw}${suffix}`;
};

/** Inserta un dato donde está el cursor (reemplaza la selección). Respaldo cuando el navegador no edita por sí mismo. */
export const insertTemplateVariable = (
    text: string,
    selection: TextSelection,
    raw: string,
): { text: string; caret: number } => {
    const snapped = snapSelectionToTokens(text, selection);
    const insertion = buildVariableInsertion(text, snapped, raw);
    return {
        text: `${text.slice(0, snapped.start)}${insertion}${text.slice(snapped.end)}`,
        caret: snapped.start + insertion.length,
    };
};

/**
 * Nombre en español de cada dato de las plantillas por defecto (`onboarding-bre-api`, builders de plantillas). Un dato
 * que no esté aquí se muestra con su nombre técnico legible y no tiene botón.
 */
export const TEMPLATE_VARIABLE_LABELS: Readonly<Record<string, string>> = Object.freeze({
    nombre: 'Nombre del cliente',
    nombre_apellido: 'Nombre y apellido del cliente',
    celular: 'Celular del cliente',
    correo: 'Correo del cliente',
    producto: 'Producto que le interesa',
    fecha: 'Fecha',
    hora: 'Hora',
    'día': 'Día',
    agencia: 'Sede elegida',
    horario_agencia: 'Horario de la sede',
    opciones_horarias: 'Horarios disponibles',
    lista_horarios: 'Lista de horarios',
    hora_indicada: 'Hora que pidió el cliente',
    siguiente_dia_habil: 'Siguiente día hábil',
    sugerencia_cercana: 'Horario más cercano',
    fecha_base_oficial: 'Fecha de hoy',
    time_zone: 'Zona horaria',
    lista_mis_citas: 'Citas del cliente',
    lista_mis_reuniones: 'Reuniones del cliente',
    inicio_evento: 'Inicio de la reunión',
    fin_evento: 'Fin de la reunión',
    fecha_usuario: 'Fecha en la hora del cliente',
    hora_usuario: 'Hora del cliente',
    ciudad_usuario: 'Ciudad del cliente',
    pais_usuario: 'País del cliente',
    fecha_negocio: 'Fecha en la hora del negocio',
    hora_negocio: 'Hora del negocio',
    resumen_ia: 'Resumen de la conversación',
    listado_agencias_con_formato: 'Lista de sedes',
    ciudad_no_cubierta: 'Ciudad sin sede',
    zona_o_ciudad: 'Zona o ciudad',
    zona_deducida: 'Zona del cliente',
});

export const isKnownTemplateVariable = (key: string): boolean =>
    Object.prototype.hasOwnProperty.call(TEMPLATE_VARIABLE_LABELS, key.toLowerCase());

/** «Nombre del cliente» para `nombre`; un dato desconocido, legible: `zona_extra` → «Zona extra». */
export const templateVariableLabel = (key: string): string => {
    const normalized = key.toLowerCase();
    if (isKnownTemplateVariable(normalized)) return TEMPLATE_VARIABLE_LABELS[normalized];
    const words = normalized.replace(/_/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
};

export interface TemplateVariableOption {
    key: string;
    /** Como se escribe en la plantilla: `[fecha]` o `{listado_agencias_con_formato}`. */
    raw: string;
    label: string;
}

/**
 * Los botones de datos de una plantilla: «Nombre del cliente» siempre (el asistente lo conoce en todas) y después cada
 * dato conocido que ya usa esa plantilla, en el orden en que aparece. Solo los que usa: un dato de otra situación no
 * tendría valor en esta y el asistente lo dejaría vacío.
 */
export const templateVariableOptions = (...texts: string[]): TemplateVariableOption[] => {
    const options = new Map<string, TemplateVariableOption>();
    options.set(CUSTOMER_NAME_VARIABLE, {
        key: CUSTOMER_NAME_VARIABLE,
        raw: `[${CUSTOMER_NAME_VARIABLE}]`,
        label: templateVariableLabel(CUSTOMER_NAME_VARIABLE),
    });
    for (const text of texts) {
        for (const token of findTemplateTokens(text)) {
            if (options.has(token.key) || !isKnownTemplateVariable(token.key)) continue;
            const raw = token.style === 'brace' ? `{${token.key}}` : `[${token.key}]`;
            options.set(token.key, { key: token.key, raw, label: templateVariableLabel(token.key) });
        }
    }
    return [...options.values()];
};

export const templateUsesCustomerName = (text: string): boolean =>
    findTemplateTokens(text).some((token) => token.key === CUSTOMER_NAME_VARIABLE);

export type TemplatePreviewSegment =
    | { kind: 'text'; text: string }
    | { kind: 'variable'; key: string; label: string };

const NAME_TOKEN = /\[nombre\]/gi;

/**
 * Limpia lo que deja un dato quitado, como el asistente: «Perfecto , ya» → «Perfecto, ya»; «¡Gracias, !» →
 * «¡Gracias!»; «Gracias, .» → «Gracias.». Es la limpieza de n8n (espacio antes de la puntuación) más la coma que el
 * prompt manda quitar junto con el nombre.
 */
const tidyAfterRemoval = (text: string): string =>
    text
        .replace(/[ \t]*,[ \t]*([.!?;:])/g, '$1')
        .replace(/[ \t]+([.,!?;:])/g, '$1')
        .replace(/,[ \t]*,/g, ',')
        .replace(/([¡¿])[ \t]+/g, '$1')
        .replace(/^([ \t]*)[,;:][ \t]*(\p{L})/gmu, (_match, indent: string, letter: string) => `${indent}${letter.toUpperCase()}`)
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+$/gm, '')
        .trim();

/**
 * Lo que verá el cliente: con `name`, el nombre en lugar de `[nombre]`; sin él, la frase sin el dato y bien puntuada.
 * Los demás datos se devuelven aparte para pintarlos con su nombre en español.
 */
export const previewTemplateText = (text: string, options: { name?: string | null } = {}): TemplatePreviewSegment[] => {
    const name = (options.name ?? '').trim();
    const withName = String(text ?? '').replace(NAME_TOKEN, () => name);
    const tidy = tidyAfterRemoval(withName);
    const segments: TemplatePreviewSegment[] = [];
    let cursor = 0;
    for (const token of findTemplateTokens(tidy)) {
        if (token.start > cursor) segments.push({ kind: 'text', text: tidy.slice(cursor, token.start) });
        segments.push({ kind: 'variable', key: token.key, label: templateVariableLabel(token.key) });
        cursor = token.end;
    }
    if (cursor < tidy.length) segments.push({ kind: 'text', text: tidy.slice(cursor) });
    return segments;
};

/** La vista previa como texto plano (los datos entre «»), para pruebas y lectores de pantalla. */
export const previewTemplatePlainText = (text: string, options: { name?: string | null } = {}): string =>
    previewTemplateText(text, options)
        .map((segment) => (segment.kind === 'text' ? segment.text : `«${segment.label}»`))
        .join('');
