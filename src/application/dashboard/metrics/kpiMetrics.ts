import type { DashboardMetricMode } from '../../../domain/dashboard';

export interface DashboardKpiConversation {
    id: number | string;
    resolvedStage?: string;
    labels?: string[];
    resolvedLabels?: string[];
}

export interface DashboardKpiLabelEvent {
    chatwoot_conversation_id: number;
    added_labels?: string[];
    occurred_at: string;
    event_source?: string;
}

export interface DashboardStageCounts {
    interestedLeads: number;
    scheduledAppointments: number;
    closedSales: number;
    unqualified: number;
    evidence: 'exact' | 'mixed' | 'current_state';
}

export interface DashboardMonthlyMilestonePoint {
    date: string;
    leads: number;
    sqls: number;
    appointments: number;
    closedSales: number;
    timestamp: number;
}

const normalizedSet = (values: string[] = []) =>
    new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean));

const labelsOf = (conversation: DashboardKpiConversation) =>
    normalizedSet([...(conversation.labels || []), ...(conversation.resolvedLabels || [])]);

const hasAny = (values: Set<string>, targets: Set<string>) =>
    Array.from(targets).some((target) => values.has(target));

type MilestoneName = 'sql' | 'appointment' | 'sale' | 'unqualified';

interface CollectedMilestones {
    eventConversationIds: Set<number>;
    hasApproximateEvents: boolean;
    dates: Record<MilestoneName, Map<number, Date>>;
}

const setEarliest = (dates: Map<number, Date>, conversationId: number, occurredAt: Date) => {
    const current = dates.get(conversationId);
    if (!current || occurredAt < current) dates.set(conversationId, occurredAt);
};

const collectFirstMilestoneDates = (params: {
    allConversations: DashboardKpiConversation[];
    labelEvents: DashboardKpiLabelEvent[];
    sqlTags: string[];
    appointmentTags: string[];
    saleTags: string[];
    unqualifiedTags: string[];
    isConversationAllowed?: (conversation: DashboardKpiConversation) => boolean;
}): CollectedMilestones => {
    const conversationById = new Map(
        params.allConversations.map((conversation) => [Number(conversation.id), conversation]),
    );
    const targets: Record<MilestoneName, Set<string>> = {
        sql: normalizedSet(params.sqlTags),
        appointment: normalizedSet(params.appointmentTags),
        sale: normalizedSet(params.saleTags),
        unqualified: normalizedSet(params.unqualifiedTags),
    };
    const result: CollectedMilestones = {
        eventConversationIds: new Set<number>(),
        hasApproximateEvents: false,
        dates: {
            sql: new Map<number, Date>(),
            appointment: new Map<number, Date>(),
            sale: new Map<number, Date>(),
            unqualified: new Map<number, Date>(),
        },
    };

    for (const event of params.labelEvents) {
        const conversationId = Number(event.chatwoot_conversation_id);
        const conversation = conversationById.get(conversationId);
        if (!conversation || params.isConversationAllowed?.(conversation) === false) continue;
        result.eventConversationIds.add(conversationId);
        if (event.event_source === 'sync_diff' || event.event_source === 'repair') {
            result.hasApproximateEvents = true;
        }

        const occurredAt = new Date(event.occurred_at);
        if (Number.isNaN(occurredAt.getTime())) continue;
        const added = normalizedSet(event.added_labels || []);
        (Object.keys(targets) as MilestoneName[]).forEach((milestone) => {
            if (hasAny(added, targets[milestone])) {
                setEarliest(result.dates[milestone], conversationId, occurredAt);
            }
        });
    }

    return result;
};

const isInRange = (date: Date, start: Date, end: Date) => date >= start && date <= end;

export const buildDashboardStageCounts = (params: {
    mode: DashboardMetricMode;
    periodConversations: DashboardKpiConversation[];
    allConversations: DashboardKpiConversation[];
    labelEvents: DashboardKpiLabelEvent[];
    start: Date;
    end: Date;
    sqlTags: string[];
    appointmentTags: string[];
    saleTags: string[];
    unqualifiedTags: string[];
    isConversationAllowed?: (conversation: DashboardKpiConversation) => boolean;
    saleIdsInPeriod?: Set<number>;
}): DashboardStageCounts => {
    if (params.mode === 'current_stage') {
        const count = (stage: string) => params.periodConversations
            .filter((conversation) => conversation.resolvedStage === stage).length;
        return {
            interestedLeads: count('sql'),
            scheduledAppointments: count('appointment'),
            closedSales: params.saleIdsInPeriod?.size ?? count('sale'),
            unqualified: count('unqualified'),
            evidence: 'current_state',
        };
    }

    const sqlTags = normalizedSet(params.sqlTags);
    const appointmentTags = normalizedSet(params.appointmentTags);
    const saleTags = normalizedSet(params.saleTags);
    const unqualifiedTags = normalizedSet(params.unqualifiedTags);
    const milestones = collectFirstMilestoneDates(params);
    const sqlIds = new Set(Array.from(milestones.dates.sql.entries())
        .filter(([, date]) => isInRange(date, params.start, params.end))
        .map(([conversationId]) => conversationId));
    const appointmentIds = new Set(Array.from(milestones.dates.appointment.entries())
        .filter(([, date]) => isInRange(date, params.start, params.end))
        .map(([conversationId]) => conversationId));
    const saleIds = new Set<number>(params.saleIdsInPeriod || []);
    Array.from(milestones.dates.sale.entries()).forEach(([conversationId, date]) => {
        if (isInRange(date, params.start, params.end)) saleIds.add(conversationId);
    });
    const unqualifiedIds = new Set(Array.from(milestones.dates.unqualified.entries())
        .filter(([, date]) => isInRange(date, params.start, params.end))
        .map(([conversationId]) => conversationId));
    let fallbackUsed = false;

    // Conversations created before event tracking began retain a deterministic
    // cascade fallback. Once a conversation has events, only event time decides
    // whether its milestone belongs to the selected period.
    for (const conversation of params.periodConversations) {
        const conversationId = Number(conversation.id);
        if (milestones.eventConversationIds.has(conversationId)) continue;
        fallbackUsed = true;
        const labels = labelsOf(conversation);
        const stage = conversation.resolvedStage || '';
        const reachedSale = stage === 'sale' || hasAny(labels, saleTags);
        const reachedAppointment = reachedSale || stage === 'appointment' || hasAny(labels, appointmentTags);
        const reachedSql = reachedAppointment || stage === 'sql' || hasAny(labels, sqlTags);
        if (reachedSql) sqlIds.add(conversationId);
        if (reachedAppointment) appointmentIds.add(conversationId);
        if (reachedSale) saleIds.add(conversationId);
        if (stage === 'unqualified' || hasAny(labels, unqualifiedTags)) unqualifiedIds.add(conversationId);
    }

    return {
        interestedLeads: sqlIds.size,
        scheduledAppointments: appointmentIds.size,
        closedSales: saleIds.size,
        unqualified: unqualifiedIds.size,
        evidence: milestones.eventConversationIds.size === 0
            ? 'current_state'
            : fallbackUsed || milestones.hasApproximateEvents ? 'mixed' : 'exact',
    };
};

export const buildDashboardMonthlyTrend = (params: {
    mode: DashboardMetricMode;
    periodConversations: DashboardKpiConversation[];
    allConversations: DashboardKpiConversation[];
    labelEvents: DashboardKpiLabelEvent[];
    start: Date;
    end: Date;
    sqlTags: string[];
    appointmentTags: string[];
    saleTags: string[];
    unqualifiedTags: string[];
    getCreatedDate: (conversation: DashboardKpiConversation) => Date;
    isConversationAllowed?: (conversation: DashboardKpiConversation) => boolean;
    saleDates?: Map<number, Date>;
}): DashboardMonthlyMilestonePoint[] => {
    const trend = new Map<number, DashboardMonthlyMilestonePoint>();
    const seen = new Map<string, Set<number>>();
    const pointFor = (date: Date) => {
        const timestamp = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
        let point = trend.get(timestamp);
        if (!point) {
            point = {
                date: date.toLocaleString('es-ES', { month: 'short', year: '2-digit' }),
                leads: 0,
                sqls: 0,
                appointments: 0,
                closedSales: 0,
                timestamp,
            };
            trend.set(timestamp, point);
        }
        return point;
    };
    const addOnce = (
        conversationId: number,
        date: Date,
        field: 'leads' | 'sqls' | 'appointments' | 'closedSales',
    ) => {
        if (!isInRange(date, params.start, params.end)) return;
        const timestamp = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
        const key = `${field}:${timestamp}`;
        const ids = seen.get(key) || new Set<number>();
        if (ids.has(conversationId)) return;
        ids.add(conversationId);
        seen.set(key, ids);
        pointFor(date)[field] += 1;
    };

    params.periodConversations.forEach((conversation) => {
        if (params.isConversationAllowed?.(conversation) === false) return;
        const conversationId = Number(conversation.id);
        const createdAt = params.getCreatedDate(conversation);
        addOnce(conversationId, createdAt, 'leads');
        if (params.mode === 'current_stage') {
            if (conversation.resolvedStage === 'sql') addOnce(conversationId, createdAt, 'sqls');
            if (conversation.resolvedStage === 'appointment') addOnce(conversationId, createdAt, 'appointments');
            if (conversation.resolvedStage === 'sale') addOnce(conversationId, createdAt, 'closedSales');
        }
    });

    if (params.mode === 'cumulative') {
        const milestones = collectFirstMilestoneDates(params);
        milestones.dates.sql.forEach((date, id) => addOnce(id, date, 'sqls'));
        milestones.dates.appointment.forEach((date, id) => addOnce(id, date, 'appointments'));
        milestones.dates.sale.forEach((date, id) => addOnce(id, date, 'closedSales'));
        params.saleDates?.forEach((date, id) => addOnce(id, date, 'closedSales'));

        // Legacy conversations without event history use their creation month,
        // matching the explicit mixed-evidence fallback used by the KPI cards.
        params.periodConversations.forEach((conversation) => {
            const conversationId = Number(conversation.id);
            if (milestones.eventConversationIds.has(conversationId)) return;
            const createdAt = params.getCreatedDate(conversation);
            const labels = labelsOf(conversation);
            const reachedSale = conversation.resolvedStage === 'sale' || hasAny(labels, normalizedSet(params.saleTags));
            const reachedAppointment = reachedSale || conversation.resolvedStage === 'appointment'
                || hasAny(labels, normalizedSet(params.appointmentTags));
            const reachedSql = reachedAppointment || conversation.resolvedStage === 'sql'
                || hasAny(labels, normalizedSet(params.sqlTags));
            if (reachedSql) addOnce(conversationId, createdAt, 'sqls');
            if (reachedAppointment) addOnce(conversationId, createdAt, 'appointments');
            if (reachedSale) addOnce(conversationId, createdAt, 'closedSales');
        });
    }

    return Array.from(trend.values()).sort((a, b) => a.timestamp - b.timestamp);
};
