/**
 * Quién hizo una acción sobre un lead, y a nombre de quién cuenta (fase 2 del rediseño, 2026-12-01).
 *
 * Casi siempre es la misma persona: el usuario del JWT ya verificado. La excepción es Simplia con «Entrar como
 * administrador»: no es miembro del negocio, así que lo importante que haga sobre un lead (responder, cambiar la
 * etapa, una cita, una venta, los datos) se registra a nombre del miembro que elija, que llega en el encabezado
 * `x-acting-for-user`. Se guardan los dos: el actor real en `actor_user_id` y el miembro en
 * `on_behalf_of_user_id`; las métricas cuentan al miembro.
 *
 * Puro y sin dependencias, para probarlo sin Supabase (`tests/features/leadActorDecision.test.mjs`). Quien lo
 * llama resuelve si el miembro está activo en ese negocio (`organization_members.status = 'active'`).
 */

export const ACTING_FOR_HEADER = "x-acting-for-user";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LeadActorInput {
    /** El usuario del JWT ya verificado. */
    realUserId: string;
    isPlatformAdmin: boolean;
    /** Simplia mirando un negocio con «Entrar como administrador». */
    viewingAs: boolean;
    /** El valor crudo del encabezado `x-acting-for-user`, o null. */
    actingForHeader: string | null;
    /** ¿Es el usuario del encabezado un miembro activo de este negocio? Lo resuelve quien llama. */
    actingForIsActiveMember: boolean;
    /** ¿La petición escribe algo sobre un lead? Las lecturas nunca se bloquean. */
    isLeadWrite: boolean;
}

export type LeadActorDecision =
    | {
        ok: true;
        /** Quién pulsó: va a `actor_user_id`. */
        actorUserId: string;
        /** A quién se le acredita: dueño del *claim*, autor de la respuesta, «Responsable». */
        creditedUserId: string;
        /** El miembro a cuyo nombre actuó Simplia; null si actuó por sí mismo. */
        onBehalfOfUserId: string | null;
    }
    | { ok: false; status: 403 | 409; error: string };

/** El encabezado limpio: un uuid válido, o null. */
export const parseActingForHeader = (value: string | null | undefined): string | null => {
    const trimmed = String(value ?? "").trim();
    return UUID.test(trimmed) ? trimmed.toLowerCase() : null;
};

export const decideLeadActor = (input: LeadActorInput): LeadActorDecision => {
    const actingFor = parseActingForHeader(input.actingForHeader);

    if (actingFor) {
        // Un miembro normal no tiene por qué mandarlo: sería intentar atribuirle algo a otro.
        if (!input.isPlatformAdmin) {
            return { ok: false, status: 403, error: "Solo Simplia puede registrar cambios a nombre de otra persona." };
        }
        if (!input.actingForIsActiveMember) {
            return { ok: false, status: 403, error: "Esa persona no es miembro activo de este negocio." };
        }
        return { ok: true, actorUserId: input.realUserId, creditedUserId: actingFor, onBehalfOfUserId: actingFor };
    }

    // Simplia mirando el negocio no puede dejar una acción sobre un lead a su propio nombre: no es del equipo, y
    // las métricas del negocio quedarían con alguien que no existe en él.
    if (input.isPlatformAdmin && input.viewingAs && input.isLeadWrite) {
        return {
            ok: false,
            status: 409,
            error: "Elige arriba a nombre de qué miembro del negocio registras los cambios sobre este lead.",
        };
    }

    return { ok: true, actorUserId: input.realUserId, creditedUserId: input.realUserId, onBehalfOfUserId: null };
};
