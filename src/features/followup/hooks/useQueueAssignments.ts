import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { isAdmin } from "@/domain/auth/permissions";
import { listOpenLeadAssignments, type LeadAssignment } from "@/infrastructure/supabase/LeadAssignmentsClient";

/**
 * Asignaciones abiertas de la Cola de Trabajo Diaria.
 *
 * Decide además QUÉ ve cada quien:
 * - Un asesor (`operator`) ve exclusivamente lo asignado a él.
 * - Un administrador ve todo y filtra a mano, incluida la bandeja "Sin asignar".
 *
 * El `platform_admin` en modo "ver como" cuenta como administrador: está mirando
 * el negocio, no trabajando su cola.
 */
export const useQueueAssignments = () => {
    const { organizationId, role, user, isAdminViewingAs } = useAuth();
    const [assignments, setAssignments] = useState<LeadAssignment[]>([]);
    const [loading, setLoading] = useState(false);

    const seesEverything = isAdmin(role) || isAdminViewingAs || role === "project_admin";
    const restrictToUserId = seesEverything ? null : (user?.id ?? null);

    const load = useCallback(async () => {
        if (!organizationId) {
            setAssignments([]);
            return;
        }
        setLoading(true);
        try {
            setAssignments(await listOpenLeadAssignments(organizationId));
        } catch (error) {
            // La cola tiene que seguir siendo usable aunque esto falle: sin
            // asignaciones el administrador ve todo (como antes de esta
            // funcionalidad) y el asesor no ve nada, que es el lado seguro.
            console.error("No se pudieron cargar las asignaciones de leads:", error);
            setAssignments([]);
        } finally {
            setLoading(false);
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    const assignmentByConversation = useMemo(
        () => new Map(assignments.map((assignment) => [
            assignment.conversationId,
            { advisorUserId: assignment.advisorUserId, productValue: assignment.productValue },
        ])),
        [assignments],
    );

    /** Productos presentes en la cola, para llenar el desplegable sin inventar. */
    const productOptions = useMemo(() => {
        const values = new Set<string>();
        for (const assignment of assignments) {
            if (assignment.productValue) values.add(assignment.productValue);
        }
        return [...values].sort((a, b) => a.localeCompare(b, "es"));
    }, [assignments]);

    const advisorIds = useMemo(() => {
        const values = new Set<string>();
        for (const assignment of assignments) {
            if (assignment.advisorUserId) values.add(assignment.advisorUserId);
        }
        return [...values];
    }, [assignments]);

    return {
        assignmentByConversation,
        productOptions,
        advisorIds,
        restrictToUserId,
        seesEverything,
        loading,
        reload: load,
    };
};
