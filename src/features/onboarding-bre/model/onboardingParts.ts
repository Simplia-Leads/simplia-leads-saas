/**
 * The onboarding grouped as the business understands it: three parts on top
 * (Tu negocio · Tu embudo de ventas · Conecta y activa), each with its steps.
 *
 * This is a presentation grouping. The backend stages and save contracts stay
 * unchanged, while the customer-facing order follows the commercial journey.
 */
export type WizardStage =
    | "before_start"
    | "sources"
    | "processing"
    | "gaps"
    | "internal"
    | "catalog"
    | "qualifying"
    | "objective"
    | "agenda"
    | "style"
    | "generate"
    | "review"
    | "connect";

/**
 * «Tus sedes» y «Datos que pedirá» ya no son pasos (2026-12-21): las sedes se marcan en las respuestas de «Qué
 * preguntar antes» y los datos se eligen ahí mismo. El nombre sobrevive solo para que un enlace viejo, un borrador o el
 * `current_step` de un proyecto en marcha aterricen en el paso que los reemplazó.
 */
export type LegacyWizardStage = "locations" | "lead_fields";
export const isLegacyWizardStage = (value: unknown): value is LegacyWizardStage => value === "locations" || value === "lead_fields";

export const WIZARD_STAGE_ORDER: WizardStage[] = [
    "before_start",
    "sources",
    "processing",
    "gaps",
    "internal",
    "catalog",
    "objective",
    "agenda",
    "style",
    "qualifying",
    "generate",
    "review",
    "connect",
];

export const isWizardStage = (value: unknown): value is WizardStage =>
    typeof value === "string" && (WIZARD_STAGE_ORDER as string[]).includes(value);

export type OnboardingPartId = "business" | "funnel" | "activate";

export type OnboardingPart = {
    id: OnboardingPartId;
    label: string;
    summary: string;
    stages: WizardStage[];
};

export const ONBOARDING_PARTS: OnboardingPart[] = [
    {
        id: "business",
        label: "Tu negocio",
        summary: "Nos cuentas qué haces y qué vendes",
        stages: ["sources", "processing", "gaps", "internal", "catalog"],
    },
    {
        id: "funnel",
        label: "Tu embudo de ventas",
        summary: "Cómo atenderá, calificará y agendará",
        // `review` se filtra por visibleStages para el negocio. Al incluirlo
        // aquí, el platform_admin lo ve como el último paso real del embudo,
        // también durante view-as, en vez de como una pantalla huérfana.
        // Orden 2026-10-26: primero lo que define el negocio (objetivo, tiempo,
        // tono) y al final la conversación que lo usa (preguntas + datos).
        stages: ["objective", "agenda", "style", "qualifying", "generate", "review"],
    },
    {
        id: "activate",
        label: "Conecta y activa",
        summary: "Conectas tus cuentas y lo dejamos activo",
        stages: ["connect"],
    },
];

/** Short names shown in the step list (the long question lives in the step copy). */
export const STAGE_SHORT_LABELS: Record<WizardStage, string> = {
    before_start: "Bienvenida",
    sources: "Tu web y redes",
    processing: "Leyendo tu información",
    gaps: "Revisa lo que encontramos",
    internal: "Tus números de venta",
    catalog: "Qué vendes",
    qualifying: "Qué preguntar antes",
    objective: "Qué quieres lograr",
    agenda: "Reglas de tiempo",
    style: "Tono y emojis",
    generate: "Revisa y crea",
    review: "Revisión técnica",
    connect: "Conecta tus cuentas",
};

/**
 * Steps the business may skip without blocking anything that follows. Ninguno:
 * «Qué preguntar antes» es obligatorio para los dos objetivos (2026-12-20).
 */
export const OPTIONAL_STAGES: ReadonlySet<WizardStage> = new Set<WizardStage>();

/** Un enlace o un borrador guardado con un nombre viejo aterriza en el paso que lo reemplazó. */
export const resolveLegacyStage = (stage: WizardStage | LegacyWizardStage): WizardStage => {
    if (stage === "locations") return "agenda";
    if (stage === "lead_fields") return "qualifying";
    return stage;
};

export const partForStage = (stage: WizardStage): OnboardingPart =>
    ONBOARDING_PARTS.find((part) => part.stages.includes(stage))
    ?? (stage === "connect" ? ONBOARDING_PARTS[2] : stage === "review" ? ONBOARDING_PARTS[1] : ONBOARDING_PARTS[0]);

export type StageContext = {
    /** Stages the current viewer can see at all (review is platform-admin only). */
    visibleStages: WizardStage[];
    objective: "appointments" | "meetings" | null | undefined;
    /** Los datos se eligen dentro de «Qué preguntar antes». */
    qualifyingEnabled?: boolean;
};

/** Technical review follows the authenticated role, including admin view-as. */
export const canSeeTechnicalReview = (role: string | null | undefined): boolean => role === "platform_admin";

/** Whether a stage belongs to this business's path. Los pasos que ya no existen nunca aplican. */
export const isStageApplicable = (stage: WizardStage | LegacyWizardStage, context: StageContext): boolean =>
    !isLegacyWizardStage(stage) && context.visibleStages.includes(stage);

export const applicableStagesForPart = (part: OnboardingPart, context: StageContext): WizardStage[] =>
    part.stages.filter((stage) => isStageApplicable(stage, context));

export type StageStatus = "current" | "done" | "optional" | "available" | "locked";

export const stageStatus = (
    stage: WizardStage,
    flags: { active: WizardStage; filled: boolean; visitable: boolean },
): StageStatus => {
    if (stage === flags.active) return "current";
    if (flags.filled) return "done";
    if (!flags.visitable) return "locked";
    if (OPTIONAL_STAGES.has(stage)) return "optional";
    return "available";
};

export const partProgress = (
    part: OnboardingPart,
    context: StageContext,
    isFilled: (stage: WizardStage) => boolean,
): { done: number; total: number } => {
    const stages = applicableStagesForPart(part, context);
    return { done: stages.filter(isFilled).length, total: stages.length };
};

/**
 * Where clicking a part should land: the first step of that part the user can
 * open and has not finished; if all are finished, its first open step.
 */
export const entryStageForPart = (
    part: OnboardingPart,
    context: StageContext,
    canVisit: (stage: WizardStage) => boolean,
    isFilled: (stage: WizardStage) => boolean,
): WizardStage | null => {
    const open = applicableStagesForPart(part, context).filter(canVisit);
    return open.find((stage) => !isFilled(stage)) ?? open[0] ?? null;
};

/** Explains a locked step in plain words, instead of a silently disabled button. */
export const lockedReason = (stage: WizardStage): string => {
    switch (stage) {
        case "processing": return "Se abre cuando agregues tu página web.";
        case "gaps": return "Se abre cuando terminemos de leer tu información.";
        case "internal": return "Se abre cuando agregues tu página web.";
        case "catalog": return "Se abre cuando guardes tus números de venta.";
        case "objective": return "Se abre cuando terminemos de preparar la información de tu negocio.";
        case "agenda": return "Se abre cuando elijas qué quieres lograr.";
        case "style": return "Se abre cuando guardes tus reglas de tiempo.";
        case "qualifying": return "Se abre cuando elijas el tono de tu asistente.";
        case "generate": return "Se abre cuando termines tus preguntas y los datos que pedirá tu asistente.";
        case "review":
        case "connect": return "Se abre cuando crees tu asistente.";
        default: return "Todavía no está disponible.";
    }
};
