/**
 * A qué asesor le toca un lead que necesita una persona.
 *
 * La decisión la toma Postgres (`public.assign_lead_to_advisor`, v4 en la migración 20261221150000). Esto es
 * su espejo puro, por dos motivos: que la regla quede fijada en tests que se leen como la decisión del
 * dueño, y que la pantalla de Equipo pueda explicar el peso con un ejemplo que no mienta.
 * `tests/features/productRoutingSql.test.mjs` corre la función real y esta, caso por caso.
 *
 * La escalera (decisión del dueño, 2026-11-30; producto sin producto y cambio de producto, 2026-12-20):
 *   1. Candidatos: asesores activos (rol operador o con productos) que no estén AUSENTES.
 *   2. Grupo, con productos EXCLUSIVOS:
 *        - Con producto: quienes lo cubren. Si nadie lo cubre (o los que lo cubren están ausentes), los asesores
 *          SIN productos; si no hay, todos.
 *        - Sin producto (casilla apagada, o pidió un asesor fuera de las preguntas): los asesores SIN productos;
 *          si todos tienen uno, todos los disponibles.
 *   3. Dentro del grupo se prefiere a quien está en turno. Si nadie lo está, el grupo entero: el
 *      producto gana al turno, y la hora nunca deja a un lead sin dueño.
 *   4. Gana la menor carga relativa al peso, `(abiertos + 1) / peso`.
 *
 * Un lead ABIERTO con asesor se respeta, salvo que vuelva a pasar con OTRO producto (`planOpenLeadProduct`): el
 * producto se reemplaza y el lead se vuelve a repartir con él.
 */
import { isOnWeeklyShift, type WeeklySchedule } from './weeklyShift';

/** Los cuatro pesos que acepta la base (`check (weight in (0.5, 1, 2, 3))`). */
export const WEIGHT_OPTIONS = [
    { value: 0.5, label: 'La mitad', hint: 'Recibe la mitad que un asesor normal.' },
    { value: 1, label: 'Normal', hint: 'Recibe lo mismo que los demás.' },
    { value: 2, label: 'El doble', hint: 'Recibe el doble que un asesor normal.' },
    { value: 3, label: 'El triple', hint: 'Recibe el triple que un asesor normal.' },
] as const;

export type AdvisorWeight = (typeof WEIGHT_OPTIONS)[number]['value'];

export const DEFAULT_ADVISOR_WEIGHT: AdvisorWeight = 1;

export const isAdvisorWeight = (value: unknown): value is AdvisorWeight =>
    WEIGHT_OPTIONS.some((option) => option.value === value);

export const weightLabel = (value: number): string =>
    WEIGHT_OPTIONS.find((option) => option.value === value)?.label ?? 'Normal';

/**
 * Quién entra en el reparto: miembro activo con rol de asesor (`operator`) o con algún producto. Es el mismo
 * criterio que `assign_lead_to_advisor` y `set_my_lead_availability`.
 */
export const isRoutingAdvisor = (member: { status: string; role: string; products: readonly string[] }): boolean =>
    member.status === 'active' && (member.role === 'operator' || member.products.length > 0);

export type RoutingPool = 'product' | 'generalist' | 'all';

export interface RoutingCandidate {
    userId: string;
    weight: number;
    available: boolean;
    /** Productos canónicos que cubre; vacío = generalista. */
    products: string[];
    /** Null = sin horario cargado = siempre en turno. */
    schedule: WeeklySchedule | null;
    openLeads: number;
}

export interface RoutingDecision {
    userId: string | null;
    pool: RoutingPool | null;
    offShift: boolean | null;
}

/** El grupo del paso 2, sin mirar turno ni carga. */
export const routingPoolFor = (
    candidates: RoutingCandidate[],
    product: string | null,
): { kind: RoutingPool; members: RoutingCandidate[] } => {
    const eligible = candidates.filter((candidate) => candidate.available);
    const wanted = product?.trim() || null;
    // Igualdad exacta, como `omp.product_value = v_product` en SQL: los dos lados ya vienen canónicos.
    const covering = wanted ? eligible.filter((candidate) => candidate.products.includes(wanted)) : [];
    if (covering.length) return { kind: 'product', members: covering };
    const generalists = eligible.filter((candidate) => candidate.products.length === 0);
    if (generalists.length) return { kind: 'generalist', members: generalists };
    return { kind: 'all', members: eligible };
};

/**
 * Espejo de `assign_lead_to_advisor`. En SQL el empate lo rompe `random()`; aquí gana el primero de
 * la lista, para que los tests sean deterministas.
 */
export const selectAdvisor = (
    candidates: RoutingCandidate[],
    product: string | null,
    timezone: string,
    now: Date = new Date(),
): RoutingDecision => {
    const pool = routingPoolFor(candidates, product);
    if (!pool.members.length) return { userId: null, pool: null, offShift: null };

    const withShift = pool.members.map((candidate) => ({
        candidate,
        onShift: isOnWeeklyShift(candidate.schedule, timezone, now),
    }));
    const onShift = withShift.filter((entry) => entry.onShift);
    const contenders = onShift.length ? onShift : withShift;

    const load = (entry: { candidate: RoutingCandidate }) =>
        (entry.candidate.openLeads + 1) / (entry.candidate.weight || DEFAULT_ADVISOR_WEIGHT);
    const chosen = contenders.reduce((best, entry) => (load(entry) < load(best) ? entry : best));

    return { userId: chosen.candidate.userId, pool: pool.kind, offShift: !chosen.onShift };
};

const sameProduct = (left: string | null | undefined, right: string | null | undefined): boolean =>
    (left?.trim().toLowerCase() ?? '') === (right?.trim().toLowerCase() ?? '');

/** Lo que `lead_assignments` sabe de un lead abierto que ya tiene asesor. */
export interface OpenAssignment {
    userId: string;
    product: string | null;
}

export type ProductChangeDecision =
    /** La llamada no trae producto, o trae el mismo: nadie le quita el lead a quien ya lo trabaja. */
    | { kind: 'keep' }
    /** Otro producto, pero el reparto elige al mismo asesor (o a nadie): se queda con él y solo cambia el producto. */
    | { kind: 'replace_product'; userId: string; product: string; pool: RoutingPool | null; offShift: boolean | null }
    /** Otro producto y el reparto elige a otro asesor: el lead pasa a él y el anterior lo ve como «Cambió de producto». */
    | { kind: 'move'; fromUserId: string; toUserId: string; product: string; pool: RoutingPool; offShift: boolean };

/**
 * Espejo de la rama «lead abierto con asesor» de `assign_lead_to_advisor`. `candidates` trae la carga REAL de cada
 * asesor, con este lead dentro: aquí se descuenta al asesor que lo tiene, como hace la base (la carga cuenta sin
 * el lead que se reevalúa).
 */
export const planOpenLeadProduct = (
    current: OpenAssignment,
    incomingProduct: string | null,
    candidates: RoutingCandidate[],
    timezone: string,
    now: Date = new Date(),
): ProductChangeDecision => {
    const incoming = incomingProduct?.trim() || null;
    if (!incoming || sameProduct(incoming, current.product)) return { kind: 'keep' };

    const withoutThisLead = candidates.map((candidate) => (
        candidate.userId === current.userId ? { ...candidate, openLeads: Math.max(0, candidate.openLeads - 1) } : candidate
    ));
    const decision = selectAdvisor(withoutThisLead, incoming, timezone, now);
    if (!decision.userId || decision.userId === current.userId) {
        return { kind: 'replace_product', userId: current.userId, product: incoming, pool: decision.pool, offShift: decision.offShift };
    }
    return {
        kind: 'move',
        fromUserId: current.userId,
        toUserId: decision.userId,
        product: incoming,
        pool: decision.pool as RoutingPool,
        offShift: Boolean(decision.offShift),
    };
};

/**
 * Con quién compite un asesor por los mismos leads: los generalistas entre sí, y un especialista con
 * quienes comparten alguno de sus productos. Es el grupo donde el peso decide algo.
 */
export const routingPeersOf = (advisor: RoutingCandidate, all: RoutingCandidate[]): RoutingCandidate[] =>
    all.filter((other) => other.available && (
        advisor.products.length === 0
            ? other.products.length === 0
            : other.products.some((product) => advisor.products.includes(product))
    ));

export interface LeadShare {
    userId: string;
    leads: number;
}

/**
 * «De cada 5 leads → Lukas 2 · Paolo 1 · Ana 2»: cómo se reparten `total` leads según el peso, por
 * el método del mayor resto (la suma siempre da `total`). Es una proporción a la larga, no exacta:
 * turnos, ausencias y la carga que ya tiene cada uno la mueven. La pantalla lo dice.
 */
export const leadShareExample = (
    advisors: Array<Pick<RoutingCandidate, 'userId' | 'weight'>>,
    total = 5,
): LeadShare[] => {
    const weights = advisors.map((advisor) => Math.max(0, advisor.weight || 0));
    const sum = weights.reduce((acc, weight) => acc + weight, 0);
    if (!advisors.length || sum <= 0 || total <= 0) {
        return advisors.map((advisor) => ({ userId: advisor.userId, leads: 0 }));
    }

    const exact = weights.map((weight) => (total * weight) / sum);
    const floors = exact.map(Math.floor);
    let remaining = total - floors.reduce((acc, value) => acc + value, 0);
    // Los restos más grandes se llevan las unidades que faltan; a igual resto, el de mayor peso.
    const order = exact
        .map((value, index) => ({ index, remainder: value - floors[index], weight: weights[index] }))
        .sort((a, b) => b.remainder - a.remainder || b.weight - a.weight || a.index - b.index);
    for (const entry of order) {
        if (remaining <= 0) break;
        floors[entry.index] += 1;
        remaining -= 1;
    }
    return advisors.map((advisor, index) => ({ userId: advisor.userId, leads: floors[index] }));
};
