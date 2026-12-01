/**
 * Repartir los «Leads por atender» de un asesor que deja de recibir leads (decisión del dueño, 2026-12-01).
 *
 * El administrador ve cuántos leads tiene ese asesor y elige cómo repartirlos:
 *   - «one»:    todos a un solo asesor;
 *   - «even»:   parejo entre los elegidos (la app calcula cuántos va a cada uno);
 *   - «manual»: cantidades a mano (p. ej. 100 → 50 / 40 / 10), que tienen que sumar el total;
 *   - «random»: al azar, parejo, entre los elegidos o, si no eligió a nadie, entre todos los disponibles.
 *
 * Puro: lo usa la vista previa del diálogo. El servidor (`approve_lead_availability_request`) vuelve a validar el
 * plan y decide qué lead va a quién (primero a quien cubre su producto), así que esto nunca es la última palabra.
 */

export type RedistributionMode = "one" | "even" | "manual" | "random";

export interface RedistributionTarget {
    userId: string;
    count: number;
}

export interface RedistributionPlan {
    mode: RedistributionMode;
    targets: RedistributionTarget[];
}

/** Un asesor que puede recibir los leads, como lo devuelve `lead_redistribution_preview` (ya ordenado). */
export interface RedistributionCandidate {
    userId: string;
    name: string;
    products: string[];
    weight: number;
    openLeads: number;
    /** Cuántos de los leads a repartir son de un producto que este asesor cubre. */
    covers: number;
    /** Cuántos productos comparte con el asesor que se va. */
    sharedProducts: number;
    generalist: boolean;
}

export const REDISTRIBUTION_MODE_LABEL: Record<RedistributionMode, string> = {
    one: "Todo a un asesor",
    even: "Parejo entre varios",
    manual: "Cantidades a mano",
    random: "Aleatorio",
};

/** Reparte `total` entre `userIds` lo más parejo posible; el resto va a los primeros (los más recomendados). */
export const splitEvenly = (total: number, userIds: readonly string[]): RedistributionTarget[] => {
    if (userIds.length === 0) return [];
    const safeTotal = Math.max(0, Math.floor(total));
    const base = Math.floor(safeTotal / userIds.length);
    const remainder = safeTotal % userIds.length;
    return userIds.map((userId, index) => ({ userId, count: base + (index < remainder ? 1 : 0) }));
};

/** El plan que se manda al servidor según el modo y lo elegido en pantalla. */
export const buildRedistributionPlan = (
    mode: RedistributionMode,
    total: number,
    selectedUserIds: readonly string[],
    manualCounts: Readonly<Record<string, number>> = {},
): RedistributionPlan => {
    switch (mode) {
        case "one":
            return { mode, targets: selectedUserIds.length ? [{ userId: selectedUserIds[0], count: total }] : [] };
        case "even":
            return { mode, targets: splitEvenly(total, selectedUserIds) };
        case "manual":
            return { mode, targets: selectedUserIds.map((userId) => ({ userId, count: manualCounts[userId] ?? 0 })) };
        case "random":
            // Las cantidades las decide el servidor al azar; solo viaja a quiénes (o a nadie = todos los disponibles).
            return { mode, targets: selectedUserIds.map((userId) => ({ userId, count: 0 })) };
    }
};

/**
 * ¿Se puede aprobar este plan? Devuelve el motivo en palabras, o null si está bien. Con 0 leads cualquier plan vale:
 * solo se marca Ausente al asesor.
 */
export const validateRedistributionPlan = (
    plan: RedistributionPlan,
    total: number,
    departingUserId: string,
): string | null => {
    const ids = plan.targets.map((target) => target.userId);
    if (ids.includes(departingUserId)) return "No se le pueden pasar los leads a la misma persona.";
    if (new Set(ids).size !== ids.length) return "Un asesor aparece dos veces en el reparto.";
    if (total === 0) return null;
    if (plan.mode === "random") return null;
    if (plan.targets.length === 0) return "Elige al menos un asesor.";
    if (plan.mode === "one" && plan.targets.length !== 1) return "Elige un solo asesor.";
    if (plan.targets.some((target) => !Number.isInteger(target.count) || target.count < 0)) {
        return "Las cantidades tienen que ser números enteros, sin negativos.";
    }
    const sum = plan.targets.reduce((acc, target) => acc + target.count, 0);
    if (sum !== total) return `Las cantidades suman ${sum} y hay ${total} leads por repartir.`;
    return null;
};

/** Por qué la app recomienda a este asesor, en una frase corta para la lista. */
export const describeRedistributionCandidate = (candidate: RedistributionCandidate): string => {
    const parts: string[] = [];
    if (candidate.covers > 0) {
        parts.push(`Cubre el producto de ${candidate.covers} ${candidate.covers === 1 ? "lead" : "leads"}`);
    } else if (candidate.sharedProducts > 0) {
        parts.push("Atiende productos parecidos");
    } else if (candidate.generalist) {
        parts.push("Generalista");
    } else {
        parts.push(`Atiende ${candidate.products.join(", ") || "otros productos"}`);
    }
    parts.push(`${candidate.openLeads} ${candidate.openLeads === 1 ? "abierto" : "abiertos"}`);
    return parts.join(" · ");
};

/** «Ana: 34 · Luis: 33 · Marta: 33» para la vista previa. Omite a quien no recibe nada. */
export const formatRedistributionPreview = (
    targets: readonly RedistributionTarget[],
    nameOf: (userId: string) => string,
): string =>
    targets.filter((target) => target.count > 0).map((target) => `${nameOf(target.userId)}: ${target.count}`).join(" · ");
