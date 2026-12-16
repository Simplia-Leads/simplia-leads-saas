import {
    APPROVAL_CATEGORIES,
    isApprovalCategory,
    isApprovalType,
    type ApprovalCategory,
    type ApprovalStatus,
} from '@/domain/lead/leadWorkflowRules';
import { clampPage, WINDOWED_LIST_PAGE_SIZE, type WindowedListPaginationMeta } from '@/lib/windowedList';
import type { ApprovalBulkDetail, ApprovalItem } from '@/application/lead-workflow/ports';
import { describeBulkSummary } from '@/domain/lead/leadBulkRules';

/**
 * Modelo puro del módulo «Aprobaciones» (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5): pestañas, filtro de estado,
 * texto de cada solicitud, enlace a la conversación y paginación contra el servidor. Sin React ni red.
 */

export const APPROVALS_PATH = '/aprobaciones';

/** Una pestaña por categoría, en el orden del dueño (el de `APPROVAL_CATEGORIES`). */
export const APPROVAL_TABS = APPROVAL_CATEGORIES;
export type ApprovalTab = ApprovalCategory;

export const APPROVALS_TAB_PARAM = 'tab';
export const APPROVALS_STATUS_PARAM = 'estado';

export const DEFAULT_APPROVAL_TAB: ApprovalTab = APPROVAL_TABS[0];

/** Una pestaña desconocida abre la primera: un enlace viejo nunca se rompe. */
export const parseApprovalTab = (value: string | null | undefined): ApprovalTab =>
    isApprovalCategory(value) ? value : DEFAULT_APPROVAL_TAB;

export type ApprovalStatusFilter = 'pending' | 'all';

export const APPROVAL_STATUS_FILTERS: ReadonlyArray<{ value: ApprovalStatusFilter; label: string }> = [
    { value: 'pending', label: 'Pendientes' },
    { value: 'all', label: 'Todas' },
];

export const parseApprovalStatusFilter = (value: string | null | undefined): ApprovalStatusFilter =>
    value === 'all' || value === 'todas' ? 'all' : 'pending';

/** Lo que va en la URL: `todas` en español, y `pendientes` no se escribe (es lo normal). */
export const approvalStatusParam = (filter: ApprovalStatusFilter): string | null => (filter === 'all' ? 'todas' : null);

/** Dónde se atiende este tipo de solicitud: la Disponibilidad se aprueba con su propio reparto, no con `decide_approval`. */
export const approvalTabUsesServerDecision = (tab: ApprovalTab): boolean => tab !== 'disponibilidad';

export const approvalStatusLabel = (status: ApprovalStatus): string => {
    switch (status) {
        case 'pending': return 'Pendiente';
        case 'approved': return 'Aprobada';
        case 'rejected': return 'Rechazada';
        case 'obsolete': return 'Ya no aplica';
    }
};

// --- Enlace a la conversación ---------------------------------------------------------------------------

/**
 * `/?tab=chats&view=…&conversation=<id>`: siempre a la app, nunca a Chatwoot. La vista sale de la categoría:
 * lo del Listado abre el Listado; Leads por atender y su Historial, su bandeja; la Cola y las Citas viven en
 * Seguimiento, así que abren la conversación en el Listado (el administrador ve todo).
 */
export const approvalConversationHref = (category: ApprovalCategory | null, conversationId: string | null): string | null => {
    const id = (conversationId ?? '').trim();
    // Una venta manual o una importación no tienen conversación real (id negativo o vacío).
    if (!id || !/^\d+$/.test(id)) return null;
    const params = new URLSearchParams({ tab: 'chats' });
    if (category === 'leads_por_atender') params.set('view', 'atender');
    else if (category === 'historial') params.set('view', 'historial');
    params.set('conversation', id);
    return `/?${params.toString()}`;
};

// --- Texto de cada solicitud ----------------------------------------------------------------------------

const amountFormat = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatApprovalAmount = (amount: number | null): string | null =>
    typeof amount === 'number' && Number.isFinite(amount) ? amountFormat.format(amount) : null;

/** AAAA-MM-DD → «5 dic 2026», sin pasar por `Date` (una fecha sin hora no debe moverse por el huso). */
export const formatApprovalEventDate = (value: string | null): string | null => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
    if (!match) return null;
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const month = months[Number(match[2]) - 1];
    return month ? `${Number(match[3])} ${month} ${match[1]}` : null;
};

/** Qué pide, en una frase clara. Nunca lleva datos del cliente. */
export const describeApprovalRequest = (item: Pick<ApprovalItem, 'type' | 'detail' | 'requesterName'> & { bulk?: ApprovalBulkDetail | null }): string => {
    const who = item.requesterName?.trim() || 'Un asesor';
    const target = item.detail.targetName?.trim() || 'otro asesor';
    const amount = formatApprovalAmount(item.detail.amount);
    const date = formatApprovalEventDate(item.detail.eventDate);
    const saleSuffix = [amount ? `por ${amount}` : null, date ? `del ${date}` : null].filter(Boolean).join(' ');
    if (!isApprovalType(item.type)) return `${who} envió una solicitud.`;
    switch (item.type) {
        case 'listado_request': return `${who} pide quedarse con este lead del Listado.`;
        case 'send_to_listado': return `${who} quiere enviar este lead al Listado.`;
        case 'send_to_advisor': return `${who} quiere enviar este lead a ${target}.`;
        case 'follow_up_request': return `${who} pide dar seguimiento a este lead de la Cola de Trabajo.`;
        case 'history_send_to_advisor': return `${who} quiere enviar esta cita del Historial a ${target}.`;
        case 'history_request': return `${who} pide este lead del Historial.`;
        case 'sale_won': return `${who} registra una venta exitosa${saleSuffix ? ` ${saleSuffix}` : ''}.`;
        case 'sale_lost': return `${who} registra una venta perdida.`;
        case 'manual_sale': {
            const bulk = item.bulk;
            if (!bulk) return `${who} registra una venta manual${saleSuffix ? ` ${saleSuffix}` : ''}.`;
            const total = formatApprovalAmount(bulk.totalAmount);
            return `${who} registra ${bulk.rowCount} ${bulk.rowCount === 1 ? 'venta manual' : 'ventas manuales'}${total ? ` por ${total}` : ''}.`;
        }
        case 'import_leads': {
            const bulk = item.bulk;
            if (!bulk) return `${who} quiere importar leads.`;
            const advisors = bulk.responsibleNames.length ? ` para ${bulk.responsibleNames.join(', ')}` : '';
            return `${who} quiere importar ${bulk.rowCount} ${bulk.rowCount === 1 ? 'lead' : 'leads'}${advisors}.`;
        }
        case 'availability': return `${who} quiere dejar de recibir leads.`;
    }
};

/** Un lead sin nombre se muestra por su contacto, y sin ninguno de los dos, por su número de conversación. */
export const approvalLeadTitle = (item: Pick<ApprovalItem, 'leadName' | 'leadContact' | 'conversationId'> & { type?: string; bulk?: ApprovalBulkDetail | null }): string => {
    // Una carga no es de un lead: se titula por lo que es y por cuántas filas trae.
    if (item.bulk) {
        const count = item.bulk.rowCount;
        return item.type === 'import_leads'
            ? `Importación de ${count} ${count === 1 ? 'lead' : 'leads'}`
            : `Venta manual de ${count} ${count === 1 ? 'fila' : 'filas'}`;
    }
    return item.leadName?.trim() || item.leadContact?.trim() || (item.conversationId ? `Conversación ${item.conversationId}` : 'Sin lead');
};

/** Una fila de la carga, en una línea: «Nombre · $1.500,00 · 5 dic 2026 · Responsable». */
export const describeBulkRow = (row: ApprovalBulkDetail['rows'][number]): string =>
    [
        row.name?.trim() || 'Sin nombre',
        formatApprovalAmount(row.amount),
        row.channel?.trim() || null,
        formatApprovalEventDate(row.date),
        row.responsibleName?.trim() ? `Responsable: ${row.responsibleName.trim()}` : null,
    ].filter(Boolean).join(' · ');

/** Lo que pasó al aprobar una carga: «3 nuevas, 1 descartada.», o `null` si todavía no se decidió. */
export const describeBulkResult = (item: Pick<ApprovalItem, 'type' | 'bulk'>): string | null => {
    const result = item.bulk?.result;
    if (!result) return null;
    return describeBulkSummary(result.summary, item.type === 'import_leads' ? { one: 'lead', many: 'leads' } : { one: 'venta', many: 'ventas' });
};

/** Las filas de una carga que no se guardaron, en una línea cada una (hasta 5: el resto se cuenta, no se pinta). */
export const describeBulkProblems = (item: Pick<ApprovalItem, 'bulk'>, limit = 5): { lines: string[]; hidden: number } => {
    const problems = item.bulk?.result?.problems ?? [];
    return {
        lines: problems.slice(0, limit).map((problem) => `Fila ${problem.row}: ${problem.reason}`),
        hidden: Math.max(0, problems.length - limit),
    };
};

// --- Paginación contra el servidor ----------------------------------------------------------------------

export const APPROVALS_PAGE_SIZE = WINDOWED_LIST_PAGE_SIZE;

export const approvalsOffsetForPage = (page: number): number => (Math.max(1, Math.trunc(page) || 1) - 1) * APPROVALS_PAGE_SIZE;

/**
 * El mismo estado de página que `buildWindowedListState`, pero a partir del total que devuelve el servidor
 * (`list_approvals` ya entrega solo las 20 filas de la página): el mapa de la barra de paginación no cambia.
 */
export const buildApprovalsPageState = (total: number, page: number, shown: number): WindowedListPaginationMeta => {
    const safeTotal = Math.max(0, Math.trunc(total) || 0);
    const pageCount = Math.max(1, Math.ceil(safeTotal / APPROVALS_PAGE_SIZE));
    const current = clampPage(page, pageCount);
    const startIndex = safeTotal === 0 ? 0 : (current - 1) * APPROVALS_PAGE_SIZE;
    return {
        total: safeTotal,
        page: current,
        pageSize: APPROVALS_PAGE_SIZE,
        pageCount,
        startIndex,
        endIndex: Math.min(startIndex + Math.max(0, shown), safeTotal),
        canPreviousPage: current > 1,
        canNextPage: current < pageCount,
    };
};
