import type { QualifyingCaptureVariable, QualifyingTree } from "./qualifying-tree.ts";

export interface LeadFieldCondition {
    conditionCaptureVariable?: QualifyingCaptureVariable | null;
    conditionValues?: string[];
}

export interface LeadFieldConditionOption {
    id: string;
    captureVariable: QualifyingCaptureVariable;
    value: string;
    label: string;
    question: string;
}

const CAPTURE_LABELS: Record<QualifyingCaptureVariable, string> = {
    producto_interes: "Producto de interés",
    necesidad_principal: "Necesidad principal",
    volumen_o_frecuencia: "Volumen o frecuencia",
    rango_inversion: "Presupuesto estimado",
    lead_clasificacion: "Clasificación del lead",
};

export const normalizeLeadConditionValue = (value: unknown): string => String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

export const leadFieldConditionOptions = (tree: QualifyingTree | null | undefined): LeadFieldConditionOption[] => {
    if (!tree?.config.enabled) return [];
    const seen = new Set<string>();
    const options: LeadFieldConditionOption[] = [];
    tree.questions.forEach((question) => {
        question.options.forEach((option) => {
            const captureVariable = option.captureVariable;
            const value = option.captureValue?.trim();
            if (!captureVariable || !value) return;
            const id = `${captureVariable}:${encodeURIComponent(value)}`;
            if (seen.has(id)) return;
            seen.add(id);
            options.push({
                id,
                captureVariable,
                value,
                label: `${CAPTURE_LABELS[captureVariable]}: ${option.label.trim() || value}`,
                question: question.question,
            });
        });
    });
    return options;
};

export const leadFieldConditionMatches = (
    field: LeadFieldCondition,
    captures: Record<string, unknown> | null | undefined,
): boolean => {
    const variable = field.conditionCaptureVariable;
    const expected = (field.conditionValues || []).map(normalizeLeadConditionValue).filter(Boolean);
    if (!variable || !expected.length) return true;
    const actual = String(captures?.[variable] ?? "");
    const actualValues = actual.split(",").map(normalizeLeadConditionValue).filter(Boolean);
    return expected.some((value) => actualValues.includes(value));
};

export const leadFieldConditionSummary = (
    field: LeadFieldCondition,
    options: LeadFieldConditionOption[],
): string | null => {
    const variable = field.conditionCaptureVariable;
    const value = field.conditionValues?.[0];
    if (!variable || !value) return null;
    return options.find((option) => option.captureVariable === variable && option.value === value)?.label
        || `${CAPTURE_LABELS[variable]}: ${value}`;
};
