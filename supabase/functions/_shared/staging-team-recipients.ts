/**
 * Pruebas: los correos que un administrador agrega a su equipo salen sin tocar `EMAIL_ALLOWED_RECIPIENTS`
 * (decisión del dueño, 2026-12-23: «que en pruebas sea igual que en producción»).
 *
 * En pruebas, `staging-email-guard.ts` solo deja salir correo a `EMAIL_ALLOWED_RECIPIENTS`, porque los negocios
 * copiados traen correos de clientes y leads reales. Eso obligaba a sumar a mano cada correo nuevo del equipo antes
 * de invitarlo, y si se olvidaba, la invitación no llegaba (Operadores 3, 4 y 5 de Prodeseg Test, 2026-12-22).
 *
 * Ahora `invite-organization-member` anota aquí la dirección **que el administrador escribió** (invitar, «Reenviar
 * invitación», «Actualizar contacto» y el cambio de correo), antes de enviar, y `sendSimpliaEmail` la deja salir.
 * Qué NO entra, a propósito:
 *   - las personas copiadas de producción (`clonar-negocios.mjs`): sus correos son reales y nadie los escribió en
 *     pruebas; si un administrador las reinvita o les reenvía la invitación, entonces sí;
 *   - el buzón del negocio (`business-mailbox.ts`) y los cobros (`lead-payments-api`): le escriben a leads y clientes,
 *     y siguen solo con `EMAIL_ALLOWED_RECIPIENTS`.
 *
 * En producción no hace nada: no lee ni escribe, y la tabla queda vacía.
 */
import { isStagingEnvironment } from "./environment.ts";
import { isRetainedInStaging } from "./staging-email-guard.ts";
import { supabaseKeyHeaders, supabaseServiceKey } from "./supabase-keys.ts";

export const STAGING_TEAM_RECIPIENTS_TABLE = "staging_team_email_recipients";

export type StagingTeamRecipientSource = "invite" | "resend_invitation" | "replace_member" | "email_change";

const EMAIL = /^[^\s@<>"(),]+@[^\s@<>"(),]+\.[^\s@<>"(),]+$/;

/** «Nombre <a@b.com>» → «a@b.com», en minúsculas. */
export const teamRecipientAddress = (recipient: string): string => {
    const value = String(recipient ?? "").trim();
    const match = /<([^<>]+)>\s*$/.exec(value);
    return (match ? match[1] : value).trim().toLowerCase();
};

const restEndpoint = (): { url: string; headers: Record<string, string> } | null => {
    const base = String(Deno.env.get("SUPABASE_URL") ?? "").trim().replace(/\/+$/, "");
    const key = supabaseServiceKey();
    if (!base || !key) return null;
    return { url: `${base}/rest/v1/${STAGING_TEAM_RECIPIENTS_TABLE}`, headers: supabaseKeyHeaders(key) };
};

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * De estos destinatarios, cuáles agregó un administrador a su equipo en pruebas. En producción, ninguno y sin red.
 * Un fallo de lectura no tumba el envío: devuelve vacío y la guarda decide solo con `EMAIL_ALLOWED_RECIPIENTS`.
 */
export const loadStagingTeamRecipients = async (recipients: readonly string[]): Promise<Set<string>> => {
    if (!isStagingEnvironment()) return new Set();
    const addresses = [...new Set(recipients.map(teamRecipientAddress).filter((address) => EMAIL.test(address)))];
    const endpoint = restEndpoint();
    if (!addresses.length || !endpoint) return new Set();
    try {
        const list = addresses.map((address) => `"${address}"`).join(",");
        const response = await fetch(`${endpoint.url}?select=email&email=in.(${encodeURIComponent(list)})`, {
            headers: endpoint.headers,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const rows = (await response.json()) as Array<{ email?: unknown }>;
        return new Set(rows.map((row) => String(row.email ?? "").trim().toLowerCase()).filter(Boolean));
    } catch (error) {
        console.warn(`[pruebas] no se pudo leer la lista de correos del equipo: ${reason(error)}`);
        return new Set();
    }
};

export interface TrustStagingTeamRecipientInput {
    email: string;
    organizationId: string | null;
    addedBy: string | null;
    source: StagingTeamRecipientSource;
}

/**
 * Anota un correo que un administrador agregó a su equipo. Debe correr ANTES de enviar: Auth manda la invitación por
 * `auth-email-hook` dentro de la misma llamada a `inviteUserByEmail`. Devuelve si quedó anotado; en producción, false.
 */
export const trustStagingTeamRecipient = async (input: TrustStagingTeamRecipientInput): Promise<boolean> => {
    if (!isStagingEnvironment()) return false;
    const email = teamRecipientAddress(input.email);
    const endpoint = restEndpoint();
    if (!EMAIL.test(email) || !endpoint) return false;
    try {
        const response = await fetch(endpoint.url, {
            method: "POST",
            headers: {
                ...endpoint.headers,
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates,return=minimal",
            },
            body: JSON.stringify({
                email,
                organization_id: input.organizationId,
                added_by: input.addedBy,
                source: input.source,
            }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return true;
    } catch (error) {
        console.warn(`[pruebas] no se pudo permitir el correo del equipo: ${reason(error)}`);
        return false;
    }
};

/**
 * Anota el correo y dice si, aun así, quedará retenido: lo que la pantalla de Equipo avisa con «no le llegará».
 * Retenido solo si no se pudo anotar y tampoco está en `EMAIL_ALLOWED_RECIPIENTS`. En producción, nunca.
 */
export const trustStagingTeamEmail = async (input: TrustStagingTeamRecipientInput): Promise<boolean> =>
    !(await trustStagingTeamRecipient(input)) && isRetainedInStaging(input.email);

/** Si un correo a esta dirección quedaría retenido en pruebas, mirando también la lista del equipo. En producción, false. */
export const isRetainedForTeam = async (email: string): Promise<boolean> =>
    isRetainedInStaging(email) && !(await loadStagingTeamRecipients([email])).has(teamRecipientAddress(email));
