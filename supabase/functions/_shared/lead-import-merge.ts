/**
 * Un lead importado que después escribe de verdad por un canal se UNE con su conversación real
 * (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5, «Importar leads»).
 *
 * La importación crea el lead SINTÉTICO: conversación e id de contacto negativos, sin mensajes, con `gestion_humana` y la
 * asignación del asesor elegido (`lead-bulk-executor.ts`, `createSyntheticLead`). Cuando esa persona escribe, Chatwoot
 * abre su conversación (id positivo) sin saber nada de la importación, y el lead quedaba dos veces: la sintética en
 * «Leads por atender» y la real en el Listado. Esta unión se hace en `chatwoot-label-webhook`, el único punto por el que
 * pasa cada conversación nueva:
 *
 *   1. Con el teléfono y el correo de la conversación real se buscan las importaciones que coinciden: PRIMERO por
 *      teléfono y después por correo, igual que la importación (`matchExistingLead`).
 *   2. La conversación real recibe lo que tenía la sintética: la etiqueta `gestion_humana`, el asesor y lo que trajo el
 *      Excel (resumen del historial, última interacción, cédula). Es el mismo traspaso que hace la importación sobre un
 *      lead que ya existía (`planLeadEffect('send_to_advisor')`), nunca etiquetas escritas a mano.
 *   3. Solo entonces se retira la sintética (`lead_import_retire_synthetic`). Si algo falla antes, no se pierde nada y el
 *      siguiente evento de esa conversación lo reintenta: todos los pasos son idempotentes.
 *
 * Reglas que protegen al asesor y a los KPI:
 *   - A una conversación que ya tiene dueño NO se le quita (como al importar sobre un lead existente); la sintética se
 *     retira igual, porque la persona ya está atendida y dejarla sería el duplicado que se quiere evitar.
 *   - Una sintética que ya está en el Historial (cita, venta…) no se toca: es evidencia cerrada y la conversación nueva
 *     entra como un lead nuevo, como cualquier cliente que vuelve.
 *   - Un asesor que ya no está activo no recibe el lead: se reparte con la escalera de siempre.
 *   - La venta manual también es sintética, pero es una venta cerrada del Historial de su responsable: no se une.
 *
 * La orquestación es pura y recibe sus accesos por `MergePorts` (`tests/features/leadImportMerge.test.mjs`);
 * `createMergePorts` es el adaptador sobre Supabase y Chatwoot, delgado a propósito.
 */
import type { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "./database.types.ts";
import type { ChatwootConversationAccess } from "./bot-labels.ts";
import { decideImportMove, phoneTail, resolveImportCallingCode } from "./lead-bulk-executor.ts";
import { IMPORT_ORIGIN_ATTRIBUTE, matchExistingLead, SOURCE_SYSTEM_IMPORT, type ExistingLeadCandidate } from "./lead-bulk-rules.ts";
import {
    executeLeadPlan,
    isActiveMember,
    leadWorkflowDb,
    readLeadState,
    type LeadStateRead,
} from "./lead-workflow-executor.ts";
import { planLeadEffect, type LeadEffectPlan, type LeadWorkflowSnapshot } from "./lead-workflow-rules.ts";
import { normalizePhoneE164 } from "./phone.ts";

type SupabaseClient = ReturnType<typeof createClient<Database>>;
type UnknownRecord = Record<string, unknown>;

const text = (value: unknown): string => String(value ?? "").trim();
const isRecord = (value: unknown): value is UnknownRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Teléfonos y correos con los que la conversación real se reconoce (todos tal como llegaron de Chatwoot). */
export interface RealLeadIdentity {
    phones: string[];
    emails: string[];
}

/** Lo que Chatwoot conoce de la persona: el contacto (`phone_number`, `email`) y lo que el asistente capturó (`celular`, `correo`). */
export const realLeadIdentity = (
    sender: unknown,
    capturedAttributes: unknown,
): RealLeadIdentity => {
    const contact = isRecord(sender) ? sender : {};
    const captured = isRecord(capturedAttributes) ? capturedAttributes : {};
    const unique = (values: unknown[]): string[] => [...new Set(values.map(text).filter(Boolean))];
    return {
        phones: unique([contact.phone_number, captured.celular]),
        emails: unique([contact.email, captured.correo]).map((email) => email.toLowerCase()),
    };
};

/** Un lead importado que sigue sintético (`public.lead_import_merge_candidates`). */
export interface SyntheticImport extends ExistingLeadCandidate {
    ownerUserId: string | null;
    historyOpen: boolean;
    summary: string | null;
    lastInteraction: string | null;
    cedula: string | null;
    /** El producto de una carga «por producto» (atributo o `product_value` de su asignación); nulo si no tiene. */
    product: string | null;
}

/**
 * Lo que la sintética trajo del Excel y la conversación real no tiene. Nada de esto es del cliente en Chatwoot. El
 * producto de una carga «por producto» pasa solo si la real no tiene uno (Codex, PR #187): el del asistente manda. La
 * marca de origen va siempre: sin ella, una importación sin resumen dejaba de reconocerse al unirse (Codex, PR #188).
 */
export const carriedAttributes = (
    synthetic: Pick<SyntheticImport, "summary" | "lastInteraction" | "cedula"> & { product?: string | null },
    realProduct: string | null = null,
): Record<string, string> => {
    const attributes: Record<string, string> = { [IMPORT_ORIGIN_ATTRIBUTE]: SOURCE_SYSTEM_IMPORT };
    if (synthetic.summary) attributes.resumen_historial = synthetic.summary;
    if (synthetic.lastInteraction) attributes.ultima_interaccion = synthetic.lastInteraction;
    if (synthetic.cedula) attributes.cedula = synthetic.cedula;
    if (synthetic.product && !realProduct) attributes.producto = synthetic.product;
    return attributes;
};

/**
 * El traspaso a «Leads por atender» de la conversación real: el de un lead importado que ya existía, más lo que trajo
 * el Excel. Sin un asesor activo no se inventa uno: se reparte con la escalera de siempre (`assign_auto`).
 */
export const planMergeIntoReal = (args: {
    snapshot: LeadWorkflowSnapshot;
    ownerUserId: string | null;
    ownerIsActive: boolean;
    fromHistory: boolean;
    carried: Record<string, string>;
}): LeadEffectPlan => {
    const owner = args.ownerIsActive ? args.ownerUserId : null;
    const plan = planLeadEffect("send_to_advisor", {
        targetUserId: owner,
        creditedUserId: owner ?? "",
        fromHistory: args.fromHistory,
        historyOwnerUserId: args.snapshot.ownerUserId,
    });
    return {
        ...plan,
        assignment: owner ? plan.assignment : { kind: "assign_auto" },
        attributes: { ...plan.attributes, ...args.carried },
    };
};

export interface MergePorts {
    findSynthetic(phoneTails: string[], emails: string[]): Promise<SyntheticImport[]>;
    /** Dónde está hoy la conversación real. `null` = Chatwoot no la devuelve ahora. */
    inspectReal(): Promise<LeadWorkflowSnapshot | null>;
    /** El producto que la conversación real ya tiene (atributo `producto` del contacto); se pide después de `inspectReal`. */
    realProduct(): string | null;
    isActiveMember(userId: string): Promise<boolean>;
    /**
     * Aplica el plan sobre la conversación real (Chatwoot y base). `productHint`: el producto del lead (el de la real o,
     * sin él, el de la importación), para que el reparto automático elija entre quienes lo tienen (Codex, PR #187).
     */
    moveReal(plan: LeadEffectPlan, ownerUserId: string | null, productHint: string | null): Promise<void>;
    /** Retira la sintética. `false` = no había nada que retirar. */
    retireSynthetic(syntheticConversationId: number): Promise<boolean>;
    /** Código de país que completa un teléfono local; solo se pide si hay con qué cruzar. */
    callingCode(): Promise<string>;
}

export type MergeOutcome =
    | { action: "none"; reason: "no_identity" | "no_match" | "real_unavailable" }
    /** La sintética sigue en el Historial: evidencia cerrada, no se toca. */
    | { action: "kept"; reason: "history"; syntheticConversationId: number }
    | {
        action: "merged";
        syntheticConversationId: number;
        by: "phone" | "email";
        /** `moved`: la conversación real recibió el lead. `real_owned`: ya tenía dueño o cita y no se le tocó. */
        result: "moved" | "real_owned";
        retired: boolean;
    };

/**
 * Cruza una conversación real con las importaciones sintéticas y las une. Devuelve qué hizo; nunca lanza por «no hay
 * nada que unir». Un fallo técnico de un puerto sí lanza: la sintética se conserva y el siguiente evento reintenta.
 */
export const mergeImportedLead = async (ports: MergePorts, identity: RealLeadIdentity): Promise<MergeOutcome> => {
    const phoneTails = [...new Set(identity.phones.map((phone) => phoneTail(phone)).filter((tail) => tail.length === 8))];
    const emails = [...new Set(identity.emails)];
    if (!phoneTails.length && !emails.length) return { action: "none", reason: "no_identity" };

    const candidates = await ports.findSynthetic(phoneTails, emails);
    if (!candidates.length) return { action: "none", reason: "no_match" };

    const callingCode = (await ports.callingCode()).replace(/\D/g, "");
    const toE164 = (raw: string): string | null => {
        const result = normalizePhoneE164(raw, callingCode);
        return result.ok ? result.e164 : null;
    };
    // Primero por teléfono (cada uno de los de la persona) y solo si ninguno coincide, por correo.
    let match: ReturnType<typeof matchExistingLead> = null;
    for (const phone of identity.phones) {
        const e164 = toE164(phone);
        if (e164) match = match ?? matchExistingLead({ phoneE164: e164, email: null }, candidates, toE164);
    }
    for (const email of identity.emails) {
        match = match ?? matchExistingLead({ phoneE164: null, email }, candidates, toE164);
    }
    if (!match) return { action: "none", reason: "no_match" };
    const synthetic = match.candidate as SyntheticImport;

    if (synthetic.historyOpen) return { action: "kept", reason: "history", syntheticConversationId: synthetic.conversationId };

    const snapshot = await ports.inspectReal();
    if (!snapshot) return { action: "none", reason: "real_unavailable" };

    const decision = decideImportMove(snapshot, synthetic.ownerUserId ?? "");
    let result: "moved" | "real_owned" = "real_owned";
    if (decision.move) {
        const ownerIsActive = synthetic.ownerUserId ? await ports.isActiveMember(synthetic.ownerUserId) : false;
        const realProduct = ports.realProduct();
        const plan = planMergeIntoReal({
            snapshot,
            ownerUserId: synthetic.ownerUserId,
            ownerIsActive,
            fromHistory: decision.fromHistory,
            carried: carriedAttributes(synthetic, realProduct),
        });
        await ports.moveReal(plan, ownerIsActive ? synthetic.ownerUserId : null, realProduct ?? synthetic.product ?? null);
        result = "moved";
    }
    const retired = await ports.retireSynthetic(synthetic.conversationId);
    return { action: "merged", syntheticConversationId: synthetic.conversationId, by: match.by, result, retired };
};

// --- Adaptador sobre Supabase y Chatwoot ------------------------------------------------------------------

export interface MergeContext {
    supabase: SupabaseClient;
    organizationId: string;
    conversationId: number;
    /** Solo se resuelve cuando de verdad hay algo que escribir en Chatwoot. */
    getAccess: () => Promise<ChatwootConversationAccess | null>;
}

export const createMergePorts = (context: MergeContext): MergePorts => {
    const { supabase, organizationId, conversationId, getAccess } = context;
    const db = leadWorkflowDb(supabase);
    const realId = String(conversationId);
    let access: ChatwootConversationAccess | null = null;
    let state: LeadStateRead | null = null;

    return {
        async findSynthetic(phoneTails, emails) {
            const { data, error } = await db.rpc("lead_import_merge_candidates", {
                p_organization_id: organizationId,
                p_phone_tails: phoneTails,
                p_emails: emails,
            });
            if (error) throw new Error(error.message);
            return ((data || []) as UnknownRecord[]).map((row): SyntheticImport => ({
                conversationId: Number(row.conversation_id),
                contactId: row.contact_id === null || row.contact_id === undefined ? null : Number(row.contact_id),
                phone: row.phone === null || row.phone === undefined ? null : text(row.phone),
                email: row.email === null || row.email === undefined ? null : text(row.email),
                ownerUserId: row.owner_user_id ? text(row.owner_user_id) : null,
                historyOpen: row.history_open === true,
                summary: row.summary ? text(row.summary) : null,
                lastInteraction: row.last_interaction ? text(row.last_interaction) : null,
                cedula: row.cedula ? text(row.cedula) : null,
                product: row.product ? text(row.product) : null,
            }));
        },

        async inspectReal() {
            access = await getAccess();
            if (!access) return null;
            state = await readLeadState(supabase, access, organizationId, realId);
            return state ? state.snapshot : null;
        },

        isActiveMember: (userId) => isActiveMember(supabase, organizationId, userId),

        realProduct: () => text(state?.live.contactAttributes.producto) || null,

        async moveReal(plan, ownerUserId, productHint) {
            if (!access || !state) throw new Error("La conversación real no se leyó antes de moverla.");
            const product = text(productHint);
            await executeLeadPlan({
                supabase, access, organizationId, conversationId: realId, state, plan,
                // El sistema actúa: no hay una persona que haya pulsado nada.
                actor: { actorUserId: null, creditedUserId: ownerUserId, onBehalfOfUserId: null },
                // Came in an Excel import (advisor reminder, `_shared/assignment-origin.ts`).
                assignmentOrigin: "followup_queue",
                // Sin asesor activo (`assign_auto`), el reparto elige con el producto del lead, como el asistente.
                productHint: product || null,
            });
            // Con el asesor de la importación (`assign`), `lead_workflow_assign` no guarda producto: se deja en la
            // asignación, como en la sintética (`lead-bulk-executor.ts`), si nadie le puso uno. Mejor esfuerzo.
            if (product) {
                const { error } = await db.from("lead_assignments")
                    .update({ product_value: product })
                    .eq("organization_id", organizationId)
                    .eq("conversation_id", realId)
                    .eq("status", "open")
                    .is("product_value", null);
                if (error) console.error("No se pudo dejar el producto en la asignación del lead unido (no bloqueante):", error.message);
            }
        },

        async retireSynthetic(syntheticConversationId) {
            const { data, error } = await db.rpc("lead_import_retire_synthetic", {
                p_organization_id: organizationId,
                p_synthetic_conversation_id: syntheticConversationId,
                p_real_conversation_id: conversationId,
            });
            if (error) throw new Error(error.message);
            return data === true;
        },

        callingCode: () => resolveImportCallingCode(supabase, organizationId, ""),
    };
};

/**
 * El enganche del webhook: une la conversación real con su importación, si la hay. Mejor esfuerzo: nunca lanza ni hace
 * reintentar el webhook de sincronización (el siguiente evento de la conversación lo vuelve a intentar).
 */
export const mergeImportedLeadOnRealConversation = async (
    context: MergeContext & { identity: RealLeadIdentity },
): Promise<MergeOutcome | null> => {
    if (!Number.isFinite(context.conversationId) || context.conversationId <= 0) return null;
    try {
        return await mergeImportedLead(createMergePorts(context), context.identity);
    } catch (error) {
        console.error("No se pudo unir el lead importado con su conversación (no bloqueante):", error instanceof Error ? error.message : String(error));
        return null;
    }
};
