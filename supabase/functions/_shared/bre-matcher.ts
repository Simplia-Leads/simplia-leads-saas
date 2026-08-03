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
// `docs/context/variables promt universales.md`.

export interface BreTemplate {
    name: string;
    content: string;
}

export interface BreMatcherRule {
    template: string;
    phrases: string[];
    minHits: number;
    priority: number;
}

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
    ];
    const commonInterestedTemplates = [
        "PLANTILLA_CLIENTE_INTERESADO",
        "PLANTILLA_AGRADECIMIENTO_UTIL",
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
        // Mostrar las sedes (aunque sea solo el listado por ciudad/zona) ya es
        // interés según la clasificación oficial: el usuario pidió ubicaciones
        // para elegir dónde agendar. Estuvieron en solicita_informacion hasta el
        // 2026-08-03 por una interpretación propia — la especificación las lista
        // explícitamente en `interesado`.
        "PLANTILLA_CIUDADES",
        "PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA",
        "PLANTILLA_UBICACIONES_CON_CIUDAD",
        "PLANTILLA_DATOS_CITA",
        "PLANTILLA_DATOS_INCOMPLETOS",
        "PLANTILLA_FECHA_PASADA",
        "PLANTILLA_HORA_INTERVALO",
        "PLANTILLA_HORA_FUERA_DE_ATENCION",
        "PLANTILLA_HORA_OCUPADA",
        "PLANTILLA_NO_AGENDAR_HOY",
        "PLANTILLA_DIA_NO_HABIL",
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
        && /\b(horarios disponibles|opciones horarias|lista horarios|puede elegir|cual prefiere|cuál prefiere)\b/.test(normalizedContent)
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

export interface BreMatchResult {
    stage: BreStage;
    template: string | null;
    hits?: number;
    score?: number;
    via: "phrases" | "detailed_location" | "meeting_availability" | "default";
}

/** Clasifica el último mensaje del agente contra los TEMPLATE_GROUPS generados. */
export const classifyAgentMessage = (
    agentMessage: string,
    groups: Record<BreStage, BreMatcherRule[]>,
): BreMatchResult => {
    let best: BreMatchResult | null = null;
    for (const [stage, rules] of Object.entries(groups) as Array<[BreStage, BreMatcherRule[]]>) {
        for (const rule of rules) {
            const hits = countPhraseHits(agentMessage, rule.phrases);
            if (hits < rule.minHits) continue;
            const score = hits * 100 + rule.priority;
            if (!best || score > (best.score ?? -1)) {
                best = { stage, template: rule.template, hits, score, via: "phrases" };
            }
        }
    }
    if (best) return best;

    // Respuestas redactadas ad hoc por el modelo que no calzan con ninguna
    // plantilla, pero cuyo contenido ya muestra intención clara.
    const fallbackText = normalizeMatcherText(agentMessage);
    const showsDetailedLocation =
        /\b(direccion|google maps|matriz|edificio|avenida|av\.|ubicad[ao]|se ubica|horario de atencion)\b/.test(fallbackText)
        && /\b(agendar|agendamiento|cita|agenda)\b/.test(fallbackText);
    if (showsDetailedLocation) return { stage: "interesado", template: null, via: "detailed_location" };

    const showsMeetingAvailability =
        /\b(horarios disponibles|opciones horarias|lista de horarios|puede elegir|cual prefiere)\b/.test(fallbackText)
        && /\b(reunion|meet|google meet|agenda comercial)\b/.test(fallbackText);
    if (showsMeetingAvailability) return { stage: "interesado", template: null, via: "meeting_availability" };

    return { stage: "solicita_informacion", template: null, via: "default" };
};
