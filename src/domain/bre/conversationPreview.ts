/**
 * Vista previa de la conversación con la configuración del propio negocio (Plan 7, 2026-11-19).
 *
 * La usan «Pedir los datos en varios mensajes» y «Ofrecer contacto con un asesor sin agendar», en el
 * onboarding y en Ajustes → Asistente de Ventas, para citas y reuniones, con o sin preguntas filtro.
 * Arma los mensajes con los mismos textos que el asistente real:
 * - transición y derivación: nodo QUALIFICATION_DIRECT_REPLY de n8n (`n8n/workflows/*.json`);
 * - pregunta de un dato suelto: `fieldQuestion` de `qualification-runtime-api`;
 * - encabezados, tandas y etiquetas: `_shared/lead-field-grouping.ts` (espejo en `leadMessages.ts`);
 * - qué datos se piden: `leadFieldApplies`, igual que el runtime (ruta y etapa);
 * - aviso de protección de datos: sale una vez, en la respuesta que sigue al primer dato del cliente
 *   (`lopd` de `qualification-runtime-api`, `lopdPending` de `BOT_PARSE_RESPONSE`).
 * Los horarios los redacta el modelo: aquí son un ejemplo. `tests/features/conversationPreview.test.mjs`
 * comprueba que los textos fijos existan tal cual en n8n y en el runtime. Pura: sin React ni red.
 */
import {
    hasLeadFieldCondition,
    leadFieldApplies,
    type LeadFieldCondition,
    type QualifyingPathStep,
} from "./leadFieldConditions";
import { groupedLeadFieldLabel, groupedLeadFieldsQuestion, leadChunkHeading, leadMessageChunks } from "./leadMessages";
import { DEFAULT_CONTACT_OFFER_TEXT, type ContactOfferMoment } from "./contactOffer";
import { DEFAULT_LOPDP_TEXT } from "./lopdNotice";
import { enumerateQualifyingRoutes } from "./qualifyingRoutes";
import type { QualifyingTree } from "./qualifyingTree";

export type ConversationPreviewMessage = { from: "bot" | "client"; text: string };

export interface ConversationPreviewField extends LeadFieldCondition {
    fieldKey: string;
    customKey?: string | null;
    label: string;
    enabled: boolean;
    required?: boolean;
    valueType?: string;
}

export interface ConversationPreviewInput {
    objective: "appointments" | "meetings";
    /** Preguntas filtro respondidas en la ruta simulada. Sin preguntas, vacío. */
    steps?: Array<{ question: string; answer: string }>;
    path?: QualifyingPathStep[];
    captures?: Record<string, unknown>;
    /** La ruta termina en una respuesta con «Pedir datos antes de pasar al equipo». */
    toTeam?: boolean;
    /** Lo que pide esa salida antes de pasar al equipo (2026-11-19); sin lista, la regla de antes. */
    handoffFieldKeys?: string[] | null;
    fields: ConversationPreviewField[];
    splitLeadRequest: boolean;
    contactOffer?: { enabled: boolean; text?: string | null; moment: ContactOfferMoment } | null;
    /** Horarios de ejemplo («lunes 10:00»). */
    slots?: string[];
    /** Muestra al cliente aceptando la oferta de contacto. */
    showOfferAccepted?: boolean;
    /** Aviso de protección de datos del negocio (`PLANTILLA_LOPDP`); sin él, el estándar. */
    lopdpText?: string | null;
}

/** QUALIFICATION_DIRECT_REPLY: `handoffText`. */
export const PREVIEW_HANDOFF_TEXT = "Gracias por contarnos. Ya le avisé a nuestro equipo para que una persona revise su caso y continúe con usted por este mismo chat. Mientras tanto, si tiene cualquier duda sobre nuestros productos, con gusto le ayudo.";
/** QUALIFICATION_DIRECT_REPLY: `resumeLine`, cuando todavía puede agendar. */
export const PREVIEW_RESUME_LINE = "Si prefiere agendar ahora mismo, dígamelo y seguimos por aquí.";
/** Lo que escribe el cliente simulado al aceptar la oferta; `acceptsContactOffer` lo reconoce. */
export const PREVIEW_OFFER_ACCEPTANCE = "Prefiero que me contacten, por favor.";
const PREVIEW_DATA_REPLY = "Listo, aquí van mis datos.";
const DEFAULT_SLOTS = ["lunes 10:00", "lunes 11:00", "martes 09:00"];

/** QUALIFICATION_DIRECT_REPLY: `transitionLine` (HANDOFF_AFTER_DATA_2026_11_18). */
export const previewTransitionLine = (objective: "appointments" | "meetings", toTeam: boolean, product?: string | null): string => {
    const about = product ? ` sobre ${product}` : "";
    return toTeam
        ? `Perfecto. Para que un asesor de nuestro equipo le contacte${about}, necesito algunos datos.`
        : `Perfecto. Para coordinar su ${objective === "appointments" ? "cita" : "reunión"} con un asesor${about}, necesito algunos datos.`;
};

const fieldKeyOf = (field: ConversationPreviewField): string =>
    field.fieldKey === "custom" ? String(field.customKey ?? "") : field.fieldKey;

/** La plantilla lleva 🔒 al frente con el estilo de emojis moderado (`applyEmojiPolicyToTemplates`), el de casi todos. */
export const previewLopdpLine = (text?: string | null): string => {
    const body = text?.trim() || DEFAULT_LOPDP_TEXT;
    return /^\p{Extended_Pictographic}/u.test(body) ? body : `🔒 ${body}`;
};

/** `fieldQuestion` del runtime, para un dato que se pide solo. */
const SINGLE_QUESTIONS: Record<string, string> = {
    full_name: "Para atenderle mejor, ¿me comparte su nombre y apellido?",
    phone: "¿A qué número le podemos contactar?",
    email: "¿A qué correo le enviamos la información y la invitación?",
    city: "¿En qué ciudad se encuentra?",
    national_id: "¿Cuál es su número de identificación?",
};
const singleQuestion = (field: ConversationPreviewField): string =>
    SINGLE_QUESTIONS[fieldKeyOf(field)] ?? `¿Cuál es ${field.label.trim() || fieldKeyOf(field)}?`;

/** Datos que el asistente pide en esa ruta y etapa, en el orden del negocio. Los archivos van aparte, con su enlace. */
export const previewLeadFields = (input: Pick<ConversationPreviewInput, "fields" | "captures" | "path" | "toTeam" | "handoffFieldKeys">): ConversationPreviewField[] =>
    input.fields.filter((field) => field.enabled && field.valueType !== "file"
        && (field.fieldKey !== "custom" || field.label.trim())
        && leadFieldApplies(field, input.captures ?? {}, input.path ?? [], input.toTeam === true, input.handoffFieldKeys));

const productOf = (captures?: Record<string, unknown>): string | null => {
    const value = String(captures?.producto_interes ?? "").trim();
    return value || null;
};

/** El mensaje que pide una tanda de datos (presentCurrentLeadMessage + presentLeadFields del runtime). */
const askChunk = (chunk: ConversationPreviewField[], heading?: string): string => {
    if (chunk.length === 1 && heading === undefined) return singleQuestion(chunk[0]);
    return groupedLeadFieldsQuestion(chunk.map((field) => groupedLeadFieldLabel(fieldKeyOf(field), field.label)), heading);
};

export const buildConversationPreview = (input: ConversationPreviewInput): ConversationPreviewMessage[] => {
    const meeting = input.objective === "appointments" ? "cita" : "reunión";
    const steps = input.steps ?? [];
    const toTeam = input.toTeam === true;
    const product = productOf(input.captures);
    const messages: ConversationPreviewMessage[] = [
        { from: "client", text: steps.length ? "Hola, quisiera información." : `Hola, quiero agendar una ${meeting}.` },
    ];
    for (const step of steps) {
        messages.push({ from: "bot", text: step.question.trim() || "La pregunta aparecerá aquí." });
        messages.push({ from: "client", text: step.answer.trim() || "La respuesta del cliente aparecerá aquí." });
    }
    // Quien ya va a pasar al equipo no recibe la oferta: es lo que va a pasar.
    const offer = input.contactOffer?.enabled && !toTeam
        ? { text: input.contactOffer.text?.trim() || DEFAULT_CONTACT_OFFER_TEXT, moment: input.contactOffer.moment }
        : null;
    const chunks = leadMessageChunks(previewLeadFields(input), input.splitLeadRequest, (field) => hasLeadFieldCondition(field));
    // El aviso sale con la respuesta que sigue al primer dato: la siguiente tanda o, si ya no falta nada, los horarios.
    const lopdLine = previewLopdpLine(input.lopdpText);
    chunks.forEach((chunk, index) => {
        const heading = input.splitLeadRequest
            ? leadChunkHeading({ afterCapture: index > 0, overlapsPrevious: false, routeOnly: chunk.every((field) => hasLeadFieldCondition(field)), product })
            : undefined;
        const parts = index === 0 ? [previewTransitionLine(input.objective, toTeam, product), askChunk(chunk, heading)]
            : index === 1 ? [lopdLine, askChunk(chunk, heading)] : [askChunk(chunk, heading)];
        if (index === 0 && offer?.moment === "data") parts.push(offer.text);
        messages.push({ from: "bot", text: parts.join("\n\n") });
        messages.push({ from: "client", text: PREVIEW_DATA_REPLY });
    });
    if (toTeam) {
        messages.push({ from: "bot", text: PREVIEW_HANDOFF_TEXT });
        return messages;
    }
    const slots = input.slots?.length ? input.slots : DEFAULT_SLOTS;
    const slotText = [`Gracias. Estos son los horarios disponibles para su ${meeting}:`,
        ...slots.map((slot, index) => `${index + 1}. ${slot}`), "¿Cuál le queda mejor?"].join("\n");
    const withOffer = offer?.moment === "booking" ? `${slotText}\n\n${offer.text}` : slotText;
    messages.push({ from: "bot", text: chunks.length === 1 ? `${lopdLine}\n\n${withOffer}` : withOffer });
    if (offer && input.showOfferAccepted) {
        messages.push({ from: "client", text: PREVIEW_OFFER_ACCEPTANCE });
        messages.push({ from: "bot", text: `${PREVIEW_HANDOFF_TEXT}\n\n${PREVIEW_RESUME_LINE}` });
    }
    return messages;
};

/** Una ruta que se puede mostrar en la vista previa: llega a la agenda o pasa al equipo pidiendo datos. */
export interface PreviewRoute {
    id: string;
    label: string;
    steps: Array<{ question: string; answer: string }>;
    path: QualifyingPathStep[];
    captures: Record<string, string>;
    toTeam: boolean;
    handoffFieldKeys?: string[] | null;
}

/** Sin preguntas filtro, una sola ruta sin preguntas. Con ellas, las rutas que piden datos (sin modelo). */
export const previewRoutes = (tree: QualifyingTree | null | undefined): PreviewRoute[] => {
    if (!tree?.config.enabled || !tree.questions.length) {
        return [{ id: "sin_preguntas", label: "Sin preguntas filtro", steps: [], path: [], captures: {}, toTeam: false }];
    }
    return enumerateQualifyingRoutes(tree).routes
        .filter((route) => route.result === "qualify" || route.collectsData === true)
        .map((route) => ({
            id: route.id,
            label: `${route.steps.map((step) => step.answer === "Sin respuesta" ? "Sin respuesta clara" : step.answer).join(" › ")}${route.collectsData ? " (pasa al equipo)" : ""}`,
            steps: route.steps.map(({ question, answer }) => ({ question, answer })),
            path: route.path,
            captures: route.captures,
            toTeam: route.collectsData === true,
            handoffFieldKeys: route.handoffFieldKeys ?? null,
        }));
};

/** Cuántos datos pide la ruta que más pide: con más de LEAD_MESSAGE_MAX_FIELDS, conviene repartirlos. */
export const largestDataRequest = (routes: PreviewRoute[], fields: ConversationPreviewField[]): number =>
    routes.reduce((max, route) => Math.max(max, previewLeadFields({ fields, ...route }).length), 0);

/** ¿Hay alguna ruta que llegue a la agenda? Sin ella no hay horarios donde ofrecer el contacto. */
export const bookingReachable = (routes: PreviewRoute[]): boolean => routes.some((route) => !route.toTeam);
