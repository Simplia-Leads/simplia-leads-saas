// Auditoría de acciones de negocio (public.organization_action_log). NO
// confundir con audit-log.ts (public.audit_events), que audita solo al staff
// interno de Simplia — ver el comentario de cabecera de la migración
// 20260829120000_organization_action_log.sql y docs/admin/AUDITORIA_ACCIONES_NEGOCIO.md.
//
// logOrgActionEvent() nunca lanza: una falla al auditar no debe tumbar la
// acción real del negocio (mismo principio que logAuditEvent()).
//
// Regla de seguridad: previousValue/newValue NUNCA deben contener secretos
// crudos (API tokens, client secrets, contraseñas). Cada llamador arma un
// resumen explícito de campos seguros — nunca pasar el body de la request
// completo.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { asInsert, toJson, type PublicInsert } from "./db-typing.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export type OrgActionResult = "success" | "failure" | "denied";

export interface OrgActionLogInput {
    organizationId: string | null;
    actorUserId: string | null;
    actorRole?: string | null;
    source: string;
    action: string;
    resourceType?: string | null;
    resourceId?: string | null;
    previousValue?: unknown;
    newValue?: unknown;
    result?: OrgActionResult;
    errorMessage?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    correlationId?: string | null;
    durationMs?: number;
    /**
     * El miembro a cuyo nombre actuó Simplia («Entrar como administrador»). `actorUserId` sigue siendo quien
     * pulsó; Actividad lo muestra como «Simplia, en nombre de X» y las métricas acreditan a este (2026-12-01).
     */
    onBehalfOfUserId?: string | null;
}

export async function logOrgActionEvent(supabase: SupabaseClient, input: OrgActionLogInput): Promise<void> {
    if (!input.organizationId) return;
    try {
        const { error } = await supabase.from("organization_action_log").insert(asInsert<PublicInsert<"organization_action_log">>({
            organization_id: input.organizationId,
            actor_user_id: input.actorUserId,
            actor_role: input.actorRole ?? null,
            source: input.source,
            action: input.action,
            resource_type: input.resourceType ?? null,
            resource_id: input.resourceId ?? null,
            previous_value: input.previousValue === undefined ? null : toJson(input.previousValue),
            new_value: input.newValue === undefined ? null : toJson(input.newValue),
            result: input.result ?? "success",
            error_message: input.errorMessage ?? null,
            ip: input.ip ?? null,
            user_agent: input.userAgent ?? null,
            correlation_id: input.correlationId ?? null,
            duration_ms: input.durationMs ?? null,
            on_behalf_of_user_id: input.onBehalfOfUserId ?? null,
        }));
        if (error) console.error("logOrgActionEvent: no se pudo insertar organization_action_log", error.message);
    } catch (error) {
        console.error("logOrgActionEvent: excepción inesperada", error instanceof Error ? error.message : String(error));
    }
}

export interface AuditedActionContext {
    supabase: SupabaseClient;
    source: string;
    action: string;
    organizationId: string | null;
    actorUserId: string | null;
    actorRole?: string | null;
    ip?: string | null;
    userAgent?: string | null;
}

export interface AuditedActionOutcome {
    response: Response;
    resourceType?: string | null;
    resourceId?: string | null;
    previousValue?: unknown;
    newValue?: unknown;
    /** Detalle de un fallo que `run()` convirtió en respuesta (sin lanzar), para que quede en la auditoría. */
    errorMessage?: string | null;
    /**
     * A nombre de quién cuenta la acción cuando no es quien pulsó (un administrador sobre el lead de un asesor, o
     * Simplia por un miembro). Se decide dentro de `run()`, así que viaja en el resultado.
     */
    onBehalfOfUserId?: string | null;
}

/**
 * Envuelve una rama de acción ya existente: cronometra, corre `run()`, y
 * registra el resultado en organization_action_log sin cambiar el
 * comportamiento de la respuesta HTTP. `run()` decide su propio código de
 * estado (400/403/409/...) — el resultado se clasifica como "denied" en 401/403,
 * "failure" en cualquier otro !ok, "success" en 2xx.
 */
export async function auditedAction(
    ctx: AuditedActionContext,
    run: () => Promise<AuditedActionOutcome>,
): Promise<Response> {
    const startedAt = Date.now();
    try {
        const outcome = await run();
        const durationMs = Date.now() - startedAt;
        const status = outcome.response.status;
        const result: OrgActionResult = status === 401 || status === 403 ? "denied" : outcome.response.ok ? "success" : "failure";
        await logOrgActionEvent(ctx.supabase, {
            organizationId: ctx.organizationId,
            actorUserId: ctx.actorUserId,
            actorRole: ctx.actorRole,
            source: ctx.source,
            action: ctx.action,
            resourceType: outcome.resourceType,
            resourceId: outcome.resourceId,
            previousValue: outcome.previousValue,
            newValue: outcome.newValue,
            result,
            errorMessage: result === "success" ? null : outcome.errorMessage ?? null,
            ip: ctx.ip,
            userAgent: ctx.userAgent,
            durationMs,
            onBehalfOfUserId: outcome.onBehalfOfUserId ?? null,
        });
        return outcome.response;
    } catch (error) {
        const durationMs = Date.now() - startedAt;
        await logOrgActionEvent(ctx.supabase, {
            organizationId: ctx.organizationId,
            actorUserId: ctx.actorUserId,
            actorRole: ctx.actorRole,
            source: ctx.source,
            action: ctx.action,
            result: "failure",
            errorMessage: error instanceof Error ? error.message : String(error),
            ip: ctx.ip,
            userAgent: ctx.userAgent,
            durationMs,
        });
        throw error;
    }
}
