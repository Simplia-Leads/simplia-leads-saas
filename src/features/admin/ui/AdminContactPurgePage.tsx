import { Navigate } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { hasInternalCapability } from "@/domain/auth/internalPermissions";
import { ContactPurgePanel } from "./operations/ContactPurgePanel";

export const AdminContactPurgePage = () => {
    const { role, isAdminViewingAs, internalRoles } = useAuth();
    const canPurge = hasInternalCapability(internalRoles, "manage_operations")
        || hasInternalCapability(internalRoles, "manage_clients");

    if (role !== "platform_admin" || !isAdminViewingAs || !canPurge) {
        return <Navigate to={role === "platform_admin" ? "/admin" : "/"} replace />;
    }

    return <ContactPurgePanel />;
};

export default AdminContactPurgePage;
