/**
 * «Importar leads» y «Venta manual» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, fase 7): lo que se hace con cada
 * fila. Lo comparten las dos formas de llegar aquí, y por eso es UNA sola función por tipo:
 *   - un administrador lo pide y se ejecuta al momento (`lead-workflow-api`, acciones `manual_sale` e `import_leads`);
 *   - un asesor lo pide, queda en `lead_approval_requests` con la carga completa y, al aprobarla un administrador,
 *     `decide_approval` ejecuta esta misma función con la carga guardada.
 *
 * La orquestación es pura y recibe sus accesos por `BulkPorts`, para probarla sin base ni Chatwoot
 * (`leadBulkExecutor.test.mjs`). `createBulkPorts` es el adaptador sobre Supabase y Chatwoot: delgado a propósito.
 *
 * Es idempotente: una venta cae sobre su misma conversación (id negativo determinista) y repetirla no duplica; un
 * lead importado se cruza primero por teléfono y después por correo con lo que ya existe, así que una segunda carga
 * o un lead que ya estaba en el sistema no se duplica.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import type { ChatwootConversationAccess } from "./bot-labels.ts";
import { memberGroupNames } from "./member-group-names.ts";
import {
    LEAD_BULK_MAX_ROWS_PER_REQUEST,
    importLeadIdentity,
    manualSaleIdentity,
    matchExistingLead,
    summarizeBulkOutcomes,
    validateImportLeadInput,
    validateManualSaleInput,
    type BulkRowOutcome,
    type BulkSummary,
    type ExistingLeadCandidate,
    type ImportLeadRowInput,
    type ManualSaleRowInput,
    type NormalizedImportLead,
    type SaleOrigin,
} from "./lead-bulk-rules.ts";
import {
    executeLeadPlan,
    leadWorkflowDb,
    readLeadState,
    type LeadActorIds,
    type LeadWorkflowDb,
} from "./lead-workflow-executor.ts";
import {
    historyExitLabelOf,
    leadInbox,
    parseSaleAmount,
    planLeadEffect,
    resolvesConversation,
    withExplicitLabel,
    type LeadWorkflowSnapshot,
} from "./lead-workflow-rules.ts";
import { inferCallingCode, normalizePhoneE164 } from "./phone.ts";
import { markAssignmentOrigin } from "./assignment-origin.ts";
import type { SaleEventInput } from "./meta-capi-sale.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

const text = (value: unknown): string => String(value ?? "").trim();
const isRecord = (value: unknown): value is UnknownRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Cuántas filas se guardan a la vez. Más rápido sin saturar PostgREST (ver las reglas de crons: 504). */
const ROW_CONCURRENCY = 5;

/** Corre `work` sobre cada elemento con a lo sumo `limit` a la vez, conservando el orden del resultado. */
export const mapWithLimit = async <T, R>(items: readonly T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> => {
    const results = new Array<R>(items.length);
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            results[index] = await work(items[index], index);
        }
    });
    await Promise.all(runners);
    return results;
};

// --- Lo que el ejecutor necesita del mundo ---------------------------------------------------------------

export interface ImportCandidate extends ExistingLeadCandidate {
    labels: string[];
}

/** Dónde está hoy un lead con el que se cruzó una fila. `null` = su conversación ya no existe. */
export type InspectedLead = LeadWorkflowSnapshot | null;

export interface BulkPorts {
    /** Los miembros ACTIVOS del negocio: id → nombre con el que se guarda `responsable`. */
    team(): Promise<Map<string, string>>;
    /** Qué ids de conversación de venta manual ya existen (para decir «actualizada» y no «nueva»). */
    existingConversationIds(ids: number[]): Promise<Set<number>>;
    saveManualSale(args: ManualSaleSave): Promise<{ conversationId: number; contactId: number }>;
    setSaleOrigin(conversationId: number, origin: SaleOrigin): Promise<void>;
    openSaleHistory(args: SaleHistoryEntry): Promise<void>;
    /** Leads que ya existen con alguno de esos teléfonos (por su final) o correos. */
    findCandidates(phoneTails: string[], emails: string[]): Promise<ImportCandidate[]>;
    inspectLead(candidate: ImportCandidate): Promise<InspectedLead>;
    createSyntheticLead(args: SyntheticLeadCreate): Promise<void>;
    /** Pasa un lead que ya existía a Leads por atender del asesor, con `gestion_humana`. */
    moveToAttend(args: MoveToAttend): Promise<void>;
}

export interface ManualSaleSave {
    row: ManualSaleRowInput;
    responsibleName: string;
    identityKey: string;
    externalLeadId: string;
    conversationId: number;
    contactId: number;
}

export interface SaleHistoryEntry {
    conversationId: number;
    contactId: number;
    row: ManualSaleRowInput;
}

export interface SyntheticLeadCreate {
    lead: NormalizedImportLead;
    identityKey: string;
    externalLeadId: string;
    conversationId: number;
    contactId: number;
    responsibleName: string;
}

export interface MoveToAttend {
    candidate: ImportCandidate;
    snapshot: LeadWorkflowSnapshot;
    lead: NormalizedImportLead;
    fromHistory: boolean;
}

// --- Venta manual ---------------------------------------------------------------------------------------

/** Una fila de venta manual tal como llega en el cuerpo del pedido o en la carga de una aprobación. */
export const coerceManualSaleRow = (raw: unknown): Partial<ManualSaleRowInput> => {
    const row = isRecord(raw) ? raw : {};
    return {
        fullName: text(row.fullName),
        cedula: text(row.cedula),
        phone: text(row.phone),
        // El monto llega ya como número; un texto estricto también se acepta (una carga vieja).
        amount: parseSaleAmount(row.amount) ?? undefined,
        saleDate: text(row.saleDate),
        saleOrigin: text(row.saleOrigin) as SaleOrigin,
        agency: text(row.agency),
        responsibleUserId: text(row.responsibleUserId),
    };
};

/** Cada fila, ya leída y con sus errores. Lo usa el ejecutor y también quien guarda una solicitud para aprobar. */
export const prepareManualSaleRows = (rawRows: readonly unknown[], activeMemberIds: ReadonlySet<string>) =>
    rawRows.map((raw) => {
        const row = coerceManualSaleRow(raw);
        return { row, errors: validateManualSaleInput(row, { activeMemberIds }) };
    });

export const executeManualSaleRows = async (ports: BulkPorts, rawRows: readonly unknown[]): Promise<BulkRowOutcome[]> => {
    const team = await ports.team();
    const prepared = prepareManualSaleRows(rawRows, new Set(team.keys()));
    const validIds = prepared
        .filter((item) => item.errors.length === 0)
        .map((item) => manualSaleIdentity(item.row as ManualSaleRowInput).conversationId);
    const existing = await ports.existingConversationIds([...new Set(validIds)]);

    return await mapWithLimit(prepared, ROW_CONCURRENCY, async ({ row, errors }, index): Promise<BulkRowOutcome> => {
        if (errors.length > 0) return { index, status: "invalid", reason: errors[0] };
        const sale = row as ManualSaleRowInput;
        const identity = manualSaleIdentity(sale);
        try {
            const saved = await ports.saveManualSale({
                row: sale,
                responsibleName: team.get(sale.responsibleUserId) ?? "",
                ...identity,
            });
            await ports.setSaleOrigin(saved.conversationId, sale.saleOrigin);
            await ports.openSaleHistory({ conversationId: saved.conversationId, contactId: saved.contactId, row: sale });
            return { index, status: existing.has(identity.conversationId) ? "updated" : "created", conversationId: saved.conversationId };
        } catch (error) {
            return { index, status: "error", reason: errorText(error) };
        }
    });
};

/**
 * The sales that were saved, ready to send to Meta with `sendSaleEvents` (`_shared/meta-capi-sale.ts`):
 * only created or updated rows, with the amount, date and closing place of THAT row.
 */
export const manualSaleEventInputs = (outcomes: readonly BulkRowOutcome[], rawRows: readonly unknown[]): SaleEventInput[] =>
    outcomes.flatMap((outcome) => {
        if ((outcome.status !== "created" && outcome.status !== "updated") || outcome.conversationId === undefined) return [];
        const row = coerceManualSaleRow(rawRows[outcome.index]);
        return [{
            conversationId: outcome.conversationId,
            amount: typeof row.amount === "number" ? row.amount : null,
            saleDate: row.saleDate || null,
            saleOrigin: row.saleOrigin || null,
            lead: { fullName: row.fullName || null, phone: row.phone || null },
        }];
    });

// --- Importar leads -------------------------------------------------------------------------------------

export const coerceImportLeadRow = (raw: unknown): Partial<ImportLeadRowInput> => {
    const row = isRecord(raw) ? raw : {};
    return {
        fullName: text(row.fullName),
        channel: text(row.channel) as ImportLeadRowInput["channel"],
        cedula: text(row.cedula),
        phone: text(row.phone),
        email: text(row.email),
        summary: text(row.summary),
        responsibleUserId: text(row.responsibleUserId),
        lastInteraction: text(row.lastInteraction),
        product: text(row.product),
    };
};

export type MoveDecision =
    | { move: true; fromHistory: boolean }
    | { move: false; reason: string };

/**
 * Qué se hace con un lead que ya existía (`leadInbox`): del Listado o de la Cola pasa a Leads por atender; si ya
 * estaba en Leads por atender con alguien, no se le quita; con una cita agendada o una venta (Citas Agendadas, o
 * un Historial resuelto con cita, venta o venta perdida) no se toca, porque reabrirlo movería los KPI.
 */
export const decideImportMove = (snapshot: LeadWorkflowSnapshot, responsibleUserId: string): MoveDecision => {
    const inbox = leadInbox(snapshot);
    switch (inbox) {
        case "listado":
        case "cola":
            return { move: true, fromHistory: false };
        case "leads_por_atender":
            if (!snapshot.ownerUserId) return { move: true, fromHistory: false };
            return {
                move: false,
                reason: snapshot.ownerUserId === responsibleUserId
                    ? "Ya estaba en Leads por atender de ese asesor."
                    : "Ya estaba en Leads por atender de otra persona: no se le quita.",
            };
        case "citas_agendadas":
            return { move: false, reason: "Ya tiene una cita agendada: no se mueve." };
        case "historial":
            return resolvesConversation(historyExitLabelOf(snapshot))
                ? { move: false, reason: "Ya cerró con una cita o una venta: si vuelve a escribir entra como un lead nuevo." }
                : { move: true, fromHistory: true };
    }
};

export interface ImportExecutionOptions {
    /** Código de país que completa los teléfonos locales (solo dígitos). Vacío = el que se infiera del negocio. */
    defaultCallingCode: string;
}

/** Los últimos 8 dígitos de un E.164: con eso la base acota candidatos y el código confirma el número completo. */
export const phoneTail = (e164: string): string => e164.replace(/\D/g, "").slice(-8);

export interface PreparedImportRow {
    index: number;
    /** Lo que ya se decidió de la fila (no sirve, o está repetida); nulo si hay que procesarla. */
    outcome: BulkRowOutcome | null;
    lead: NormalizedImportLead | null;
}

/** Valida y normaliza todas las filas; una repetida dentro de la carga se queda con la primera. */
export const prepareImportRows = (
    rawRows: readonly unknown[],
    activeMemberIds: ReadonlySet<string>,
    defaultCallingCode: string,
): PreparedImportRow[] => {
    const callingCode = defaultCallingCode.replace(/\D/g, "");
    const toE164 = (raw: string): string | null => {
        const result = normalizePhoneE164(raw, callingCode);
        return result.ok ? result.e164 : null;
    };
    const seen = new Set<string>();
    return rawRows.map((raw, index): PreparedImportRow => {
        const validation = validateImportLeadInput(coerceImportLeadRow(raw), { activeMemberIds, normalizePhone: toE164 });
        if (!validation.ok) return { index, outcome: { index, status: "invalid", reason: validation.errors[0] }, lead: null };
        const identity = importLeadIdentity(validation.lead);
        if (seen.has(identity.identityKey)) {
            return { index, outcome: { index, status: "skipped", reason: "Repetida en este archivo: se usó la primera." }, lead: null };
        }
        seen.add(identity.identityKey);
        return { index, outcome: null, lead: validation.lead };
    });
};

export const executeImportRows = async (
    ports: BulkPorts,
    rawRows: readonly unknown[],
    options: ImportExecutionOptions,
): Promise<BulkRowOutcome[]> => {
    const team = await ports.team();
    const callingCode = options.defaultCallingCode.replace(/\D/g, "");
    const toE164 = (raw: string): string | null => {
        const result = normalizePhoneE164(raw, callingCode);
        return result.ok ? result.e164 : null;
    };

    // 1. Validar y normalizar todas las filas.
    const prepared = prepareImportRows(rawRows, new Set(team.keys()), callingCode);

    const valid = prepared.filter((item): item is PreparedImportRow & { lead: NormalizedImportLead } => item.lead !== null);
    // 2. Con qué ya existe: una sola consulta para toda la carga.
    const candidates = valid.length
        ? await ports.findCandidates(
            [...new Set(valid.map((item) => item.lead.phoneE164).filter((phone): phone is string => Boolean(phone)).map(phoneTail))],
            [...new Set(valid.map((item) => item.lead.email).filter((email): email is string => Boolean(email)))],
        )
        : [];

    const done = await mapWithLimit(valid, ROW_CONCURRENCY, async ({ index, lead }): Promise<BulkRowOutcome> => {
        try {
            const match = matchExistingLead(lead, candidates, toE164);
            if (!match) {
                const identity = importLeadIdentity(lead);
                await ports.createSyntheticLead({ lead, ...identity, responsibleName: team.get(lead.responsibleUserId) ?? "" });
                return { index, status: "created", conversationId: identity.conversationId };
            }
            const candidate = match.candidate as ImportCandidate;
            const snapshot = await ports.inspectLead(candidate);
            if (!snapshot) {
                return { index, status: "error", reason: "La conversación de ese lead no está disponible ahora. Intenta de nuevo en unos minutos." };
            }
            const decision = decideImportMove(snapshot, lead.responsibleUserId);
            if (!decision.move) return { index, status: "skipped", reason: decision.reason, conversationId: candidate.conversationId };
            await ports.moveToAttend({ candidate, snapshot, lead, fromHistory: decision.fromHistory });
            return { index, status: "moved", conversationId: candidate.conversationId };
        } catch (error) {
            return { index, status: "error", reason: errorText(error) };
        }
    });

    const byIndex = new Map<number, BulkRowOutcome>();
    for (const item of prepared) if (item.outcome) byIndex.set(item.index, item.outcome);
    for (const outcome of done) byIndex.set(outcome.index, outcome);
    return rawRows.map((_, index) => byIndex.get(index) ?? { index, status: "error" as const, reason: "Fila sin resultado." });
};

const errorText = (error: unknown): string => {
    if (error instanceof Error) return error.message;
    if (isRecord(error) && "message" in error) return text(error.message);
    return String(error);
};

// --- Resumen para guardar en la solicitud --------------------------------------------------------------

export interface BulkResultRecord {
    summary: BulkSummary;
    /** Solo las filas que no se guardaron, con su porqué (nunca datos del cliente más allá del número de fila). */
    problems: Array<{ row: number; status: string; reason: string }>;
}

export const buildBulkResultRecord = (outcomes: readonly BulkRowOutcome[]): BulkResultRecord => ({
    summary: summarizeBulkOutcomes(outcomes),
    problems: outcomes
        .filter((outcome) => outcome.status === "invalid" || outcome.status === "error" || outcome.status === "skipped")
        .slice(0, 100)
        .map((outcome) => ({ row: outcome.index + 1, status: outcome.status, reason: outcome.reason ?? "" })),
});

/** `true` si alguna fila falló por algo técnico: la aprobación vuelve a pendiente para poder repetirla. */
export const hasRetryableFailure = (outcomes: readonly BulkRowOutcome[]): boolean => outcomes.some((outcome) => outcome.status === "error");

/** Cuántas filas aguanta una solicitud; más se rechaza antes de tocar nada. */
export const assertBulkSize = (rows: readonly unknown[]): string | null => {
    if (rows.length === 0) return "No llegaron filas.";
    if (rows.length > LEAD_BULK_MAX_ROWS_PER_REQUEST) {
        return `Envía como máximo ${LEAD_BULK_MAX_ROWS_PER_REQUEST} filas por vez.`;
    }
    return null;
};

// --- El adaptador sobre Supabase y Chatwoot ------------------------------------------------------------

export interface CreateBulkPortsInput {
    supabase: SupabaseClient;
    access: ChatwootConversationAccess;
    organizationId: string;
    /** Quién pulsó, a quién se le cuenta y a nombre de quién (`decideLeadActorForLead`). */
    actor: LeadActorIds;
}

const SOURCE_SYSTEM_IMPORT = "lead_import";

/** `2026-12-15` → medianoche de Guayaquil (UTC-5), la hora con la que se guardan las fechas de negocio. */
const guayaquilMidnight = (isoDate: string): string => new Date(`${isoDate}T00:00:00-05:00`).toISOString();

export const createBulkPorts = (input: CreateBulkPortsInput): BulkPorts => {
    const { supabase, access, organizationId, actor } = input;
    const db: LeadWorkflowDb = leadWorkflowDb(supabase);
    const cw = () => db.schema("cw");

    return {
        async team() {
            const { data: members, error } = await supabase
                .from("organization_members")
                .select("user_id")
                .eq("organization_id", organizationId)
                .eq("status", "active");
            if (error) throw new Error(error.message);
            const ids = (members || []).map((member) => member.user_id as string);
            const names = new Map<string, string>();
            if (ids.length) {
                const { data: profiles, error: profileError } = await supabase.from("user_profiles").select("id, display_name, email").in("id", ids);
                if (profileError) throw new Error(profileError.message);
                for (const profile of profiles || []) {
                    names.set(profile.id, text(profile.display_name) || text(profile.email).split("@")[0] || "Persona");
                }
            }
            // El responsable se escribe con su grupo («Operador 1»), como lo muestra la app (2026-12-23).
            const groups = await memberGroupNames(supabase, organizationId);
            for (const id of ids) {
                const group = groups.get(id);
                if (group) names.set(id, group);
            }
            // Un miembro activo sin perfil sigue siendo un responsable válido.
            for (const id of ids) if (!names.has(id)) names.set(id, "Persona");
            return names;
        },

        async existingConversationIds(ids) {
            if (!ids.length) return new Set<number>();
            const { data, error } = await cw().from("conversations_current_v2")
                .select("chatwoot_conversation_id")
                .eq("organization_id", organizationId)
                .in("chatwoot_conversation_id", ids);
            if (error) throw new Error(error.message);
            return new Set<number>((data || []).map((row: UnknownRecord) => Number(row.chatwoot_conversation_id)));
        },

        async saveManualSale({ row, responsibleName, identityKey, externalLeadId, conversationId, contactId }) {
            const { data, error } = await cw().rpc("save_manual_sale_v2", {
                p_organization_id: organizationId,
                p_conversation_id: conversationId,
                p_contact_id: contactId,
                p_identity_key: identityKey,
                p_external_lead_id: externalLeadId,
                p_chatwoot_account_id: access.accountId,
                p_nombre_completo: row.fullName.trim(),
                p_cedula: text(row.cedula) || null,
                p_celular: text(row.phone) || null,
                p_fecha_monto_operacion: row.saleDate,
                p_monto_operacion_raw: String(row.amount),
                p_monto_operacion_numero: row.amount,
                p_agencia: text(row.agency) || null,
                p_responsable: responsibleName || null,
                p_target_label: "venta_exitosa",
                // La función corre con service_role: ahí no hay `auth.uid()`, así que la persona va como parámetro.
                p_user_id: actor.creditedUserId ?? actor.actorUserId,
            });
            if (error) throw new Error(error.message);
            const saved = (data ?? {}) as UnknownRecord;
            return { conversationId: Number(saved.conversation_id ?? conversationId), contactId: Number(saved.contact_id ?? contactId) };
        },

        async setSaleOrigin(conversationId, origin) {
            // Para que el barrido de Meta mande el lugar real del cierre y no `system_generated`. No bloquea.
            const { error } = await cw().from("conversations_current_v2")
                .update({ sale_origin: origin })
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", conversationId);
            if (error) console.error("No se pudo guardar el lugar de cierre de la venta manual:", error.message);
        },

        async openSaleHistory({ conversationId, contactId, row }) {
            // La venta va al Historial del responsable, con su monto y su fecha.
            const { error } = await db.rpc("lead_workflow_open_history", {
                p_organization_id: organizationId,
                p_conversation_id: String(conversationId),
                p_exit_label: "venta_exitosa",
                p_origin: "sale",
                p_owner_user_id: row.responsibleUserId,
                p_actor_user_id: actor.actorUserId,
                p_on_behalf_of_user_id: actor.onBehalfOfUserId,
                p_amount: row.amount,
                p_event_date: row.saleDate,
                p_event_time: null,
                p_contact_id: contactId,
                p_mirror_synced: true,
            });
            if (error) throw new Error(error.message);
        },

        async findCandidates(phoneTails, emails) {
            if (!phoneTails.length && !emails.length) return [];
            const { data, error } = await db.rpc("lead_workflow_match_candidates", {
                p_organization_id: organizationId,
                p_phone_tails: phoneTails,
                p_emails: emails,
            });
            if (error) throw new Error(error.message);
            return ((data || []) as UnknownRecord[]).map((row) => ({
                conversationId: Number(row.conversation_id),
                contactId: row.contact_id === null || row.contact_id === undefined ? null : Number(row.contact_id),
                phone: row.phone === null || row.phone === undefined ? null : text(row.phone),
                email: row.email === null || row.email === undefined ? null : text(row.email),
                labels: Array.isArray(row.labels) ? (row.labels as unknown[]).map(text) : [],
            }));
        },

        async inspectLead(candidate) {
            const conversationId = String(candidate.conversationId);
            if (candidate.conversationId > 0) {
                // Un lead de Chatwoot: se lee EN VIVO, porque la etiqueta manda en qué bandeja vive.
                const state = await readLeadState(supabase, access, organizationId, conversationId);
                return state ? state.snapshot : null;
            }
            // Un lead que nunca estuvo en Chatwoot (venta manual, importación): sus etiquetas están solo en la base.
            const [{ data: assignment }, { data: entry }] = await Promise.all([
                supabase.from("lead_assignments").select("assigned_user_id")
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId).eq("status", "open").maybeSingle(),
                db.from("lead_history_entries").select("owner_user_id, exit_label")
                    .eq("organization_id", organizationId).eq("conversation_id", conversationId).is("returned_at", null).maybeSingle(),
            ]);
            const historyOpen = Boolean(entry);
            return {
                labels: candidate.labels,
                enHistorial: historyOpen,
                ownerUserId: historyOpen ? ((entry.owner_user_id as string | null) ?? null) : ((assignment?.assigned_user_id as string | null | undefined) ?? null),
                historyOpen,
                historyExitLabel: historyOpen ? text(entry.exit_label) : null,
            };
        },

        async createSyntheticLead({ lead, identityKey, externalLeadId, conversationId, contactId, responsibleName }) {
            const lastInteractionAt = guayaquilMidnight(lead.lastInteraction);
            const now = new Date().toISOString();
            const contactAttrs = {
                nombre_completo: lead.fullName,
                celular: lead.phoneE164 ?? "",
                correo: lead.email ?? "",
                cedula: lead.cedula,
                canal: lead.channelLabel,
                source_system: SOURCE_SYSTEM_IMPORT,
                external_lead_id: externalLeadId,
                // Carga «por producto» (2026-12-29): el lead nuevo queda con el producto con el que se repartió.
                ...(lead.product ? { producto: lead.product } : {}),
            };
            const conversationAttrs = {
                ...contactAttrs,
                responsable: responsibleName,
                resumen_historial: lead.summary,
                ultima_interaccion: lead.lastInteraction,
                import_identity: identityKey,
            };
            const { error: contactError } = await cw().from("contacts_current_v2").upsert({
                organization_id: organizationId,
                chatwoot_contact_id: contactId,
                chatwoot_account_id: access.accountId,
                lead_identity_key: identityKey,
                identifier: externalLeadId,
                name: lead.fullName,
                phone_number: lead.phoneE164,
                email: lead.email,
                additional_attributes: { imported: true, source_system: SOURCE_SYSTEM_IMPORT },
                custom_attributes: contactAttrs,
                created_at_chatwoot: now,
                last_activity_at_chatwoot: lastInteractionAt,
                first_seen_at: now,
                last_seen_at: lastInteractionAt,
                raw_payload: { source: "lead_import", source_system: SOURCE_SYSTEM_IMPORT, external_lead_id: externalLeadId },
                updated_at: now,
            }, { onConflict: "organization_id,chatwoot_contact_id" });
            if (contactError) throw new Error(contactError.message);

            const { error: conversationError } = await cw().from("conversations_current_v2").upsert({
                organization_id: organizationId,
                chatwoot_conversation_id: conversationId,
                chatwoot_contact_id: contactId,
                chatwoot_account_id: access.accountId,
                status: "open",
                labels: ["gestion_humana"],
                business_stage_current: "gestion_humana",
                additional_attributes: { imported: true, source_system: SOURCE_SYSTEM_IMPORT },
                contact_custom_attributes: contactAttrs,
                conversation_custom_attributes: conversationAttrs,
                custom_attributes: conversationAttrs,
                meta: {
                    sender: {
                        id: contactId,
                        name: lead.fullName,
                        email: lead.email ?? "",
                        phone_number: lead.phoneE164 ?? "",
                        identifier: externalLeadId,
                        custom_attributes: contactAttrs,
                        additional_attributes: { imported: true, source_system: SOURCE_SYSTEM_IMPORT },
                    },
                    assignee: {},
                },
                inbox_name: lead.channelLabel,
                channel_type: lead.channelLabel,
                created_at_chatwoot: now,
                updated_at_chatwoot: lastInteractionAt,
                last_activity_at_chatwoot: lastInteractionAt,
                first_message_at: lastInteractionAt,
                last_message_at: lastInteractionAt,
                total_messages: 0,
                raw_payload: { source: "lead_import", source_system: SOURCE_SYSTEM_IMPORT, external_lead_id: externalLeadId },
                nombre_completo: lead.fullName,
                celular: lead.phoneE164,
                correo: lead.email,
                canal: lead.channelLabel,
                source_system: SOURCE_SYSTEM_IMPORT,
                external_lead_id: externalLeadId,
                imported_at: now,
                imported_by: actor.actorUserId,
                updated_at: now,
            }, { onConflict: "organization_id,chatwoot_conversation_id" });
            if (conversationError) throw new Error(conversationError.message);

            await cw().from("conversation_label_events_v2").upsert({
                organization_id: organizationId,
                chatwoot_conversation_id: conversationId,
                previous_labels: [],
                next_labels: ["gestion_humana"],
                added_labels: ["gestion_humana"],
                removed_labels: [],
                event_source: "lead_import",
                occurred_at: now,
                detected_at: now,
                raw_payload: { source: "lead_import" },
                event_key: `lead_import:${organizationId}:${conversationId}:gestion_humana`,
            }, { onConflict: "organization_id,event_key", ignoreDuplicates: true });

            // El lead entra a la bandeja del asesor elegido (`assigned_by = 'admin'`: lo mandó una persona).
            const { error: assignError } = await db.rpc("lead_workflow_assign", {
                p_organization_id: organizationId,
                p_conversation_id: String(conversationId),
                p_user_id: lead.responsibleUserId,
                p_assigned_by: "admin",
            });
            if (assignError) throw new Error(assignError.message);
            if (lead.product) {
                // El producto de la asignación es el que lee la ficha («Producto relacionado») y el reparto.
                const { error: productError } = await db.from("lead_assignments")
                    .update({ product_value: lead.product })
                    .eq("organization_id", organizationId)
                    .eq("conversation_id", String(conversationId));
                if (productError) throw new Error(productError.message);
            }
            // Came in an Excel import: origin «Cola de seguimiento humano» (advisor reminder).
            await markAssignmentOrigin(db, organizationId, String(conversationId), "followup_queue", { assignedUserId: lead.responsibleUserId });
        },

        async moveToAttend({ candidate, snapshot, lead, fromHistory }) {
            const plan = planLeadEffect("send_to_advisor", {
                targetUserId: lead.responsibleUserId,
                creditedUserId: lead.responsibleUserId,
                fromHistory,
                historyOwnerUserId: snapshot.ownerUserId,
            });
            const conversationId = String(candidate.conversationId);
            if (candidate.conversationId > 0) {
                const state = await readLeadState(supabase, access, organizationId, conversationId);
                if (!state) throw new Error("La conversación de ese lead ya no está disponible.");
                await executeLeadPlan({ supabase, access, organizationId, conversationId, state, plan, actor, assignmentOrigin: "followup_queue" });
                return;
            }
            // Un lead sin conversación en Chatwoot: la etiqueta se escribe en la base y el Historial se cierra aquí.
            if (fromHistory) {
                const { error } = await db.rpc("lead_workflow_return_history", {
                    p_organization_id: organizationId,
                    p_conversation_id: conversationId,
                    p_returned_by: actor.actorUserId,
                });
                if (error) throw new Error(error.message);
            }
            const labels = withExplicitLabel(candidate.labels, plan.label);
            const { error: updateError } = await cw().from("conversations_current_v2")
                .update({ labels, business_stage_current: plan.label, status: "open", updated_at: new Date().toISOString() })
                .eq("organization_id", organizationId)
                .eq("chatwoot_conversation_id", candidate.conversationId);
            if (updateError) throw new Error(updateError.message);
            const { error: assignError } = await db.rpc("lead_workflow_assign", {
                p_organization_id: organizationId,
                p_conversation_id: conversationId,
                p_user_id: lead.responsibleUserId,
                p_assigned_by: "admin",
            });
            if (assignError) throw new Error(assignError.message);
            await markAssignmentOrigin(db, organizationId, conversationId, "followup_queue", { assignedUserId: lead.responsibleUserId });
        },
    };
};

/** El código de país por defecto de una carga: el que escribió la persona o, sin él, el del WhatsApp del negocio. */
export const resolveImportCallingCode = async (
    supabase: SupabaseClient,
    organizationId: string,
    hint: unknown,
): Promise<string> => {
    const typed = text(hint).replace(/\D/g, "");
    if (typed) return typed;
    const { data } = await supabase
        .from("organization_whatsapp_cloud_accounts")
        .select("display_phone_number")
        .eq("organization_id", organizationId)
        .maybeSingle();
    return inferCallingCode(data?.display_phone_number ?? "");
};

