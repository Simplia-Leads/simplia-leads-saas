import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { InternalStaffPanel } from "./InternalStaffPanel";
import { AuditLogPanel } from "./AuditLogPanel";
import { OrganizationActionLogPanel } from "./OrganizationActionLogPanel";
import { CronHeartbeatsPanel } from "./CronHeartbeatsPanel";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { SessionsPanel } from "./SessionsPanel";
import { BreakGlassPanel } from "./BreakGlassPanel";

/**
 * "Seguridad" — RBAC interno de Simplia (Fases A-C). Gestión de personal
 * interno y solicitar cambios de rol requiere manage_internal_staff;
 * auditoría requiere view_audit_log; decidir aprobaciones requiere
 * approve_critical_action. "Aprobaciones" se muestra a quien pueda solicitar
 * O decidir — quien solo puede solicitar ve sus propias solicitudes.
 */
export const SecurityTab = () => {
    const { internalRoles } = useAuth();
    const canManageStaff = hasInternalCapability(internalRoles, "manage_internal_staff");
    const canViewAudit = hasInternalCapability(internalRoles, "view_audit_log");
    const canSeeApprovals = canManageStaff || hasInternalCapability(internalRoles, "approve_critical_action");
    // "Mis sesiones" y "Acceso de emergencia" son autoservicio: cualquier
    // platform_admin ya pasó el MfaGate para llegar aquí, así que siempre
    // puede administrar su propia sesión y pedirse acceso de emergencia sin
    // necesitar una capacidad adicional.
    const defaultTab = canManageStaff ? "staff" : canViewAudit ? "audit" : canSeeApprovals ? "approvals" : "sessions";

    return (
        <Tabs defaultValue={defaultTab}>
            <TabsList className="mb-5">
                {canManageStaff && <TabsTrigger value="staff">Usuarios internos</TabsTrigger>}
                {canSeeApprovals && <TabsTrigger value="approvals">Aprobaciones</TabsTrigger>}
                {canViewAudit && <TabsTrigger value="audit">Auditoría</TabsTrigger>}
                <TabsTrigger value="sessions">Sesiones</TabsTrigger>
                <TabsTrigger value="break-glass">Acceso de emergencia</TabsTrigger>
            </TabsList>
            {canManageStaff && <TabsContent value="staff"><InternalStaffPanel /></TabsContent>}
            {canSeeApprovals && <TabsContent value="approvals"><ApprovalsPanel /></TabsContent>}
            {canViewAudit && (
                <TabsContent value="audit">
                    <Tabs defaultValue="staff-audit">
                        <TabsList className="mb-4">
                            <TabsTrigger value="staff-audit">Staff</TabsTrigger>
                            <TabsTrigger value="business-audit">Negocios</TabsTrigger>
                            <TabsTrigger value="cron-audit">Cron</TabsTrigger>
                        </TabsList>
                        <TabsContent value="staff-audit"><AuditLogPanel /></TabsContent>
                        <TabsContent value="business-audit"><OrganizationActionLogPanel /></TabsContent>
                        <TabsContent value="cron-audit"><CronHeartbeatsPanel /></TabsContent>
                    </Tabs>
                </TabsContent>
            )}
            <TabsContent value="sessions"><SessionsPanel /></TabsContent>
            <TabsContent value="break-glass"><BreakGlassPanel /></TabsContent>
        </Tabs>
    );
};
