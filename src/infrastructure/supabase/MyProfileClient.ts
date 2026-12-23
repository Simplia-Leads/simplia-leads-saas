import { supabase } from '@/lib/supabase';

/**
 * El perfil propio en Ajustes → Cuenta (2026-12-23): leer y cambiar el nombre con el que el equipo ve a la persona.
 *
 * Leer va directo: la RLS de `user_profiles` deja leer la fila propia. Cambiar va por `set_my_display_name`
 * (migración 20261223120000), que solo toca el nombre propio, deja la versión en `user_identity_history` (lo de antes
 * conserva el nombre viejo) y su fila en Actividad.
 */
export async function getMyDisplayName(userId: string): Promise<string> {
    const { data, error } = await supabase.from('user_profiles').select('display_name').eq('id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    return typeof data?.display_name === 'string' ? data.display_name : '';
}

export async function setMyDisplayName(displayName: string): Promise<string> {
    const { data, error } = await supabase.rpc('set_my_display_name', { p_display_name: displayName });
    if (error) throw new Error(error.message);
    return typeof data === 'string' ? data : displayName.trim();
}
