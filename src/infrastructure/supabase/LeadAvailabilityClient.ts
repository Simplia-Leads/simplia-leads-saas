import { supabase } from '@/lib/supabase';
import { invokeAuthenticatedFunction } from '@/infrastructure/supabase/EdgeFunctionClient';
import type { RedistributionCandidate, RedistributionPlan } from '@/domain/assignment/redistribution';
import type { ImportCandidate } from '@/domain/assignment/importDistribution';
import { readLeadNoticeSummary, type LeadNoticeSummary } from '@/domain/lead/leadAssignmentNotice';

/**
 * Disponible / Ausente del asesor (docs/operacion/REPARTO_DE_LEADS_POR_PRODUCTO.md).
 *
 * - Prenderse: la RPC `set_my_lead_availability`, que solo toca `available` y solo la fila de quien llama.
 * - Apagarse (desde el 2026-12-01): ya no es directo. El asesor envía una solicitud y un administrador la aprueba
 *   eligiendo a quién pasan sus «Leads por atender». Todo eso va por la Edge Function `lead-availability-api`.
 */
const FUNCTION_NAME = 'lead-availability-api';

type ActionResponse = { ok: boolean; error?: string };

export interface AvailabilityRequestRecord {
    id: string;
    status: 'pending' | 'approved' | 'rejected' | 'cancelled';
    note: string | null;
    requested_at: string;
    decided_at: string | null;
    decision_note: string | null;
}

export interface MyAvailabilityStatus {
    isAdvisor: boolean;
    available: boolean;
    pendingRequest: AvailabilityRequestRecord | null;
    lastDecision: AvailabilityRequestRecord | null;
}

export interface PendingAvailabilityRequest {
    id: string;
    userId: string;
    name: string;
    note: string | null;
    requestedAt: string;
    pendingLeads: number;
}

export interface RedistributionPreview {
    requestId: string | null;
    userId: string;
    name: string;
    leads: Array<{ conversationId: string; product: string | null }>;
    candidates: RedistributionCandidate[];
}

const ensureOk = <T extends ActionResponse>(result: T, fallback: string): T => {
    if (!result?.ok) throw new Error(result?.error || fallback);
    return result;
};

export async function fetchMyAvailabilityStatus(): Promise<MyAvailabilityStatus> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & MyAvailabilityStatus>(FUNCTION_NAME, { action: 'my_status' }),
        'No se pudo leer tu disponibilidad.',
    );
    return {
        isAdvisor: result.isAdvisor,
        available: result.available !== false,
        pendingRequest: result.pendingRequest ?? null,
        lastDecision: result.lastDecision ?? null,
    };
}

/** Prenderse. Apagar ya no se puede por aquí: la RPC lo rechaza y hay que pedirlo (`requestLeadUnavailability`). */
export async function setMyLeadAvailableAgain(organizationId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('set_my_lead_availability', {
        p_organization_id: organizationId,
        p_available: true,
    });
    if (error) throw new Error(error.message);
    return (data as { available?: boolean } | null)?.available !== false;
}

export async function requestLeadUnavailability(note: string): Promise<{ pendingLeads: number }> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & { pendingLeads?: number }>(FUNCTION_NAME, { action: 'request_off', note }),
        'No se pudo enviar la solicitud.',
    );
    return { pendingLeads: Number(result.pendingLeads ?? 0) };
}

export async function cancelLeadUnavailabilityRequest(): Promise<void> {
    ensureOk(await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: 'cancel_request' }), 'No se pudo cancelar la solicitud.');
}

export async function listPendingAvailabilityRequests(): Promise<PendingAvailabilityRequest[]> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & { requests?: PendingAvailabilityRequest[] }>(FUNCTION_NAME, { action: 'list_pending' }),
        'No se pudieron leer las solicitudes.',
    );
    return result.requests ?? [];
}

/** Lo que tiene ese asesor por repartir y los candidatos, ya ordenados por recomendación. */
export async function fetchRedistributionPreview(target: { requestId?: string; userId?: string }): Promise<RedistributionPreview> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & {
            requestId: string | null;
            userId: string;
            name: string;
            preview?: { leads?: RedistributionPreview['leads']; candidates?: RedistributionCandidate[] };
        }>(FUNCTION_NAME, { action: 'preview', ...target }),
        'No se pudo preparar el reparto.',
    );
    return {
        requestId: result.requestId ?? null,
        userId: result.userId,
        name: result.name,
        leads: result.preview?.leads ?? [],
        candidates: (result.preview?.candidates ?? []).map((candidate) => ({
            ...candidate,
            weight: Number(candidate.weight),
            openLeads: Number(candidate.openLeads),
            covers: Number(candidate.covers),
            sharedProducts: Number(candidate.sharedProducts),
            products: candidate.products ?? [],
        })),
    };
}

/**
 * Aprueba (o, con `userId`, apaga desde Equipo): mueve los leads según el plan y deja al asesor Ausente.
 * `notifyByEmail` es la casilla «Avisarles por correo» (2026-12-26): un correo a cada asesor con sus leads.
 */
export async function approveAvailabilityRequest(
    target: { requestId?: string; userId?: string },
    plan: RedistributionPlan,
    note?: string,
    notifyByEmail?: boolean,
): Promise<{ moved: number; emailNotices: LeadNoticeSummary }> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & { result?: { moved?: number }; emailNotices?: unknown }>(FUNCTION_NAME, {
            action: 'approve', ...target, plan, note: note ?? '',
            ...(typeof notifyByEmail === 'boolean' ? { notifyByEmail } : {}),
        }),
        'No se pudo aprobar la solicitud.',
    );
    return { moved: Number(result.result?.moved ?? 0), emailNotices: readLeadNoticeSummary(result.emailNotices) };
}

export async function rejectAvailabilityRequest(requestId: string, note?: string): Promise<void> {
    ensureOk(
        await invokeAuthenticatedFunction<ActionResponse>(FUNCTION_NAME, { action: 'reject', requestId, note: note ?? '' }),
        'No se pudo rechazar la solicitud.',
    );
}

/**
 * Carga masiva de leads (2026-12-29): entre quiénes se reparte. Los mismos candidatos que el asistente; con producto, solo
 * quienes lo tienen. Solo lectura y solo para un administrador (la acción `import_pool`).
 */
export async function fetchImportDistributionPool(product?: string | null): Promise<ImportCandidate[]> {
    const result = ensureOk(
        await invokeAuthenticatedFunction<ActionResponse & { candidates?: ImportCandidate[] }>(FUNCTION_NAME, {
            action: 'import_pool',
            product: product?.trim() || null,
        }),
        'No se pudo leer el equipo para repartir.',
    );
    return (result.candidates ?? []).map((candidate) => ({
        userId: candidate.userId,
        name: candidate.name,
        weight: candidate.weight,
        openLeads: candidate.openLeads,
        products: Array.isArray(candidate.products) ? candidate.products.map(String) : [],
    }));
}
