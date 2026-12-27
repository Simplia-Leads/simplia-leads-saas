/**
 * Bandejas y aprobaciones (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5-§6): las acciones de una persona sobre un
 * lead (enviar, asignar, resolver, regresar, registrar una venta…) y las solicitudes que un asesor le pide a un
 * administrador.
 *
 * Cada acción: lee el lead en vivo (Chatwoot + base), decide si va directa o a aprobación (`decideLeadWorkflowRoute`),
 * decide a nombre de quién cuenta (`decideLeadActorForLead`), escribe UNA etiqueta explícita, el espejo
 * `en_historial` y «Seguimiento manual» apagado cuando el lead pasa al Historial, y deja su fila en
 * `organization_action_log`. Las reglas viven en `_shared/lead-workflow-rules.ts` (puras y con prueba).
 *
 * Acciones (POST, `body.action`):
 *   - de un lead:   send_to_listado · send_to_advisor · assign_from_listado · request_lead · resolve ·
 *                   return_to_attend · register_sale · mark_sale_lost · request_follow_up · assign_follow_up ·
 *                   send_to_my_tray
 *   - cargas:       manual_sale · import_leads (solo administradores, al momento; un asesor recibe 403. Las
 *                   solicitudes que ya estaban pendientes las ejecuta `decide_approval` con el mismo código)
 *   - aprobaciones: list_approvals · approval_counts · decide_approval (solo administradores)
 *   - datos migrados: sync_history_mirror (solo administradores)
 *   - seguimiento automático desde el Historial: followup_eligibility · enroll_followup (y `resolve` con
 *     `enrollFollowup: true`)
 *
 * Administrador = dueño, administrador del negocio, administrador del asistente o Simplia en «Entrar como
 * administrador». Se despliega con el `verify_jwt` por defecto: es una función de usuario, no de un cron.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database, Json } from "../_shared/database.types.ts";
import { toJson } from "../_shared/db-typing.ts";
import { resolveOrganizationChatwootAccess, type ChatwootConversationAccess } from "../_shared/bot-labels.ts";
import { ACTING_FOR_HEADER, decideLeadActorForLead, parseActingForHeader } from "../_shared/lead-actor.ts";
import { enrollFollowup, evaluateFollowupForLead } from "../_shared/followup-enrollment.ts";
import { assignmentOriginForLeadAction } from "../_shared/attend-reminder.ts";
import { sendLeadAssignedNotice, type LeadNoticeOutcome } from "../_shared/lead-assigned-notice.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import type { FollowupEligibility } from "../_shared/followup-enrollment-rules.ts";
import {
    executeLeadPlan,
    isActiveLeadAdmin,
    isActiveMember,
    leadWorkflowDb,
    memberDisplayName,
    readLeadState,
    type LeadActorIds,
    type LeadStateRead,
} from "../_shared/lead-workflow-executor.ts";
import {
    ACTION_OF_APPROVAL,
    APPROVAL_CATEGORIES,
    APPROVAL_CATEGORY_OF_TYPE,
    approvalCategoryLabel,
    approvalTypeLabel,
    approvalTypesOfCategory,
    decideLeadWorkflowRoute,
    isApprovalCategory,
    isApprovalType,
    isLeadAdminRole,
    isFollowupEnrollableLabel,
    isLeadWorkflowAction,
    leadInbox,
    parseSaleAmount,
    planHistoryMirror,
    planLeadEffect,
    resolvesConversation,
    revalidateApproval,
    validateResolveInput,
    validateSaleInput,
    type ApprovalCategory,
    type ApprovalStatus,
    type ApprovalType,
    type LeadWorkflowAction,
    type LeadWorkflowCaller,
    type PlanParams,
} from "../_shared/lead-workflow-rules.ts";
import {
    assertBulkSize,
    buildBulkResultRecord,
    createBulkPorts,
    executeImportRows,
    executeManualSaleRows,
    hasRetryableFailure,
    manualSaleEventInputs,
    resolveImportCallingCode,
    type BulkResultRecord,
} from "../_shared/lead-bulk-executor.ts";
import { metaSaleOutcome, sendSaleEvents, type SaleEventInput } from "../_shared/meta-capi-sale.ts";
import { summarizeBulkOutcomes } from "../_shared/lead-bulk-rules.ts";
import { indexMemberIdentityHistory, memberNameAt } from "../_shared/member-identity.ts";
import { memberGroupNames } from "../_shared/member-group-names.ts";
import { auditedAction, type AuditedActionOutcome } from "../_shared/organization-action-log.ts";
import { hasOperationalOrganizationAccess, resolveRequestOrganization } from "../_shared/request-organization.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const serve = Deno.serve;

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    // x-acting-for-user: Simplia en «Entrar como administrador» registra a nombre de un miembro cuando el lead no
    // tiene dueño. Si falta aquí, el preflight lo rechaza (`actingForHeaderScope.test.mjs`).
    "Access-Control-Allow-Headers": `authorization, x-client-info, apikey, content-type, x-admin-view-account, x-admin-view-organization, ${ACTING_FOR_HEADER}`,
};

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

/**
 * A saved sale is sent to Meta from here (`_shared/meta-capi-sale.ts`): direct, approved, manual or bulk.
 * Never throws nor undoes the sale; the outcome comes back in `metaSale` for the screen's notice and is logged in
 * `cw.meta_capi_events`.
 */
const reportSalesToMeta = async (supabase: SupabaseClient, organizationId: string, sales: SaleEventInput[]) =>
    sales.length ? metaSaleOutcome(await sendSaleEvents(supabase, { organizationId, sales })) : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHATWOOT_CONVERSATION = /^\d+$/;
const MAX_REASON = 500;
const PAGE_MAX = 100;
const MIRROR_BATCH_MAX = 50;

const cleanText = (value: unknown) => String(value ?? "").trim();
const reasonOf = (value: unknown): string | null => cleanText(value).slice(0, MAX_REASON) || null;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

const errorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (error && typeof error === "object" && "message" in error) return cleanText((error as UnknownRecord).message);
    return String(error);
};

const jsonResponse = (payload: Record<string, unknown>, init?: ResponseInit) =>
    new Response(JSON.stringify(payload), {
        ...init,
        headers: { ...corsHeaders, "Content-Type": "application/json", ...(init?.headers || {}) },
    });

const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
    jsonResponse({ ok: false, error, ...extra }, { status });

/** Lo mismo que dice la pantalla junto a los botones con candado (`LOCKED_LEAD_WORK_HINT`). */
const LEAD_WORK_ADMIN_ONLY = "Solo un administrador puede importar leads o registrar una venta manual. Si lo necesitas, pídeselo a uno.";

interface Caller extends LeadWorkflowCaller {
    organizationId: string;
    role: string | null;
    isPlatformAdmin: boolean;
}

const resolveCaller = async (supabase: SupabaseClient, req: Request): Promise<Caller | Response> => {
    const resolved = await resolveRequestOrganization(supabase, req);
    if (!resolved) return fail(401, "No autenticado.");
    if (!resolved.organizationId) return fail(400, "Falta el negocio: Simplia entra primero como administrador de uno.");
    if (!(await hasOperationalOrganizationAccess(supabase, resolved))) {
        return fail(403, "El acceso operativo de esta organización está bloqueado.");
    }
    let role: string | null = null;
    if (!resolved.isPlatformAdmin) {
        const { data: membership } = await supabase
            .from("organization_members")
            .select("role")
            .eq("organization_id", resolved.organizationId)
            .eq("user_id", resolved.userId)
            .eq("status", "active")
            .maybeSingle();
        if (!membership) return fail(401, "No autenticado o sin negocio activo.");
        role = cleanText(membership.role) || null;
    }
    const { count: productCount } = await supabase
        .from("organization_member_products")
        .select("user_id", { count: "exact", head: true })
        .eq("organization_id", resolved.organizationId)
        .eq("user_id", resolved.userId);
    const isLeadAdmin = resolved.isPlatformAdmin || isLeadAdminRole(role);
    return {
        userId: resolved.userId,
        organizationId: resolved.organizationId,
        role,
        isPlatformAdmin: resolved.isPlatformAdmin,
        isLeadAdmin,
        // Mismo criterio de asesor que el reparto: rol `operator` o con productos, sin los de solo lectura.
        isAdvisor: !resolved.isPlatformAdmin && (role === "operator" || ((productCount ?? 0) > 0 && role !== "viewer" && role !== "marketing")),
    };
};

const AUDIT_ACTION: Record<LeadWorkflowAction, string> = {
    send_to_listado: "lead_send_to_listado",
    send_to_advisor: "lead_send_to_advisor",
    assign_from_listado: "lead_assign_from_listado",
    request_lead: "lead_request_lead",
    resolve: "lead_resolve",
    return_to_attend: "lead_return_to_attend",
    register_sale: "lead_register_sale",
    mark_sale_lost: "lead_mark_sale_lost",
    request_follow_up: "lead_request_follow_up",
    assign_follow_up: "lead_assign_follow_up",
    send_to_my_tray: "lead_send_to_my_tray",
};

/** Las acciones que mandan el lead a un asesor elegido. */
const TARGETED: readonly LeadWorkflowAction[] = ["send_to_advisor", "assign_from_listado", "assign_follow_up"];

/** Lo que la pantalla necesita de la elegibilidad: la conclusión, los motivos y cada recordatorio. Sin tiempos crudos. */
const followupView = (eligibility: FollowupEligibility) => ({
    eligible: eligibility.eligible,
    canEnroll: eligibility.canEnroll,
    deliveryAvailable: eligibility.deliveryAvailable,
    headline: eligibility.headline,
    reasons: eligibility.reasons,
    steps: eligibility.steps.map((step) => ({ key: step.key, label: step.label, status: step.status })),
});

const chatwootProblem = (error: unknown): boolean => errorMessage(error).startsWith("Chatwoot rechazó");

interface ApprovalRow {
    id: string;
    organization_id: string;
    type: string;
    status: ApprovalStatus;
    conversation_id: string | null;
    requester_user_id: string | null;
    actor_user_id: string | null;
    on_behalf_of_user_id: string | null;
    payload: UnknownRecord | null;
    decided_by: string | null;
    decided_at: string | null;
    decision_reason: string | null;
    created_at: string;
}

const isRecord = (value: unknown): value is UnknownRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isBulkType = (type: unknown): type is "manual_sale" | "import_leads" => type === "manual_sale" || type === "import_leads";

/** Las filas guardadas en la carga de una solicitud de venta manual o de importación. */
const bulkRowsOf = (payload: UnknownRecord | null): UnknownRecord[] =>
    Array.isArray(payload?.rows) ? (payload!.rows as unknown[]).filter((row): row is UnknownRecord => Boolean(row) && typeof row === "object") : [];

const BULK_PREVIEW_ROWS = 10;

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return fail(405, "Método no permitido.");

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase service role environment variables.");
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const db = leadWorkflowDb(supabase);

        const callerOrResponse = await resolveCaller(supabase, req);
        if (callerOrResponse instanceof Response) return callerOrResponse;
        const caller = callerOrResponse;
        const body = await req.json().catch(() => ({} as UnknownRecord)) as UnknownRecord;
        const action = cleanText(body.action);
        const viewingAs = caller.isPlatformAdmin;
        const actingForHeader = req.headers.get(ACTING_FOR_HEADER);

        const audit = (name: string) => ({
            supabase,
            source: "lead-workflow-api",
            action: name,
            organizationId: caller.organizationId,
            actorUserId: caller.userId,
            actorRole: caller.isPlatformAdmin ? "platform_admin" : caller.role,
        });

        // Simplia solo registra a nombre de un administrador activo (2026-12-27, `ACTING_FOR_ROLES`).
        const actingForIsActiveAdmin = async () => {
            const actingFor = parseActingForHeader(actingForHeader);
            return actingFor ? await isActiveLeadAdmin(supabase, caller.organizationId, actingFor) : false;
        };

        /** A nombre de quién cuenta lo que se hace sobre este lead (ver `decideLeadActorForLead`). */
        const decideActor = async (ownerUserId: string | null) =>
            decideLeadActorForLead({
                realUserId: caller.userId,
                isPlatformAdmin: caller.isPlatformAdmin,
                viewingAs,
                actingForHeader,
                actingForIsActiveAdmin: await actingForIsActiveAdmin(),
                isLeadWrite: true,
                callerIsLeadAdmin: caller.isLeadAdmin,
                leadOwnerUserId: ownerUserId,
                leadOwnerIsActiveMember: await isActiveMember(supabase, caller.organizationId, ownerUserId),
            });

        const chatwootAccess = async (): Promise<ChatwootConversationAccess | Response> =>
            (await resolveOrganizationChatwootAccess(db, caller.organizationId))
                ?? fail(409, "Este negocio todavía no tiene Chatwoot conectado.");

        // ===== Lista y conteo de aprobaciones =========================================================
        if (action === "list_approvals") {
            const statusFilter = cleanText(body.status) || "pending";
            const category = cleanText(body.category);
            const limit = Math.min(Math.max(Math.trunc(Number(body.limit)) || 50, 1), PAGE_MAX);
            const offset = Math.max(Math.trunc(Number(body.offset)) || 0, 0);
            let query = db.from("lead_approval_requests")
                .select("*", { count: "exact" })
                .eq("organization_id", caller.organizationId)
                .order("created_at", { ascending: false })
                .range(offset, offset + limit - 1);
            if (statusFilter !== "all") {
                if (!["pending", "approved", "rejected", "obsolete"].includes(statusFilter)) return fail(400, "Estado inválido.");
                query = query.eq("status", statusFilter);
            }
            if (category) {
                if (!isApprovalCategory(category)) return fail(400, "Categoría inválida.");
                query = query.in("type", approvalTypesOfCategory(category));
            }
            // Un asesor solo ve lo que pidió él; el administrador ve todo el negocio.
            if (!caller.isLeadAdmin) query = query.eq("requester_user_id", caller.userId);
            const { data, count, error } = await query;
            if (error) throw new Error(error.message);
            const rows = (data || []) as ApprovalRow[];
            const memberIds = [...new Set(rows.flatMap((row) => [
                row.requester_user_id,
                row.decided_by,
                cleanText(row.payload?.targetUserId) || null,
                ...(Array.isArray(row.payload?.responsibleIds) ? (row.payload!.responsibleIds as unknown[]).map(cleanText) : []),
            ]).filter((id): id is string => isUuid(id)))];
            const names = new Map<string, string>();
            if (memberIds.length) {
                const { data: profiles } = await supabase.from("user_profiles").select("id, display_name, email").in("id", memberIds);
                for (const profile of profiles || []) {
                    names.set(profile.id, cleanText(profile.display_name) || cleanText(profile.email).split("@")[0] || "Persona");
                }
            }
            // Lo fechado conserva el nombre de su momento (decisión del dueño, 2026-12-22): quien pidió, a la fecha de la
            // solicitud; quien decidió, a la de la decisión. Sin historia (o si la lectura falla), el nombre de hoy.
            const { data: identityRows } = memberIds.length
                ? await supabase.rpc("organization_member_identity_history", { p_organization_id: caller.organizationId })
                : { data: [] };
            const identityIndex = indexMemberIdentityHistory((identityRows || []).map((identity) => ({
                userId: identity.user_id,
                displayName: identity.display_name,
                email: identity.email,
                validFrom: identity.valid_from,
                validTo: identity.valid_to,
            })));
            // Cada persona se nombra por su grupo («Operador 1», decisión del dueño, 2026-12-23); sin grupo, el nombre
            // de su momento.
            const groupNames = memberIds.length ? await memberGroupNames(supabase, caller.organizationId) : new Map<string, string>();
            const nameAt = (userId: unknown, at: string | null): string | null =>
                isUuid(userId)
                    ? groupNames.get(userId as string) ?? memberNameAt(identityIndex, userId as string, at, names.get(userId as string) ?? null)
                    : null;
            const conversationIds = [...new Set(rows.map((row) => row.conversation_id).filter((id): id is string => Boolean(id) && CHATWOOT_CONVERSATION.test(id!)))];
            const leads = new Map<string, { name: string | null; contact: string | null }>();
            if (conversationIds.length) {
                const { data: conversations } = await supabase.schema("cw").from("conversations_current_v2")
                    .select("chatwoot_conversation_id, nombre_completo, celular, correo")
                    .eq("organization_id", caller.organizationId)
                    .in("chatwoot_conversation_id", conversationIds.map(Number));
                for (const conversation of conversations || []) {
                    leads.set(String(conversation.chatwoot_conversation_id), {
                        name: cleanText(conversation.nombre_completo) || null,
                        contact: cleanText(conversation.celular) || cleanText(conversation.correo) || null,
                    });
                }
            }
            const items = rows.map((row) => {
                const type = isApprovalType(row.type) ? row.type : null;
                const payload = row.payload ?? {};
                const lead = row.conversation_id ? leads.get(row.conversation_id) : undefined;
                return {
                    id: row.id,
                    type: row.type,
                    typeLabel: type ? approvalTypeLabel(type) : row.type,
                    category: type ? APPROVAL_CATEGORY_OF_TYPE[type] : null,
                    categoryLabel: type ? approvalCategoryLabel(APPROVAL_CATEGORY_OF_TYPE[type]) : null,
                    status: row.status,
                    conversationId: row.conversation_id,
                    leadName: lead?.name ?? null,
                    leadContact: lead?.contact ?? null,
                    requesterUserId: row.requester_user_id,
                    requesterName: nameAt(row.requester_user_id, row.created_at),
                    // Solo lo que la pantalla necesita: el destino, el monto y la fecha. Nunca datos del cliente.
                    detail: {
                        targetUserId: isUuid(payload.targetUserId) ? payload.targetUserId : null,
                        targetName: nameAt(payload.targetUserId, row.created_at),
                        amount: typeof payload.amount === "number" ? payload.amount : null,
                        eventDate: typeof payload.eventDate === "string" ? payload.eventDate : null,
                        note: typeof payload.note === "string" ? payload.note : null,
                    },
                    // Una venta manual o una importación: cuántas filas, a quién se asignan y las primeras filas.
                    bulk: isBulkType(row.type)
                        ? {
                            rowCount: bulkRowsOf(payload).length,
                            totalAmount: typeof payload.totalAmount === "number" ? payload.totalAmount : null,
                            responsibleNames: (Array.isArray(payload.responsibleIds) ? (payload.responsibleIds as unknown[]) : [])
                                .map((id) => nameAt(id, row.created_at))
                                .filter((name): name is string => Boolean(name)),
                            rows: bulkRowsOf(payload).slice(0, BULK_PREVIEW_ROWS).map((bulkRow) => ({
                                name: cleanText(bulkRow.fullName) || null,
                                amount: typeof bulkRow.amount === "number" ? bulkRow.amount : null,
                                date: cleanText(bulkRow.saleDate) || cleanText(bulkRow.lastInteraction) || null,
                                channel: cleanText(bulkRow.channel) || null,
                                responsibleName: nameAt(bulkRow.responsibleUserId, row.created_at),
                            })),
                            result: isRecord(payload.result) ? payload.result : null,
                        }
                        : null,
                    decidedByName: nameAt(row.decided_by, row.decided_at),
                    decidedAt: row.decided_at,
                    decisionReason: row.decision_reason,
                    createdAt: row.created_at,
                };
            });
            return jsonResponse({ ok: true, items, total: count ?? items.length, limit, offset });
        }

        if (action === "approval_counts") {
            let query = db.from("lead_approval_requests")
                .select("type")
                .eq("organization_id", caller.organizationId)
                .eq("status", "pending");
            if (!caller.isLeadAdmin) query = query.eq("requester_user_id", caller.userId);
            const { data, error } = await query;
            if (error) throw new Error(error.message);
            const byCategory = Object.fromEntries(APPROVAL_CATEGORIES.map((category) => [category, 0])) as Record<ApprovalCategory, number>;
            for (const row of (data || []) as Array<{ type: string }>) {
                if (isApprovalType(row.type)) byCategory[APPROVAL_CATEGORY_OF_TYPE[row.type]] += 1;
            }
            // Las solicitudes de apagarse viven en su propia tabla y hoy las ve solo el administrador.
            if (caller.isLeadAdmin) {
                const { count } = await supabase.from("lead_availability_requests")
                    .select("id", { count: "exact", head: true })
                    .eq("organization_id", caller.organizationId)
                    .eq("status", "pending");
                byCategory.disponibilidad += count ?? 0;
            }
            const total = Object.values(byCategory).reduce((sum, value) => sum + value, 0);
            return jsonResponse({
                ok: true,
                scope: caller.isLeadAdmin ? "all" : "mine",
                total,
                byCategory,
            });
        }

        // ===== Seguimiento automático desde el Historial ==============================================
        // `followup_eligibility` explica si se puede inscribir y por qué (también desde «Resuelto», antes de que el
        // lead esté en el Historial); `enroll_followup` inscribe a un lead que YA está en el Historial.
        if (action === "followup_eligibility" || action === "enroll_followup") {
            if (!caller.isLeadAdmin && !caller.isAdvisor) return fail(403, "Tu rol no puede gestionar leads.");
            const conversationId = cleanText(body.conversationId);
            if (!CHATWOOT_CONVERSATION.test(conversationId)) return fail(400, "Falta la conversación.");
            const { data: entry } = await db.from("lead_history_entries")
                .select("id, owner_user_id, exit_label")
                .eq("organization_id", caller.organizationId)
                .eq("conversation_id", conversationId)
                .is("returned_at", null)
                .maybeSingle();
            const entryOwner = (entry?.owner_user_id as string | null | undefined) ?? null;
            if (!caller.isLeadAdmin) {
                // Un asesor solo mira o inscribe lo suyo: su entrada del Historial o un lead que tiene asignado.
                let isMine = Boolean(entry) && entryOwner === caller.userId;
                if (!entry) {
                    const { data: assignment } = await supabase.from("lead_assignments")
                        .select("assigned_user_id")
                        .eq("organization_id", caller.organizationId)
                        .eq("conversation_id", conversationId)
                        .eq("status", "open")
                        .maybeSingle();
                    isMine = assignment?.assigned_user_id === caller.userId;
                }
                if (!isMine) return fail(403, "Ese lead lo atiende otra persona.");
            }

            if (action === "followup_eligibility") {
                // Del Historial rige la etiqueta de la entrada; desde «Resuelto», la que se va a elegir.
                const label = entry ? String(entry.exit_label) : cleanText(body.label) || null;
                const { eligibility } = await evaluateFollowupForLead(db, caller.organizationId, conversationId, label);
                return jsonResponse({ ok: true, inHistory: Boolean(entry), ...followupView(eligibility) });
            }

            if (!entry) return fail(409, "El lead tiene que estar en el Historial para inscribirlo en el seguimiento automático.");
            const decided = await decideActor(entryOwner);
            if (!decided.ok) {
                return fail(decided.status, decided.error, { code: decided.status === 409 ? "acting_for_required" : "acting_for_invalid" });
            }
            return await auditedAction(audit("lead_enroll_followup"), async () => {
                const evaluation = await evaluateFollowupForLead(db, caller.organizationId, conversationId, String(entry.exit_label));
                if (!evaluation.eligibility.canEnroll) {
                    return {
                        response: fail(409, [evaluation.eligibility.headline, ...evaluation.eligibility.reasons].join(" "), {
                            code: "followup_not_eligible",
                            ...followupView(evaluation.eligibility),
                        }),
                        resourceType: "lead",
                        resourceId: conversationId,
                    };
                }
                const enrollmentId = await enrollFollowup(db, {
                    organizationId: caller.organizationId,
                    conversationId,
                    evaluation,
                    enrolledBy: decided.actorUserId,
                    ownerUserId: decided.creditedUserId,
                    onBehalfOfUserId: decided.onBehalfOfUserId,
                });
                return {
                    response: jsonResponse({ ok: true, enrollmentId, ...followupView(evaluation.eligibility) }),
                    resourceType: "lead",
                    resourceId: conversationId,
                    onBehalfOfUserId: decided.onBehalfOfUserId,
                    newValue: { etiqueta: String(entry.exit_label), recordatorios: evaluation.eligibility.steps.filter((step) => step.status === "will_send").length },
                };
            });
        }

        // ===== Venta manual e importar leads (fase 7) ==================================================
        // Solo un administrador, y al momento (decisión del dueño, 2026-12-26): el asesor ve los botones con candado
        // y aquí recibe 403, sin guardar ni pedir nada. Las solicitudes que un asesor dejó pendientes antes de ese
        // cambio las sigue ejecutando `decide_approval` con el mismo código. Cada fila se valida en el servidor
        // aunque la pantalla ya lo haya hecho.
        if (action === "manual_sale" || action === "import_leads") {
            if (!caller.isLeadAdmin) return fail(403, LEAD_WORK_ADMIN_ONLY);
            const isImport = action === "import_leads";
            const rawRows = Array.isArray(body.rows) ? body.rows : [];
            const sizeProblem = assertBulkSize(rawRows);
            if (sizeProblem) return fail(400, sizeProblem);
            const decided = await decideActor(null);
            if (!decided.ok) {
                return fail(decided.status, decided.error, { code: decided.status === 409 ? "acting_for_required" : "acting_for_invalid" });
            }
            const actor: LeadActorIds = {
                actorUserId: decided.actorUserId,
                creditedUserId: decided.creditedUserId,
                onBehalfOfUserId: decided.onBehalfOfUserId,
            };
            const access = await chatwootAccess();
            if (access instanceof Response) return access;

            return await auditedAction(audit(isImport ? "lead_import_leads" : "lead_manual_sale"), async () => {
                const ports = createBulkPorts({ supabase, access, organizationId: caller.organizationId, actor });
                const callingCode = isImport ? await resolveImportCallingCode(supabase, caller.organizationId, body.defaultCallingCode) : "";
                const outcomes = isImport
                    ? await executeImportRows(ports, rawRows, { defaultCallingCode: callingCode })
                    : await executeManualSaleRows(ports, rawRows);
                const summary = summarizeBulkOutcomes(outcomes);
                // The saved sales go to Meta in a single call (not one per row).
                const metaSale = isImport ? null : await reportSalesToMeta(supabase, caller.organizationId, manualSaleEventInputs(outcomes, rawRows));
                return {
                    response: jsonResponse({ ok: true, mode: "direct", outcomes, summary, ...(metaSale ? { metaSale } : {}) }),
                    resourceType: "lead_bulk",
                    onBehalfOfUserId: actor.onBehalfOfUserId,
                    newValue: { filas: rawRows.length, ...summary },
                };
            });
        }

        // ===== Decidir una solicitud ==================================================================
        if (action === "decide_approval") {
            if (!caller.isLeadAdmin) return fail(403, "Solo un administrador puede decidir una solicitud.");
            const requestId = cleanText(body.requestId);
            const decision = cleanText(body.decision);
            if (!isUuid(requestId)) return fail(400, "Falta la solicitud.");
            if (decision !== "approve" && decision !== "reject") return fail(400, "La decisión es «approve» o «reject».");
            const reason = reasonOf(body.reason);

            const { data: found, error: findError } = await db.from("lead_approval_requests")
                .select("*")
                .eq("id", requestId)
                .eq("organization_id", caller.organizationId)
                .maybeSingle();
            if (findError) throw new Error(findError.message);
            if (!found) return fail(404, "No encontramos esa solicitud.");
            const request = found as ApprovalRow;
            if (request.status !== "pending") return fail(409, "Esa solicitud ya se resolvió.", { status: request.status });
            const type = isApprovalType(request.type) ? request.type : null;
            const payload = (request.payload ?? {}) as UnknownRecord;

            // Quién decide (decisión del dueño, 2026-12-27; TXT «Acciones dentro del sistema»): Simplia decide a nombre
            // del administrador que eligió en la banda. `decided_by` es ese administrador y quién pulsó de verdad queda
            // en `decided_actor_user_id`; Actividad dice «Simplia, en nombre de X». Sin elegir, 409 como cualquier
            // otra acción; un asesor en el encabezado, 403. Un administrador del negocio decide a su propio nombre.
            const decider = await decideActor(null);
            if (!decider.ok) {
                return fail(decider.status, decider.error, { code: decider.status === 409 ? "acting_for_required" : "acting_for_invalid" });
            }
            const decidedBy = decider.creditedUserId;
            const decidedActorUserId = decider.onBehalfOfUserId ? caller.userId : null;
            /** El registro de Actividad de la decisión: a nombre del administrador cuando decidió Simplia. */
            const asDecider = async (run: () => Promise<AuditedActionOutcome>): Promise<AuditedActionOutcome> => {
                const outcome = await run();
                return decider.onBehalfOfUserId ? { ...outcome, onBehalfOfUserId: decider.onBehalfOfUserId } : outcome;
            };

            /** `pending → estado`, una sola vez: dos administradores a la vez no la ejecutan dos veces. */
            const settle = async (next: ApprovalStatus, decisionReason: string | null): Promise<boolean> => {
                const { data: updated, error } = await db.from("lead_approval_requests")
                    .update({
                        status: next,
                        decided_by: decidedBy,
                        decided_actor_user_id: decidedActorUserId,
                        decided_at: new Date().toISOString(),
                        decision_reason: decisionReason,
                        updated_at: new Date().toISOString(),
                    })
                    .eq("id", request.id)
                    .eq("organization_id", caller.organizationId)
                    .eq("status", "pending")
                    .select("id");
                if (error) throw new Error(error.message);
                return (updated || []).length > 0;
            };

            const settledAuditValue = (extra: UnknownRecord = {}) => ({
                solicitud: request.id,
                tipo: request.type,
                solicitante: request.requester_user_id,
                ...extra,
            });

            if (decision === "reject") {
                return await auditedAction(audit("lead_approval_rejected"), () => asDecider(async () => {
                    if (!(await settle("rejected", reason))) {
                        return { response: fail(409, "Esa solicitud ya se resolvió."), resourceType: "lead", resourceId: request.conversation_id };
                    }
                    return {
                        response: jsonResponse({ ok: true, status: "rejected" }),
                        resourceType: "lead",
                        resourceId: request.conversation_id,
                        newValue: settledAuditValue({ motivo_indicado: Boolean(reason) }),
                    };
                }));
            }

            return await auditedAction(audit("lead_approval_decided"), () => asDecider(async () => {
                const conversationId = request.conversation_id;
                const approvalAction = type ? ACTION_OF_APPROVAL[type] : undefined;
                const markObsolete = async (why: string) => {
                    const settled = await settle("obsolete", why);
                    return {
                        response: settled
                            ? jsonResponse({ ok: true, status: "obsolete", reason: why })
                            : fail(409, "Esa solicitud ya se resolvió."),
                        resourceType: "lead",
                        resourceId: conversationId,
                        newValue: settledAuditValue({ ya_no_aplica: why }),
                    };
                };

                // Una venta manual o una importación: no son de un lead. Se ejecuta la carga guardada con el mismo
                // código que usa el administrador cuando lo hace directo.
                if (isBulkType(type)) {
                    const requesterId = request.requester_user_id;
                    if (!(await isActiveMember(supabase, caller.organizationId, requesterId))) {
                        return await markObsolete("La persona que lo pidió ya no está activa en el negocio.");
                    }
                    const bulkAccess = await chatwootAccess();
                    if (bulkAccess instanceof Response) return { response: bulkAccess };
                    const bulkRows = bulkRowsOf(payload);
                    if (bulkRows.length === 0) return await markObsolete("La solicitud no trae filas.");
                    if (!(await settle("approved", reason))) {
                        return { response: fail(409, "Esa solicitud ya se resolvió."), resourceType: "lead_bulk" };
                    }
                    // Lo que hace el administrador cuenta para quien lo pidió, y las filas van a su nombre.
                    const bulkActor: LeadActorIds = {
                        actorUserId: caller.userId,
                        creditedUserId: requesterId,
                        onBehalfOfUserId: requesterId === caller.userId ? null : requesterId,
                    };
                    const revertToPending = async () => {
                        await db.from("lead_approval_requests")
                            .update({ status: "pending", decided_by: null, decided_actor_user_id: null, decided_at: null, decision_reason: null, updated_at: new Date().toISOString() })
                            .eq("id", request.id)
                            .eq("status", "approved");
                    };
                    try {
                        const ports = createBulkPorts({ supabase, access: bulkAccess, organizationId: caller.organizationId, actor: bulkActor });
                        const outcomes = type === "import_leads"
                            ? await executeImportRows(ports, bulkRows, { defaultCallingCode: cleanText(payload.callingCode) })
                            : await executeManualSaleRows(ports, bulkRows);
                        if (hasRetryableFailure(outcomes)) {
                            // Algo técnico falló en alguna fila: vuelve a pendiente. Repetir es seguro (no duplica).
                            await revertToPending();
                            return {
                                response: fail(502, "No se pudieron guardar todas las filas. La solicitud sigue pendiente: vuelve a aprobarla en unos minutos."),
                                resourceType: "lead_bulk",
                                errorMessage: outcomes.filter((outcome) => outcome.status === "error").map((outcome) => outcome.reason).join(" | ").slice(0, 500),
                            };
                        }
                        const record: BulkResultRecord = buildBulkResultRecord(outcomes);
                        await db.from("lead_approval_requests")
                            .update({ payload: toJson({ ...payload, result: record }) })
                            .eq("id", request.id);
                        // Once the manual sale is approved, it goes to Meta just as if the admin had uploaded it.
                        const metaSale = type === "manual_sale"
                            ? await reportSalesToMeta(supabase, caller.organizationId, manualSaleEventInputs(outcomes, bulkRows))
                            : null;
                        return {
                            response: jsonResponse({ ok: true, status: "approved", summary: record.summary, problems: record.problems, ...(metaSale ? { metaSale } : {}) }),
                            resourceType: "lead_bulk",
                            onBehalfOfUserId: bulkActor.onBehalfOfUserId,
                            newValue: settledAuditValue({ filas: bulkRows.length, ...record.summary }),
                        };
                    } catch (error) {
                        await revertToPending();
                        throw error;
                    }
                }

                if (!type || !approvalAction || !conversationId || !CHATWOOT_CONVERSATION.test(conversationId)) {
                    return await markObsolete("Este tipo de solicitud todavía no se aprueba desde aquí.");
                }
                const access = await chatwootAccess();
                if (access instanceof Response) return { response: access };
                const state = await readLeadState(supabase, access, caller.organizationId, conversationId);
                if (!state) return await markObsolete("La conversación ya no existe en Chatwoot.");

                const requesterId = request.requester_user_id;
                if (!(await isActiveMember(supabase, caller.organizationId, requesterId))) {
                    return await markObsolete("La persona que lo pidió ya no está activa en el negocio.");
                }
                const targetUserId = isUuid(payload.targetUserId) ? payload.targetUserId : null;
                const revalidation = revalidateApproval(type, {
                    requesterUserId: requesterId,
                    ownerAtRequest: isUuid(payload.ownerAtRequest) ? payload.ownerAtRequest : null,
                    targetIsActiveMember: type === "send_to_advisor" || type === "history_send_to_advisor"
                        ? await isActiveMember(supabase, caller.organizationId, targetUserId)
                        : true,
                }, state.snapshot);
                if (!revalidation.valid) return await markObsolete(revalidation.reason);

                const params: PlanParams = {
                    creditedUserId: requesterId as string,
                    targetUserId,
                    fromHistory: leadInbox(state.snapshot) === "historial",
                    historyOwnerUserId: state.historyEntry?.ownerUserId ?? null,
                    amount: typeof payload.amount === "number" ? payload.amount : null,
                    eventDate: typeof payload.eventDate === "string" ? payload.eventDate : null,
                    responsibleName: await memberDisplayName(supabase, caller.organizationId, requesterId),
                };
                const plan = planLeadEffect(approvalAction, params);

                if (!(await settle("approved", reason))) {
                    return { response: fail(409, "Esa solicitud ya se resolvió."), resourceType: "lead", resourceId: conversationId };
                }
                // Lo que hace el administrador sobre el lead de un asesor cuenta para ese asesor.
                const actor: LeadActorIds = {
                    actorUserId: caller.userId,
                    creditedUserId: requesterId,
                    onBehalfOfUserId: requesterId === caller.userId ? null : requesterId,
                };
                try {
                    const result = await executeLeadPlan({
                        supabase, access, organizationId: caller.organizationId, conversationId, state, plan, actor,
                        assignmentOrigin: assignmentOriginForLeadAction(approvalAction),
                    });
                    // An approved sale is a sale: it goes to Meta with the amount and date the advisor requested.
                    const metaSale = approvalAction === "register_sale"
                        ? await reportSalesToMeta(supabase, caller.organizationId, [{ conversationId, amount: params.amount, saleDate: params.eventDate }])
                        : null;
                    // Un envío a otro asesor aprobado: quien lo recibe no lo pidió. Sin casilla, manda el ajuste del
                    // negocio (Ajustes → Notificaciones). Quien pide un lead para sí nunca recibe correo.
                    const emailNotice = (type === "send_to_advisor" || type === "history_send_to_advisor") && targetUserId
                        ? await sendLeadAssignedNotice({
                            db: supabase,
                            organizationId: caller.organizationId,
                            advisorUserId: targetUserId,
                            senderUserId: caller.userId,
                            senderName: await memberDisplayName(supabase, caller.organizationId, caller.userId).catch(() => null),
                            conversationIds: [conversationId],
                            notifyByEmail: null,
                            reason: "sent",
                            dashboardUrl: resolveAppBaseUrl(),
                        })
                        : null;
                    return {
                        response: jsonResponse({
                            ok: true,
                            status: "approved",
                            labels: result.labels,
                            assignedUserId: result.assignedUserId,
                            ...(metaSale ? { metaSale } : {}),
                            ...(emailNotice ? { emailNotice } : {}),
                        }),
                        resourceType: "lead",
                        resourceId: conversationId,
                        onBehalfOfUserId: actor.onBehalfOfUserId,
                        newValue: settledAuditValue({
                            etiqueta: plan.label,
                            asesor_destino: result.assignedUserId,
                            ...(emailNotice ? { aviso_por_correo: emailNotice } : {}),
                        }),
                    };
                } catch (error) {
                    // No se pudo aplicar: vuelve a pendiente para que se pueda reintentar.
                    await db.from("lead_approval_requests")
                        .update({ status: "pending", decided_by: null, decided_actor_user_id: null, decided_at: null, decision_reason: null, updated_at: new Date().toISOString() })
                        .eq("id", request.id)
                        .eq("status", "approved");
                    throw error;
                }
            }));
        }

        // ===== Datos migrados: reflejar el Historial en Chatwoot =====================================
        if (action === "sync_history_mirror") {
            if (!caller.isLeadAdmin) return fail(403, "Solo un administrador puede hacer esto.");
            const limit = Math.min(Math.max(Math.trunc(Number(body.limit)) || 20, 1), MIRROR_BATCH_MAX);
            return await auditedAction(audit("lead_sync_history_mirror"), async () => {
                const access = await chatwootAccess();
                if (access instanceof Response) return { response: access };
                const { data: pending, error } = await db.from("lead_history_entries")
                    .select("id, conversation_id, exit_label")
                    .eq("organization_id", caller.organizationId)
                    .is("returned_at", null)
                    .is("chatwoot_synced_at", null)
                    .order("closed_at", { ascending: true })
                    .limit(limit);
                if (error) throw new Error(error.message);
                let synced = 0;
                let failed = 0;
                const markSynced = async (id: string) => {
                    await db.from("lead_history_entries").update({ chatwoot_synced_at: new Date().toISOString() }).eq("id", id);
                };
                for (const entry of (pending || []) as Array<{ id: string; conversation_id: string; exit_label: string }>) {
                    try {
                        // Una conversación sin número real de Chatwoot (venta manual, importación) no tiene nada que reflejar.
                        if (!CHATWOOT_CONVERSATION.test(entry.conversation_id)) { await markSynced(entry.id); synced += 1; continue; }
                        const state = await readLeadState(supabase, access, caller.organizationId, entry.conversation_id);
                        if (state) {
                            await executeLeadPlan({
                                supabase, access, organizationId: caller.organizationId, conversationId: entry.conversation_id, state,
                                plan: planHistoryMirror(entry.exit_label),
                                actor: { actorUserId: caller.userId, creditedUserId: null, onBehalfOfUserId: null },
                            });
                        }
                        await markSynced(entry.id);
                        synced += 1;
                    } catch (entryError) {
                        failed += 1;
                        console.error("sync_history_mirror:", entry.conversation_id, errorMessage(entryError));
                    }
                }
                const { count: remaining } = await db.from("lead_history_entries")
                    .select("id", { count: "exact", head: true })
                    .eq("organization_id", caller.organizationId)
                    .is("returned_at", null)
                    .is("chatwoot_synced_at", null);
                return {
                    response: jsonResponse({ ok: true, synced, failed, remaining: remaining ?? 0 }),
                    resourceType: "lead_history",
                    newValue: { reflejadas: synced, con_error: failed, pendientes: remaining ?? 0 },
                };
            });
        }

        // ===== Una acción sobre un lead ==============================================================
        if (!isLeadWorkflowAction(action)) return fail(400, `Acción desconocida: ${action}`);
        if (!caller.isLeadAdmin && !caller.isAdvisor) return fail(403, "Tu rol no puede gestionar leads.");

        const conversationId = cleanText(body.conversationId);
        if (!CHATWOOT_CONVERSATION.test(conversationId)) return fail(400, "Falta la conversación.");

        const access = await chatwootAccess();
        if (access instanceof Response) return access;

        return await auditedAction(audit(AUDIT_ACTION[action]), async () => {
            let state: LeadStateRead | null;
            try {
                state = await readLeadState(supabase, access, caller.organizationId, conversationId);
            } catch (error) {
                if (chatwootProblem(error)) return { response: fail(502, "No pudimos leer la conversación en Chatwoot. Intenta de nuevo."), errorMessage: errorMessage(error) };
                throw error;
            }
            if (!state) return { response: fail(404, "Esa conversación ya no existe en Chatwoot.") };

            const route = decideLeadWorkflowRoute(action, caller, state.snapshot);
            if (route.kind === "denied") {
                return { response: fail(route.status, route.error), resourceType: "lead", resourceId: conversationId, errorMessage: route.error };
            }

            // Quién recibe, quién queda como responsable y los montos: se validan antes de tocar nada.
            const targetUserId = cleanText(body.targetUserId);
            if (TARGETED.includes(action)) {
                if (!isUuid(targetUserId) || !(await isActiveMember(supabase, caller.organizationId, targetUserId))) {
                    return { response: fail(400, "Elige a un asesor del equipo que esté activo.") };
                }
            }
            if (action === "resolve") {
                const problem = validateResolveInput({
                    label: body.label,
                    eventDate: body.eventDate,
                    eventTime: body.eventTime,
                    responsibleUserId: body.responsibleUserId,
                });
                if (problem) return { response: fail(400, problem) };
            }
            if (action === "register_sale") {
                const problem = validateSaleInput({ amount: body.amount, eventDate: body.eventDate });
                if (problem) return { response: fail(400, problem) };
            }
            const responsibleUserId = cleanText(body.responsibleUserId);
            if (responsibleUserId && !(isUuid(responsibleUserId) && await isActiveMember(supabase, caller.organizationId, responsibleUserId))) {
                return { response: fail(400, "El responsable tiene que ser un miembro activo del equipo.") };
            }

            const decided = await decideActor(state.snapshot.ownerUserId);
            if (!decided.ok) {
                return {
                    response: fail(decided.status, decided.error, { code: decided.status === 409 ? "acting_for_required" : "acting_for_invalid" }),
                    resourceType: "lead",
                    resourceId: conversationId,
                    errorMessage: decided.error,
                };
            }
            const actor: LeadActorIds = {
                actorUserId: decided.actorUserId,
                creditedUserId: decided.creditedUserId,
                onBehalfOfUserId: decided.onBehalfOfUserId,
            };
            const amount = action === "register_sale" ? parseSaleAmount(body.amount) : null;
            const eventDate = cleanText(body.eventDate) || null;
            const eventTime = cleanText(body.eventTime) || null;
            const note = reasonOf(body.note);
            const owner = state.snapshot.ownerUserId;

            // --- A aprobación: se guarda la solicitud y no se toca nada más ------------------------------
            if (route.kind === "approval") {
                const approvalType: ApprovalType = route.type;
                const requestPayload: UnknownRecord = {
                    ownerAtRequest: owner,
                    inbox: leadInbox(state.snapshot),
                    ...(isUuid(targetUserId) ? { targetUserId } : {}),
                    ...(amount !== null ? { amount } : {}),
                    ...(eventDate ? { eventDate } : {}),
                    ...(note ? { note } : {}),
                };
                const { data: created, error: insertError } = await db.from("lead_approval_requests")
                    .insert({
                        organization_id: caller.organizationId,
                        type: approvalType,
                        conversation_id: conversationId,
                        requester_user_id: actor.creditedUserId,
                        actor_user_id: actor.actorUserId,
                        on_behalf_of_user_id: actor.onBehalfOfUserId,
                        payload: requestPayload as Json,
                    })
                    .select("id")
                    .single();
                if (insertError) {
                    // Una sola pendiente por lead y tipo (índice parcial): repetir el clic no la duplica.
                    if (insertError.code === "23505") {
                        const { data: existing } = await db.from("lead_approval_requests")
                            .select("id")
                            .eq("organization_id", caller.organizationId)
                            .eq("conversation_id", conversationId)
                            .eq("type", approvalType)
                            .eq("status", "pending")
                            .maybeSingle();
                        return {
                            response: jsonResponse({ ok: true, mode: "approval", requestId: existing?.id ?? null, type: approvalType, alreadyPending: true }),
                            resourceType: "lead",
                            resourceId: conversationId,
                        };
                    }
                    throw new Error(insertError.message);
                }
                return {
                    response: jsonResponse({ ok: true, mode: "approval", requestId: created?.id ?? null, type: approvalType, alreadyPending: false }),
                    resourceType: "lead",
                    resourceId: conversationId,
                    onBehalfOfUserId: actor.onBehalfOfUserId,
                    newValue: {
                        pidio_aprobacion: approvalType,
                        solicitud: created?.id ?? null,
                        lead_asignado_a: owner,
                        asesor_destino: isUuid(targetUserId) ? targetUserId : null,
                    },
                };
            }

            // --- Directo ------------------------------------------------------------------------------------
            const responsibleId = isUuid(responsibleUserId) ? responsibleUserId : actor.creditedUserId;
            const params: PlanParams = {
                // «Resuelto» le cuenta al dueño del lead; la venta de Citas Agendadas, al responsable que se elija.
                creditedUserId: (action === "register_sale" || action === "mark_sale_lost" ? responsibleId : actor.creditedUserId) as string,
                targetUserId: isUuid(targetUserId) ? targetUserId : null,
                resolveLabel: action === "resolve" ? cleanText(body.label) : null,
                amount,
                eventDate,
                eventTime,
                responsibleName: await memberDisplayName(supabase, caller.organizationId, responsibleId),
                fromHistory: leadInbox(state.snapshot) === "historial",
                // Una venta o una cita que sale del Historial le cuenta a quien ya era su dueño.
                historyOwnerUserId: state.historyEntry?.ownerUserId ?? null,
            };
            if (action === "return_to_attend" && state.historyEntry?.ownerUserId
                && !(await isActiveMember(supabase, caller.organizationId, state.historyEntry.ownerUserId))) {
                // Su dueño ya no está activo: reparte con la escalera de siempre.
                params.historyOwnerUserId = null;
            }
            const plan = planLeadEffect(action, params);
            try {
                const result = await executeLeadPlan({
                    supabase, access, organizationId: caller.organizationId, conversationId, state, plan, actor,
                    // Where the assignment comes from, for the advisor reminder (`_shared/assignment-origin.ts`).
                    assignmentOrigin: assignmentOriginForLeadAction(action),
                });
                // The sale goes to Meta from here, with the amount and date of THIS sale (the conversation row
                // still holds the previous sale's until the webhook arrives).
                const metaSale = action === "register_sale"
                    ? await reportSalesToMeta(supabase, caller.organizationId, [{ conversationId, amount, saleDate: eventDate }])
                    : null;
                // «Resuelto» con «solicita información» o «interesado» puede pedir el seguimiento automático. La
                // resolución ya quedó hecha: si no se puede inscribir, se dice por qué y el lead queda en el Historial.
                let followup: Record<string, unknown> | null = null;
                if (action === "resolve" && body.enrollFollowup === true && isFollowupEnrollableLabel(plan.label)) {
                    try {
                        const evaluation = await evaluateFollowupForLead(db, caller.organizationId, conversationId, plan.label);
                        const enrollmentId = evaluation.eligibility.canEnroll
                            ? await enrollFollowup(db, {
                                organizationId: caller.organizationId,
                                conversationId,
                                evaluation,
                                enrolledBy: actor.actorUserId,
                                ownerUserId: actor.creditedUserId,
                                onBehalfOfUserId: actor.onBehalfOfUserId,
                            })
                            : null;
                        followup = { enrolled: Boolean(enrollmentId), ...followupView(evaluation.eligibility) };
                    } catch (followupError) {
                        console.error("lead-workflow-api: inscribir en el seguimiento (no bloqueante):", errorMessage(followupError));
                        followup = {
                            enrolled: false,
                            eligible: false,
                            canEnroll: false,
                            deliveryAvailable: false,
                            headline: "El lead quedó resuelto, pero no pudimos inscribirlo.",
                            reasons: ["Puedes inscribirlo después desde el Historial."],
                            steps: [],
                        };
                    }
                }
                // «Avisarle por correo» (2026-12-26): solo al asesor que recibe el lead, si quien envía lo dejó
                // marcada. Un fallo del correo no deshace el envío: se devuelve y la pantalla lo dice.
                let emailNotice: LeadNoticeOutcome | null = null;
                if (TARGETED.includes(action) && isUuid(targetUserId)) {
                    emailNotice = await sendLeadAssignedNotice({
                        db: supabase,
                        organizationId: caller.organizationId,
                        advisorUserId: targetUserId,
                        senderUserId: caller.userId,
                        senderName: await memberDisplayName(supabase, caller.organizationId, caller.userId).catch(() => null),
                        conversationIds: [conversationId],
                        notifyByEmail: typeof body.notifyByEmail === "boolean" ? body.notifyByEmail : null,
                        reason: "sent",
                        dashboardUrl: resolveAppBaseUrl(),
                    });
                }
                return {
                    response: jsonResponse({
                        ok: true,
                        mode: "direct",
                        ...(emailNotice ? { emailNotice } : {}),
                        ...(followup ? { followup } : {}),
                        ...(metaSale ? { metaSale } : {}),
                        labels: result.labels,
                        assignedUserId: result.assignedUserId,
                        historyEntryId: result.historyEntryId,
                        conversationResolved: result.chatwootResolved,
                        conversationReopened: result.chatwootReopened,
                    }),
                    resourceType: "lead",
                    resourceId: conversationId,
                    onBehalfOfUserId: actor.onBehalfOfUserId,
                    previousValue: { etiquetas: state.live.labels, lead_asignado_a: owner },
                    newValue: {
                        etiqueta: plan.label,
                        lead_asignado_a: result.assignedUserId ?? (plan.assignment.kind === "close" ? null : owner),
                        resolvio_conversacion: result.chatwootResolved || (plan.conversation === "resolve" && resolvesConversation(plan.label)),
                        // Solo el monto y las fechas que el asesor escribió; nunca datos del cliente.
                        ...(amount !== null ? { monto: amount } : {}),
                        ...(eventDate ? { fecha: eventDate } : {}),
                        ...(followup?.enrolled === true ? { inscrito_en_seguimiento: true } : {}),
                        ...(emailNotice ? { aviso_por_correo: emailNotice } : {}),
                    },
                };
            } catch (error) {
                if (chatwootProblem(error)) {
                    return {
                        response: fail(502, "No pudimos actualizar la conversación en Chatwoot. Intenta de nuevo."),
                        resourceType: "lead",
                        resourceId: conversationId,
                        errorMessage: errorMessage(error),
                    };
                }
                throw error;
            }
        });
    } catch (error) {
        console.error("lead-workflow-api:", errorMessage(error));
        return fail(500, "No se pudo completar la acción. Intenta de nuevo.");
    }
});
