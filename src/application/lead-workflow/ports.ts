import type { BulkRowOutcome, BulkSummary, ImportLeadRowInput, ManualSaleRowInput } from "@/domain/lead/leadBulkRules";
import type { MetaSaleOutcome } from "@/domain/lead/metaSaleNotice";
import type { LeadNoticeOutcome } from "@/domain/lead/leadAssignmentNotice";
import type {
    ApprovalCategory,
    ApprovalStatus,
    LeadWorkflowAction,
    ResolveLabel,
} from "@/domain/lead/leadWorkflowRules";

/**
 * Puerto de las acciones de bandejas y aprobaciones (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
 * Lo implementa `src/infrastructure/supabase/LeadWorkflowClient.ts` sobre la Edge Function `lead-workflow-api`.
 * Las pantallas llaman a un hook que usa este puerto; nunca a Supabase.
 */

/** Lo que cada acción de un lead puede llevar. Lo que sobra para una acción, el servidor lo ignora. */
export interface LeadActionInput {
    conversationId: string;
    /** `send_to_advisor`, `assign_from_listado` y `assign_follow_up`: a quién se le manda. */
    targetUserId?: string;
    /**
     * Las mismas tres acciones: la casilla «Avisarle por correo» (2026-12-26). Sin ella, el servidor usa el ajuste del
     * negocio; nunca le avisa a uno mismo.
     */
    notifyByEmail?: boolean;
    /** `resolve`: la etiqueta con la que sale del trabajo en curso. */
    label?: ResolveLabel;
    /** `YYYY-MM-DD`. Obligatoria al resolver con cita y al registrar una venta. */
    eventDate?: string;
    /** `HH:MM`. Obligatoria al resolver con cita. */
    eventTime?: string;
    /** Quien se lleva el crédito de la cita o la venta; vacío = quien lo registra. */
    responsibleUserId?: string;
    /** `register_sale`: el monto de la operación. */
    amount?: number;
    /** Un motivo o comentario, de hasta unos cientos de caracteres. */
    note?: string;
    /** `resolve` con «solicita información» o «interesado»: inscribir al lead en el seguimiento automático. */
    enrollFollowup?: boolean;
}

/** Un recordatorio del seguimiento automático y qué pasará con él. */
export interface FollowupStepView {
    key: "step_1" | "step_2";
    label: string;
    status: "will_send" | "already_sent" | "too_late" | "window_closes" | "no_message";
}

/**
 * Si un lead se puede inscribir en el seguimiento automático y, sobre todo, POR QUÉ SÍ O POR QUÉ NO. El servidor lo
 * arma (`followup-enrollment-rules.ts`) y la pantalla lo muestra tal cual.
 */
export interface FollowupEligibilityView {
    eligible: boolean;
    /** `eligible` y el envío desde el Historial está encendido: habilita el botón. */
    canEnroll: boolean;
    deliveryAvailable: boolean;
    headline: string;
    reasons: string[];
    steps: FollowupStepView[];
}

export type LeadActionResult =
    | {
        mode: "direct";
        labels: string[];
        assignedUserId: string | null;
        historyEntryId: string | null;
        conversationResolved: boolean;
        conversationReopened: boolean;
        /** Solo si se pidió inscribirlo al resolver: qué pasó con la inscripción. */
        followup: (FollowupEligibilityView & { enrolled: boolean }) | null;
        /** Sales only: what happened to the Meta event, which the server sends. */
        metaSale: MetaSaleOutcome | null;
        /** Al enviar un lead a un asesor: qué pasó con el correo de aviso. */
        emailNotice: LeadNoticeOutcome | null;
    }
    | {
        mode: "approval";
        requestId: string | null;
        type: string;
        /** `true` si ya había una solicitud abierta del mismo tipo para ese lead: no se duplica. */
        alreadyPending: boolean;
    };

export interface ApprovalListQuery {
    /** `pending` por defecto; `all` trae todos los estados. */
    status?: ApprovalStatus | "all";
    category?: ApprovalCategory;
    limit?: number;
    offset?: number;
}

export interface ApprovalItem {
    id: string;
    type: string;
    typeLabel: string;
    category: ApprovalCategory | null;
    categoryLabel: string | null;
    status: ApprovalStatus;
    conversationId: string | null;
    leadName: string | null;
    leadContact: string | null;
    requesterUserId: string | null;
    requesterName: string | null;
    detail: {
        targetUserId: string | null;
        targetName: string | null;
        amount: number | null;
        eventDate: string | null;
        note: string | null;
    };
    /** Solo en una venta manual o una importación: la carga que pidió el asesor. */
    bulk: ApprovalBulkDetail | null;
    decidedByName: string | null;
    decidedAt: string | null;
    decisionReason: string | null;
    createdAt: string;
}

/** Lo que se ve de una carga (venta manual o importación) en Aprobaciones. */
export interface ApprovalBulkDetail {
    rowCount: number;
    /** Suma de los montos (solo ventas manuales). */
    totalAmount: number | null;
    /** A quién se asignan las filas (solo importaciones) o a quién se le cuentan (ventas). */
    responsibleNames: string[];
    /** Las primeras filas, para decidir sin abrir un archivo. */
    rows: Array<{
        name: string | null;
        amount: number | null;
        date: string | null;
        channel: string | null;
        responsibleName: string | null;
    }>;
    /** Lo que pasó al aprobarla: cuántas filas quedaron y cuáles no (no hay datos del cliente aquí). */
    result: {
        summary: BulkSummary;
        problems: Array<{ row: number; status: string; reason: string }>;
    } | null;
}

export interface ApprovalListResult {
    items: ApprovalItem[];
    total: number;
    limit: number;
    offset: number;
}

export interface ApprovalCounts {
    /** `all` para un administrador; `mine` para un asesor (solo lo que pidió él). */
    scope: "all" | "mine";
    total: number;
    byCategory: Record<ApprovalCategory, number>;
}

export type ApprovalDecision = "approve" | "reject";

export type ApprovalDecisionResult =
    | {
        status: "approved";
        labels: string[];
        assignedUserId: string | null;
        summary?: BulkSummary;
        metaSale: MetaSaleOutcome | null;
        /** Un envío a otro asesor aprobado: qué pasó con el correo de aviso. */
        emailNotice: LeadNoticeOutcome | null;
    }
    | { status: "rejected" }
    /** La solicitud ya no aplica (el lead cambió): queda cerrada y se dice por qué. */
    | { status: "obsolete"; reason: string };

/** Una carga de ventas manuales o de leads importados. Lo que el servidor valida otra vez. */
export type ManualSaleSubmitRow = ManualSaleRowInput;
export type LeadImportSubmitRow = ImportLeadRowInput;

export type BulkSubmitResult =
    | {
        mode: "direct";
        outcomes: BulkRowOutcome[];
        summary: BulkSummary;
        /** Manual sales only: what happened to the Meta event of the saved sales. */
        metaSale: MetaSaleOutcome | null;
    }
    | {
        mode: "approval";
        /** Nulo si ninguna fila sirvió (todo vino en `rejected`). */
        requestId: string | null;
        rowCount: number;
        /** Las filas que el servidor descartó antes de guardar la solicitud. */
        rejected: BulkRowOutcome[];
    };

export interface HistoryMirrorResult {
    synced: number;
    failed: number;
    remaining: number;
}

export interface LeadWorkflowPort {
    performLeadAction(action: LeadWorkflowAction, input: LeadActionInput): Promise<LeadActionResult>;
    listApprovals(query?: ApprovalListQuery): Promise<ApprovalListResult>;
    getApprovalCounts(): Promise<ApprovalCounts>;
    decideApproval(requestId: string, decision: ApprovalDecision, reason?: string): Promise<ApprovalDecisionResult>;
    syncHistoryMirror(limit?: number): Promise<HistoryMirrorResult>;
    /** `label`: la etiqueta con la que se va a resolver (el lead todavía no está en el Historial). */
    getFollowupEligibility(conversationId: string, label?: string): Promise<FollowupEligibilityView & { inHistory: boolean }>;
    enrollFollowup(conversationId: string): Promise<FollowupEligibilityView & { enrollmentId: string | null }>;
    /** Venta manual: un administrador la guarda al momento; un asesor la pide (aprobación). Hasta 100 filas por llamada. */
    submitManualSales(rows: ManualSaleSubmitRow[]): Promise<BulkSubmitResult>;
    /** Importar leads: igual. `defaultCallingCode` completa los teléfonos escritos sin código de país. */
    submitLeadImport(rows: LeadImportSubmitRow[], options?: { defaultCallingCode?: string }): Promise<BulkSubmitResult>;
}
