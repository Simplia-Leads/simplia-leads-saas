/**
 * Operación → tiempo de respuesta del asesor y «Desempeño por responsable» (fase 3 del rediseño, 2026-12-01).
 *
 * Puro: la base (`public.team_lead_performance`) ya cuenta y promedia; aquí solo se separa, se ordena y se
 * nombra lo que se muestra (`tests/domain/teamPerformance.test.mjs`).
 *
 * Reglas que no son obvias:
 * - **El promedio general viene de la fila 'total'**, calculada en la base sobre todas las muestras. Promediar
 *   los promedios de cada asesor daría el mismo peso a quien atendió 1 lead que a quien atendió 40.
 * - **«Sin responder» incluye lo que solo respondió el asistente** (decisión del dueño): el cliente sigue sin
 *   que una persona le conteste.
 * - **Sin muestras no hay tiempo**: `null`, que la pantalla muestra como «Sin datos», nunca «0 s».
 * - **La fila del asistente va primero y lleva el nombre del negocio** («Asistente · Coriesgos»), porque es el
 *   primer «responsable» de todo lead.
 */

export type TeamPerformanceScope = "total" | "member" | "unassigned";

export interface TeamPerformanceRow {
    scope: TeamPerformanceScope;
    userId: string | null;
    name: string | null;
    role: string | null;
    status: string | null;
    assigned: number;
    answered: number;
    unanswered: number;
    /** Desde la asignación (≈ el aviso por correo) hasta la primera respuesta de una persona. */
    avgResponseSeconds: number | null;
    responseSamples: number;
    actions: number;
    appointments: number;
    sales: number;
}

type RawRow = Record<string, unknown>;

const count = (value: unknown): number => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.round(number) : 0;
};

const seconds = (value: unknown): number | null => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
};

const text = (value: unknown): string | null => {
    const trimmed = typeof value === "string" ? value.trim() : "";
    return trimmed || null;
};

const scopeOf = (value: unknown): TeamPerformanceScope =>
    value === "total" || value === "unassigned" ? value : "member";

export const mapTeamPerformanceRows = (rows: readonly RawRow[]): TeamPerformanceRow[] =>
    rows.map((row) => ({
        scope: scopeOf(row.scope),
        userId: text(row.user_id),
        name: text(row.member_name),
        role: text(row.member_role),
        status: text(row.member_status),
        assigned: count(row.assigned),
        answered: count(row.answered),
        unanswered: count(row.unanswered),
        avgResponseSeconds: seconds(row.avg_response_seconds),
        responseSamples: count(row.response_samples),
        actions: count(row.actions),
        appointments: count(row.appointments),
        sales: count(row.sales),
    }));

export interface TeamPerformanceSplit {
    total: TeamPerformanceRow | null;
    members: TeamPerformanceRow[];
    unassigned: TeamPerformanceRow | null;
}

/** El nombre a mostrar: el guardado, si no lo que va antes de la @, nunca en blanco. */
export const teamMemberLabel = (row: Pick<TeamPerformanceRow, "name" | "scope">): string => {
    if (row.scope === "unassigned") return "Sin asignar";
    const name = row.name?.trim() ?? "";
    if (!name) return "Miembro sin nombre";
    return name.includes("@") ? name.split("@")[0] : name;
};

/**
 * Separa las filas. Los miembros van primero los que más leads tienen sin responder (ahí hay que actuar), luego
 * por asignados y por acciones, y al final por nombre. Un exmiembro solo aparece si tiene datos en el rango.
 */
export const splitTeamPerformance = (rows: readonly TeamPerformanceRow[]): TeamPerformanceSplit => {
    const members = rows
        .filter((row) => row.scope === "member")
        .filter((row) => !row.status || row.status === "active" || row.assigned > 0 || row.actions > 0)
        .sort((a, b) => b.unanswered - a.unanswered
            || b.assigned - a.assigned
            || b.actions - a.actions
            || teamMemberLabel(a).localeCompare(teamMemberLabel(b), "es"));
    return {
        total: rows.find((row) => row.scope === "total") ?? null,
        members,
        unassigned: rows.find((row) => row.scope === "unassigned" && row.assigned > 0) ?? null,
    };
};

/** Porcentaje de respondidos sobre asignados; `null` si no tuvo asignados (no se inventa un 0 %). */
export const answeredShare = (row: Pick<TeamPerformanceRow, "assigned" | "answered">): number | null =>
    row.assigned > 0 ? Math.round((row.answered / row.assigned) * 100) : null;

export interface AssistantPerformance {
    name: string;
    leads: number;
    unanswered: number;
    /** Citas que agendó el asistente (`cita_agendada`, la ponen solo sus nodos de reserva). */
    appointments: number;
    /** Citas sobre leads, en %. `null` sin leads. */
    conversion: number | null;
}

export const buildAssistantPerformance = (input: {
    businessName: string | null | undefined;
    leads: number;
    unanswered: number;
    appointments: number;
}): AssistantPerformance => {
    const business = input.businessName?.trim();
    const leads = count(input.leads);
    const appointments = count(input.appointments);
    return {
        name: business ? `Asistente · ${business}` : "Asistente",
        leads,
        unanswered: count(input.unanswered),
        appointments,
        conversion: leads > 0 ? Math.round((appointments / leads) * 100) : null,
    };
};

/** Fecha desde la que hay datos de respuestas de personas (migración 20261126160000). */
export const HUMAN_REPLIES_SINCE = "2026-11-26";
