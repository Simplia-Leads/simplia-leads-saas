import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/useAuth";
import { useOrganizationMembers } from "@/hooks/useOrganizationMembers";
import type { LeadToAttend } from "@/domain/lead/leadCard";
import { leadCardClient } from "@/infrastructure/supabase/LeadCardClient";

/**
 * «Leads por atender» (Conversaciones → Leads por atender): la bandeja de cada asesor. Un administrador recibe la de
 * todo el negocio y las pastillas filtran en la pantalla; un asesor recibe solo la suya, porque la recorta el
 * servidor (`leads_to_attend`, migración 20261201150000).
 *
 * `loaded` dice si ya hubo al menos una carga: un enlace a una conversación espera a saber si el lead está en la
 * bandeja del asesor antes de abrirlo.
 *
 * Punto verde (2026-12-26): `refreshKey` es la foto de conversaciones del panel. Cuando cambia (llegó un mensaje), la
 * lista se vuelve a pedir, como mínimo 20 s después de la última vez, para no multiplicar pedidos (CLAUDE.md: una
 * pestaña nunca debe saturar la base). `markRead` apaga el punto en pantalla al instante y lo guarda por persona, hasta
 * el último mensaje que la ventana mostraba: lo que llegó después sigue sin leer y vuelve con la próxima lectura.
 */
const RELOAD_MIN_GAP_MS = 20_000;

export const useLeadsToAttend = (refreshKey?: unknown) => {
    const { organizationId } = useAuth();
    const [leads, setLeads] = useState<LeadToAttend[]>([]);
    const [loading, setLoading] = useState(false);
    const [loaded, setLoaded] = useState(false);
    const lastLoadAt = useRef(0);

    const load = useCallback(async () => {
        if (!organizationId) {
            setLeads([]);
            return;
        }
        setLoading(true);
        lastLoadAt.current = Date.now();
        try {
            setLeads(await leadCardClient.listToAttend(organizationId));
        } catch (error) {
            // Conversaciones tiene que seguir siendo usable aunque esto falle.
            console.error("[useLeadsToAttend] No se pudo cargar la lista:", error);
        } finally {
            setLoading(false);
            setLoaded(true);
        }
    }, [organizationId]);

    useEffect(() => {
        void load();
    }, [load]);

    // La foto cambió: otra lectura, pero nunca antes de 20 s desde la anterior.
    const firstKey = useRef(true);
    useEffect(() => {
        if (firstKey.current) {
            firstKey.current = false;
            return;
        }
        const wait = Math.max(0, RELOAD_MIN_GAP_MS - (Date.now() - lastLoadAt.current));
        const timer = window.setTimeout(() => {
            if (document.visibilityState === "visible") void load();
        }, wait);
        return () => window.clearTimeout(timer);
    }, [refreshKey, load]);

    const markRead = useCallback(async (conversationId: string, readUpTo: string | null) => {
        // Sin mensajes mostrados no hay nada que marcar.
        if (!readUpTo) return;
        setLeads((current) => current.map((lead) => (
            lead.conversationId === conversationId && (lead.unreadCount ?? 0) > 0 ? { ...lead, unreadCount: 0 } : lead
        )));
        if (!organizationId) return;
        try {
            await leadCardClient.markRead(organizationId, conversationId, readUpTo);
        } catch (error) {
            // No bloquea nada: el punto volverá a salir en la próxima lectura y se apagará al abrirla otra vez.
            console.warn("[useLeadsToAttend] No se pudo marcar como leída:", error);
        }
    }, [organizationId]);

    // El asesor se muestra por su grupo («Operador 1», decisión del dueño, 2026-12-23), no por la persona.
    const { memberLabel } = useOrganizationMembers();
    const namedLeads = useMemo(
        () => leads.map((lead) => ({ ...lead, assignedUserName: memberLabel(lead.assignedUserId, lead.assignedUserName) })),
        [leads, memberLabel],
    );

    return { leads: namedLeads, loading, loaded, reload: load, markRead };
};
