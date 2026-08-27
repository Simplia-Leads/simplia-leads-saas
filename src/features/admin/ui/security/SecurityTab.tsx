import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { InternalStaffPanel } from "./InternalStaffPanel";
import { AuditLogPanel } from "./AuditLogPanel";
import { SessionsPanel } from "./SessionsPanel";

/**
 * "Seguridad" — RBAC interno de Simplia (Fase A). Gestión de personal interno
 * requiere manage_internal_staff; auditoría requiere view_audit_log. Un
 * usuario puede tener solo una de las dos capacidades (p. ej. auditor solo ve
 * auditoría), así que cada sub-pestaña se oculta si falta el permiso.
 */
export const SecurityTab = () => {
    const { internalRoles } = useAuth();
    const canManageStaff = hasInternalCapability(internalRoles, "manage_internal_staff");
    const canViewAudit = hasInternalCapability(internalRoles, "view_audit_log");
    // "Mis sesiones" es autoservicio: cualquier platform_admin ya pasó el
    // MfaGate para llegar aquí, así que siempre puede administrar SU PROPIA
    // sesión sin necesitar una capacidad adicional.
    const defaultTab = canManageStaff ? "staff" : canViewAudit ? "audit" : "sessions";

    return (
        <Tabs defaultValue={defaultTab}>
            <TabsList className="mb-5">
                {canManageStaff && <TabsTrigger value="staff">Usuarios internos</TabsTrigger>}
                {canViewAudit && <TabsTrigger value="audit">Auditoría</TabsTrigger>}
                <TabsTrigger value="sessions">Sesiones</TabsTrigger>
            </TabsList>
            {canManageStaff && <TabsContent value="staff"><InternalStaffPanel /></TabsContent>}
            {canViewAudit && <TabsContent value="audit"><AuditLogPanel /></TabsContent>}
            <TabsContent value="sessions"><SessionsPanel /></TabsContent>
        </Tabs>
    );
};
