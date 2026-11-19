/**
 * Datos del lead («Datos que pedirá»): tipos y reglas puras de edición.
 *
 * Viven en domain (2026-10-26) porque los usan DOS superficies: el onboarding
 * y Ajustes → Asistente de Ventas, con el mismo editor de preguntas y datos
 * (`src/shared/ui/qualifying-flow/`). Antes estaban en el modelo del
 * onboarding, que los sigue re-exportando con los mismos nombres.
 */
import { hasLeadFieldCondition, leadFieldConditionOptions, leadFieldGeneralScope, leadFieldStorageKey, normalizeLeadFieldExitRefs, pruneLeadFieldExitRefs, type LeadFieldExitRef, type LeadFieldGeneralScope } from "./leadFieldConditions";
import { teamFieldKeysInUse, treeCollectsDataBeforeHandoff } from "./qualifyingFlow";
import type { QualifyingCaptureVariable, QualifyingTree } from "./qualifyingTree";

export type LeadFieldKey = "full_name" | "phone" | "email" | "national_id" | "age" | "city" | "custom";
export type LeadFieldCaptureTiming = "conversation_start" | "when_scheduling";
export type LeadFieldObjective = "appointments" | "meetings";

export interface LeadCaptureField {
    fieldKey: LeadFieldKey;
    label: string;
    enabled: boolean;
    required: boolean;
    captureTiming?: LeadFieldCaptureTiming;
    blocksEarlyFlow?: boolean;
    reason?: string | null;
    customKey?: string | null;
    valueType?: "text" | "number" | "choice" | "date" | "file";
    choiceOptions?: string[];
    isSensitive?: boolean;
    conditionCaptureVariable?: QualifyingCaptureVariable | null;
    conditionValues?: string[];
    /** Datos de ruta (2026-10-26): se piden solo si el lead pasó por una de estas salidas. */
    conditionExitRefs?: LeadFieldExitRef[];
    /** Dato general (2026-11-19): en la agenda y antes de pasar al equipo (`all`), o solo en una de las dos. */
    generalScope?: LeadFieldGeneralScope;
}

/** Árbol y datos de ruta guardados al desactivar las preguntas, para poder restaurarlos. */
export interface QualifyingArchive {
    archivedAt: string;
    tree: QualifyingTree;
    fieldConditions: Array<Pick<LeadCaptureField,
        "fieldKey" | "customKey" | "required" | "conditionCaptureVariable" | "conditionValues" | "conditionExitRefs" | "generalScope">>;
}

// Reuniones (Google Meet) necesita sí o sí correo (para la invitación) y
// ciudad (para agendar en el huso horario correcto del lead) — a diferencia
// de citas, donde el resto de campos queda libre de activar/desactivar.
export const MEETING_REQUIRED_LEAD_FIELD_KEYS: LeadFieldKey[] = ["email", "city"];

export const isMeetingRequiredLeadField = (
    fieldKey: LeadFieldKey,
    objective: LeadFieldObjective | null | undefined,
) => objective === "meetings" && MEETING_REQUIRED_LEAD_FIELD_KEYS.includes(fieldKey);

export const enforceMeetingRequiredLeadFields = <F extends LeadCaptureField>(
    fields: F[],
    objective: LeadFieldObjective | null | undefined,
): F[] =>
    fields.map((field) => (
        isMeetingRequiredLeadField(field.fieldKey, objective)
            // La invitación los necesita: nunca quedan fuera de la agenda (sí pueden quedar fuera del equipo).
            ? { ...field, enabled: true, required: true, conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [],
                generalScope: field.generalScope === "booking" ? "booking" : "all" }
            : field
    ));

export const normalizeLeadCaptureFieldLabel = <F extends LeadCaptureField>(field: F): F => {
    const conditionExitRefs = field.enabled ? normalizeLeadFieldExitRefs(field.conditionExitRefs) : [];
    const conditioned = Boolean(field.conditionCaptureVariable) || conditionExitRefs.length > 0;
    const captureTiming: LeadFieldCaptureTiming = field.enabled && !conditioned && ["full_name", "national_id"].includes(field.fieldKey) && field.captureTiming === "conversation_start" ? "conversation_start" : "when_scheduling";
    return {
        ...field,
        captureTiming,
        // Solo un dato general que se pide al agendar tiene alcance (igual que validateLeadFieldsPayload).
        generalScope: field.enabled && !conditioned && captureTiming === "when_scheduling" ? leadFieldGeneralScope(field) : "all",
        blocksEarlyFlow: Boolean(field.enabled && !conditioned && field.required && ["full_name", "national_id"].includes(field.fieldKey) && field.captureTiming === "conversation_start" && field.blocksEarlyFlow),
        // La regla nueva (salidas) excluye a la antigua (valor capturado), igual que en el servidor.
        conditionCaptureVariable: field.enabled && !conditionExitRefs.length && field.conditionCaptureVariable && field.conditionValues?.some((value) => value.trim())
            ? field.conditionCaptureVariable
            : null,
        conditionValues: field.enabled && !conditionExitRefs.length && field.conditionCaptureVariable
            ? (field.conditionValues || []).map((value) => value.trim()).filter(Boolean)
            : [],
        conditionExitRefs,
        valueType: field.fieldKey === "custom" && !["text", "number"].includes(field.valueType || "text") ? "text" : field.valueType,
        choiceOptions: field.fieldKey === "custom" ? [] : field.choiceOptions,
        label: field.fieldKey === "full_name"
            ? "Nombre completo"
            : field.fieldKey === "phone"
                ? "Número Celular"
                : field.fieldKey === "email"
                    ? "Correo Electrónico"
                    : field.fieldKey === "national_id"
                        ? "Identificación"
                        : field.label,
    };
};

export const normalizeLeadCaptureFieldsForUi = <F extends LeadCaptureField>(fields: F[]): F[] =>
    fields.map(normalizeLeadCaptureFieldLabel);

/**
 * Reglas al editar un dato: un dato bloqueado por reuniones no se puede
 * apagar, apagar limpia obligatorio/momento/bloqueo, y un dato pedido al
 * inicio nunca depende de una respuesta filtro.
 */
export const applyLeadFieldPatch = <F extends LeadCaptureField>(
    field: F,
    patch: Partial<F>,
    objective: LeadFieldObjective | null | undefined,
): F => {
    const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
    const safePatch = isLocked ? { ...patch, enabled: true, required: true } : patch;
    const next = { ...field, ...safePatch };
    if (safePatch.enabled === false) {
        next.required = false;
        next.captureTiming = "when_scheduling";
        next.blocksEarlyFlow = false;
    }
    if (safePatch.required === false) next.blocksEarlyFlow = false;
    if (safePatch.captureTiming === "when_scheduling") next.blocksEarlyFlow = false;
    if (next.captureTiming === "conversation_start") {
        next.conditionCaptureVariable = null;
        next.conditionValues = [];
        next.conditionExitRefs = [];
    }
    return normalizeLeadCaptureFieldLabel(next);
};

/** Clave libre para un dato propio nuevo (`dato_1`, `dato_2`…), nunca reutiliza una existente. */
export const nextCustomLeadFieldKey = (fields: Array<Pick<LeadCaptureField, "customKey">>): string => {
    const taken = new Set(fields.map((field) => field.customKey));
    let number = 1;
    while (taken.has(`dato_${number}`)) number += 1;
    return `dato_${number}`;
};

export const newCustomLeadField = (fields: Array<Pick<LeadCaptureField, "customKey">>, label = "", enabled = true): LeadCaptureField => ({
    fieldKey: "custom", customKey: nextCustomLeadFieldKey(fields),
    label, enabled, required: false, captureTiming: "when_scheduling", blocksEarlyFlow: false,
    valueType: "text", choiceOptions: [], isSensitive: false,
    conditionCaptureVariable: null, conditionValues: [], conditionExitRefs: [], generalScope: "all",
});

/**
 * Espejo de validateLeadFieldsPayload al guardar: sin ninguna opción que pida datos antes de pasar al equipo, el
 * alcance no existe. Un dato que solo era del equipo se apaga (su definición se conserva) y uno solo de la agenda
 * vuelve a «todos».
 */
export const normalizeLeadFieldScopesForTree = <F extends LeadCaptureField>(fields: F[], tree: QualifyingTree | null | undefined): F[] => {
    const collects = treeCollectsDataBeforeHandoff(tree);
    // Desde el 2026-11-19 cada salida que pasa al equipo elige sus datos: un dato solo del equipo que ninguna pide se apaga.
    const inUse = teamFieldKeysInUse(tree, fields);
    let changed = false;
    const next = fields.map((field) => {
        const scope = leadFieldGeneralScope(field);
        if (scope === "all") return field;
        if (scope === "booking") {
            if (collects) return field;
            changed = true;
            return { ...field, generalScope: "all" };
        }
        if (!field.enabled || hasLeadFieldCondition(field) || inUse.has(leadFieldStorageKey(field))) return field;
        changed = true;
        return { ...field, enabled: false, required: false, generalScope: "all" };
    });
    return changed ? next : fields;
};

/**
 * Devuelve las condiciones archivadas al desactivar las preguntas a los datos
 * que todavía existen. Un dato propio que el negocio borró después no revive,
 * y uno que volvió a pedirse a todos se queda general.
 */
export const restoreArchivedLeadFieldConditions = <F extends LeadCaptureField>(
    fields: F[],
    archive: QualifyingArchive,
): F[] => fields.map((field) => {
    const saved = archive.fieldConditions.find((item) => item.fieldKey === field.fieldKey
        && (field.fieldKey !== "custom" || item.customKey === field.customKey));
    if (!saved) return field;
    const savedScope = leadFieldGeneralScope(saved);
    const savedRoute = normalizeLeadFieldExitRefs(saved.conditionExitRefs).length > 0 || Boolean(saved.conditionCaptureVariable);
    if (!savedRoute) {
        // «Datos generales para pasar al equipo»: el alcance vuelve si nadie cambió el dato después de archivar.
        if (savedScope === "handoff" && !field.enabled) {
            return normalizeLeadCaptureFieldLabel({ ...field, enabled: true, required: Boolean(saved.required), captureTiming: "when_scheduling", blocksEarlyFlow: false, generalScope: "handoff" });
        }
        if (savedScope === "booking" && field.enabled && !hasLeadFieldCondition(field) && leadFieldGeneralScope(field) === "all") {
            return normalizeLeadCaptureFieldLabel({ ...field, generalScope: "booking" });
        }
        return field;
    }
    if (field.enabled && !hasLeadFieldCondition(field)) return field;
    return normalizeLeadCaptureFieldLabel({
        ...field,
        enabled: true,
        required: Boolean(saved.required),
        captureTiming: "when_scheduling",
        blocksEarlyFlow: false,
        conditionCaptureVariable: saved.conditionCaptureVariable ?? null,
        conditionValues: saved.conditionValues ?? [],
        conditionExitRefs: saved.conditionExitRefs ?? [],
    });
});

/** Validación de los datos antes de guardar (onboarding y Ajustes), espejo de validateLeadFieldsPayload del servidor. */
export const validateLeadCaptureFields = (
    fields: LeadCaptureField[],
    objective: LeadFieldObjective | null | undefined,
    qualifying?: QualifyingTree | null,
) => {
    const errors: string[] = [];
    const enabled = fields.filter((field) => field.enabled);
    if (!enabled.length) errors.push("Activa al menos un dato para capturar.");
    enabled.forEach((field) => {
        if (field.valueType === "file") errors.push("La recepción de archivos está deshabilitada por ahora.");
        if (!field.label.trim()) errors.push("Cada campo activo necesita una etiqueta visible.");
        if (field.fieldKey === "custom" && !field.customKey?.trim()) errors.push("El campo personalizado necesita una clave interna.");
        if (field.fieldKey === "custom" && field.customKey && !/^[a-z][a-z0-9_]{1,39}$/.test(field.customKey)) {
            errors.push(`La clave «${field.customKey}» debe tener de 2 a 40 letras minúsculas, números o guion bajo.`);
        }
        if (field.valueType === "choice" && (field.choiceOptions?.filter(Boolean).length ?? 0) < 2) {
            errors.push(`El campo «${field.label}» necesita al menos dos opciones.`);
        }
        if (field.conditionCaptureVariable) {
            const configured = leadFieldConditionOptions(qualifying).some((option) =>
                option.captureVariable === field.conditionCaptureVariable
                && field.conditionValues?.includes(option.value));
            if (!configured) errors.push(`La condición de «${field.label}» ya no coincide con una respuesta de Preguntas filtro.`);
            if (field.captureTiming === "conversation_start") errors.push(`El campo «${field.label}» condicionado solo puede pedirse al agendar.`);
            if (isMeetingRequiredLeadField(field.fieldKey, objective)) errors.push(`El campo «${field.label}» es necesario para reuniones y no puede depender de una respuesta filtro.`);
        }
        const exitRefs = normalizeLeadFieldExitRefs(field.conditionExitRefs);
        if (exitRefs.length) {
            if (pruneLeadFieldExitRefs(exitRefs, qualifying).length !== exitRefs.length) {
                errors.push(`«${field.label}» se pide en una respuesta que ya no existe en tus preguntas.`);
            }
            if (isMeetingRequiredLeadField(field.fieldKey, objective)) errors.push(`El campo «${field.label}» es necesario para reuniones y se pide siempre.`);
        }
    });
    const keys = enabled.map((field) => field.fieldKey === "custom" ? field.customKey : field.fieldKey);
    if (new Set(keys).size !== keys.length) errors.push("No repitas la clave de un dato del lead.");
    return errors;
};
