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

/**
 * Simplia solo registra a nombre de un administrador del negocio (decisión del dueño, 2026-12-27): Propietario,
 * Administrador o Administrador de proyecto. Es la misma lista que `isLeadAdminRole` en el navegador y que
 * `public.lead_acting_for_member()` en SQL. Quien llama la usa para resolver `actingForIsActiveAdmin`.
 */
export const ACTING_FOR_ROLES = ["company_owner", "company_admin", "project_admin"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LeadActorInput {
    /** El usuario del JWT ya verificado. */
    realUserId: string;
    isPlatformAdmin: boolean;
    /** Simplia mirando un negocio con «Entrar como administrador». */
    viewingAs: boolean;
    /** El valor crudo del encabezado `x-acting-for-user`, o null. */
    actingForHeader: string | null;
    /**
     * ¿Es el usuario del encabezado un administrador activo de este negocio (`ACTING_FOR_ROLES`)? Lo resuelve quien
     * llama. Un asesor no vale: Simplia actúa como un administrador.
     */
    actingForIsActiveAdmin: boolean;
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
        if (!input.actingForIsActiveAdmin) {
            return { ok: false, status: 403, error: "Elige a un administrador activo del negocio: esa persona no lo es." };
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

export interface LeadOwnerActorInput extends LeadActorInput {
    /** Administrador de leads (dueño, administrador del negocio o del asistente) o Simplia. */
    callerIsLeadAdmin: boolean;
    /** El asesor dueño del lead (asignación abierta o entrada de Historial), o null si nadie lo tiene. */
    leadOwnerUserId: string | null;
    /** ¿El dueño sigue siendo miembro activo del negocio? Lo resuelve quien llama. */
    leadOwnerIsActiveMember: boolean;
}

/**
 * Quién cuenta cuando se actúa sobre un lead que YA tiene dueño (bandejas y aprobaciones, 2026-12-15).
 *
 * - Lo que hace un administrador sobre el lead de un asesor **cuenta para ese asesor**: `creditedUserId` es el
 *   dueño y `actorUserId` quien pulsó. Si son distintos se guarda también «a nombre de» (`onBehalfOfUserId`), igual
 *   que cuando Simplia registra por un miembro.
 * - Simplia en view-as no elige miembro cuando el lead tiene dueño: **actúa como ese dueño**, y el encabezado, si
 *   viniera, no cambia nada (pero un encabezado de quien no es Simplia sigue siendo un 403).
 * - Un asesor solo actúa sobre lo suyo, y cuenta para sí mismo.
 * - Sin dueño, o con un dueño que ya no está activo, rige la regla de siempre (`decideLeadActor`): Simplia tiene
 *   que elegir miembro.
 */
export const decideLeadActorForLead = (input: LeadOwnerActorInput): LeadActorDecision => {
    if (parseActingForHeader(input.actingForHeader) && !input.isPlatformAdmin) {
        return { ok: false, status: 403, error: "Solo Simplia puede registrar cambios a nombre de otra persona." };
    }
    const owner = input.leadOwnerUserId;
    if (owner && input.leadOwnerIsActiveMember && input.callerIsLeadAdmin) {
        return {
            ok: true,
            actorUserId: input.realUserId,
            creditedUserId: owner,
            onBehalfOfUserId: owner === input.realUserId ? null : owner,
        };
    }
    return decideLeadActor(input);
};
