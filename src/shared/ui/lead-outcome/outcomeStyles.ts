/**
 * One color per meaning (2026-12-26): a scheduled appointment is green, a won sale a stronger green, a lost sale a soft
 * red, and so on (owner's decision). The same tone paints the button that produces a result, the badge of a label in
 * the Listado, the «Resultado» of the Historial and the lead card, so a color always means the same thing.
 *
 * Presentation only: Tailwind classes keyed by the label slugs the app already uses. No business rules here.
 */

export type OutcomeTone =
    | "appointment"
    | "sale"
    | "lost"
    | "uninterested"
    | "interested"
    | "info"
    | "human"
    | "neutral";

/** Badge classes (border + background + text) for each tone. */
export const TONE_BADGE_CLASS: Readonly<Record<OutcomeTone, string>> = {
    appointment: "border-emerald-300 bg-emerald-50 text-emerald-700",
    sale: "border-emerald-600 bg-emerald-600 text-white",
    lost: "border-rose-200 bg-rose-50 text-rose-600",
    uninterested: "border-[#E9D3DB] bg-[#FBF4F7] text-[#8A5A6B]",
    interested: "border-[#CDB8FD] bg-[#F3EEFF] text-[#773AFB]",
    info: "border-sky-300 bg-sky-50 text-sky-700",
    human: "border-amber-300 bg-amber-50 text-amber-800",
    neutral: "border-[#DFDDED] bg-[#F5F5F8] text-[#5F6F8C]",
};

const TONE_BY_LABEL: Readonly<Record<string, OutcomeTone>> = {
    cita_agendada: "appointment",
    cita_agendada_humano: "appointment",
    venta_exitosa: "sale",
    venta_perdida: "lost",
    desinteresado: "uninterested",
    interesado: "interested",
    solicita_informacion: "info",
    tiene_dudas: "human",
    gestion_humana: "human",
    seguimiento_humano: "human",
};

/** The tone of a Chatwoot label; an unknown label (bienvenida, fuera_de_horario, a business's own) is neutral. */
export const labelTone = (label: string | null | undefined): OutcomeTone =>
    TONE_BY_LABEL[String(label ?? "").trim().toLowerCase()] ?? "neutral";

export const labelBadgeClass = (label: string | null | undefined): string => TONE_BADGE_CLASS[labelTone(label)];

/** The tone of a closed lead in the Historial. A «Resuelto» takes the color of the label it was resolved with. */
/** `outcome` is a `LeadHistoryOutcome` (src/domain/lead/leadCard.ts); typed as text because `shared/` does not import `domain/`. */
export const historyOutcomeTone = (outcome: string, exitLabel?: string | null): OutcomeTone => {
    switch (outcome) {
        case "appointment": return "appointment";
        case "sale": return "sale";
        case "lost": return "lost";
        case "product_change": return "human";
        case "resolved": return labelTone(exitLabel);
        default: return "neutral";
    }
};

/**
 * Buttons that move or close a lead. The ones that close it use their result's color; the ones that only move it are
 * outlined, so the two groups never look alike.
 */
export type LeadActionTone = "resolve" | "sale" | "lost" | "to_listado" | "to_advisor" | "return" | "assign" | "request";

export const ACTION_BUTTON_CLASS: Readonly<Record<LeadActionTone, string>> = {
    resolve: "bg-[#773AFB] text-white hover:bg-[#6a2fe8]",
    sale: "bg-emerald-600 text-white hover:bg-emerald-700",
    lost: "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100",
    to_listado: "border border-[#DFDDED] bg-white text-[#071D4F] hover:bg-[#F5F5F8]",
    to_advisor: "border border-amber-300 bg-white text-amber-800 hover:bg-amber-50",
    return: "border border-[#9AA8C7] bg-white text-[#071D4F] hover:bg-[#EEF1F8]",
    assign: "bg-[#773AFB] text-white hover:bg-[#6a2fe8]",
    request: "bg-[#773AFB] text-white hover:bg-[#6a2fe8]",
};

/** The colored choices of «Resuelto»: an unselected option shows its color as a soft border. */
export const RESOLVE_CHOICE_CLASS: Readonly<Record<OutcomeTone, { idle: string; selected: string }>> = {
    appointment: { idle: "border-emerald-200 hover:bg-emerald-50", selected: "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200" },
    sale: { idle: "border-emerald-300 hover:bg-emerald-50", selected: "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-300" },
    lost: { idle: "border-rose-200 hover:bg-rose-50", selected: "border-rose-400 bg-rose-50 ring-2 ring-rose-200" },
    uninterested: { idle: "border-[#E9D3DB] hover:bg-[#FBF4F7]", selected: "border-[#C58FA3] bg-[#FBF4F7] ring-2 ring-[#E9D3DB]" },
    interested: { idle: "border-[#CDB8FD] hover:bg-[#F3EEFF]", selected: "border-[#773AFB] bg-[#F3EEFF] ring-2 ring-[#CDB8FD]" },
    info: { idle: "border-sky-200 hover:bg-sky-50", selected: "border-sky-500 bg-sky-50 ring-2 ring-sky-200" },
    human: { idle: "border-amber-200 hover:bg-amber-50", selected: "border-amber-500 bg-amber-50 ring-2 ring-amber-200" },
    neutral: { idle: "border-[#DFDDED] hover:bg-[#F5F5F8]", selected: "border-[#5F6F8C] bg-[#F5F5F8] ring-2 ring-[#DFDDED]" },
};

/** The dot next to each choice, in the tone's strong color. */
export const TONE_DOT_CLASS: Readonly<Record<OutcomeTone, string>> = {
    appointment: "bg-emerald-500",
    sale: "bg-emerald-600",
    lost: "bg-rose-400",
    uninterested: "bg-[#C58FA3]",
    interested: "bg-[#773AFB]",
    info: "bg-sky-500",
    human: "bg-amber-500",
    neutral: "bg-[#8A94A6]",
};
