/**
 * Cliente de Ajustes → Asistente de Ventas para la batería.
 *
 * POR QUÉ HACE FALTA INICIAR SESIÓN DE VERDAD
 * Las acciones de Ajustes de `onboarding-bre-api` exigen un **JWT de usuario**
 * con rol `company_owner` o `company_admin` (index.ts:7286). Ni la clave
 * `service_role` sirve (resuelve a "sin usuario"), ni `platform_admin`: la
 * cuenta de Simplia recibe 403 en estas acciones concretas, a diferencia de
 * casi todo lo demás del portal. Así que hay que autenticarse como el propio
 * negocio, igual que lo haría su dueño desde el navegador.
 *
 * Réplica de `src/features/sales-assistant/infrastructure/BotSettingsClient.ts`,
 * que no se puede importar desde aquí (es TSX del bundle del navegador).
 */
import { SUPABASE_URL } from "../bot-conversation.mjs";

const ANON = process.env.SUPABASE_ANON_KEY
    || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImltZmd2dGNxaXNrbnp1eXpoc3VyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI5MDY0MTIsImV4cCI6MjA5ODQ4MjQxMn0.udeekvZ9lyygdysD1IXKRg0fjlKIUPGNqa4dcq-_CjE";

/**
 * `company_admin` de cada negocio de prueba (verificado en `user_profiles`).
 *
 * Quedan dos desde el 2026-09-02. Las cuentas de `test1`, `test2` y `test5`
 * (`paolo.bertini@`, `gerencia+test2@`, `jose.moscoso@`) se borraron junto con
 * sus organizaciones: eran su única pertenencia, así que `purge_organization_data`
 * se llevó también su fila de `auth.users`. No sirve resucitarlas aquí.
 */
export const ADMINS = {
    test3: "justin.gomezcoello@simpliaconsulting.com",
    test4: "gerencia+test4@simpliaconsulting.com",
};

/**
 * Obtiene un access token del negocio SIN necesitar su contraseña.
 *
 * Se emite un enlace de acceso con la clave `service_role` y se canjea por una
 * sesión. Es deliberadamente NO destructivo: no cambia la contraseña del
 * usuario ni invalida sus sesiones abiertas, cosa que sí haría un
 * `admin/users` con `password`. Importa porque estas son cuentas reales que la
 * gente usa: la de Dentalgreen inició sesión desde el navegador el mismo día en
 * que se escribió esto.
 *
 * (La vía con contraseña se dejó de usar porque las credenciales que había
 * anotadas ya no eran las vigentes, y adivinarlas no es una opción.)
 */
export const iniciarSesion = async (email) => {
    const SR = process.env.SUPABASE_SERVICE_ROLE;
    if (!SR) throw new Error("Falta SUPABASE_SERVICE_ROLE (ponla en .env.qa).");

    const enlace = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
        method: "POST",
        headers: { apikey: SR, Authorization: `Bearer ${SR}`, "Content-Type": "application/json" },
        body: JSON.stringify({ type: "magiclink", email }),
    });
    const cuerpo = await enlace.json();
    if (!enlace.ok) throw new Error(`generate_link ${email} -> HTTP ${enlace.status}: ${JSON.stringify(cuerpo).slice(0, 200)}`);

    // El canje responde 303 con el token en el fragmento de la URL de destino.
    const verify = await fetch(
        `${SUPABASE_URL}/auth/v1/verify?token=${cuerpo.hashed_token}&type=magiclink&redirect_to=http://localhost`,
        { redirect: "manual", headers: { apikey: ANON } },
    );
    const token = (String(verify.headers.get("location") || "").match(/access_token=([^&]+)/) || [])[1];
    if (!token) throw new Error(`no se pudo canjear el enlace de ${email} (HTTP ${verify.status})`);
    return token;
};

/** Llama a `onboarding-bre-api` con el JWT del negocio. */
export const llamar = async (token, cuerpo) => {
    const r = await fetch(`${SUPABASE_URL}/functions/v1/onboarding-bre-api`, {
        method: "POST",
        headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    let body;
    try { body = JSON.parse(texto); } catch { body = { raw: texto }; }
    if (!r.ok) throw new Error(`${cuerpo.action} -> HTTP ${r.status}: ${texto.slice(0, 300)}`);
    return body;
};

export const obtenerAjustes = (token) => llamar(token, { action: "get_bot_settings" });

/**
 * Guarda un módulo. Devuelve `{ settings, changedBlocks, warnings }`.
 * Cada guardado crea una versión `candidate` nueva y **borra la candidate
 * anterior de `source='settings'`**: solo existe un borrador pendiente a la vez.
 */
export const guardarModulo = (token, module, payload) =>
    llamar(token, { action: "update_bot_settings_module", module, payload });

/**
 * Publica una versión candidate. Transiciones: la publicada pasa a `archived`,
 * la candidate a `published`, y las candidate MÁS VIEJAS también a `archived`
 * (un borrador viejo no se puede publicar, solo restaurar).
 */
export const publicarVersion = (token, promptVersionId) =>
    llamar(token, { action: "publish_prompt_version", promptVersionId });

export const compararVersiones = (token, promptVersionId) =>
    llamar(token, { action: "compare_prompt_versions", promptVersionId });

/**
 * Restaura una versión ARCHIVADA. El backend lo exige (`assert(target.status
 * === "archived")`), así que no se puede "restaurar" la publicada ni una
 * candidate: hay que publicar otra cosa primero para que la vieja se archive.
 *
 * Deja el texto en `bre.context_fields` tal como estaba antes del rollback —
 * ese es el motivo por el que restaurar de verdad es un SEGUNDO guardar +
 * publicar, y no esto. Ver la cabecera de `suites/ajustes.mjs`.
 */
export const restaurarVersion = (token, promptVersionId) =>
    llamar(token, { action: "rollback_prompt_version", promptVersionId });
