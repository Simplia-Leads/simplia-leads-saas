/**
 * Tiempo de respuesta y leads sin respuesta de Seguimiento. Puro: recibe lo que entrega
 * `public.followup_response_metrics` y arma lo que se muestra, sin saber de Supabase ni de React.
 *
 * DOS RELOJES, porque miden cosas distintas:
 *  - **Espera del cliente**: desde que el lead necesitó una persona (el asistente lo derivó, o no
 *    pudo atenderlo) hasta que una persona respondió. Es lo que sufre el cliente.
 *  - **Tiempo del asesor**: desde que el lead quedó en manos de alguien (entró a la cola humana o se
 *    le asignó un asesor) hasta esa misma respuesta. Mide al equipo sin cargarle la espera previa.
 *
 * TRES RESULTADOS, no dos, y esto es lo que explica la diferencia entre ambos relojes:
 *  - `answered`: hay una respuesta humana registrada. Certeza.
 *  - `assistantOnly`: salió una respuesta, pero no la envió una persona desde la app. Casi siempre es
 *    el asistente, que no se calla al derivar.
 *  - `waiting`: no salió nada. Certeza de que nadie contestó.
 *
 * Por qué no se puede saber más: un mensaje saliente de Chatwoot no dice quién lo escribió —todos
 * salen con el único token del negocio— así que la única respuesta atribuible es la que pasó por la
 * app (`public.lead_human_replies`). Ver la migración `20261126160000_lead_human_replies.sql`.
 */

export type ResponseMetricsScope = "total" | "advisor";

export interface ResponseClock {
    averageSeconds: number | null;
    medianSeconds: number | null;
    samples: number;
}

export interface ResponseMetricsRow {
    scope: ResponseMetricsScope;
    advisorUserId: string | null;
    advisorName: string | null;
    leads: number;
    answered: number;
    assistantOnly: number;
    waiting: number;
    /** Nunca pasó por la cola humana ni tuvo asesor, así que el reloj del asesor no arrancó. */
    neverQueued: number;
    withAdvisor: number;
    customerWait: ResponseClock;
    advisorTime: ResponseClock;
}

export interface ResponseMixShares {
    answeredPct: number;
    assistantOnlyPct: number;
    waitingPct: number;
}

/**
 * Los tres porcentajes que explican la mezcla. Suman **exactamente 100** por el método del resto
 * mayor: tres tercios redondeados por separado darían 33/33/33 = 99 %, y un usuario que ve eso deja
 * de confiar en el resto de la tarjeta.
 */
export const responseMixShares = (row: Pick<ResponseMetricsRow, "leads" | "answered" | "assistantOnly" | "waiting">): ResponseMixShares => {
    if (row.leads <= 0) return { answeredPct: 0, assistantOnlyPct: 0, waitingPct: 0 };

    const parts = [
        { key: "answeredPct" as const, exact: (row.answered / row.leads) * 100 },
        { key: "assistantOnlyPct" as const, exact: (row.assistantOnly / row.leads) * 100 },
        { key: "waitingPct" as const, exact: (row.waiting / row.leads) * 100 },
    ];
    const shares = { answeredPct: 0, assistantOnlyPct: 0, waitingPct: 0 };
    for (const part of parts) shares[part.key] = Math.floor(part.exact);

    let remainder = 100 - (shares.answeredPct + shares.assistantOnlyPct + shares.waitingPct);
    // El resto se reparte entre quienes quedaron más lejos de su valor real, de mayor a menor.
    const byRemainder = [...parts].sort((left, right) =>
        (right.exact - Math.floor(right.exact)) - (left.exact - Math.floor(left.exact)));
    for (const part of byRemainder) {
        if (remainder <= 0) break;
        shares[part.key] += 1;
        remainder -= 1;
    }
    return shares;
};

/** El nombre a mostrar. Un lead sin asignación no es un error: es la bandeja que nadie cubre. */
export const advisorLabel = (row: Pick<ResponseMetricsRow, "advisorUserId" | "advisorName">): string =>
    row.advisorUserId ? (row.advisorName?.trim() || "Asesor sin nombre") : "Sin asignar";

/**
 * Orden de la tabla por asesor: primero quien tiene más leads sin respuesta, porque es donde hay que
 * actuar; luego por volumen. «Sin asignar» va al final aunque tenga muchos, porque no es una persona
 * a la que reclamarle nada — pero nunca se esconde: son leads que ningún asesor cubre.
 */
export const sortAdvisorRows = <T extends Pick<ResponseMetricsRow, "advisorUserId" | "advisorName" | "waiting" | "leads">>(rows: T[]): T[] =>
    [...rows].sort((left, right) => {
        if (Boolean(left.advisorUserId) !== Boolean(right.advisorUserId)) return left.advisorUserId ? -1 : 1;
        if (right.waiting !== left.waiting) return right.waiting - left.waiting;
        if (right.leads !== left.leads) return right.leads - left.leads;
        return advisorLabel(left).localeCompare(advisorLabel(right), "es");
    });

export const findTotalRow = (rows: ResponseMetricsRow[]): ResponseMetricsRow | null =>
    rows.find((row) => row.scope === "total") ?? null;

export const advisorRowsOf = (rows: ResponseMetricsRow[]): ResponseMetricsRow[] =>
    sortAdvisorRows(rows.filter((row) => row.scope === "advisor"));

/**
 * La frase del estado vacío de un reloj. Nunca «0 s»: si no hay ninguna respuesta humana registrada,
 * lo honesto es decir que todavía no se puede medir y por qué.
 */
export const describeEmptyClock = (row: Pick<ResponseMetricsRow, "leads" | "answered"> | null): string => {
    if (!row || row.leads === 0) return "Ningún lead necesitó a una persona en este período.";
    if (row.answered === 0) {
        return row.leads === 1
            ? "1 lead necesitó a una persona y ninguno fue respondido desde la app todavía."
            : `${row.leads} leads necesitaron a una persona y ninguno fue respondido desde la app todavía.`;
    }
    return "";
};

/** Si no hay NINGUNA muestra, el tiempo no existe y la tarjeta debe decirlo en vez de pintar un 0. */
export const hasAnyResponseSample = (rows: ResponseMetricsRow[]): boolean =>
    rows.some((row) => row.customerWait.samples > 0 || row.advisorTime.samples > 0);
