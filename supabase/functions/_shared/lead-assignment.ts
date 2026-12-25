/**
 * Reparto de un lead a su asesor cuando entra en seguimiento humano.
 *
 * Por qué vive aquí y se dispara desde `chatwoot-label-webhook`: ese webhook es
 * el ÚNICO punto por el que pasan todos los cambios de etiqueta, vengan del
 * workflow de campañas, de un cambio manual en el dashboard, de la importación o
 * del propio Chatwoot. Engancharlo ahí cubre las cuatro vías con un solo
 * enganche; hacerlo en los workflows habría dejado fuera las tres últimas.
 *
 * Todo lo de aquí es BEST-EFFORT por diseño. El webhook alimenta el dashboard
 * entero: si el reparto falla (Chatwoot caído, un producto raro, lo que sea) se
 * registra y se sigue. Un lead sin asesor aparece en la bandeja del admin, que
 * es recuperable; un webhook que revienta pierde el mensaje, que no lo es.
 */
import {
    deriveAssignableProducts,
    resolveProductBucket,
    UNASSIGNED_PRODUCT_VALUE,
} from "./assignable-products.ts";
import { memberGroupNames } from "./member-group-names.ts";
import { markAssignmentOrigin } from "./assignment-origin.ts";

/** La etiqueta que mete un lead en la Cola de Trabajo Diaria. */
export const HUMAN_QUEUE_LABEL = "seguimiento_humano";

type UnknownRecord = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
type Client = any;

const cleanText = (value: unknown): string => String(value ?? "").trim();

/**
 * Productos asignables del negocio, derivados en vivo del catálogo y del árbol.
 *
 * Se consulta en cada entrada a la cola en vez de cachearse: es lo que hace que
 * añadir una ficha al catálogo tenga efecto inmediato, sin redeploy ni
 * sincronización. Son dos SELECT pequeños sobre índices por `project_id`.
 */
const loadAssignableProducts = async (bre: Client, projectId: string) => {
    const [items, options] = await Promise.all([
        bre.from("catalog_items").select("name, category, is_active").eq("project_id", projectId),
        bre.from("qualifying_options").select("capture_value")
            .eq("project_id", projectId).eq("capture_variable", "producto_interes"),
    ]);

    return deriveAssignableProducts({
        catalogItems: (items.data || []).map((row: UnknownRecord) => ({
            name: row.name as string,
            category: row.category as string | null,
            isActive: row.is_active as boolean,
        })),
        qualifyingCaptureValues: (options.data || []).map((row: UnknownRecord) => row.capture_value as string),
    });
};

/**
 * Escribe el asesor en el contacto de Chatwoot, para que se vea también ahí.
 *
 * `responsable` solo se rellena si está VACÍO: si alguien lo puso a mano desde
 * el dashboard (registrando una venta, por ejemplo), esa atribución humana gana
 * sobre el reparto automático. `asesor_id` sí se escribe siempre, porque es la
 * identidad estable y el nombre no vale como clave — dos asesores pueden
 * llamarse igual.
 */
const reflectAdvisorInChatwoot = async (
    baseUrl: string,
    accountId: number,
    apiToken: string,
    contactId: number,
    currentAttrs: UnknownRecord,
    advisor: { userId: string; displayName: string },
) => {
    const patch: UnknownRecord = { asesor_id: advisor.userId };
    if (!cleanText(currentAttrs.responsable)) patch.responsable = advisor.displayName;

    const response = await fetch(`${baseUrl}/api/v1/accounts/${accountId}/contacts/${contactId}`, {
        method: "PUT",
        headers: { api_access_token: apiToken, "Content-Type": "application/json" },
        body: JSON.stringify({ custom_attributes: { ...currentAttrs, ...patch } }),
        signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
        throw new Error(`Chatwoot rechazó el reflejo del asesor (HTTP ${response.status})`);
    }
};

/**
 * ¿El árbol publicado relaciona alguna salida que pasa al equipo con un producto del catálogo («¿Relacionar este flujo
 * con un producto?», 2026-12-21)? Se mira en la instantánea de la solicitud, la que el negocio publicó: un negocio que
 * no volvió a publicar no trae ninguna y conserva el reparto de antes (`resolveHandoffProduct`).
 */
export const treeRelatesProducts = (tree: unknown): boolean => {
    const questions = (tree as { questions?: unknown } | null)?.questions;
    if (!Array.isArray(questions)) return false;
    const named = (value: unknown) => cleanText(value) !== "";
    return questions.some((question: UnknownRecord | null) => {
        if (!question) return false;
        if (named(question.completionRelatedProductName) || named(question.fallbackRelatedProductName)) return true;
        const options = Array.isArray(question.options) ? question.options as Array<UnknownRecord | null> : [];
        return options.some((option) => named(option?.relatedProductName));
    });
};

/**
 * El producto de un lead que pasa a una persona.
 *
 * **Con producto relacionado en el árbol** (`treeRelatesProducts`): sale de la SALIDA que lo pasó al equipo
 * (`state.exit.relatedProductName`, bloque 3 del motor), y de ninguna otra parte. Casilla apagada en esa salida, o un
 * asesor pedido fuera de las preguntas (no escribe `state.exit`), es **sin producto**: el producto ya no se adivina.
 *
 * **Sin producto relacionado en el árbol** (un negocio que no volvió a publicar): la cadena de siempre, de la fuente
 * más fiable a la menos. Hasta el 2026-11-30 la derivación solo miraba las capturas del motor, y esas solo las
 * escriben las preguntas filtro: un negocio SIN preguntas filtro nunca tenía producto, así que el lead caía en
 * «Sin asignar». Comprobado: de 18 derivaciones con árbol, 4 traían producto; Test 3 (sin árbol) derivó dos veces
 * con `captures: {}`.
 *
 *   1. Capturas del motor: lo que el cliente eligió en una pregunta filtro.
 *   2. El atributo `producto` de la conversación sincronizada (`cw.conversations_current_v2`). Lo escribe
 *      `EXTRAER_DATOS_TEMPRANO` de n8n emparejando el mensaje contra el catálogo, con árbol o sin él. Primero el del
 *      contacto, que es donde n8n lo guarda.
 *   3. El que n8n detectó en ESTE mismo turno (`productHint`): la sincronización puede ir un mensaje atrás de lo
 *      que el cliente acaba de escribir.
 *
 * Devuelve el texto crudo; `assignLeadOnHandoff` lo canoniza contra la lista de productos asignables.
 */
export const resolveHandoffProduct = (sources: {
    captures?: UnknownRecord | null;
    contactAttributes?: UnknownRecord | null;
    conversationAttributes?: UnknownRecord | null;
    hint?: unknown;
    /** `state.exit` de la solicitud: cómo terminaron las preguntas filtro. */
    exit?: UnknownRecord | null;
    /** `treeRelatesProducts(request.tree_snapshot)`. Sin él (avisos al equipo, sin solicitud) rige la cadena de siempre. */
    treeRelatesProducts?: boolean;
}): string | null => {
    if (sources.treeRelatesProducts) {
        const related = cleanText(sources.exit?.relatedProductName);
        return related ? related.slice(0, 200) : null;
    }
    const captures = sources.captures ?? {};
    const candidates = [
        captures.producto_interes,
        captures.product,
        captures.producto,
        sources.contactAttributes?.producto,
        sources.conversationAttributes?.producto,
        sources.hint,
    ];
    for (const candidate of candidates) {
        const value = cleanText(candidate);
        if (value) return value.slice(0, 200);
    }
    return null;
};

/**
 * Qué escribir en el atributo de contacto `producto_relacionado` de Chatwoot: el producto con el que se repartió el
 * lead, o vacío si no tiene. Nulo = ya está igual, no hace falta escribir. Vacío en vez de borrar la clave: Chatwoot
 * reemplaza `custom_attributes` entero, y una clave ausente en el reemplazo es una clave borrada sin aviso.
 */
export const relatedProductAttributePatch = (
    currentAttributes: UnknownRecord | null | undefined,
    productValue: string | null | undefined,
): UnknownRecord | null => {
    const wanted = cleanText(productValue).slice(0, 200);
    const current = cleanText(currentAttributes?.producto_relacionado);
    return wanted === current ? null : { producto_relacionado: wanted };
};

/**
 * Refleja `producto_relacionado` en el contacto de Chatwoot, con lo que ya trae `currentAttributes` (la lectura viva
 * de la conversación): Chatwoot reemplaza el objeto entero, así que se mezcla con lo que había. Mejor esfuerzo: nunca
 * lanza, porque la fuente de verdad es `lead_assignments` y esto es solo lo que ve el equipo en Chatwoot.
 */
export const reflectRelatedProductInChatwoot = async (
    access: { baseUrl: string; accountId: number; apiToken: string },
    contactId: number,
    currentAttributes: UnknownRecord,
    productValue: string | null,
): Promise<{ written: boolean; warning?: string }> => {
    const patch = relatedProductAttributePatch(currentAttributes, productValue);
    if (!patch) return { written: false };
    try {
        const response = await fetch(`${access.baseUrl}/api/v1/accounts/${access.accountId}/contacts/${contactId}`, {
            method: "PUT",
            headers: { api_access_token: access.apiToken, "Content-Type": "application/json" },
            body: JSON.stringify({ custom_attributes: { ...currentAttributes, ...patch } }),
            signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) return { written: false, warning: `Chatwoot rechazó producto_relacionado (HTTP ${response.status})` };
        return { written: true };
    } catch (error) {
        return { written: false, warning: error instanceof Error ? error.message : String(error) };
    }
};

export interface SyncLeadAssignmentInput {
    supabase: Client;
    organizationId: string;
    conversationId: string;
    /** Atributos del contacto, de donde sale `producto`. */
    contactAttributes: UnknownRecord;
    /** Para reflejar el asesor en Chatwoot. Sin esto, solo se guarda en Postgres. */
    chatwoot?: { baseUrl: string; accountId: number; apiToken: string; contactId: number } | null;
}

export interface SyncLeadAssignmentResult {
    action: "assigned" | "unassigned" | "closed" | "noop";
    productValue?: string | null;
    advisorUserId?: string | null;
    warning?: string;
}

/**
 * Qué le pasa a la asignación del lead cuando cambian sus etiquetas (una sola etiqueta, 2026-12-08,
 * docs/operacion/BANDEJAS_Y_APROBACIONES.md). Solo CIERRA: nunca reparte por una etiqueta.
 *
 * - Entra a la Cola de Trabajo Diaria (`seguimiento_humano`): la Cola no tiene dueño; cualquiera la
 *   toma o un administrador la asigna (lead-workflow-api). Antes repartía aquí.
 * - El asistente reservó (`cita_agendada`): sale de «Leads por atender» a Citas Agendadas y libera al
 *   asesor en el reparto.
 * - Sale de la Cola: nada. Ese cambio lo hace lead-workflow-api al asignarla, y cerrar aquí borraría la
 *   asignación que acaba de crear (antes cerraba).
 *
 * Las derivaciones del asistente reparten en qualification-handoff-dispatcher (`assignLeadOnHandoff`)
 * y las acciones de una persona en lead-workflow-api.
 */
export const assignmentEffectForLabels = (added: readonly unknown[]): "close" | null =>
    added.some((label) => [HUMAN_QUEUE_LABEL, "cita_agendada"].includes(cleanText(label).toLowerCase())) ? "close" : null;

export const syncLeadAssignment = async (
    input: Pick<SyncLeadAssignmentInput, "supabase" | "organizationId" | "conversationId"> & { addedLabels: readonly unknown[] },
): Promise<SyncLeadAssignmentResult> => {
    if (assignmentEffectForLabels(input.addedLabels) !== "close") return { action: "noop" };
    const { data, error } = await input.supabase.rpc("close_lead_assignment", {
        p_organization_id: input.organizationId,
        p_conversation_id: input.conversationId,
    });
    if (error) return { action: "noop", warning: `No se pudo cerrar la asignación: ${error.message}` };
    return { action: Number(data) > 0 ? "closed" : "noop" };
};

/**
 * Asigna un asesor a un lead que necesita una persona, sin mirar etiquetas.
 *
 * Es el mismo cuerpo que usaba `syncLeadAssignment` cuando el lead entra a la cola; se extrajo para
 * que haya DOS entradas y una sola implementación:
 *  1. Una persona mueve el lead a `seguimiento_humano` (el camino de siempre, por el webhook).
 *  2. El asistente deriva el lead (`qualification-handoff-dispatcher`).
 *
 * Hacía falta la segunda porque la primera depende de que alguien aplique esa etiqueta a mano, y en
 * producción eso no había pasado desde el 2026-08-25: el reparto por producto estaba, en la
 * práctica, apagado.
 *
 * Es idempotente sin esfuerzo: `assign_lead_to_advisor` retorna antes si ya hay una fila `open`, así
 * que llamarla por las dos vías sobre el mismo lead no reasigna ni mueve `assigned_at`.
 */
export const assignLeadOnHandoff = async (
    input: SyncLeadAssignmentInput & {
        /** El proyecto de la solicitud. Sin él se usa el más antiguo del negocio, como Resolve Business. */
        projectId?: string | null;
    },
): Promise<SyncLeadAssignmentResult> => {
    const { supabase, organizationId, conversationId } = input;
    const bre = supabase.schema("bre");
    let projectId = cleanText(input.projectId) || null;
    if (!projectId) {
        const { data: project } = await bre.from("projects")
            .select("id").eq("organization_id", organizationId)
            .order("created_at", { ascending: true }).limit(1).maybeSingle();
        projectId = cleanText(project?.id) || null;
    }

    // Sin proyecto no hay catálogo ni árbol, así que no hay producto que
    // resolver: el lead entra igual, a la bandeja del admin.
    const products = projectId ? await loadAssignableProducts(bre, projectId) : [];
    const bucket = resolveProductBucket(input.contactAttributes.producto, products);
    const productValue = bucket === UNASSIGNED_PRODUCT_VALUE ? null : bucket;

    const { data: advisorId, error } = await supabase.rpc("assign_lead_to_advisor", {
        p_organization_id: organizationId,
        p_conversation_id: conversationId,
        p_product_value: productValue,
        p_bre_project_id: projectId,
    });
    if (error) {
        return { action: "noop", productValue, warning: `No se pudo asignar el lead: ${error.message}` };
    }

    const assignedUserId = cleanText(advisorId) || null;
    if (!assignedUserId) {
        // Nadie cubre ese producto (o no hay producto). La fila existe y el
        // admin lo ve en "Sin asignar": es un hueco de cobertura, no un fallo.
        return { action: "unassigned", productValue };
    }

    // Routing writes `assigned_by = 'auto'`, which does not say where it came from: it is an assistant handoff
    // (advisor reminder, `_shared/assignment-origin.ts`). If it already had an owner and origin, it is left alone.
    await markAssignmentOrigin(supabase, organizationId, conversationId, "assistant_handoff", {
        onlyIfUnset: true,
        assignedUserId,
    });

    let warning: string | undefined;
    if (input.chatwoot) {
        try {
            // `responsable` va con el grupo del asesor («Operador 1», decisión del dueño, 2026-12-23).
            const group = (await memberGroupNames(supabase, organizationId)).get(assignedUserId);
            const { data: profile } = group ? { data: null } : await supabase.from("user_profiles")
                .select("display_name, email").eq("id", assignedUserId).maybeSingle();
            const displayName = group || cleanText(profile?.display_name) || cleanText(profile?.email) || "Asesor";
            await reflectAdvisorInChatwoot(
                input.chatwoot.baseUrl,
                input.chatwoot.accountId,
                input.chatwoot.apiToken,
                input.chatwoot.contactId,
                input.contactAttributes,
                { userId: assignedUserId, displayName },
            );
        } catch (reflectError) {
            // El reparto ya está guardado en Postgres, que es la fuente de
            // verdad. Que Chatwoot no lo refleje degrada la visibilidad, no el
            // funcionamiento: la cola sigue filtrando bien.
            warning = `Asignado, pero no se reflejó en Chatwoot: ${
                reflectError instanceof Error ? reflectError.message : String(reflectError)
            }`;
        }
    }

    return { action: "assigned", productValue, advisorUserId: assignedUserId, warning };
};
