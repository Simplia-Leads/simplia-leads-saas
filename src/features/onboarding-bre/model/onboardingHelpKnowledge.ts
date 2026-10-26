import gmailGuide from "@/shared/integration-guides/data/gmail";
import outlookGuide from "@/shared/integration-guides/data/outlook";
import metaAdsGuide from "@/shared/integration-guides/data/meta-ads";
import metaCapiGuide from "@/shared/integration-guides/data/meta-capi";
import type { IntegrationGuide } from "@/shared/integration-guides/types";
import { STAGE_SHORT_LABELS, WIZARD_STAGE_ORDER } from "./onboardingParts";
import { ONBOARDING_STEP_COPY } from "./onboardingStepCopy";
import { INTERNAL_INFO_SEALS } from "./onboardingBreModel";
import type { HelpEntry } from "./onboardingHelpSearch";

/**
 * Knowledge base of the onboarding "¿Te ayudo?" panel. Every answer comes
 * from real, already-reviewed content — the step copy, the model's own
 * InfoSeals, facts documented in CLAUDE.md, and the approved integration
 * guides' FAQs — never from text written for the panel alone. Loaded only
 * when the panel opens (it pulls in four guide modules).
 */
const stripMarkup = (text: string) => text.replace(/\*\*/g, "").replace(/`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

const STAGE_KEYWORDS: Record<string, string[]> = {
    before_start: ["empezar", "inicio", "bienvenida", "partes", "pasos"],
    sources: ["web", "pagina", "sitio", "redes", "instagram", "facebook", "tiktok", "enlace", "link", "url"],
    processing: ["analisis", "leyendo", "tarda", "demora", "reintentar", "fuente"],
    gaps: ["informacion", "sugerencia", "confirmar", "corregir", "encontramos"],
    internal: ["numeros", "ventas", "ticket", "ltv", "cac", "modelo", "moneda", "calculadora"],
    catalog: ["productos", "servicios", "catalogo", "precio", "documento", "excel", "plantilla"],
    qualifying: ["preguntas", "filtro", "opciones", "calificar", "bloqueante"],
    objective: ["objetivo", "citas", "reuniones", "presencial", "online", "videollamada"],
    locations: ["sedes", "sucursal", "direccion", "maps", "local", "ubicacion"],
    agenda: ["horario", "intervalo", "duracion", "cupos", "zona", "horaria", "agenda"],
    lead_fields: ["datos", "nombre", "correo", "telefono", "cedula", "identificacion", "edad", "ciudad", "obligatorio"],
    style: ["tono", "emojis", "estilo", "escribe", "mensajes"],
    generate: ["crear", "generar", "resumen", "legal", "proteccion"],
    review: ["revision", "tecnica"],
    connect: ["conectar", "gmail", "outlook", "google", "microsoft", "openai", "clave", "avisos", "meta"],
};

const stepEntries: HelpEntry[] = WIZARD_STAGE_ORDER.filter((stage) => stage !== "review").flatMap((stage) => {
    const copy = ONBOARDING_STEP_COPY[stage];
    const label = STAGE_SHORT_LABELS[stage];
    const keywords = [label, ...(STAGE_KEYWORDS[stage] ?? [])];
    return [
        { id: `${stage}-what`, question: `¿Qué hago en «${label}»?`, answer: `${copy.title} ${copy.purpose} Ejemplo: ${copy.example}`, stages: [stage], keywords: [...keywords, "que hago", "explicame", "paso"] },
        { id: `${stage}-check`, question: `¿Cómo sé que «${label}» quedó bien?`, answer: copy.check, stages: [stage], keywords: [...keywords, "bien", "correcto", "comprobar", "revisar"] },
        { id: `${stage}-fallback`, question: `No tengo el dato de «${label}», ¿qué hago?`, answer: copy.fallback, stages: [stage], keywords: [...keywords, "no tengo", "no se", "falta", "dato"] },
    ];
});

const factEntries: HelpEntry[] = [
    {
        id: "drafts",
        question: "¿Se guarda lo que escribo si cambio de paso?",
        answer: "Cada paso se guarda en tu cuenta cuando pulsas su botón de guardar. Lo que escribas sin guardar queda como borrador en este dispositivo: si cambias de paso o recargas la página, lo recuperamos, y el paso aparece marcado «Sin guardar» hasta que lo confirmes.",
        stages: [],
        keywords: ["guardar", "guardado", "borrador", "perder", "pierdo", "salir", "volver", "recargar", "cambio de paso"],
    },
    {
        id: "no-website",
        question: "No tengo página web",
        answer: "La página web es obligatoria porque de ahí leemos la información de tu negocio. Si tu negocio no tiene web, escríbenos por WhatsApp y te ayudamos a continuar.",
        stages: ["sources"],
        keywords: ["no tengo web", "sin web", "pagina", "sitio"],
    },
    {
        id: "analysis-time",
        question: "¿Cuánto tarda el análisis de mi web?",
        answer: "Suele tardar algunos minutos; el arranque puede demorar varios. No necesitas esperar: mientras tanto puedes llenar tus números de venta, lo que vendes y las preguntas antes de agendar.",
        stages: ["processing", "internal", "catalog"],
        keywords: ["tarda", "demora", "cuanto", "analisis", "esperar", "lento"],
    },
    { id: "ticket", question: "¿Qué es el ticket promedio?", answer: `${INTERNAL_INFO_SEALS.averageTicket.definition} ${INTERNAL_INFO_SEALS.averageTicket.reason} Usa «Calcúlalo conmigo»: ventas del periodo ÷ número de ventas.`, stages: ["internal"], keywords: ["ticket", "promedio"] },
    { id: "ltv", question: "¿Qué es el LTV?", answer: `${INTERNAL_INFO_SEALS.ltv.definition} ${INTERNAL_INFO_SEALS.ltv.reason} Calcúlalo como ticket promedio × compras al año × años como cliente.`, stages: ["internal"], keywords: ["ltv", "valor", "vida", "cliente"] },
    { id: "cac", question: "¿Qué es el CAC?", answer: `${INTERNAL_INFO_SEALS.cac.definition} ${INTERNAL_INFO_SEALS.cac.reason} Calcúlalo como (publicidad + otros gastos para conseguir clientes) ÷ clientes nuevos.`, stages: ["internal"], keywords: ["cac", "costo", "adquisicion", "conseguir"] },
    { id: "business-model", question: "¿Qué modelo de negocio elijo?", answer: `${INTERNAL_INFO_SEALS.businessModels.definition} Puedes marcar varias opciones, por ejemplo: ${INTERNAL_INFO_SEALS.businessModels.examples.join(", ")}.`, stages: ["internal"], keywords: ["modelo", "negocio", "suscripcion", "servicios"] },
    {
        id: "objective-change",
        question: "¿Puedo cambiar de citas a reuniones después?",
        answer: "Sí. Cuando tu asistente esté activo puedes cambiarlo desde Asistente de Ventas → Disponibilidad. Al cambiarlo hay que volver a configurar sedes, agenda, datos y tono; tus productos y preguntas se conservan.",
        stages: ["objective"],
        keywords: ["cambiar", "despues", "objetivo", "citas", "reuniones"],
    },
    {
        id: "meetings-cost",
        question: "¿Las reuniones online tienen costo extra?",
        answer: "Sí, la opción de reuniones online tiene un costo único adicional de USD 300. Funcionan con Google Meet o Microsoft Teams.",
        stages: ["objective"],
        keywords: ["costo", "precio", "reuniones", "meet", "teams", "300"],
    },
    {
        id: "timezone",
        question: "¿Qué pongo en zona horaria?",
        answer: "La zona horaria de tu negocio en formato como America/Guayaquil o Europe/Madrid. Te la sugerimos según tu país; revísala para que las horas de las reuniones salgan correctas.",
        stages: ["agenda"],
        keywords: ["zona", "horaria", "timezone", "hora"],
    },
    {
        id: "gmail-or-outlook",
        question: "¿Conecto Gmail u Outlook?",
        answer: "Conecta el correo que usa tu negocio: Google (Gmail) o Microsoft 365 (Outlook). Con uno basta; también puedes conectar los dos y elegir cuál envía los correos y cuál crea las reuniones. Cada uno tiene su guía paso a paso con video.",
        stages: ["connect"],
        keywords: ["gmail", "outlook", "google", "microsoft", "correo", "calendario", "cual"],
    },
    {
        id: "openai-key",
        question: "¿Qué es la clave de OpenAI?",
        answer: "Tu asistente conversa usando tu propia cuenta de OpenAI: creas una clave en tu cuenta y la pegas aquí. El consumo del asistente se cobra en tu cuenta de OpenAI. Pégala solo en este campo, nunca por WhatsApp ni por correo.",
        stages: ["connect"],
        keywords: ["openai", "clave", "api", "key", "chatgpt"],
    },
    {
        id: "notification-emails",
        question: "¿Qué son los correos de avisos?",
        answer: "Son los correos donde te avisamos cuando un cliente tiene una duda que el asistente no puede resolver, cuando hay un error y cuando alguien cancela. Pueden ser el mismo correo para los tres.",
        stages: ["connect"],
        keywords: ["avisos", "notificaciones", "correos", "dudas", "errores", "cancelaciones"],
    },
    {
        id: "meta-optional",
        question: "¿Tengo que conectar Meta Ads y Meta CAPI?",
        answer: "No, son opcionales: solo sirven si anuncias en Facebook o Instagram. Meta CAPI avisa a Meta cuándo un cliente agenda de verdad, para que tus anuncios encuentren más clientes como él. Puedes configurarlos después desde Integraciones.",
        stages: ["connect"],
        keywords: ["meta", "ads", "capi", "anuncios", "obligatorio", "opcional", "facebook"],
    },
    {
        id: "activation",
        question: "¿Cuándo se activa mi asistente?",
        answer: "En la prueba gratuita, apenas creas tu asistente. En un plan, cuando conectas tu clave de OpenAI (es lo único obligatorio). Después nuestro equipo hace la configuración final y te avisamos por correo cuando tu asistente esté activo.",
        stages: ["connect", "generate"],
        keywords: ["activa", "activar", "cuando", "listo", "funciona"],
    },
    {
        id: "email-optional",
        question: "¿Tengo que conectar mi correo y calendario?",
        answer: "No es obligatorio. Sin correo, tu asistente igual agenda y guarda cada cita o reunión en tu dashboard, pero no crea el evento ni el enlace de la reunión, y no se envían correos (ni la confirmación al cliente ni tus avisos). Lo conectas cuando quieras en Integraciones → Correo y Calendario. En la prueba gratuita el correo se habilita al elegir un plan.",
        stages: ["connect"],
        keywords: ["correo", "gmail", "outlook", "calendario", "obligatorio", "opcional", "despues", "prueba"],
    },
    {
        id: "secrets",
        question: "¿Puedo enviar mis claves por WhatsApp?",
        answer: "No. Las claves, contraseñas y tokens se pegan solo en los campos seguros de la plataforma. Nunca las envíes por WhatsApp, correo ni documentos.",
        stages: [],
        keywords: ["clave", "contrasena", "token", "whatsapp", "seguridad", "enviar"],
    },
];

const guideEntries = (guide: IntegrationGuide): HelpEntry[] =>
    guide.faq.map((item, index) => ({
        id: `${guide.id}-faq-${index}`,
        question: item.q,
        answer: `${stripMarkup(item.a)} (Guía: ${guide.title})`,
        stages: ["connect"],
        keywords: [guide.title],
    }));

export const ONBOARDING_HELP_KNOWLEDGE: HelpEntry[] = [
    ...factEntries,
    ...stepEntries,
    ...[gmailGuide, outlookGuide, metaAdsGuide, metaCapiGuide].flatMap(guideEntries),
];
