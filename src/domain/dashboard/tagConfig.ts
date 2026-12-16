import {
    DEFAULT_CRITICAL_REPORT_PROFILE_CONFIG,
    DEFAULT_REPORT_COLUMN_FIELDS,
    type CriticalReportProfileConfig,
} from "@/features/reporting/domain/reportCatalog";
import {
    DEFAULT_SCORE_THRESHOLDS,
    normalizeScoreThresholds,
    type ScoreThresholds,
} from "@/domain/lead";

export interface AutoDiscoveredTagGroups {
    sqlTags?: string[];
    appointmentTags?: string[];
    saleTags?: string[];
    unqualifiedTags?: string[];
    humanFollowupQueueTags?: string[];
    humanAppointmentFieldKeys?: string[];
    humanSaleFieldKeys?: string[];
    scoreAttributeKey?: string;
}

export interface TagConfig {
    sqlTags: string[];
    appointmentTags: string[];
    saleTags: string[];
    unqualifiedTags: string[];
    scoreHighTags?: string[];
    scoreMediumTags?: string[];
    scoreLowTags?: string[];
    humanFollowupQueueTags?: string[];
    humanAppointmentTargetLabel?: string;
    humanSalesQueueTags?: string[];
    humanSaleTargetLabel?: string;
    humanAppointmentFieldKeys?: string[];
    humanSaleFieldKeys?: string[];
    scoreAttributeKey?: string;
    scoreAppointmentLabels?: string[];
    scoreThresholds?: ScoreThresholds;
    excelExportFields?: string[];
    reportColumnFields?: Record<string, string[]>;
    criticalReportProfiles?: Record<string, CriticalReportProfileConfig>;
    companyContext?: string;
    autoDiscoveryEnabled?: boolean;
    lastAutoDiscoveryAt?: string;
    availableLabels?: string[];
    discoveredLabels?: string[];
    availableAttributeKeys?: string[];
    discoveredAttributeKeys?: string[];
    contactAttributeKeys?: string[];
    conversationAttributeKeys?: string[];
    resolvedAttributeKeys?: string[];
    autoTagGroups?: AutoDiscoveredTagGroups;
}

// Embudo estándar de SimpliaLeads (todo negocio nuevo lo recibe con estos
// valores fijos; no es editable por el negocio — solo Simplia puede
// personalizarlo por excepción desde "Entrar como administrador", ver
// TagConfigDialog/DashboardLayout.tsx). Coincide con las 10 etiquetas que
// ensureChatwootLabels aprovisiona en cada activación de Chatwoot
// (supabase/functions/_shared/chatwoot-provisioning.ts).
export const DEFAULT_TAG_CONFIG: TagConfig = {
    sqlTags: ["interesado"],
    appointmentTags: ["cita_agendada", "cita_agendada_humano"],
    saleTags: ["venta_exitosa"],
    unqualifiedTags: ["desinteresado"],
    humanFollowupQueueTags: ["seguimiento_humano"],
    humanAppointmentTargetLabel: "cita_agendada_humano",
    // Citas Agendadas (Seguimiento) solo lista lo que agendó el asistente. Una cita que agenda una persona
    // (`cita_agendada_humano`) vive en el Historial y cuenta en el embudo por `appointmentTags`, no aquí.
    humanSalesQueueTags: ["cita_agendada"],
    humanSaleTargetLabel: "venta_exitosa",
    // Campos que se piden al marcar a mano una cita o una venta. Son un estándar
    // fijo, igual que el embudo de arriba: desde que "Configurar flujo humano"
    // pasó a ser admin-view-as-only (2026-08-04) el negocio ya no tiene dónde
    // definirlos, así que sin un default aquí `configuredAppointmentFields` /
    // `configuredSaleFields` quedan vacíos y marcar "cita agendada" o "venta
    // exitosa" muere con el toast "Configura primero los campos … en la sección
    // de flujo humano", sin ninguna forma de resolverlo desde el producto.
    // Las claves existen siempre: las aprovisiona ensureChatwootContactAttributes.
    humanAppointmentFieldKeys: ["fecha_visita", "hora_visita"],
    humanSaleFieldKeys: ["monto_operacion", "fecha_monto_operacion"],
    scoreAttributeKey: "",
    scoreAppointmentLabels: ["cita_agendada", "cita", "cita_agendada_humano"],
    scoreThresholds: { ...DEFAULT_SCORE_THRESHOLDS },
    excelExportFields: [
        "ID",
        "Nombre",
        "Telefono",
        "Canal",
        "Estados",
        "Correo",
        "Monto",
        "Fecha Monto",
        "Agencia",
        "Check-in",
        "Check-out",
        "URL Red Social",
        "Enlace de conversación",
        "Fecha Ingreso",
        "Ultima Interaccion",
    ],
    reportColumnFields: DEFAULT_REPORT_COLUMN_FIELDS,
    criticalReportProfiles: DEFAULT_CRITICAL_REPORT_PROFILE_CONFIG,
    companyContext: "",
};

// Para listas donde una selección vacía SÍ es una elección legítima del usuario
// (columnas de export, columnas por reporte...): un [] guardado se respeta.
const normalizeTagArray = (value: unknown, fallback: string[]) => {
    if (!Array.isArray(value)) return [...fallback];

    return Array.from(new Set(
        value
            .map((item) => String(item || "").trim())
            .filter(Boolean),
    ));
};

// Para las listas ESTRUCTURALES del producto (embudo, colas de seguimiento,
// campos de los formularios manuales, etiquetas de scoring): un [] guardado
// significa "nunca se configuró", no "vacío a propósito".
//
// Por qué: `cw.dashboard_tag_settings` tiene TODOS estos arrays en [] para cada
// negocio, mientras `autoTagGroups` guarda las sugerencias autodescubiertas —
// que son solo sugerencias, nunca la config activa. Como [] es un array,
// normalizeTagArray lo respetaba y DEFAULT_TAG_CONFIG no se aplicaba nunca:
// el embudo quedaba sin etiquetas (Estrategia/Embudo sin SQLs, citas ni ventas),
// "Cola de Trabajo Diaria" y "Citas Agendadas" salían con el badge "Sin estados
// configurados" y vacías aunque hubiera leads con seguimiento_humano, y Calidad
// se quedaba sin scoreAppointmentLabels. Todo en silencio.
//
// Desde que el embudo y el flujo humano son un estándar fijo (no editable por el
// negocio), caer al default es la respuesta correcta y no pisa ninguna elección
// real: si Simplia configura algo distinto desde view-as, ese valor no es vacío
// y se respeta tal cual.
const normalizeStructuralTagArray = (value: unknown, fallback: string[]) => {
    const normalized = normalizeTagArray(value, fallback);
    return normalized.length > 0 ? normalized : [...fallback];
};

const normalizeReportColumnFields = (value?: Record<string, unknown> | null) => {
    const entries = Object.entries(DEFAULT_REPORT_COLUMN_FIELDS).map(([tabId, fallback]) => {
        const configured = value?.[tabId];
        return [tabId, normalizeTagArray(configured, fallback)];
    });

    return Object.fromEntries(entries);
};

const normalizeCriticalReportProfiles = (value?: Record<string, Partial<CriticalReportProfileConfig>> | null) => {
    const entries = Object.entries(DEFAULT_CRITICAL_REPORT_PROFILE_CONFIG).map(([key, fallback]) => {
        const configured = value?.[key];
        return [
            key,
            {
                tabIds: normalizeTagArray(configured?.tabIds, fallback.tabIds || []),
                fileFormats: normalizeTagArray(configured?.fileFormats, fallback.fileFormats || []),
                isActive: typeof configured?.isActive === "boolean" ? configured.isActive : fallback.isActive,
            },
        ];
    });

    return Object.fromEntries(entries);
};

const normalizeAutoTagGroups = (value?: Partial<AutoDiscoveredTagGroups> | null): AutoDiscoveredTagGroups => ({
    sqlTags: normalizeTagArray(value?.sqlTags, []),
    appointmentTags: normalizeTagArray(value?.appointmentTags, []),
    saleTags: normalizeTagArray(value?.saleTags, []),
    unqualifiedTags: normalizeTagArray(value?.unqualifiedTags, []),
    humanFollowupQueueTags: normalizeTagArray(value?.humanFollowupQueueTags, []),
    humanAppointmentFieldKeys: normalizeTagArray(value?.humanAppointmentFieldKeys, []),
    humanSaleFieldKeys: normalizeTagArray(value?.humanSaleFieldKeys, []),
    scoreAttributeKey: String(value?.scoreAttributeKey || "").trim(),
});

// Una cadena vacía guardada significa "nunca se configuró", no "sin etiqueta a
// propósito": cw.dashboard_tag_settings tiene "" en humanAppointmentTargetLabel
// / humanSaleTargetLabel para todos los negocios (nadie abrió nunca el panel de
// flujo humano). Antes solo se caía al default con null/undefined, así que ese
// "" sobrevivía y marcar una cita/venta a mano guardaba nextLabels: [""] — es
// decir, se guardaban los datos del lead pero el estado NO cambiaba, en silencio
// y con el diálogo mostrando "cambiar el estado a ." sin nombre.
const normalizeOptionalLabel = (value: unknown, fallback: string) => {
    const text = String(value ?? "").trim();
    return text || fallback;
};

export const normalizeTagConfig = (value?: Partial<TagConfig> | null): TagConfig => ({
    sqlTags: normalizeStructuralTagArray(value?.sqlTags, DEFAULT_TAG_CONFIG.sqlTags),
    appointmentTags: normalizeStructuralTagArray(value?.appointmentTags, DEFAULT_TAG_CONFIG.appointmentTags),
    saleTags: normalizeStructuralTagArray(value?.saleTags, DEFAULT_TAG_CONFIG.saleTags),
    unqualifiedTags: normalizeStructuralTagArray(value?.unqualifiedTags, DEFAULT_TAG_CONFIG.unqualifiedTags),
    scoreHighTags: normalizeTagArray(value?.scoreHighTags, DEFAULT_TAG_CONFIG.scoreHighTags || []),
    scoreMediumTags: normalizeTagArray(value?.scoreMediumTags, DEFAULT_TAG_CONFIG.scoreMediumTags || []),
    scoreLowTags: normalizeTagArray(value?.scoreLowTags, DEFAULT_TAG_CONFIG.scoreLowTags || []),
    humanFollowupQueueTags: normalizeStructuralTagArray(value?.humanFollowupQueueTags, DEFAULT_TAG_CONFIG.humanFollowupQueueTags || []),
    humanAppointmentTargetLabel: normalizeOptionalLabel(value?.humanAppointmentTargetLabel, DEFAULT_TAG_CONFIG.humanAppointmentTargetLabel || ""),
    humanSalesQueueTags: normalizeStructuralTagArray(value?.humanSalesQueueTags, DEFAULT_TAG_CONFIG.humanSalesQueueTags || []),
    humanSaleTargetLabel: normalizeOptionalLabel(value?.humanSaleTargetLabel, DEFAULT_TAG_CONFIG.humanSaleTargetLabel || ""),
    humanAppointmentFieldKeys: normalizeStructuralTagArray(value?.humanAppointmentFieldKeys, DEFAULT_TAG_CONFIG.humanAppointmentFieldKeys || []),
    humanSaleFieldKeys: normalizeStructuralTagArray(value?.humanSaleFieldKeys, DEFAULT_TAG_CONFIG.humanSaleFieldKeys || []),
    scoreAttributeKey: String(value?.scoreAttributeKey || DEFAULT_TAG_CONFIG.scoreAttributeKey || "").trim(),
    scoreAppointmentLabels: normalizeStructuralTagArray(value?.scoreAppointmentLabels, DEFAULT_TAG_CONFIG.scoreAppointmentLabels || []),
    scoreThresholds: normalizeScoreThresholds(value?.scoreThresholds),
    excelExportFields: normalizeTagArray(value?.excelExportFields, DEFAULT_TAG_CONFIG.excelExportFields || []),
    reportColumnFields: normalizeReportColumnFields(value?.reportColumnFields),
    criticalReportProfiles: normalizeCriticalReportProfiles(value?.criticalReportProfiles),
    companyContext: String(value?.companyContext || DEFAULT_TAG_CONFIG.companyContext || "").trim(),
    autoDiscoveryEnabled: typeof value?.autoDiscoveryEnabled === "boolean" ? value.autoDiscoveryEnabled : false,
    lastAutoDiscoveryAt: String(value?.lastAutoDiscoveryAt || "").trim(),
    availableLabels: normalizeTagArray(value?.availableLabels, []),
    discoveredLabels: normalizeTagArray(value?.discoveredLabels, []),
    availableAttributeKeys: normalizeTagArray(value?.availableAttributeKeys, []),
    discoveredAttributeKeys: normalizeTagArray(value?.discoveredAttributeKeys, []),
    contactAttributeKeys: normalizeTagArray(value?.contactAttributeKeys, []),
    conversationAttributeKeys: normalizeTagArray(value?.conversationAttributeKeys, []),
    resolvedAttributeKeys: normalizeTagArray(value?.resolvedAttributeKeys, []),
    autoTagGroups: normalizeAutoTagGroups(value?.autoTagGroups),
});

const pruneLabels = (values: unknown, availableSet: Set<string>) =>
    normalizeTagArray(values, []).filter((label) => availableSet.has(label));

// Poda contra las etiquetas que existen de verdad en Chatwoot. `fallback` evita
// que el destino de cita/venta se quede vacío cuando la cuenta todavía no tiene
// ese label sincronizado: con "" el guardado manual no cambiaba de estado (ver
// normalizeOptionalLabel). Se prefiere el estándar aprovisionado por
// ensureChatwootLabels antes que dejar el flujo roto.
const keepLabel = (value: unknown, availableSet: Set<string>, fallback = "") => {
    const label = String(value || "").trim();
    if (availableSet.has(label)) return label;
    return availableSet.has(fallback) ? fallback : label || fallback;
};

export const pruneTagConfigToAvailableLabels = (
    config: Partial<TagConfig> | null | undefined,
    availableLabels: string[],
): TagConfig => {
    const normalized = normalizeTagConfig(config);
    const activeLabels = normalizeTagArray(availableLabels, []);
    const availableSet = new Set(activeLabels);

    return {
        ...normalized,
        sqlTags: pruneLabels(normalized.sqlTags, availableSet),
        appointmentTags: pruneLabels(normalized.appointmentTags, availableSet),
        saleTags: pruneLabels(normalized.saleTags, availableSet),
        unqualifiedTags: pruneLabels(normalized.unqualifiedTags, availableSet),
        scoreHighTags: pruneLabels(normalized.scoreHighTags, availableSet),
        scoreMediumTags: pruneLabels(normalized.scoreMediumTags, availableSet),
        scoreLowTags: pruneLabels(normalized.scoreLowTags, availableSet),
        humanFollowupQueueTags: pruneLabels(normalized.humanFollowupQueueTags, availableSet),
        humanAppointmentTargetLabel: keepLabel(
            normalized.humanAppointmentTargetLabel,
            availableSet,
            DEFAULT_TAG_CONFIG.humanAppointmentTargetLabel || "",
        ),
        humanSalesQueueTags: pruneLabels(normalized.humanSalesQueueTags, availableSet),
        humanSaleTargetLabel: keepLabel(
            normalized.humanSaleTargetLabel,
            availableSet,
            DEFAULT_TAG_CONFIG.humanSaleTargetLabel || "",
        ),
        scoreAppointmentLabels: pruneLabels(normalized.scoreAppointmentLabels, availableSet),
        availableLabels: activeLabels,
        discoveredLabels: pruneLabels(normalized.discoveredLabels, availableSet),
        autoTagGroups: {
            ...normalized.autoTagGroups,
            sqlTags: pruneLabels(normalized.autoTagGroups?.sqlTags, availableSet),
            appointmentTags: pruneLabels(normalized.autoTagGroups?.appointmentTags, availableSet),
            saleTags: pruneLabels(normalized.autoTagGroups?.saleTags, availableSet),
            unqualifiedTags: pruneLabels(normalized.autoTagGroups?.unqualifiedTags, availableSet),
            humanFollowupQueueTags: pruneLabels(normalized.autoTagGroups?.humanFollowupQueueTags, availableSet),
        },
    };
};
