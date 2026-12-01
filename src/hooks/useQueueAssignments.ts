import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { isAdmin } from "@/domain/auth/permissions";
import { listOpenLeadAssignments, type LeadAssignment } from "@/infrastructure/supabase/LeadAssignmentsClient";
import { followupResponseClient, type AssignmentAdvisor } from "@/infrastructure/supabase/FollowupResponseClient";

/**
 * Asignaciones abiertas (`lead_assignments`) y los asesores con nombre, para las pastillas «Viendo los leads
 * de…» de Conversaciones (Listado y Leads para atender).
 *
 * Con qué pastilla arranca cada quien: un asesor, en la suya; quien administra el negocio, en «Todos». Es una
 * vista, no un permiso: cualquiera puede cambiar de asesor. La Cola de Trabajo Diaria de Seguimiento ya no se
 * filtra por asesor (2026-12-01): es de todo el equipo.
 *
 * El `platform_admin` en modo "ver como" cuenta como administrador: está mirando el negocio, no trabajando su
 * cola.
 */
export const useQueueAssignments = () => {
    const { organizationId, role, user, isAdminViewingAs } = useAuth();
    const [assignments, setAssignments] = useState<LeadAssignment[]>([]);
    const [loading, setLoading] = useState(false);

    const seesEverything = isAdmin(role) || isAdminViewingAs || role === "project_admin";
    /**
     * Con qué asesor arranca la vista. **No es un candado**: un asesor puede cambiar de pastilla y
     * ver la cartera de otro (decisión del dueño, 2026-11-27), y lo que haga queda registrado a su
     * nombre. Antes era `restrictToUserId` y lo encerraba en sus leads, aparentando un permiso que la
     * base nunca tuvo: cualquier miembro activo ya podía leer todas las conversaciones.
     */
    const defaultAdvisorFilter = seesEverything ? "all" : (user?.id ?? "all");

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

    /**
     * Los asesores del desplegable, CON nombre.
     *
     * No se pueden sacar de `assignments`: esa lista solo trae uuids, y `public.user_profiles` tiene
     * RLS de «solo yo», así que el navegador no puede resolver el nombre de otra persona. Por eso va
     * por una función (`lead_assignment_advisors`). Hasta hoy el desplegable solo ofrecía «Todos» y
     * «Sin asignar», es decir, no servía para filtrar por nadie.
     *
     * Incluye asesores con asignaciones ya cerradas a propósito: si solo se ofrecieran los que tienen
     * algo abierto, el filtro perdería opciones justo cuando el equipo va al día.
     */
    const [advisorOptions, setAdvisorOptions] = useState<AssignmentAdvisor[]>([]);

    const loadAdvisors = useCallback(async () => {
        // Sin el `seesEverything` de antes: un ASESOR es justo quien necesita el selector, y la
        // función ya autoriza a cualquier miembro del negocio.
        if (!organizationId) {
            setAdvisorOptions([]);
            return;
        }
        try {
            setAdvisorOptions(await followupResponseClient.listAdvisors(organizationId));
        } catch (error) {
            // Sin nombres el desplegable queda como estaba (Todos / Sin asignar), que es usable.
            console.error("No se pudo cargar la lista de asesores:", error);
            setAdvisorOptions([]);
        }
    }, [organizationId, seesEverything]);

    useEffect(() => {
        void loadAdvisors();
    }, [loadAdvisors]);

    return {
        assignmentByConversation,
        productOptions,
        advisorOptions,
        defaultAdvisorFilter,
        currentUserId: user?.id ?? null,
        seesEverything,
        loading,
        reload: load,
    };
};
