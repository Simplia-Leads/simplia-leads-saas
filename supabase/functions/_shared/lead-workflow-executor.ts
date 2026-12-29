/**
 * Ejecuta el plan de una acción sobre un lead (`planLeadEffect`): escribe en Chatwoot, en el Historial y en la
 * asignación. La comparten `lead-workflow-api` (directo y al aprobar una solicitud) y `chatwoot-label-webhook`
 * (un lead del Historial que vuelve a escribir).
 *
 * Orden: primero Chatwoot (la etiqueta manda en qué bandeja vive el lead) y después la base. Si la base falla tras
 * escribir en Chatwoot, la acción devuelve error y se puede repetir: todos los pasos son idempotentes.
 *
 * Las tablas y las funciones nuevas (`lead_history_entries`, `lead_workflow_*`) todavía no están en
 * `database.types.ts`: el archivo se regenera con `node scripts/gen-database-types.mjs` DESPUÉS de aplicar la
 * migración 20261216100000, nunca a mano. Mientras tanto se llaman por `LeadWorkflowDb`, un acceso sin tipos
 * deliberado y de un solo archivo. Al regenerar, este tipo se puede reemplazar por el cliente tipado.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import type { ChatwootConversationAccess } from "./bot-labels.ts";
import { memberGroupNames } from "./member-group-names.ts";
import {
    buildSnapshotUpdate,
    readLiveConversation,
    setConversationStatus,
    writeContactAttributes,
    writeConversationAttributes,
    writeExplicitLabel,
    type LiveConversation,
} from "./lead-workflow-chatwoot.ts";
import { hasActiveFollowupEnrollment } from "./followup-enrollment.ts";
import {
    withExplicitLabel,
    type LeadEffectPlan,
    type LeadWorkflowSnapshot,
    planHistoryMirror,
    planLeadEffect,
    planReturnToListado,
    newMessageBehavior,
    resolvesConversation,
} from "./lead-workflow-rules.ts";
import { markAssignmentOrigin } from "./assignment-origin.ts";
import { ACTING_FOR_ROLES } from "./lead-actor.ts";
import { effectiveAssignmentOrigin, type AttendReminderOrigin } from "./attend-reminder.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

// deno-lint-ignore no-explicit-any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LeadWorkflowDb = any;

export const leadWorkflowDb = (supabase: SupabaseClient): LeadWorkflowDb => supabase as unknown as LeadWorkflowDb;

const cleanText = (value: unknown): string => String(value ?? "").trim();

/**
 * Un lead importado (o una venta manual) no tiene conversación en Chatwoot: su id es NEGATIVO y vive solo en la base
 * (`createSyntheticLead`, `cw.conversations_current_v2`). Sus acciones no leen ni escriben en Chatwoot: su estado sale
 * de su fila y la etiqueta y el estado se dejan ahí (Codex, PR #180).
 */
export const isImportedLeadId = (conversationId: string): boolean => /^-\d+$/.test(conversationId);

const asRecord = (value: unknown): UnknownRecord => (value && typeof value === "object" && !Array.isArray(value) ? value as UnknownRecord : {});

/** El estado de un lead importado, de su fila: lo mismo que `readLiveConversation` lee de Chatwoot. */
const readImportedLeadConversation = async (
    db: LeadWorkflowDb,
    organizationId: string,
    conversationId: string,
): Promise<LiveConversation | null> => {
    const { data: row, error } = await db.schema("cw").from("conversations_current_v2")
        .select("labels, status, chatwoot_contact_id, custom_attributes, conversation_custom_attributes, contact_custom_attributes")
        .eq("organization_id", organizationId)
        .eq("chatwoot_conversation_id", Number(conversationId))
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;
    const attributes = { ...asRecord(row.custom_attributes), ...asRecord(row.conversation_custom_attributes) };
    const contactId = Number(row.chatwoot_contact_id);
    return {
        labels: (Array.isArray(row.labels) ? row.labels : []).filter((value: unknown): value is string => typeof value === "string"),
        enHistorial: attributes.en_historial === true || attributes.en_historial === "true",
        status: cleanText(row.status) || "open",
        // Su contacto es la fila de `cw.contacts_current_v2` (id negativo): el Historial lo enlaza, nadie llama a Chatwoot.
        contactId: Number.isFinite(contactId) && contactId !== 0 ? contactId : null,
        contactAttributes: asRecord(row.contact_custom_attributes),
    };
};

export interface LeadActorIds {
    /** Quién pulsó. Nulo cuando lo hace el sistema (un lead del Historial que vuelve a escribir). */
    actorUserId: string | null;
    creditedUserId: string | null;
    onBehalfOfUserId: string | null;
}

export interface LeadStateRead {
    snapshot: LeadWorkflowSnapshot;
    live: LiveConversation;
    /** La entrada abierta del Historial, si la hay. */
    historyEntry: { id: string; ownerUserId: string | null; exitLabel: string } | null;
    /** El asesor de la asignación abierta, si la hay. */
    assignmentOwnerUserId: string | null;
}

/** Lee dónde está un lead: Chatwoot en vivo (etiquetas, `en_historial`, estado) y la base (dueño, Historial). */
export const readLeadState = async (
    supabase: SupabaseClient,
    access: ChatwootConversationAccess,
    organizationId: string,
    conversationId: string,
): Promise<LeadStateRead | null> => {
    const db = leadWorkflowDb(supabase);
    const live = isImportedLeadId(conversationId)
        ? await readImportedLeadConversation(db, organizationId, conversationId)
        : await readLiveConversation(access, conversationId);
    if (!live) return null;
    const [{ data: assignment, error: assignmentError }, { data: entry, error: entryError }] = await Promise.all([
        supabase.from("lead_assignments")
            .select("assigned_user_id")
            .eq("organization_id", organizationId)
            .eq("conversation_id", conversationId)
            .eq("status", "open")
            .maybeSingle(),
        db.from("lead_history_entries")
            .select("id, owner_user_id, exit_label")
            .eq("organization_id", organizationId)
            .eq("conversation_id", conversationId)
            .is("returned_at", null)
            .maybeSingle(),
    ]);
    // Una lectura fallida no es «sin asignación» ni «sin Historial»: con ella se decidiría la bandeja equivocada y, de un
    // lead importado, se repararía mal su fila (Codex, PR #182).
    if (assignmentError) throw new Error(assignmentError.message);
    if (entryError) throw new Error(entryError.message);
    const historyEntry = entry
        ? { id: String(entry.id), ownerUserId: (entry.owner_user_id as string | null) ?? null, exitLabel: String(entry.exit_label) }
        : null;
    // Un lead importado no tiene webhook: si su fila no quedó con el Historial (falló después de guardarlo), se repara al
    // leerlo, y la entrada se marca reflejada recién entonces (Codex, PR #181).
    if (historyEntry && isImportedLeadId(conversationId) && !live.enHistorial) {
        const mirror = planHistoryMirror(historyEntry.exitLabel);
        const labels = withExplicitLabel(live.labels, mirror.label);
        const status = mirror.conversation === "resolve" ? "resolved" : null;
        await patchSnapshotRow(db, organizationId, conversationId, {
            labels,
            conversation: { en_historial: true },
            contact: {},
            ...(status ? { status } : {}),
        }, { strict: true });
        const { error: syncedError } = await db.from("lead_history_entries").update({ chatwoot_synced_at: new Date().toISOString() }).eq("id", historyEntry.id);
        if (syncedError) throw new Error(syncedError.message);
        live.labels = labels;
        live.enHistorial = true;
        if (status) live.status = status;
    } else if (!historyEntry && isImportedLeadId(conversationId) && live.enHistorial) {
        // Al revés: sin entrada abierta (la reimportación lo sacó del Historial) su fila no puede seguir marcada, o sus
        // acciones se rechazarían como si siguiera ahí (Codex, PR #180). La entrada del Historial manda.
        await patchSnapshotRow(db, organizationId, conversationId, { labels: live.labels, conversation: { en_historial: false }, contact: {} }, { strict: true });
        live.enHistorial = false;
    }
    const assignmentOwner = (assignment?.assigned_user_id as string | null | undefined) ?? null;
    return {
        live,
        historyEntry,
        assignmentOwnerUserId: assignmentOwner,
        snapshot: {
            labels: live.labels,
            enHistorial: live.enHistorial || Boolean(historyEntry),
            ownerUserId: historyEntry ? historyEntry.ownerUserId : assignmentOwner,
            historyOpen: Boolean(historyEntry),
            historyExitLabel: historyEntry?.exitLabel ?? null,
        },
    };
};

/** Miembro activo del negocio (para un destino de envío o un dueño). */
export const isActiveMember = async (supabase: SupabaseClient, organizationId: string, userId: string | null): Promise<boolean> => {
    if (!userId) return false;
    const { data } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle();
    return Boolean(data);
};

/** Administrador activo del negocio: a nombre de quién puede registrar Simplia (`ACTING_FOR_ROLES`, 2026-12-27). */
export const isActiveLeadAdmin = async (supabase: SupabaseClient, organizationId: string, userId: string | null): Promise<boolean> => {
    if (!userId) return false;
    const { data } = await supabase
        .from("organization_members")
        .select("user_id")
        .eq("organization_id", organizationId)
        .eq("user_id", userId)
        .eq("status", "active")
        .in("role", [...ACTING_FOR_ROLES])
        .maybeSingle();
    return Boolean(data);
};

/** Lo que se escribe en `responsable`: el grupo del miembro («Operador 1»), y sin grupo su nombre (2026-12-23). */
export const memberDisplayName = async (
    supabase: SupabaseClient,
    organizationId: string,
    userId: string | null,
): Promise<string | null> => {
    if (!userId) return null;
    const group = (await memberGroupNames(supabase, organizationId)).get(userId);
    if (group) return group;
    const { data } = await supabase.from("user_profiles").select("display_name, email").eq("id", userId).maybeSingle();
    return cleanText(data?.display_name) || cleanText(data?.email).split("@")[0] || null;
};

export interface ExecuteResult {
    labels: string[];
    assignedUserId: string | null;
    historyEntryId: string | null;
    chatwootResolved: boolean;
    chatwootReopened: boolean;
}

export interface ExecuteInput {
    supabase: SupabaseClient;
    access: ChatwootConversationAccess;
    organizationId: string;
    conversationId: string;
    state: LeadStateRead;
    plan: LeadEffectPlan;
    actor: LeadActorIds;
    /** El destino de un envío o de un regreso con asesor ya decidido. */
    productHint?: string | null;
    /**
     * Where the assignment comes from, if the plan assigns (advisor reminder, `_shared/assignment-origin.ts`). Without
     * it, the database's value from `assigned_by` stays (`admin`, `transfer`).
     */
    assignmentOrigin?: AttendReminderOrigin | null;
}

/** Aplica el plan. Ver el orden y la idempotencia en la cabecera del archivo. */
export const executeLeadPlan = async (input: ExecuteInput): Promise<ExecuteResult> => {
    const { supabase, access, organizationId, conversationId, state, plan, actor } = input;
    const db = leadWorkflowDb(supabase);
    const { live } = state;
    // Un lead importado no tiene conversación en Chatwoot: lo de este paso queda en su fila (paso 3).
    const imported = isImportedLeadId(conversationId);

    // 1. Chatwoot ------------------------------------------------------------------------------------------
    const target = withExplicitLabel(live.labels, plan.label);
    const labelChanged = target.length !== live.labels.length || target.some((label, index) => label !== live.labels[index]);
    const labels = !labelChanged ? [...live.labels] : imported ? target : await writeExplicitLabel(access, conversationId, live.labels, plan.label);

    const conversationPatch: UnknownRecord = { ...plan.attributes };
    if (plan.enHistorial !== live.enHistorial || Object.keys(plan.attributes).length) conversationPatch.en_historial = plan.enHistorial;
    // `en_historial` solo se escribe si cambia; los datos de la cita o la venta, siempre que vengan.
    if (Object.keys(conversationPatch).length && !imported) await writeConversationAttributes(access, conversationId, conversationPatch);

    const contactPatch: UnknownRecord = { ...plan.attributes };
    if (plan.agenteOff && live.contactAttributes.agente === true) contactPatch.agente = false;
    if (live.contactId && Object.keys(contactPatch).length && !imported) {
        await writeContactAttributes(access, live.contactId, live.contactAttributes, contactPatch);
    }

    let chatwootResolved = false;
    let chatwootReopened = false;
    let status: string | null = null;
    if (plan.conversation === "resolve" && live.status !== "resolved") {
        if (!imported) await setConversationStatus(access, conversationId, "resolved");
        chatwootResolved = true;
        status = "resolved";
    } else if (plan.conversation === "reopen" && live.status === "resolved") {
        if (!imported) await setConversationStatus(access, conversationId, "open");
        chatwootReopened = true;
        status = "open";
    }

    // 2. La base -------------------------------------------------------------------------------------------
    if (plan.releaseHandoff) {
        const { error } = await db.rpc("lead_workflow_release_handoff", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
        });
        if (error) throw new Error(error.message);
    }

    let historyEntryId: string | null = null;
    if (plan.history.kind === "return") {
        const { error } = await db.rpc("lead_workflow_return_history", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
            p_returned_by: actor.actorUserId,
        });
        if (error) throw new Error(error.message);
    } else if (plan.history.kind === "open") {
        const history = plan.history;
        const { data, error } = await db.rpc("lead_workflow_open_history", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
            p_exit_label: history.exitLabel,
            p_origin: history.origin,
            p_owner_user_id: history.ownerUserId,
            p_actor_user_id: actor.actorUserId,
            p_on_behalf_of_user_id: actor.onBehalfOfUserId,
            p_amount: history.amount,
            p_event_date: history.eventDate,
            p_event_time: history.eventTime,
            p_contact_id: live.contactId,
            // Un lead importado se marca reflejado recién con su fila escrita (abajo): si eso falla, la próxima lectura lo repara.
            p_mirror_synced: !imported,
        });
        if (error) throw new Error(error.message);
        historyEntryId = data ? String(data) : null;
    }

    let assignedUserId: string | null = null;
    if (plan.assignment.kind === "assign") {
        const { error } = await db.rpc("lead_workflow_assign", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
            p_user_id: plan.assignment.userId,
            p_assigned_by: plan.assignment.assignedBy,
        });
        if (error) throw new Error(error.message);
        assignedUserId = plan.assignment.userId;
    } else if (plan.assignment.kind === "assign_auto") {
        const { data, error } = await db.rpc("lead_workflow_assign_auto", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
            p_product_value: input.productHint ?? null,
        });
        if (error) throw new Error(error.message);
        assignedUserId = data ? String(data) : null;
    } else if (plan.assignment.kind === "close" && plan.history.kind !== "open") {
        // Con una entrada de Historial la función ya cerró la asignación.
        const { error } = await supabase.rpc("close_lead_assignment", {
            p_organization_id: organizationId,
            p_conversation_id: conversationId,
        });
        if (error) throw new Error(error.message);
    }
    if (assignedUserId && input.assignmentOrigin) {
        await markAssignmentOrigin(supabase, organizationId, conversationId, input.assignmentOrigin, { assignedUserId });
    }

    // 3. La fila que lee el dashboard, para que la bandeja cambie al instante (el webhook la confirma después). De un
    // lead importado es la única copia: lleva también el estado, y si no se puede escribir la acción falla.
    await patchSnapshotRow(db, organizationId, conversationId, {
        labels,
        conversation: conversationPatch,
        contact: contactPatch,
        ...(imported && status ? { status } : {}),
    }, { strict: imported });
    if (imported && historyEntryId) {
        const { error } = await db.from("lead_history_entries").update({ chatwoot_synced_at: new Date().toISOString() }).eq("id", historyEntryId);
        if (error) throw new Error(error.message);
    }

    return { labels, assignedUserId, historyEntryId, chatwootResolved, chatwootReopened };
};

/**
 * Mejor esfuerzo: si falla, el webhook de Chatwoot deja la fila al día en segundos. Con `strict` (un lead importado, que
 * no tiene webhook) el error sube y la acción falla para reintentarla.
 */
const patchSnapshotRow = async (
    db: LeadWorkflowDb,
    organizationId: string,
    conversationId: string,
    patch: { labels: string[]; conversation: UnknownRecord; contact: UnknownRecord; status?: string },
    options: { strict?: boolean } = {},
) => {
    try {
        if (!/^-?\d+$/.test(conversationId)) return;
        const table = db.schema("cw").from("conversations_current_v2");
        const { data: row } = await table
            .select("labels, custom_attributes, contact_custom_attributes, conversation_custom_attributes, meta")
            .eq("organization_id", organizationId)
            .eq("chatwoot_conversation_id", Number(conversationId))
            .maybeSingle();
        if (!row) {
            if (options.strict) throw new Error("No se encontró la fila del lead importado.");
            return;
        }
        const { error: updateError } = await db.schema("cw").from("conversations_current_v2")
            .update({ ...buildSnapshotUpdate(row, patch), ...(patch.status ? { status: patch.status } : {}) })
            .eq("organization_id", organizationId)
            .eq("chatwoot_conversation_id", Number(conversationId));
        if (updateError) throw new Error(updateError.message);
    } catch (error) {
        if (options.strict) throw error;
        console.error("No se pudo parchar la fila de la conversación (no bloqueante):", error instanceof Error ? error.message : String(error));
    }
};

/**
 * Un lead del Historial vuelve a escribir (docs/operacion/BANDEJAS_Y_APROBACIONES.md §6). `newMessageBehavior`
 * decide a dónde:
 *   - `duplicate` (cita humana, venta exitosa o venta perdida): NO se reabre. La conversación está resuelta y Chatwoot
 *     abre otra (el «lead extra», que empieza en el Listado y cuya Ficha enlaza a este por el contacto,
 *     `lead_previous_lead`). Si el espejo con Chatwoot quedó pendiente (datos migrados: `chatwoot_synced_at` nulo) y
 *     la conversación sigue abierta, el mensaje cayó aquí: se refleja el Historial ahora (etiqueta, `en_historial` y
 *     conversación resuelta), para que el siguiente mensaje sí abra el lead extra y este no quede a medias.
 *   - `return_to_listado`: salió con otra etiqueta y tiene una inscripción vigente en el seguimiento automático.
 *     Responde gracias al recordatorio: vuelve al Listado y el asistente lo retoma (la inscripción queda `replied`
 *     por el disparador de `lead_history_entries`).
 *   - `return_to_attend`: cualquier otro. Regresa a «Leads por atender» de su asesor con `gestion_humana`.
 *
 * Mejor esfuerzo y barato: una consulta por mensaje entrante, sobre el índice parcial de entradas abiertas; la
 * inscripción solo se consulta si hay algo que devolver y el acceso a Chatwoot solo se resuelve si de verdad hay
 * algo que escribir (`getAccess`). Devuelve `true` si el lead salió del Historial.
 */
export const returnHistoryLeadOnCustomerMessage = async (
    supabase: SupabaseClient,
    getAccess: () => Promise<ChatwootConversationAccess | null>,
    organizationId: string,
    conversationId: string,
): Promise<boolean> => {
    const db = leadWorkflowDb(supabase);
    const { data: entry } = await db.from("lead_history_entries")
        .select("id, owner_user_id, exit_label, chatwoot_synced_at")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .is("returned_at", null)
        .maybeSingle();
    if (!entry) return false;

    const exitLabel = String(entry.exit_label);
    const unresolved = !resolvesConversation(exitLabel);
    const enrolled = unresolved && await hasActiveFollowupEnrollment(db, organizationId, conversationId);
    const behavior = newMessageBehavior(exitLabel, enrolled);

    if (behavior === "duplicate") {
        // Espejo pendiente: refléjalo una vez (idempotente) para que el próximo mensaje abra el lead extra.
        if (entry.chatwoot_synced_at) return false;
        const access = await getAccess();
        if (!access) return false;
        const state = await readLeadState(supabase, access, organizationId, conversationId);
        if (!state) return false;
        await executeLeadPlan({
            supabase, access, organizationId, conversationId, state,
            plan: planHistoryMirror(exitLabel),
            actor: { actorUserId: null, creditedUserId: null, onBehalfOfUserId: null },
        });
        await db.from("lead_history_entries").update({ chatwoot_synced_at: new Date().toISOString() }).eq("id", entry.id);
        return false;
    }

    const access = await getAccess();
    if (!access) return false;
    const state = await readLeadState(supabase, access, organizationId, conversationId);
    if (!state) return false;
    const ownerUserId = (entry.owner_user_id as string | null) ?? null;
    const plan = behavior === "return_to_listado"
        ? planReturnToListado(exitLabel)
        : planLeadEffect("return_to_attend", {
            creditedUserId: ownerUserId ?? "",
            fromHistory: true,
            historyOwnerUserId: (await isActiveMember(supabase, organizationId, ownerUserId)) ? ownerUserId : null,
        });
    // El sistema actúa por el dueño del lead: no hay una persona que haya pulsado nada.
    const actor: LeadActorIds = { actorUserId: null, creditedUserId: ownerUserId, onBehalfOfUserId: null };
    // Back because the customer wrote: keeps the origin its assignment had (advisor reminder).
    const { data: previous } = await db.from("lead_assignments")
        .select("origin, assigned_by")
        .eq("organization_id", organizationId)
        .eq("conversation_id", conversationId)
        .maybeSingle();
    const assignmentOrigin = previous ? effectiveAssignmentOrigin(previous.origin, previous.assigned_by) : "assistant_handoff";
    await executeLeadPlan({ supabase, access, organizationId, conversationId, state, plan, actor, assignmentOrigin });
    return true;
};
