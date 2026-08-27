import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { InternalStaffPanel } from "./InternalStaffPanel";
import { AuditLogPanel } from "./AuditLogPanel";
import { ApprovalsPanel } from "./ApprovalsPanel";
import { SessionsPanel } from "./SessionsPanel";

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
    // "Mis sesiones" es autoservicio: cualquier platform_admin ya pasó el
    // MfaGate para llegar aquí, así que siempre puede administrar SU PROPIA
    // sesión sin necesitar una capacidad adicional.
    const defaultTab = canManageStaff ? "staff" : canViewAudit ? "audit" : canSeeApprovals ? "approvals" : "sessions";

    return (
        <Tabs defaultValue={defaultTab}>
            <TabsList className="mb-5">
                {canManageStaff && <TabsTrigger value="staff">Usuarios internos</TabsTrigger>}
                {canSeeApprovals && <TabsTrigger value="approvals">Aprobaciones</TabsTrigger>}
                {canViewAudit && <TabsTrigger value="audit">Auditoría</TabsTrigger>}
                <TabsTrigger value="sessions">Sesiones</TabsTrigger>
            </TabsList>
            {canManageStaff && <TabsContent value="staff"><InternalStaffPanel /></TabsContent>}
            {canSeeApprovals && <TabsContent value="approvals"><ApprovalsPanel /></TabsContent>}
            {canViewAudit && <TabsContent value="audit"><AuditLogPanel /></TabsContent>}
            <TabsContent value="sessions"><SessionsPanel /></TabsContent>
        </Tabs>
    );
};
