/**
 * A quién va cada lead de una carga masiva (decisión del dueño, 2026-12-29; docs/operacion/BANDEJAS_Y_APROBACIONES.md §5
 * «Importar leads»).
 *
 * Se elige antes de subir el archivo:
 *   - «advisor»: todos a una persona;
 *   - «team»: repartir parejo entre el equipo disponible: los generalistas (sin productos) y, si no hay ninguno, todos
 *     (`importDistributionGroup`, el escalón «Grupo» del asistente para un lead sin producto);
 *   - «product»: repartir parejo entre quienes tienen ese producto. Si nadie disponible lo tiene, no se importa.
 *
 * «Parejo» es la regla del asistente (`assign_lead_to_advisor`, migración 20261221150000): cada lead va a quien tiene
 * menor `(abiertos + 1) / peso`, contando los que ya recibió en esta carga; si empatan, al azar entre ellos. Así nadie
 * recibe de más y quien tiene peso 2 recibe el doble. Los candidatos los da el servidor
 * (`lead_import_distribution_pool`, los mismos que usa el asistente: activos, disponibles, con rol de asesor o con
 * productos); aquí solo se reparte, y la pantalla muestra el resultado antes de importar.
 */

export type ImportDistributionMode =
    | { kind: "advisor"; userId: string }
    | { kind: "team" }
    | { kind: "product"; product: string };

export interface ImportCandidate {
    userId: string;
    /** Como lo muestra la app: el grupo («Operador 1»). */
    name: string;
    /** 0.5, 1, 2 o 3 (`organization_member_lead_settings.weight`); sin ajuste, 1. */
    weight: number;
    /** Sus leads abiertos hoy (`lead_assignments.status = 'open'`). */
    openLeads: number;
    /** Sus productos exclusivos (`organization_member_products`); vacío o ausente = generalista. */
    products?: readonly string[];
}

export interface ImportDistributionGroup {
    candidates: ImportCandidate[];
    /** Cuántos quedaron fuera por tener productos (solo en «team»), para decirlo en la pantalla. */
    specialistsLeftOut: number;
}

/**
 * Entre quiénes se reparte, como el asistente (`assign_lead_to_advisor`, escalón «Grupo»): los productos de un asesor son
 * exclusivos, así que un lead sin producto («team») va a los generalistas y, si no hay ninguno, a todos. En «product» el
 * servidor ya mandó solo a quienes lo tienen; sin nadie no se importa (decisión del dueño, 2026-12-29), en lugar de
 * caer en los generalistas como hace el asistente. El turno no cuenta: una carga no es una derivación en vivo, y
 * repartir según quién está en turno en el minuto de la carga se la daría entera a unos pocos.
 */
export const importDistributionGroup = (
    mode: ImportDistributionMode,
    candidates: readonly ImportCandidate[],
): ImportDistributionGroup => {
    if (mode.kind !== "team") return { candidates: [...candidates], specialistsLeftOut: 0 };
    const generalists = candidates.filter((candidate) => (candidate.products ?? []).length === 0);
    if (generalists.length === 0) return { candidates: [...candidates], specialistsLeftOut: 0 };
    return { candidates: generalists, specialistsLeftOut: candidates.length - generalists.length };
};

const EPSILON = 1e-9;

/** El asesor de cada lead, en orden: `count` ids. Vacío si no hay candidatos (o ninguno con peso). */
export const planImportDistribution = (
    count: number,
    candidates: readonly ImportCandidate[],
    random: () => number = Math.random,
): string[] => {
    const pool = candidates
        .filter((candidate) => Number.isFinite(candidate.weight) && candidate.weight > 0)
        .map((candidate) => ({ userId: candidate.userId, weight: candidate.weight, load: Math.max(0, candidate.openLeads || 0) }));
    if (pool.length === 0 || !Number.isFinite(count) || count <= 0) return [];
    const plan: string[] = [];
    for (let index = 0; index < count; index += 1) {
        let best = Number.POSITIVE_INFINITY;
        let tied: typeof pool = [];
        for (const candidate of pool) {
            const score = (candidate.load + 1) / candidate.weight;
            if (score < best - EPSILON) {
                best = score;
                tied = [candidate];
            } else if (Math.abs(score - best) <= EPSILON) {
                tied.push(candidate);
            }
        }
        const pick = tied[Math.min(tied.length - 1, Math.floor(random() * tied.length))];
        pick.load += 1;
        plan.push(pick.userId);
    }
    return plan;
};

/** El plan según el modo: a una persona, todos; si no, parejo entre los candidatos que mandó el servidor. */
export const assignImportRows = (
    count: number,
    mode: ImportDistributionMode,
    candidates: readonly ImportCandidate[],
    random?: () => number,
): string[] => (mode.kind === "advisor"
    ? (mode.userId ? Array.from({ length: Math.max(0, count) }, () => mode.userId) : [])
    : planImportDistribution(count, candidates, random));

export interface ImportDistributionShare {
    userId: string;
    name: string;
    count: number;
}

/** Cuántos recibe cada uno, de más a menos (y por nombre si empatan), para la vista previa y el resumen final. */
export const summarizeImportDistribution = (
    assigned: readonly string[],
    names: ReadonlyMap<string, string>,
): ImportDistributionShare[] => {
    const counts = new Map<string, number>();
    for (const userId of assigned) counts.set(userId, (counts.get(userId) ?? 0) + 1);
    return [...counts.entries()]
        .map(([userId, count]) => ({ userId, name: names.get(userId) ?? "Asesor", count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
};

/** «Operador 1: 17 · Operador 2: 16». */
export const describeImportDistribution = (shares: readonly ImportDistributionShare[]): string =>
    shares.map((share) => `${share.name}: ${share.count}`).join(" · ");

/** Por qué no se puede importar todavía con este modo, o `null` si se puede. */
export const importDistributionProblem = (mode: ImportDistributionMode, candidates: readonly ImportCandidate[]): string | null => {
    if (mode.kind === "advisor") return mode.userId ? null : "Elige a qué asesor van los leads.";
    if (mode.kind === "product" && !mode.product.trim()) return "Elige el producto.";
    if (candidates.length > 0) return null;
    return mode.kind === "product"
        ? "Nadie del equipo disponible tiene este producto. Elige otro producto u otra forma de repartir."
        : "No hay asesores disponibles para repartir. Revisa Ajustes → Equipo o elige un asesor.";
};
