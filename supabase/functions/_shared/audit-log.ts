// Auditoría inmutable de acciones administrativas de staff interno
// (public.audit_events, migración 20260826120000). Nunca confundir con
// cw.commercial_audit_events / bre.audit_logs, que auditan datos de negocio
// del cliente, no acciones de staff.
//
// logAuditEvent() nunca lanza: una falla al auditar no debe tumbar la acción
// administrativa real (mismo principio que logAiRun() para bre.ai_runs — ver
// CLAUDE.md, "Gotcha (2026-08-06)"). El error sí se imprime a consola para
// que quede en los logs de la función.
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import { asInsert, toJson, type PublicInsert } from "./db-typing.ts";
export { resolveClientIp as resolveRequestIp } from "./client-ip.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

export type AuditRiskLevel = "N0" | "N1" | "N2" | "N3";
export type AuditResult = "success" | "failure" | "denied";

export interface AuditEventInput {
    actorUserId: string | null;
    action: string;
    resourceType?: string | null;
    resourceId?: string | null;
    organizationId?: string | null;
    previousValue?: unknown;
    newValue?: unknown;
    reason?: string | null;
    riskLevel?: AuditRiskLevel;
    approvalRequestId?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    result?: AuditResult;
    correlationId?: string | null;
}

export async function logAuditEvent(supabase: SupabaseClient, input: AuditEventInput): Promise<void> {
    try {
        const { error } = await supabase.from("audit_events").insert(asInsert<PublicInsert<"audit_events">>({
            actor_user_id: input.actorUserId,
            action: input.action,
            resource_type: input.resourceType ?? null,
            resource_id: input.resourceId ?? null,
            organization_id: input.organizationId ?? null,
            previous_value: input.previousValue === undefined ? null : toJson(input.previousValue),
            new_value: input.newValue === undefined ? null : toJson(input.newValue),
            reason: input.reason ?? null,
            risk_level: input.riskLevel ?? "N0",
            approval_request_id: input.approvalRequestId ?? null,
            ip: input.ip ?? null,
            user_agent: input.userAgent ?? null,
            result: input.result ?? "success",
            correlation_id: input.correlationId ?? null,
        }));
        if (error) console.error("logAuditEvent: no se pudo insertar audit_events", error.message);
    } catch (error) {
        console.error("logAuditEvent: excepción inesperada", error instanceof Error ? error.message : String(error));
    }
}
