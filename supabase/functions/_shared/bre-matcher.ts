// Matcher determinístico del bot BRE: clasifica la última respuesta del agente
// en una etapa del pipeline (bienvenida / solicita_informacion / interesado /
// desinteresado / cita_agendada / tiene_dudas) para etiquetar la conversación
// en Chatwoot.
//
// Vive aquí (y no dentro de onboarding-bre-api/index.ts) porque es lógica pura
// y determinista: sin Deno, sin fetch, sin Supabase. Eso permite testearla
// desde Node con jiti (tests/features/breMatcher.test.mjs), que es la única
// forma de evitar que estas reglas se rompan en silencio — un error acá se
// traduce en etiquetas equivocadas en el CRM del negocio, no en una excepción
// visible.
//
// La clasificación oficial por plantilla está en
// `docs/ajustes/DEFINICION_OPERATIVA_SQL_v2.0.md` (reemplaza, desde 2026-08-25, a
// `PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md` — ver la nota al inicio de ese
// documento). `interesado` es literalmente `sqlTags` del embudo (tarjeta «Leads
// calificados»). Desde el 2026-12-08 (SQL v2) ya NO es lo que se cobra: el SQL
// facturable es la cita o reunión que el asistente agenda (`bot_booking` en
// `public.billing_qualified_leads`). Cualquier ajuste futuro debe pasar por ese
// mismo documento.
//
// Resuelto 2026-08-25 (ver N8N_WORKFLOW.md §41): `PLANTILLA_CLIENTE_TIENE_DUDAS`
// también aplica `interesado` y `PLANTILLA_CONFIRMACION`/`PLANTILLA_CONFIRMACION_REUNION`
// lo garantizan como red de seguridad al confirmar — pero NO viven aquí, porque
// este clasificador solo puede devolver UNA etapa por turno. La lógica vive en los
// nodos de n8n que escriben las labels en Chatwoot (`label lead`, `label "CITA
// AGENDADA"`, `label "Cita Agendada"1`), porque Chatwoot reemplaza el set completo
// de labels en cada escritura y nunca lo mezcla — el ajuste tenía que ir donde se
// decide qué se escribe, no en el clasificador. Este archivo sigue siendo la única
// fuente de verdad para `pipeline_stage`; ese campo no cambió.

export interface BreTemplate {
    name: string;
    content: string;
}

export interface BreMatcherRule {
    template: string;
    phrases: string[];
    minHits: number;
    priority: number;
    /** Ver CONDITIONAL_INTEREST_TEMPLATES: solo cuenta como match de `interesado`
     *  si además el último mensaje del USUARIO muestra intención comercial
     *  explícita — el nombre de la plantilla ya no basta por sí solo. */
    conditional?: boolean;
}

// Plantillas que pueden disparar tanto una consulta puramente informativa como
// un avance real hacia agendar, con el MISMO texto de plantilla en ambos casos
// (p. ej. "¿dónde queda la sede más cercana?" y "quiero agendar en la sede que
// me quede cerca" terminan en la misma PLANTILLA_REFERENCIA_MATCH). El nombre
// de la plantilla no distingue esos dos casos — hace falta mirar qué dijo el
// usuario en su último mensaje (ver hasExplicitCommercialIntent).
//
// PLANTILLA_CLIENTE_INTERESADO se sumó aquí el 2026-08-25
// (DEFINICION_OPERATIVA_SQL_v2.0.md §6, §9): "Me interesa." suelto, sin
// contexto, es ambiguo y NO debe marcar SQL; "Me interesa el plan premium.
// Quiero que un asesor me llame hoy." sí. Antes marcaba interesado sin
// condición.
export const CONDITIONAL_INTEREST_TEMPLATES = new Set([
    "PLANTILLA_REFERENCIA_MATCH",
    "PLANTILLA_VISITA_SIN_CITA",
    "PLANTILLA_CLIENTE_INTERESADO",
]);

export type BreStage =
    | "bienvenida"
    | "solicita_informacion"
    | "interesado"
    | "desinteresado"
    | "cita_agendada"
    | "tiene_dudas";

export const isResponseTemplateName = (name: string) => /^PLANTILLA_[A-Z0-9_]+$/.test(String(name || "").trim());

// Las frases son la huella con la que el matcher reconoce qué plantilla usó el
// bot. Los placeholders ([nombre], [fecha], {zona_o_ciudad}...) se rellenan con
// valores reales en la conversación, así que NO se pueden dejar como un hueco
// dentro de la frase: "le agradecemos mucho [nombre]." quedaba como
// "le agradecemos mucho ." y jamás hacía substring-match contra el mensaje real
// "le agradecemos mucho Juan Pereira.". Por eso se corta la línea EN el
// placeholder y se conserva cada fragmento estable por separado.
export const extractTemplatePhrases = (content: string): string[] => {
    const lines = String(content || "")
        .replace(/\\n/g, "\n")
        .replace(/\{\{[\s\S]*?\}\}/g, "\n")
        .split(/\n+/);
    const phrases: string[] = [];
    for (const rawLine of lines) {
        for (const segment of rawLine.split(/\[[^\]]*\]|\{[^}]*\}/g)) {
            const cleaned = segment
                .replace(/[•*]/g, " ")
                .replace(/\s+/g, " ")
                .trim()
                .replace(/^[,;:.!?¡¿\-\s]+/, "")
                .replace(/[,;:\-\s]+$/, "");
            if (cleaned.length >= 14 && !phrases.includes(cleaned)) phrases.push(cleaned);
        }
    }
    return phrases.length ? phrases.slice(0, 6) : ["plantilla conversacional del prompt candidato"];
};

// Fragmentos que NUNCA son una respuesta completa por sí solos: el aviso legal
// se envía incrustado dentro de PLANTILLA_BIENVENIDA_CON_DATOS o de
// PLANTILLA_CONFIRMACION. Como regla propia del matcher solo produce falsos
// positivos, así que no entra a TEMPLATE_GROUPS.
export const NON_STANDALONE_MATCHER_TEMPLATES = new Set(["PLANTILLA_LOPDP"]);

export const templatePhraseKey = (phrase: string) => String(phrase || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export const buildMatcherGroupRule = (template: BreTemplate, priority: number, minHits = 1): BreMatcherRule => ({
    template: template.name,
    phrases: extractTemplatePhrases(template.content),
    minHits,
    priority,
    conditional: CONDITIONAL_INTEREST_TEMPLATES.has(String(template.name || "").trim().toUpperCase()),
});

const templateNameIn = (name: string, values: string[]) => values.includes(name);

export const inferMatcherStageForTemplate = (template: BreTemplate, isAppointments: boolean): BreStage => {
    const name = String(template.name || "").toUpperCase();
    const normalizedContent = String(template.content || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    const commonWelcomeTemplates = [
        "PLANTILLA_BIENVENIDA",
        "PLANTILLA_BIENVENIDA_CON_DATOS",
        "PLANTILLA_BIENVENIDA_FALTAN_DATOS",
        "PLANTILLA_BIENVENIDA_SIN_DATOS",
    ];
    const commonInformationTemplates = [
        "PLANTILLA_AGRADECIMIENTO_LIMITADO",
        // Cierra una interacción puramente informativa ("me alegra haber podido
        // ayudar con la información que necesita") — no hay avance comercial
        // confirmado, es el mismo caso que PLANTILLA_AGRADECIMIENTO_LIMITADO.
        // Movida aquí desde `interesado` el 2026-08-24
        // (antes PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md §6, hoy
        // DEFINICION_OPERATIVA_SQL_v2.0.md).
        "PLANTILLA_AGRADECIMIENTO_UTIL",
        // Nueva 2026-08-25 (DEFINICION_OPERATIVA_SQL_v2.0.md §9): propone
        // coordinar cita/reunión cuando el árbol de preguntas filtro califica al
        // lead, pero el documento es explícito en que "no debe aplicar la
        // etiqueta al enviarse" — interesado se activa recién en el turno
        // SIGUIENTE si el usuario acepta avanzar (esa siguiente plantilla ya
        // clasifica a interesado por su cuenta, p. ej.
        // PLANTILLA_INTERES_CON_CIUDAD/PLANTILLA_DATOS_CITA/PLANTILLA_MOSTRAR_HORARIOS).
        "PLANTILLA_LEAD_CALIFICADO",
    ];
    // Etapa BASE = interesado, pero está en CONDITIONAL_INTEREST_TEMPLATES:
    // buildMatcherConfigFromTemplates marca su regla como `conditional`, así que
    // en runtime solo cuenta como interesado si el ÚLTIMO MENSAJE DEL USUARIO
    // muestra intención comercial explícita (DEFINICION_OPERATIVA_SQL_v2.0.md
    // §6, §9 — "Me interesa." solo, sin contexto, NO es SQL).
    const commonInterestedTemplates = [
        "PLANTILLA_CLIENTE_INTERESADO",
    ];
    const commonNotInterestedTemplates = [
        "PLANTILLA_NO_INTERES",
        "PLANTILLA_NO_APLICA",
        "PLANTILLA_LENGUAJE_OFENSIVO_CIERRE",
        "PLANTILLA_NO_AYUDA",
        "PLANTILLA_EQUIVOCACION_CHAT",
    ];
    const appointmentInformationTemplates = [
        "PLANTILLA_SIN_CITAS",
        "PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR",
        "PLANTILLA_NUMERO_OBLIGATORIO",
        "PLANTILLA_MIS_CITAS",
        "PLANTILLA_CANCELACION_CITA_ABORTADA",
        "PLANTILLA_CITA_CANCELADA",
        // Revertido el 2026-08-24: son navegación/listado de ubicación, no una
        // acción hacia agendar por sí solas (el usuario solo dijo desde qué
        // ciudad escribe, o el bot dedujo una zona y mostró sedes). Habían
        // pasado a `interesado` el 2026-08-03 por una interpretación propia del
        // matcher; PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md §7.3 las
        // lista explícitamente como plantillas que NO deben activar `interesado`.
        "PLANTILLA_CIUDADES",
        "PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA",
        "PLANTILLA_UBICACIONES_CON_CIUDAD",
    ];
    const meetingInformationTemplates = [
        "PLANTILLA_CONSULTA_UNA_REUNION",
        "PLANTILLA_CONSULTA_VARIAS_REUNIONES",
        "PLANTILLA_CONSULTA_SIN_REUNIONES",
        "PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR",
        "PLANTILLA_NUMERO_OBLIGATORIO",
        "PLANTILLA_CANCELACION_ABORTADA",
    ];
    const appointmentInterestedTemplates = [
        "PLANTILLA_INTERES_CON_CIUDAD",
        "PLANTILLA_INTERES_CON_AGENCIA",
        "PLANTILLA_DATOS_CITA",
        "PLANTILLA_DATOS_INCOMPLETOS",
        "PLANTILLA_FECHA_PASADA",
        "PLANTILLA_HORA_INTERVALO",
        "PLANTILLA_HORA_FUERA_DE_ATENCION",
        "PLANTILLA_HORA_OCUPADA",
        "PLANTILLA_NO_AGENDAR_HOY",
        "PLANTILLA_DIA_NO_HABIL",
        // CONDICIONALES (ver CONDITIONAL_INTEREST_TEMPLATES más abajo): su etapa
        // base es `interesado`, pero buildMatcherConfigFromTemplates marca su
        // regla como `conditional`, así que en runtime solo cuentan como
        // `interesado` si el ÚLTIMO MENSAJE DEL USUARIO además muestra intención
        // comercial explícita (PROPUESTA_FINAL_CLASIFICACION_SQL_PLANTILLAS.md
        // §7.2: "Consultar cuál sede queda cerca no es suficiente" /
        // "No marca si solo pregunta si se puede acudir sin cita"). Sin ese
        // segundo requisito, el nombre de plantilla por sí solo no distingue
        // "¿dónde queda la más cercana?" de "quiero agendar en la más cercana".
        "PLANTILLA_REFERENCIA_MATCH",
        "PLANTILLA_VISITA_SIN_CITA",
    ];
    const meetingInterestedTemplates = [
        "PLANTILLA_NO_AGENDAR_HOY",
        "PLANTILLA_FECHA_PASADA",
        "PLANTILLA_DIA_NO_HABIL",
        "PLANTILLA_HORA_NO_EN_PUNTO",
        "PLANTILLA_HORA_FUERA_DE_ATENCION",
        "PLANTILLA_HORA_OCUPADA",
        "PLANTILLA_MOSTRAR_HORARIOS",
        "PLANTILLA_DATOS_REUNION",
        "PLANTILLA_DATOS_REUNION_INCOMPLETOS",
        "PLANTILLA_PEDIR_UBICACION_REUNION",
    ];
    const appointmentNotInterestedTemplates = [
        "PLANTILLA_UBICACION_DESCONOCIDA",
        "PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA",
        "PLANTILLA_CIUDAD_SIN_AGENCIA",
        "PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE",
        "PLANTILLA_UBICACIONES_SIN_CIUDAD",
        "PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD",
    ];

    if (templateNameIn(name, ["PLANTILLA_CONFIRMACION", "PLANTILLA_CONFIRMACION_REUNION"])) {
        return "cita_agendada";
    }
    if (name === "PLANTILLA_CLIENTE_TIENE_DUDAS") {
        return "tiene_dudas";
    }
    if (templateNameIn(name, commonNotInterestedTemplates)) {
        return "desinteresado";
    }
    if (isAppointments && templateNameIn(name, appointmentNotInterestedTemplates)) {
        return "desinteresado";
    }
    if (templateNameIn(name, commonWelcomeTemplates)) {
        return "bienvenida";
    }
    if (templateNameIn(name, commonInterestedTemplates)) {
        return "interesado";
    }
    if (isAppointments && templateNameIn(name, appointmentInterestedTemplates)) {
        return "interesado";
    }
    if (!isAppointments && templateNameIn(name, meetingInterestedTemplates)) {
        return "interesado";
    }
    const showsDetailedAppointmentLocation = isAppointments
        && /\b(sede confirmada|direccion|google maps|maps|horario|edificio|avenida|av\.|ubicad[ao]|matriz)\b/.test(normalizedContent)
        && /\b(agendamiento|agendar|cita|agenda)\b/.test(normalizedContent);
    if (showsDetailedAppointmentLocation) {
        return "interesado";
    }
    const showsMeetingAvailability = !isAppointments
        && /\b(horarios disponibles|opciones horarias|lista horarios|puede elegir|puedes elegir|cual prefiere|cuál prefiere|cual prefieres|cuál prefieres)\b/.test(normalizedContent)
        && /\b(reunion|meet|google meet|agenda comercial)\b/.test(normalizedContent);
    if (showsMeetingAvailability) {
        return "interesado";
    }
    if (templateNameIn(name, commonInformationTemplates)) {
        return "solicita_informacion";
    }
    if (isAppointments && templateNameIn(name, appointmentInformationTemplates)) {
        return "solicita_informacion";
    }
    if (!isAppointments && templateNameIn(name, meetingInformationTemplates)) {
        return "solicita_informacion";
    }
    if (/^PLANTILLA_FAQ_/.test(name)) {
        return "solicita_informacion";
    }
    return "solicita_informacion";
};

export const buildMatcherConfigFromTemplates = (
    templates: BreTemplate[],
    isAppointments: boolean,
): Record<BreStage, BreMatcherRule[]> => {
    const groups: Record<BreStage, BreMatcherRule[]> = {
        bienvenida: [],
        solicita_informacion: [],
        interesado: [],
        desinteresado: [],
        cita_agendada: [],
        tiene_dudas: [],
    };
    const seen = new Set<string>();
    const matchableTemplates = templates
        .filter((template) => isResponseTemplateName(template.name))
        .filter((template) => !NON_STANDALONE_MATCHER_TEMPLATES.has(String(template.name || "").trim().toUpperCase()))
        .filter((template) => {
            const name = String(template.name || "").trim();
            if (seen.has(name)) return false;
            seen.add(name);
            return true;
        });

    // El texto que se repite palabra por palabra en varias plantillas (el aviso
    // legal LOPDP va literal dentro de la bienvenida con datos Y de la
    // confirmación) no distingue nada. Si se deja como frase de match, la
    // plantilla con mayor prioridad se lleva cualquier mensaje que lo contenga:
    // un simple saludo con el aviso legal terminaba etiquetado "cita_agendada".
    // Solo se usan como huella las frases exclusivas de UNA plantilla.
    const phraseOwners = new Map<string, number>();
    for (const template of matchableTemplates) {
        for (const phrase of new Set(extractTemplatePhrases(template.content).map(templatePhraseKey))) {
            phraseOwners.set(phrase, (phraseOwners.get(phrase) || 0) + 1);
        }
    }

    matchableTemplates.forEach((template) => {
        const stage = inferMatcherStageForTemplate(template, isAppointments);
        const priority =
            stage === "cita_agendada" ? 100
                : stage === "tiene_dudas" ? 90
                    : stage === "desinteresado" ? 84
                        : stage === "interesado" ? 82
                            : stage === "bienvenida" ? 80
                                : 70;
        const minHits = 1;
        const rule = buildMatcherGroupRule(template, priority - Math.min(groups[stage].length, 30), minHits);
        const exclusivePhrases = rule.phrases.filter((phrase) => (phraseOwners.get(templatePhraseKey(phrase)) || 0) === 1);
        // Si TODAS sus frases son compartidas se conservan las originales, para
        // no dejar una plantilla sin ninguna forma de hacer match nunca.
        if (exclusivePhrases.length) rule.phrases = exclusivePhrases;
        groups[stage].push(rule);
    });
    return groups;
};

// ---------------------------------------------------------------------------
// Runtime del matcher. Es un espejo EXACTO de la parte de scoring del código
// que buildMatcherCode() genera y que corre dentro del nodo n8n
// PIPELINE_STAGE_MATCHER. Se replica aquí para poder testear en Node que una
// respuesta real del bot cae en la etapa correcta; si se cambia una, hay que
// cambiar la otra.
// ---------------------------------------------------------------------------

export const normalizeMatcherText = (text: string) => String(text || "")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\r/g, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\[\[[\s\S]*?\]\]/g, " ")
    .replace(/\[[^\]]*?\]/g, " ")
    .replace(/\{\{[\s\S]*?\}\}/g, " ")
    .replace(/\{[^}]*?\}/g, " ")
    .replace(/[^a-z0-9\s:\/\-\.,;!?\(\)\$@_]/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const countPhraseHits = (text: string, phrases: string[]) => {
    const normalized = normalizeMatcherText(text);
    return (phrases || []).reduce((count, phrase) => {
        const normalizedPhrase = normalizeMatcherText(phrase);
        return normalizedPhrase && normalized.includes(normalizedPhrase) ? count + 1 : count;
    }, 0);
};

const containsAnyPhrase = (text: string, phrases: string[]) => {
    const normalized = normalizeMatcherText(text);
    return phrases.some((phrase) => {
        const normalizedPhrase = normalizeMatcherText(phrase);
        return normalizedPhrase && normalized.includes(normalizedPhrase);
    });
};

// Frases mínimas y deterministas (sin IA) que evidencian que el USUARIO — no
// el bot — ya decidió avanzar. Solo se consultan para las plantillas
// marcadas `conditional` (CONDITIONAL_INTEREST_TEMPLATES). Es una
// aproximación necesariamente imperfecta (este nodo no llama IA, ver el
// comentario de cabecera del archivo): prioriza no marcar `interesado` de más
// (falso negativo) sobre inflarlo de nuevo (falso positivo), que es
// exactamente el problema que originó este ajuste.
const COMMERCIAL_INTENT_PHRASES = [
    "si quiero", "sí quiero", "si deseo", "sí deseo",
    "quiero agendar", "deseo agendar", "quisiera agendar",
    "quiero reservar", "quisiera reservar",
    "quiero una cita", "quiero la cita", "quisiera una cita",
    "quiero visitar", "quisiera visitar", "quiero ir", "quiero pasar", "voy a ir",
    "agendemos", "agendar por favor", "si, agendemos", "sí, agendemos",
    "adelante", "dale", "de acuerdo", "vamos con eso", "hagamoslo",
    "confirmo", "acepto", "si por favor", "sí por favor",
    // DEFINICION_OPERATIVA_SQL_v2.0.md §3: "pide hablar con un asesor o ser
    // contactado" y "confirma que desea comprar/contratar/inscribirse" también
    // son intención comercial explícita, no solo el vocabulario de agendar.
    "hablar con un asesor", "quiero un asesor", "que me llame un asesor",
    "asesor me llame", "que me llamen", "que me contacten", "quiero que me llamen",
    "quiero que me contacten", "quiero comprar", "quiero contratar",
    "quiero inscribirme", "quiero una llamada", "quisiera una llamada",
];

export const hasExplicitCommercialIntent = (userMessage: string) =>
    containsAnyPhrase(userMessage, COMMERCIAL_INTENT_PHRASES);

export interface BreMatchResult {
    stage: BreStage;
    template: string | null;
    hits?: number;
    score?: number;
    via: "phrases" | "detailed_location" | "meeting_availability" | "default";
}

/** Clasifica el último mensaje del agente contra los TEMPLATE_GROUPS generados.
 *  `userMessage` (el último mensaje del USUARIO, no del bot) solo se usa para
 *  las reglas `conditional` — ver CONDITIONAL_INTEREST_TEMPLATES. */
export const classifyAgentMessage = (
    agentMessage: string,
    groups: Record<BreStage, BreMatcherRule[]>,
    userMessage = "",
): BreMatchResult => {
    let best: BreMatchResult | null = null;
    for (const [stage, rules] of Object.entries(groups) as Array<[BreStage, BreMatcherRule[]]>) {
        for (const rule of rules) {
            const hits = countPhraseHits(agentMessage, rule.phrases);
            if (hits < rule.minHits) continue;
            if (rule.conditional && !hasExplicitCommercialIntent(userMessage)) continue;
            const score = hits * 100 + rule.priority;
            if (!best || score > (best.score ?? -1)) {
                best = { stage, template: rule.template, hits, score, via: "phrases" };
            }
        }
    }
    if (best) return best;

    // Respuestas redactadas ad hoc por el modelo que no calzan con ninguna
    // plantilla, pero cuyo contenido ya muestra intención clara. El mismo caso
    // ambiguo que PLANTILLA_REFERENCIA_MATCH (detalle de sede + mención de
    // "agendar" también aparece al responder un simple "¿dónde queda?"), así
    // que exige el mismo requisito de intención comercial del usuario.
    const fallbackText = normalizeMatcherText(agentMessage);
    const showsDetailedLocation =
        /\b(direccion|google maps|matriz|edificio|avenida|av\.|ubicad[ao]|se ubica|horario de atencion)\b/.test(fallbackText)
        && /\b(agendar|agendamiento|cita|agenda)\b/.test(fallbackText);
    if (showsDetailedLocation && hasExplicitCommercialIntent(userMessage)) return { stage: "interesado", template: null, via: "detailed_location" };

    const showsMeetingAvailability =
        /\b(horarios disponibles|opciones horarias|lista de horarios|puede elegir|puedes elegir|cual prefiere|cual prefieres)\b/.test(fallbackText)
        && /\b(reunion|meet|google meet|agenda comercial)\b/.test(fallbackText);
    if (showsMeetingAvailability) return { stage: "interesado", template: null, via: "meeting_availability" };

    return { stage: "solicita_informacion", template: null, via: "default" };
};
