import { orderQualifyingQuestions } from "./qualifying-tree.ts";
import type { QualifyingCaptureVariable, QualifyingTree } from "./qualifying-tree.ts";

/** How a lead leaves a qualifying question: by an option, by answering free text, or with no clear answer. */
export type QualifyingExitKind = "option" | "completion" | "fallback";

/**
 * A stable pointer to one exit of the qualifying tree. It uses the client
 * generated keys (`nodeKey`/`optionKey`), never ids, labels or P-numbers, so
 * editing a text or re-saving the tree never breaks it.
 */
export type LeadFieldExitRef = {
    questionKey: string;
    exit: QualifyingExitKind;
    optionKey?: string | null;
};

/** One answered question of the visitor's real path, recorded by the runtime. */
export type QualifyingPathStep = {
    nodeKey: string;
    exit: QualifyingExitKind;
    optionKeys: string[];
};

/**
 * Where a general field (no route condition, asked at booking) is asked (2026-11-19): at booking and before
 * handing off to the team (`all`, the default), only at booking, or only before handing off. Route data and
 * fields asked at the start of the conversation are always `all`.
 */
export type LeadFieldGeneralScope = "all" | "booking" | "handoff";

export interface LeadFieldCondition {
    /** «Datos generales para pasar al equipo»: only meaningful without a route condition. */
    generalScope?: LeadFieldGeneralScope | null;
    /** Legacy (2026-10-22): ask only when a captured value matches. Kept for published snapshots. */
    conditionCaptureVariable?: QualifyingCaptureVariable | null;
    conditionValues?: string[];
    /** Route data (2026-10-26): ask only when the visitor's path went through one of these exits. */
    conditionExitRefs?: LeadFieldExitRef[];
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

const EXIT_KINDS: QualifyingExitKind[] = ["option", "completion", "fallback"];

export const normalizeLeadConditionValue = (value: unknown): string => String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();

export const leadFieldExitRefId = (ref: LeadFieldExitRef): string =>
    `${ref.questionKey}:${ref.exit}:${ref.exit === "option" ? ref.optionKey ?? "" : ""}`;

/** Drops malformed entries, duplicates and the option key of non-option exits; keeps input order. */
export const normalizeLeadFieldExitRefs = (value: unknown): LeadFieldExitRef[] => {
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const refs: LeadFieldExitRef[] = [];
    for (const item of value) {
        if (!item || typeof item !== "object") continue;
        const raw = item as Record<string, unknown>;
        const questionKey = String(raw.questionKey ?? "").trim();
        const exit = String(raw.exit ?? "option") as QualifyingExitKind;
        const optionKey = String(raw.optionKey ?? "").trim();
        if (!questionKey || !EXIT_KINDS.includes(exit) || (exit === "option" && !optionKey)) continue;
        const ref: LeadFieldExitRef = exit === "option"
            ? { questionKey, exit, optionKey }
            : { questionKey, exit, optionKey: null };
        const id = leadFieldExitRefId(ref);
        if (seen.has(id)) continue;
        seen.add(id);
        refs.push(ref);
    }
    return refs;
};

export const hasLeadFieldCondition = (field: LeadFieldCondition): boolean =>
    normalizeLeadFieldExitRefs(field.conditionExitRefs).length > 0
    || (Boolean(field.conditionCaptureVariable) && (field.conditionValues || []).some((value) => String(value).trim()));

/** Unknown or missing values count as `all`, like `qualification_field_condition_matches` in SQL. */
export const leadFieldGeneralScope = (field: Pick<LeadFieldCondition, "generalScope">): LeadFieldGeneralScope =>
    field.generalScope === "booking" || field.generalScope === "handoff" ? field.generalScope : "all";

/** Clave guardada de un dato (`custom_key` en un dato propio): la que usan las listas de cada salida. */
export const leadFieldStorageKey = (field: { fieldKey?: unknown; customKey?: unknown }): string =>
    String((field.fieldKey === "custom" ? field.customKey : field.fieldKey) ?? "");

/**
 * Whether the assistant asks a field in the current stage. Before handing off to the team, the exit's own list
 * wins (`handoffFieldKeys`, 2026-11-19). Otherwise route data follows its route and general data follows the
 * stage: the agenda, or the data an exit asks before handing off (`handoffAfterData`).
 * `leadFieldConditionMatches` stays route-only on purpose: forgetting the values of an abandoned route and
 * carrying data to a second booking must not depend on the stage.
 */
export const leadFieldApplies = (
    field: LeadFieldCondition & { fieldKey?: unknown; customKey?: unknown },
    captures: Record<string, unknown> | null | undefined,
    path?: QualifyingPathStep[] | null,
    handoffAfterData = false,
    handoffFieldKeys?: readonly string[] | null,
): boolean => {
    if (handoffAfterData && Array.isArray(handoffFieldKeys)) return handoffFieldKeys.includes(leadFieldStorageKey(field));
    if (hasLeadFieldCondition(field)) return leadFieldConditionMatches(field, captures, path);
    const scope = leadFieldGeneralScope(field);
    return scope === "all" || (scope === "handoff") === handoffAfterData;
};

/**
 * Whether not having a field stops the visitor. Meetings store email and city as required because the invitation needs
 * them; on the way to the team there is no invitation, so there they are asked once and never hold anyone (owner,
 * 2026-12-21). Same rule in SQL: `skip_qualification_lead_field`.
 */
export const leadFieldIsRequired = (
    field: { fieldKey?: unknown; customKey?: unknown; required?: boolean | null },
    objective: string | null | undefined,
    handoffAfterData = false,
): boolean => field.required === true
    && !(handoffAfterData && objective === "meetings" && ["email", "city"].includes(leadFieldStorageKey(field)));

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

const exitRefMatchesStep = (ref: LeadFieldExitRef, step: QualifyingPathStep): boolean =>
    ref.questionKey === step.nodeKey && ref.exit === (step.exit || "option")
    && (ref.exit !== "option" || (step.optionKeys || []).includes(ref.optionKey || ""));

/**
 * Route data wins over the legacy rule: a field with exit refs is asked only
 * when the recorded path went through one of them. Requests recorded before
 * paths existed carry no `path`, so those fields simply never match there.
 */
export const leadFieldConditionMatches = (
    field: LeadFieldCondition,
    captures: Record<string, unknown> | null | undefined,
    path?: QualifyingPathStep[] | null,
): boolean => {
    const refs = normalizeLeadFieldExitRefs(field.conditionExitRefs);
    if (refs.length) {
        const steps = Array.isArray(path) ? path : [];
        return refs.some((ref) => steps.some((step) => exitRefMatchesStep(ref, step)));
    }
    const variable = field.conditionCaptureVariable;
    const expected = (field.conditionValues || []).map(normalizeLeadConditionValue).filter(Boolean);
    if (!variable || !expected.length) return true;
    const actual = String(captures?.[variable] ?? "");
    const actualValues = actual.split(",").map(normalizeLeadConditionValue).filter(Boolean);
    return expected.some((value) => actualValues.includes(value));
};

/** Every exit a lead field may point at, in the same P1..Pn order the prompt uses. */
export const listQualifyingExitRefs = (tree: QualifyingTree | null | undefined): LeadFieldExitRef[] => {
    if (!tree?.config.enabled) return [];
    const refs: LeadFieldExitRef[] = [];
    for (const question of orderQualifyingQuestions(tree.questions)) {
        if (question.answerKind === "free_text") {
            refs.push({ questionKey: question.nodeKey, exit: "completion", optionKey: null });
        } else {
            for (const option of question.options) {
                refs.push({ questionKey: question.nodeKey, exit: "option", optionKey: option.optionKey });
            }
        }
        if (!question.isRequired) refs.push({ questionKey: question.nodeKey, exit: "fallback", optionKey: null });
    }
    return refs;
};

/** Keeps only refs that still point at an existing exit of `tree`. */
export const pruneLeadFieldExitRefs = (
    refs: LeadFieldExitRef[] | null | undefined,
    tree: QualifyingTree | null | undefined,
): LeadFieldExitRef[] => {
    const valid = new Set(listQualifyingExitRefs(tree).map(leadFieldExitRefId));
    return normalizeLeadFieldExitRefs(refs).filter((ref) => valid.has(leadFieldExitRefId(ref)));
};

/** Plain-Spanish description of where a ref points, used by the prompt and the UI. */
export const describeLeadFieldExitRef = (ref: LeadFieldExitRef, tree: QualifyingTree): string | null => {
    const ordered = orderQualifyingQuestions(tree.questions);
    const index = ordered.findIndex((question) => question.nodeKey === ref.questionKey);
    if (index < 0) return null;
    const question = ordered[index];
    const number = `P${index + 1}`;
    if (ref.exit === "fallback") return `no eligió ninguna opción en ${number}`;
    if (ref.exit === "completion") return `respondió ${number} («${question.question.trim()}»)`;
    const option = question.options.find((item) => item.optionKey === ref.optionKey);
    if (!option) return null;
    return `eligió «${option.label.trim()}» en ${number}`;
};

export const leadFieldConditionSummary = (
    field: LeadFieldCondition,
    options: LeadFieldConditionOption[],
    tree?: QualifyingTree | null,
): string | null => {
    const refs = normalizeLeadFieldExitRefs(field.conditionExitRefs);
    if (refs.length) {
        if (!tree) return null;
        const parts = refs.map((ref) => describeLeadFieldExitRef(ref, tree)).filter((part): part is string => Boolean(part));
        return parts.length ? `el cliente ${parts.join(" o ")}` : null;
    }
    const variable = field.conditionCaptureVariable;
    const value = field.conditionValues?.[0];
    if (!variable || !value) return null;
    return options.find((option) => option.captureVariable === variable && option.value === value)?.label
        || `${CAPTURE_LABELS[variable]}: ${value}`;
};
