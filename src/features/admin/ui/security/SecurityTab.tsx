import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { InternalStaffPanel } from "./InternalStaffPanel";
import { AuditLogPanel } from "./AuditLogPanel";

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

    if (!canManageStaff && !canViewAudit) {
        return (
            <p className="text-sm text-muted-foreground">
                Tu rol interno no tiene acceso a esta sección.
            </p>
        );
    }

    const defaultTab = canManageStaff ? "staff" : "audit";

    return (
        <Tabs defaultValue={defaultTab}>
            <TabsList className="mb-5">
                {canManageStaff && <TabsTrigger value="staff">Usuarios internos</TabsTrigger>}
                {canViewAudit && <TabsTrigger value="audit">Auditoría</TabsTrigger>}
            </TabsList>
            {canManageStaff && <TabsContent value="staff"><InternalStaffPanel /></TabsContent>}
            {canViewAudit && <TabsContent value="audit"><AuditLogPanel /></TabsContent>}
        </Tabs>
    );
};
