export type ProviderAggregateStatus = "operational" | "degraded" | "downtime" | "maintenance" | "unknown";
export type ProviderIncidentStatus = "degraded" | "downtime" | "maintenance" | "resolved";

type UnknownRecord = Record<string, unknown>;

export interface ParsedProviderComponent {
    externalId: string;
    sectionExternalId: string | null;
    sectionName: string;
    sectionPosition: number;
    publicName: string;
    position: number;
    availability: number | null;
    status: ProviderAggregateStatus;
    sourcePayload: UnknownRecord;
}

export interface ParsedProviderIncidentUpdate {
    externalId: string;
    message: string;
    publishedAt: string;
    affectedComponents: string[];
    sourcePayload: UnknownRecord;
}

export interface ParsedProviderIncident {
    externalId: string;
    title: string;
    reportType: string | null;
    status: ProviderIncidentStatus;
    startsAt: string | null;
    endsAt: string | null;
    sourceUrl: string;
    affectedComponents: string[];
    updates: ParsedProviderIncidentUpdate[];
    sourcePayload: UnknownRecord;
}

export interface ParsedProviderStatus {
    aggregateStatus: ProviderAggregateStatus;
    sourceUpdatedAt: string | null;
    components: ParsedProviderComponent[];
    incidents: ParsedProviderIncident[];
}

const record = (value: unknown): UnknownRecord =>
    value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as UnknownRecord
        : {};

const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const text = (value: unknown): string =>
    typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const integer = (value: unknown): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
};
const decimal = (value: unknown): number | null => {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};
const isoOrNull = (value: unknown): string | null => {
    const candidate = text(value);
    if (!candidate) return null;
    return Number.isNaN(Date.parse(candidate)) ? null : new Date(candidate).toISOString();
};

const decodeBase64Url = (value: string): string => {
    const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return atob(padded);
};

/**
 * La firma del JWT la valida el gateway de Supabase porque la función se
 * despliega con verify_jwt=true. Aquí solo se aplica la autorización adicional:
 * el cron debe presentar un JWT service_role emitido por este mismo proyecto.
 */
export const hasExpectedServiceRoleClaims = (
    jwt: string,
    expectedIssuer: string,
    expectedProjectRef: string,
): boolean => {
    try {
        const parts = jwt.split(".");
        if (parts.length !== 3) return false;
        const payload = record(JSON.parse(decodeBase64Url(parts[1])));
        if (text(payload.role) !== "service_role") return false;
        const issuer = text(payload.iss).replace(/\/+$/, "");
        const modernIssuerMatches = issuer === expectedIssuer.replace(/\/+$/, "");
        const legacyIssuerMatches = issuer === "supabase"
            && text(payload.ref) === expectedProjectRef;
        return modernIssuerMatches || legacyIssuerMatches;
    } catch {
        return false;
    }
};

export const normalizeProviderStatus = (value: unknown): ProviderAggregateStatus => {
    const candidate = text(value).toLowerCase();
    if (candidate === "operational" || candidate === "degraded" || candidate === "downtime" || candidate === "maintenance") {
        return candidate;
    }
    return "unknown";
};

const incidentStatus = (attributes: UnknownRecord): ProviderIncidentStatus => {
    if (isoOrNull(attributes.ends_at)) return "resolved";
    if (text(attributes.aggregate_state).toLowerCase() === "resolved") return "resolved";
    const aggregate = normalizeProviderStatus(attributes.aggregate_state);
    if (aggregate === "downtime" || aggregate === "maintenance" || aggregate === "degraded") return aggregate;
    if (text(attributes.report_type).toLowerCase() === "maintenance") return "maintenance";
    return "degraded";
};

const resourceIdFromAffected = (value: unknown): string => {
    const item = record(value);
    return text(item.status_page_resource_id || item.resource_id || item.id);
};

const relationIds = (value: unknown): string[] =>
    list(record(value).data).map((item) => text(record(item).id)).filter(Boolean);

const stableUnique = (values: string[]): string[] => [...new Set(values.filter(Boolean))];

/**
 * Parser puro de la API JSON:API pública de Better Stack. No depende de Deno
 * ni de Supabase para poder fijarlo con fixtures unitarios.
 */
export const parseBetterStackStatus = (
    payload: unknown,
    statusPageUrl: string,
): ParsedProviderStatus => {
    const root = record(payload);
    const data = record(root.data);
    const pageAttributes = record(data.attributes);
    const included = list(root.included).map(record);

    const sections = new Map<string, { name: string; position: number }>();
    const resources = new Map<string, ParsedProviderComponent>();
    const updates = new Map<string, ParsedProviderIncidentUpdate>();

    for (const item of included) {
        const id = text(item.id);
        const type = text(item.type);
        const attributes = record(item.attributes);
        if (!id) continue;

        if (type === "status_page_section") {
            sections.set(id, {
                name: text(attributes.name) || "Otros",
                position: integer(attributes.position),
            });
        }
    }

    for (const item of included) {
        const id = text(item.id);
        const type = text(item.type);
        const attributes = record(item.attributes);
        if (!id || type !== "status_page_resource") continue;
        const sectionExternalId = text(attributes.status_page_section_id) || null;
        const section = sectionExternalId ? sections.get(sectionExternalId) : undefined;
        const rawAvailability = decimal(attributes.availability);
        resources.set(id, {
            externalId: id,
            sectionExternalId,
            sectionName: section?.name || "Otros",
            sectionPosition: section?.position ?? 0,
            publicName: text(attributes.public_name) || `Servicio ${id}`,
            position: integer(attributes.position),
            // Better Stack currently emits a 0..1 ratio on Chatwoot, while
            // older/public examples show 0..100. Normalize both to percent.
            availability: rawAvailability !== null && rawAvailability >= 0 && rawAvailability <= 1
                ? rawAvailability * 100
                : rawAvailability,
            status: normalizeProviderStatus(attributes.status),
            sourcePayload: item,
        });
    }

    for (const item of included) {
        const id = text(item.id);
        const type = text(item.type);
        const attributes = record(item.attributes);
        if (!id || type !== "status_update") continue;
        const publishedAt = isoOrNull(attributes.published_at);
        if (!publishedAt) continue;
        const affectedComponents = stableUnique(
            list(attributes.affected_resources)
                .map(resourceIdFromAffected)
                .map((resourceId) => resources.get(resourceId)?.publicName || resourceId),
        );
        updates.set(id, {
            externalId: id,
            message: text(attributes.message),
            publishedAt,
            affectedComponents,
            sourcePayload: item,
        });
    }

    const incidents: ParsedProviderIncident[] = [];
    for (const item of included) {
        const id = text(item.id);
        const type = text(item.type);
        const attributes = record(item.attributes);
        if (!id || type !== "status_report") continue;
        const affectedComponents = stableUnique(
            list(attributes.affected_resources)
                .map(resourceIdFromAffected)
                .map((resourceId) => resources.get(resourceId)?.publicName || resourceId),
        );
        const relationshipUpdates = relationIds(record(item.relationships).status_updates)
            .map((updateId) => updates.get(updateId))
            .filter((update): update is ParsedProviderIncidentUpdate => Boolean(update))
            .sort((left, right) => Date.parse(left.publishedAt) - Date.parse(right.publishedAt));
        incidents.push({
            externalId: id,
            title: text(attributes.title) || `Incidente ${id}`,
            reportType: text(attributes.report_type) || null,
            status: incidentStatus(attributes),
            startsAt: isoOrNull(attributes.starts_at),
            endsAt: isoOrNull(attributes.ends_at),
            sourceUrl: `${statusPageUrl.replace(/\/+$/, "")}/incident/${encodeURIComponent(id)}`,
            affectedComponents,
            updates: relationshipUpdates,
            sourcePayload: item,
        });
    }

    return {
        aggregateStatus: normalizeProviderStatus(pageAttributes.aggregate_state),
        sourceUpdatedAt: isoOrNull(pageAttributes.updated_at),
        components: [...resources.values()].sort((left, right) =>
            left.sectionPosition - right.sectionPosition
            || left.position - right.position
            || left.publicName.localeCompare(right.publicName)),
        incidents: incidents.sort((left, right) =>
            Number(left.status === "resolved") - Number(right.status === "resolved")
            || Date.parse(right.startsAt || "1970-01-01") - Date.parse(left.startsAt || "1970-01-01")),
    };
};

export const providerUpdateFingerprintInput = (
    incidentExternalId: string,
    update: ParsedProviderIncidentUpdate,
): string => JSON.stringify({
    incidentExternalId,
    updateExternalId: update.externalId,
    publishedAt: update.publishedAt,
    message: update.message,
    affectedComponents: [...update.affectedComponents].sort(),
});

export type ProviderNotificationEvent =
    | "bootstrap_active"
    | "incident_new"
    | "incident_resolved"
    | null;

export const classifyIncidentNotification = (params: {
    isBootstrap: boolean;
    previousStatus: ProviderIncidentStatus | null;
    currentStatus: ProviderIncidentStatus;
}): ProviderNotificationEvent => {
    if (params.isBootstrap) return params.currentStatus === "resolved" ? null : "bootstrap_active";
    if (!params.previousStatus) return params.currentStatus === "resolved" ? "incident_resolved" : "incident_new";
    if (params.previousStatus !== "resolved" && params.currentStatus === "resolved") return "incident_resolved";
    return null;
};

export const shouldNotifyIncidentUpdate = (params: {
    isBootstrap: boolean;
    incidentIsNew: boolean;
    incidentJustResolved: boolean;
    updateVersionExists: boolean;
}): boolean => !params.isBootstrap
    && !params.incidentIsNew
    && !params.incidentJustResolved
    && !params.updateVersionExists;

export const nextMonitorFailureState = (
    previousFailures: number,
    alertAlreadyOpen: boolean,
): { consecutiveFailures: number; shouldAlert: boolean } => {
    const consecutiveFailures = Math.max(0, Math.trunc(previousFailures)) + 1;
    return {
        consecutiveFailures,
        shouldAlert: consecutiveFailures >= 3 && !alertAlreadyOpen,
    };
};
