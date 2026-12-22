/**
 * ESPEJO EXACTO de src/domain/bre/qualifyingLocations.ts.
 *
 * Existe porque Deno no puede importar de `src/`. Cualquier cambio va en LOS DOS
 * archivos; la paridad de comportamiento la comprueba tests/features/qualifyingLocationsParity.test.mjs.
 *
 * La documentación completa del módulo está en el original.
 */

/**
 * Sedes dentro de «Qué preguntar antes» (solo citas) y el horario tal como lo lee el cliente.
 *
 * Una respuesta del árbol puede ser una sede o agencia: lleva nombre, ubicación y horario semanal, y opcionalmente
 * Google Maps y referencias. Esa respuesta es lo único que decide si el cliente puede seguir hacia la cita: sin sede
 * no hay a dónde ir ni en qué horario atender. Todo lo de aquí es puro (sin React ni red) y lo comparten la pantalla,
 * el guardado y el prompt.
 *
 * Espejo en supabase/functions/_shared/qualifying-locations.ts (Deno no puede importar de src/). La paridad la
 * cubre tests/features/qualifyingLocationsParity.test.mjs.
 */
import type { QualifyingQuestion, QualifyingTree } from "./qualifying-tree.ts";

export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

/** La misma forma que `bre.agenda_configs.weekly_hours`. */
export interface WeeklyHour {
    day: Weekday;
    enabled: boolean;
    startTime: string;
    endTime: string;
}
export type WeeklyHours = WeeklyHour[];

export interface QualifyingLocation {
    name: string;
    address: string;
    weeklyHours: WeeklyHours;
    mapsUrl: string | null;
    references: string | null;
}

export const WEEKDAYS: readonly Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

export const WEEKDAY_LABELS_ES: Record<Weekday, string> = {
    monday: "Lunes",
    tuesday: "Martes",
    wednesday: "Miércoles",
    thursday: "Jueves",
    friday: "Viernes",
    saturday: "Sábado",
    sunday: "Domingo",
};

export const LOCATION_NAME_MAX_LENGTH = 120;
export const LOCATION_ADDRESS_MAX_LENGTH = 300;
export const LOCATION_MAPS_URL_MAX_LENGTH = 500;
export const LOCATION_REFERENCES_MAX_LENGTH = 500;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const foldName = (value: string): string => value.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** «13:30» → «01:30pm». Una hora que no es HH:MM se devuelve tal cual. */
export const formatClockTime12h = (time: string): string => {
    const match = /^(\d{2}):(\d{2})$/.exec(time.trim());
    if (!match) return time.trim();
    const hours = Number(match[1]);
    const suffix = hours >= 12 ? "pm" : "am";
    const twelve = hours % 12 === 0 ? 12 : hours % 12;
    return `${String(twelve).padStart(2, "0")}:${match[2]}${suffix}`;
};

interface DayRun {
    first: Weekday;
    last: Weekday;
    /** «09:00am - 07:00pm»; null = cerrado. */
    hours: string | null;
}

const dayRuns = (weeklyHours: WeeklyHours): DayRun[] => {
    const byDay = new Map<string, WeeklyHour>();
    for (const item of weeklyHours ?? []) if (!byDay.has(item.day)) byDay.set(item.day, item);
    const runs: DayRun[] = [];
    for (const day of WEEKDAYS) {
        const item = byDay.get(day);
        const hours = item?.enabled
            ? `${formatClockTime12h(item.startTime)} - ${formatClockTime12h(item.endTime)}`
            : null;
        const last = runs[runs.length - 1];
        if (last && last.hours === hours) last.last = day;
        else runs.push({ first: day, last: day, hours });
    }
    return runs;
};

/**
 * El horario de una sede como lo lee el cliente, una línea por tramo: los días seguidos con el mismo horario van
 * juntos («Lunes - Miércoles 09:00am - 07:00pm»), un día distinto va solo y los cerrados van al final
 * («Domingo no atendemos», «Sábado - Domingo no atendemos»). Si todo lo abierto es igual, abierto es una sola línea.
 */
export const groupWeeklyHoursForCustomer = (weeklyHours: WeeklyHours): string[] => {
    const runs = dayRuns(weeklyHours);
    const label = (run: DayRun) => run.first === run.last
        ? WEEKDAY_LABELS_ES[run.first]
        : `${WEEKDAY_LABELS_ES[run.first]} - ${WEEKDAY_LABELS_ES[run.last]}`;
    return [
        ...runs.filter((run) => run.hours !== null).map((run) => `${label(run)} ${run.hours}`),
        ...runs.filter((run) => run.hours === null).map((run) => `${label(run)} no atendemos`),
    ];
};

export const formatWeeklyHoursForCustomer = (weeklyHours: WeeklyHours): string =>
    groupWeeklyHoursForCustomer(weeklyHours).join("\n");

/** Al menos un día abierto, cada hora en HH:MM y la de fin mayor que la de inicio. */
export const validateWeeklyHours = (weeklyHours: WeeklyHours | null | undefined): string[] => {
    const errors: string[] = [];
    const open = (weeklyHours ?? []).filter((item) => item?.enabled);
    if (!open.length) return ["Marca al menos un día de atención."];
    for (const item of open) {
        const day = WEEKDAY_LABELS_ES[item.day] ?? String(item.day);
        if (!TIME_PATTERN.test(item.startTime ?? "") || !TIME_PATTERN.test(item.endTime ?? "")) {
            errors.push(`${day}: el horario no es válido.`);
        } else if (item.startTime >= item.endTime) {
            errors.push(`${day}: la hora de fin debe ser mayor que la de inicio.`);
        }
    }
    return errors;
};

/** Nombre, ubicación y horario son obligatorios; Google Maps y referencias, opcionales. */
export const validateQualifyingLocation = (location: QualifyingLocation): string[] => {
    const errors: string[] = [];
    const name = (location.name ?? "").trim();
    const address = (location.address ?? "").trim();
    if (!name) errors.push("Escribe el nombre de la sede.");
    if (name.length > LOCATION_NAME_MAX_LENGTH) errors.push(`El nombre de la sede admite hasta ${LOCATION_NAME_MAX_LENGTH} caracteres.`);
    if (!address) errors.push("Escribe la ubicación de la sede.");
    if (address.length > LOCATION_ADDRESS_MAX_LENGTH) errors.push(`La ubicación admite hasta ${LOCATION_ADDRESS_MAX_LENGTH} caracteres.`);
    errors.push(...validateWeeklyHours(location.weeklyHours));
    const mapsUrl = (location.mapsUrl ?? "").trim();
    if (mapsUrl && (!/^https?:\/\/\S+$/i.test(mapsUrl) || mapsUrl.length > LOCATION_MAPS_URL_MAX_LENGTH)) {
        errors.push("El enlace de Google Maps debe empezar con https:// y no tener espacios.");
    }
    if ((location.references ?? "").trim().length > LOCATION_REFERENCES_MAX_LENGTH) {
        errors.push(`Las referencias admiten hasta ${LOCATION_REFERENCES_MAX_LENGTH} caracteres.`);
    }
    return errors;
};

export const isCompleteQualifyingLocation = (location: QualifyingLocation | null | undefined): location is QualifyingLocation =>
    Boolean(location) && validateQualifyingLocation(location as QualifyingLocation).length === 0;

/**
 * La sede completa como la recibe el cliente, un dato por línea y sin las líneas opcionales vacías:
 * Nombre / Ubicación / Horario de atención / Google maps / Referencias.
 */
export const formatLocationForCustomer = (location: QualifyingLocation): string => {
    const hours = groupWeeklyHoursForCustomer(location.weeklyHours);
    const lines = [
        `Nombre: ${location.name.trim()}`,
        `Ubicación: ${location.address.trim()}`,
        `Horario de atención: ${hours.join("\n")}`,
    ];
    const mapsUrl = (location.mapsUrl ?? "").trim();
    if (mapsUrl) lines.push(`Google maps: ${mapsUrl}`);
    const references = (location.references ?? "").trim();
    if (references) lines.push(`Referencias: ${references}`);
    return lines.join("\n");
};

/** Lo que llega del navegador o de la base, con la forma de `QualifyingLocation` o null si no es una sede. */
export const normalizeQualifyingLocation = (raw: unknown): QualifyingLocation | null => {
    if (!raw || typeof raw !== "object") return null;
    const source = raw as Record<string, unknown>;
    const text = (value: unknown) => String(value ?? "").replace(/\r\n/g, "\n").trim();
    const seen = new Set<string>();
    const weeklyHours: WeeklyHours = [];
    for (const item of Array.isArray(source.weeklyHours) ? source.weeklyHours : []) {
        const entry = (item ?? {}) as Record<string, unknown>;
        const day = String(entry.day ?? "") as Weekday;
        if (!WEEKDAYS.includes(day) || seen.has(day)) continue;
        seen.add(day);
        weeklyHours.push({
            day,
            enabled: entry.enabled === true,
            startTime: String(entry.startTime ?? "").trim(),
            endTime: String(entry.endTime ?? "").trim(),
        });
    }
    weeklyHours.sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day));
    return {
        name: text(source.name),
        address: text(source.address),
        weeklyHours,
        mapsUrl: text(source.mapsUrl) || null,
        references: text(source.references) || null,
    };
};

// ---------------------------------------------------------------------------
// Qué respuestas pueden llevar a la cita
// ---------------------------------------------------------------------------

export type QualifyingExitKind = "option" | "completion" | "fallback";

/** Una salida del árbol: una opción, «Después de su respuesta» (texto libre) o «Si no responde ninguna opción clara». */
export interface QualifyingExitRef {
    questionKey: string;
    exit: QualifyingExitKind;
    /** Solo con `exit: "option"`. */
    optionKey?: string;
}

/** Un paso del recorrido del cliente: la pregunta y la respuesta que dio. */
export interface QualifyingLocationPathStep extends QualifyingExitRef {
    question: string;
    answer: string;
}

export type QualifyExitReason =
    /** Esa respuesta es una sede completa. */
    | "is_location"
    /** Todos los caminos hasta ella ya pasaron por una sede. */
    | "after_location"
    /** Hay al menos un camino que llega sin pasar por una sede. */
    | "no_location";

export interface QualifyExitAvailability extends QualifyingExitRef {
    question: string;
    answer: string;
    /** ¿Se puede marcar esta salida como «Puede continuar hacia la cita»? */
    allowed: boolean;
    reason: QualifyExitReason;
    /**
     * Con `allowed: false`, un camino desde la primera pregunta hasta esta respuesta (incluida) que no pasa por
     * ninguna sede. Vacío cuando está permitida.
     */
    failingPath: QualifyingLocationPathStep[];
}

const EXIT_ANSWER: Record<"completion" | "fallback", string> = {
    completion: "Después de su respuesta",
    fallback: "Si no responde ninguna opción clara",
};

const questionText = (question: QualifyingQuestion): string => (question.question || "").trim() || question.nodeKey;

const answerText = (value: string): string => value.replace(/\s*\n\s*/g, " ").trim();

interface PathEdge {
    from: QualifyingQuestion;
    exit: QualifyingExitRef;
    answer: string;
    /** La respuesta es una sede completa: cualquier camino que la cruza ya pasó por una. */
    viaLocation: boolean;
}

const edgesInto = (tree: QualifyingTree): Map<string, PathEdge[]> => {
    const incoming = new Map<string, PathEdge[]>();
    const add = (target: string | null | undefined, edge: PathEdge) => {
        if (!target) return;
        incoming.set(target, [...(incoming.get(target) ?? []), edge]);
    };
    for (const question of tree.questions) {
        if (question.answerKind === "free_text") {
            add(question.nextQuestionKey, {
                from: question, exit: { questionKey: question.nodeKey, exit: "completion" },
                answer: EXIT_ANSWER.completion, viaLocation: false,
            });
        } else {
            for (const option of question.options) {
                if (option.outcome !== "continue") continue;
                add(option.nextQuestionKey, {
                    from: question, exit: { questionKey: question.nodeKey, exit: "option", optionKey: option.optionKey },
                    answer: answerText(option.label ?? ""), viaLocation: isCompleteQualifyingLocation(option.location),
                });
            }
        }
        if (!question.isRequired && question.fallbackOutcome === "continue") {
            add(question.fallbackQuestionKey, {
                from: question, exit: { questionKey: question.nodeKey, exit: "fallback" },
                answer: EXIT_ANSWER.fallback, viaLocation: false,
            });
        }
    }
    return incoming;
};

/**
 * Para cada pregunta, un camino desde la primera hasta ella sin ninguna sede, o null si todos los caminos pasan
 * por una. La primera pregunta no tiene nada antes: su camino es vacío.
 */
const pathsWithoutLocation = (tree: QualifyingTree): (key: string) => QualifyingLocationPathStep[] | null => {
    const incoming = edgesInto(tree);
    const root = tree.questions.find((question) => question.isRoot);
    const memo = new Map<string, QualifyingLocationPathStep[] | null>();
    const visiting = new Set<string>();
    const walk = (key: string): QualifyingLocationPathStep[] | null => {
        if (memo.has(key)) return memo.get(key) ?? null;
        if (root && key === root.nodeKey) return [];
        if (visiting.has(key)) return null;
        visiting.add(key);
        let found: QualifyingLocationPathStep[] | null = null;
        for (const edge of incoming.get(key) ?? []) {
            if (edge.viaLocation) continue;
            const before = walk(edge.from.nodeKey);
            if (before === null) continue;
            found = [...before, { ...edge.exit, question: questionText(edge.from), answer: edge.answer }];
            break;
        }
        visiting.delete(key);
        memo.set(key, found);
        return found;
    };
    return walk;
};

/**
 * Qué respuestas pueden marcarse «Puede continuar hacia la cita» y, para las que no, el camino que falla.
 *
 * Se puede si la propia respuesta es una sede completa o si TODOS los caminos desde la primera pregunta hasta ahí
 * ya pasaron por una respuesta que es sede. Una respuesta libre y «Si no responde ninguna opción clara» nunca son
 * una sede: solo valen después de una. Cubre todas las salidas del árbol, estén o no marcadas, para que la pantalla
 * deshabilite la opción y explique por qué.
 */
export const listQualifyExitAvailability = (tree: QualifyingTree): QualifyExitAvailability[] => {
    const noLocationPath = pathsWithoutLocation(tree);
    const result: QualifyExitAvailability[] = [];
    const push = (question: QualifyingQuestion, exit: QualifyingExitRef, answer: string, isLocation: boolean) => {
        const before = noLocationPath(question.nodeKey);
        const allowed = isLocation || before === null;
        result.push({
            ...exit,
            question: questionText(question),
            answer,
            allowed,
            reason: isLocation ? "is_location" : before === null ? "after_location" : "no_location",
            failingPath: allowed ? [] : [...(before as QualifyingLocationPathStep[]), { ...exit, question: questionText(question), answer }],
        });
    };
    for (const question of tree.questions) {
        if (question.answerKind === "free_text") {
            push(question, { questionKey: question.nodeKey, exit: "completion" }, EXIT_ANSWER.completion, false);
        } else {
            for (const option of question.options) {
                push(question, { questionKey: question.nodeKey, exit: "option", optionKey: option.optionKey },
                    answerText(option.label ?? ""), isCompleteQualifyingLocation(option.location));
            }
        }
        if (!question.isRequired) {
            push(question, { questionKey: question.nodeKey, exit: "fallback" }, EXIT_ANSWER.fallback, false);
        }
    }
    return result;
};

export const qualifyExitAvailability = (tree: QualifyingTree, ref: QualifyingExitRef): QualifyExitAvailability | null =>
    listQualifyExitAvailability(tree).find((item) => item.questionKey === ref.questionKey && item.exit === ref.exit
        && (ref.exit !== "option" || item.optionKey === ref.optionKey)) ?? null;

/** El camino como se lee en un aviso: «¿Qué ciudad? → Otra ciudad → Sí». */
export const describeLocationPath = (path: QualifyingLocationPathStep[]): string =>
    path.map((step) => `«${step.question}» → «${step.answer}»`).join(" → ");

/** Las sedes del árbol, sin repetir una usada en dos respuestas, en el orden en que el cliente las encuentra. */
export const collectQualifyingLocations = (tree: QualifyingTree): QualifyingLocation[] => {
    const seen = new Set<string>();
    const found: QualifyingLocation[] = [];
    const sorted = [...tree.questions].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    const root = sorted.find((question) => question.isRoot);
    const ordered = root ? [root, ...sorted.filter((question) => question !== root)] : sorted;
    for (const question of ordered) {
        const options = [...question.options].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
        for (const option of options) {
            if (!option.location || !isCompleteQualifyingLocation(option.location)) continue;
            const key = foldName(option.location.name);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            found.push(option.location);
        }
    }
    return found;
};

/** Una sede usada en dos respuestas debe llevar los mismos datos: si no, ¿cuál es la verdadera? */
export const locationConflicts = (tree: QualifyingTree): string[] => {
    const signature = (location: QualifyingLocation) => JSON.stringify([
        foldName(location.address), formatWeeklyHoursForCustomer(location.weeklyHours),
        (location.mapsUrl ?? "").trim(), foldName(location.references ?? ""),
    ]);
    const first = new Map<string, { name: string; signature: string }>();
    const reported = new Set<string>();
    const errors: string[] = [];
    for (const question of tree.questions) {
        for (const option of question.options) {
            if (!option.location || !isCompleteQualifyingLocation(option.location)) continue;
            const key = foldName(option.location.name);
            const current = signature(option.location);
            const previous = first.get(key);
            if (!previous) {
                first.set(key, { name: option.location.name.trim(), signature: current });
            } else if (previous.signature !== current && !reported.has(key)) {
                reported.add(key);
                errors.push(`La sede «${previous.name}» aparece en dos respuestas con datos distintos. Usa los mismos datos en las dos.`);
            }
        }
    }
    return errors;
};

/**
 * Reglas de sedes de un árbol. Solo en citas: en reuniones no hay sedes. Con `objective` desconocido no se juzga
 * nada que dependa del objetivo.
 */
export const validateQualifyingLocations = (
    tree: QualifyingTree,
    objective?: "appointments" | "meetings" | null,
): string[] => {
    const errors: string[] = [];
    const where = (question: QualifyingQuestion, answer: string) => {
        const label = (question.question || "").trim() || question.nodeKey;
        return `Pregunta "${label}", opción "${answer || "(sin nombre)"}"`;
    };
    for (const question of tree.questions) {
        for (const option of question.options) {
            if (!option.location) continue;
            const place = where(question, answerText(option.label ?? ""));
            if (objective === "meetings") {
                errors.push(`${place}: las sedes solo se usan en citas. Quita la marca de sede.`);
                continue;
            }
            for (const problem of validateQualifyingLocation(option.location)) errors.push(`${place}: ${problem}`);
        }
    }
    if (objective === "meetings") return errors;
    errors.push(...locationConflicts(tree));
    if (objective !== "appointments") return errors;

    const byKey = new Map(tree.questions.map((question) => [question.nodeKey, question]));
    for (const item of listQualifyExitAvailability(tree)) {
        if (item.allowed) continue;
        const question = byKey.get(item.questionKey);
        if (!question) continue;
        const isQualify = item.exit === "option"
            ? question.options.find((option) => option.optionKey === item.optionKey)?.outcome === "qualify"
            : item.exit === "completion" ? question.completionOutcome === "qualify" && !question.nextQuestionKey
            : !question.isRequired && question.fallbackOutcome === "qualify";
        if (!isQualify) continue;
        const place = item.exit === "option"
            ? where(question, item.answer)
            : `Pregunta "${item.question}", «${item.answer}»`;
        errors.push(
            `${place}: «Puede continuar hacia la cita» solo está disponible si esa respuesta es una sede completa o si `
            + `el cliente ya pasó por una sede antes. Camino sin sede: ${describeLocationPath(item.failingPath)}.`,
        );
    }
    return errors;
};
