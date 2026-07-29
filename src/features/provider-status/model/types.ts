export type ProviderAggregateStatus = "operational" | "degraded" | "downtime" | "maintenance" | "unknown";
export type ProviderIncidentStatus = "degraded" | "downtime" | "maintenance" | "resolved";

export interface ProviderStatusSource {
    id: string;
    providerKey: string;
    displayName: string;
    statusPageUrl: string;
    aggregateStatus: ProviderAggregateStatus;
    isEnabled: boolean;
    emailNotificationsEnabled: boolean;
    sourceUpdatedAt: string | null;
    lastCheckedAt: string | null;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    consecutiveFailures: number;
    lastError: string | null;
}

export interface ProviderComponent {
    id: string;
    externalId: string;
    sectionName: string;
    publicName: string;
    availability: number | null;
    status: ProviderAggregateStatus;
}

export interface ProviderIncidentUpdate {
    id: string;
    externalId: string;
    message: string;
    publishedAt: string;
    affectedComponents: string[];
}

export interface ProviderIncident {
    id: string;
    externalId: string;
    title: string;
    status: ProviderIncidentStatus;
    startsAt: string | null;
    endsAt: string | null;
    sourceUrl: string;
    affectedComponents: string[];
    acknowledgedAt: string | null;
    acknowledgedBy: string | null;
    assignedTo: string | null;
    internalNote: string | null;
    updates: ProviderIncidentUpdate[];
}

export interface ProviderStatusSyncRun {
    id: string;
    triggerType: "cron" | "manual";
    status: "running" | "success" | "error";
    startedAt: string;
    finishedAt: string | null;
    httpStatus: number | null;
    errorMessage: string | null;
    counters: Record<string, unknown>;
}

export interface ProviderStatusRecipient {
    id?: string;
    email: string;
    isActive: boolean;
}

export interface ProviderStatusDelivery {
    id: string;
    eventType: string;
    status: "pending" | "sending" | "sent" | "failed" | "suppressed";
    recipients: string[];
    attempts: number;
    lastError: string | null;
    createdAt: string;
    sentAt: string | null;
}

export interface CustomerServiceNotice {
    id: string;
    incidentId: string | null;
    title: string;
    message: string;
    noticeType: "incident" | "resolution";
    scope: "all" | "selected";
    status: "active" | "closed";
    targetOrganizationIds: string[];
    publishedAt: string;
    publishedBy: string;
    closedAt: string | null;
    closedBy: string | null;
}

export interface ActiveCustomerServiceNotice {
    id: string;
    title: string;
    message: string;
    publishedAt: string;
}

export interface ProviderAdminOption {
    id: string;
    email: string;
    displayName: string | null;
}

export interface ProviderOrganizationOption {
    id: string;
    name: string;
}

export interface ProviderStatusDashboard {
    source: ProviderStatusSource;
    components: ProviderComponent[];
    incidents: ProviderIncident[];
    syncRuns: ProviderStatusSyncRun[];
    recipients: ProviderStatusRecipient[];
    admins: ProviderAdminOption[];
    organizations: ProviderOrganizationOption[];
    notices: CustomerServiceNotice[];
    deliveries: ProviderStatusDelivery[];
}

export const PROVIDER_STATUS_LABELS: Record<ProviderAggregateStatus | ProviderIncidentStatus, string> = {
    operational: "Operativo",
    degraded: "Degradación parcial",
    downtime: "Caído",
    maintenance: "Mantenimiento",
    resolved: "Resuelto",
    unknown: "Sin verificar",
};

export const PROVIDER_STATUS_EXPLANATIONS: Record<ProviderAggregateStatus, string> = {
    operational: "Todos los servicios informados por el proveedor funcionan normalmente.",
    degraded: "El servicio funciona parcialmente; algunas operaciones pueden fallar o responder con menor rendimiento.",
    downtime: "Existe una interrupción mayor y el servicio puede no estar disponible.",
    maintenance: "El proveedor está ejecutando una ventana de mantenimiento.",
    unknown: "No hay una verificación exitosa reciente. No se presenta el último estado como vigente.",
};

const STALE_AFTER_MS = 15 * 60 * 1000;

export const isProviderStatusStale = (
    lastSuccessAt: string | null,
    nowMs = Date.now(),
): boolean => !lastSuccessAt || Number.isNaN(Date.parse(lastSuccessAt)) || nowMs - Date.parse(lastSuccessAt) > STALE_AFTER_MS;

export const effectiveProviderStatus = (
    source: Pick<ProviderStatusSource, "aggregateStatus" | "lastSuccessAt"> | null | undefined,
    nowMs = Date.now(),
): ProviderAggregateStatus => !source || isProviderStatusStale(source.lastSuccessAt, nowMs)
    ? "unknown"
    : source.aggregateStatus;

export const providerStatusClasses = (status: ProviderAggregateStatus | ProviderIncidentStatus): string => ({
    operational: "border-emerald-200 bg-emerald-50 text-emerald-800",
    degraded: "border-amber-200 bg-amber-50 text-amber-900",
    downtime: "border-red-200 bg-red-50 text-red-800",
    maintenance: "border-blue-200 bg-blue-50 text-blue-800",
    resolved: "border-emerald-200 bg-emerald-50 text-emerald-800",
    unknown: "border-slate-200 bg-slate-100 text-slate-700",
}[status]);

const INCIDENT_SEVERITY: Record<ProviderIncidentStatus, number> = {
    downtime: 0,
    degraded: 1,
    maintenance: 2,
    resolved: 3,
};

export const sortProviderIncidents = (incidents: ProviderIncident[]): ProviderIncident[] =>
    [...incidents].sort((left, right) =>
        INCIDENT_SEVERITY[left.status] - INCIDENT_SEVERITY[right.status]
        || Date.parse(right.startsAt || "1970-01-01") - Date.parse(left.startsAt || "1970-01-01"));
