/**
 * El grupo de cada persona del negocio («Operador 1»): así se nombra a un miembro en la app (decisión del dueño,
 * 2026-12-23: «que esté todo con el nombre del grupo, más no con el nombre de la persona»). Copia de servidor de
 * `memberGroupLabel` (`src/domain/team/memberGroups.ts`): primero el grupo y, sin grupo, quien llama cae al nombre.
 *
 * Incluye a quien ya está desactivado, que conserva su grupo («Actualizar contacto»), para que lo de antes se lea igual.
 * Si la lectura falla devuelve un mapa vacío: un nombre de persona es mejor que dejar sin registrar una venta o una cita.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export const memberGroupNames = async (supabase: SupabaseClient, organizationId: string): Promise<Map<string, string>> => {
    const names = new Map<string, string>();
    if (!organizationId) return names;
    const { data: members, error } = await supabase
        .from("organization_members")
        .select("user_id, group_id")
        .eq("organization_id", organizationId)
        .not("group_id", "is", null);
    if (error || !members?.length) return names;
    const groupIds = [...new Set(members.map((member) => member.group_id).filter((id): id is string => Boolean(id)))];
    if (!groupIds.length) return names;
    const { data: groups, error: groupError } = await supabase
        .from("organization_member_groups")
        .select("id, name")
        .eq("organization_id", organizationId)
        .in("id", groupIds);
    if (groupError) return names;
    const groupName = new Map((groups || []).map((group) => [group.id, text(group.name)]));
    for (const member of members) {
        const name = member.group_id ? groupName.get(member.group_id) : "";
        if (name) names.set(member.user_id, name);
    }
    return names;
};
