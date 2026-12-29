/**
 * Conversaciones de prueba silenciosas (2026-12-10, pedido del dueño).
 *
 * Una prueba en vivo en un negocio real no le avisa nada a ese negocio: ni el correo de derivación al asesor y al
 * negocio, ni la asignación de asesor, ni los avisos al equipo, ni el aviso de falla del asistente en su app.
 *
 * La marca va en el CONTACTO de Chatwoot (`simplia_prueba = silenciosa`). La pone el arnés de QA por la API del
 * widget antes del primer mensaje (`scripts/qa/widget-multi-business-suite.mjs`, `--bandeja-temporal`), y llega a
 * `cw.conversations_current_v2.contact_custom_attributes` con el primer webhook.
 *
 * - Cualquiera que use el widget podría ponerla, pero solo silencia SU propia conversación: no le sirve para
 *   molestar a nadie.
 * - Sin la fila de la copia, o si leerla falla, la conversación NO es de prueba: un cliente real siempre manda.
 *
 * Quién la lee:
 * - `qualification-handoff-dispatcher`, en derivaciones y avisos al equipo; deja la fila en `test_silenced`.
 * - `qualification-runtime-api`, en `record_assistant_incident`: sin aviso en la app ni correo.
 */
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type UnknownRecord = Record<string, unknown>;
// Los dos llamadores crean el cliente sin tipos de la base (`createClient(url, key)`), como el resto de esas funciones.
// deno-lint-ignore no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

export const SILENT_TEST_ATTRIBUTE = "simplia_prueba";
export const SILENT_TEST_VALUE = "silenciosa";
/**
 * La otra marca de QA (2026-12-14, decisión del dueño): una corrida de QA que SÍ le avisa al negocio, porque es un
 * negocio de prueba y la derivación es parte de lo que se comprueba. Las dos marcas hacen que el turno lo pague la
 * clave de QA del negocio (`openai_api_key_qa`, nodo `Resolve Business`); silenciar los avisos lo decide solo
 * `SILENT_TEST_VALUE`, y por eso `isSilentTestContact` sigue comparando contra ese valor exacto.
 */
export const QA_TEST_VALUE = "qa";
/** Las dos marcas, lista cerrada: la expresión del webhook no manda ninguna otra cosa. */
export const QA_TEST_VALUES = [SILENT_TEST_VALUE, QA_TEST_VALUE] as const;
/** Estado de `qualification_handoff_notifications` y `lead_team_notices` para un aviso que no se mandó por ser prueba. */
export const SILENT_TEST_STATUS = "test_silenced";

const asRecord = (value: unknown): UnknownRecord =>
    value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {};

/** ¿Estos atributos de contacto marcan una conversación de prueba silenciosa? */
export const isSilentTestContact = (contactAttributes: unknown): boolean =>
    String(asRecord(contactAttributes)[SILENT_TEST_ATTRIBUTE] ?? "").trim().toLowerCase() === SILENT_TEST_VALUE;

/**
 * ¿Es de prueba silenciosa esta conversación? Lee la copia de Chatwoot. Ante un error responde `false`: un aviso de
 * más a un negocio es mejor que uno de menos a un cliente real.
 */
export const isSilentTestConversation = async (
    db: AnyClient,
    organizationId: string,
    conversationId: string | number,
): Promise<boolean> => {
    const id = Number(conversationId);
    if (!organizationId || !Number.isInteger(id) || id <= 0) return false;
    const { data, error } = await db.schema("cw").from("conversations_current_v2")
        .select("contact_custom_attributes")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", id)
        .maybeSingle();
    if (error) {
        console.warn("[silent-test] no se pudo leer la conversación; se trata como real", {
            organizationId, conversationId, message: error.message,
        });
        return false;
    }
    return isSilentTestContact(data?.contact_custom_attributes);
};
