import { CircleHelp, Facebook, Instagram, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type BreSourceType, type InfoSealV1, type OnboardingBreProjectV1, type DynamicQuestionV1 } from "@/features/onboarding-bre/domain/types";
import { CONTEXT_FIELD_LABELS, DYNAMIC_FIELD_PLACEHOLDERS } from "@/features/onboarding-bre/model/onboardingBreModel";

export const projectKey = (projectId: string) => ["onboarding-bre", "project", projectId] as const;

export const SOURCE_FIELDS: Array<{ type: BreSourceType; label: string; placeholder: string; required?: boolean; comingSoon?: boolean }> = [
    { type: "website", label: "Sitio web oficial", placeholder: "https://empresa.com", required: true },
    { type: "instagram", label: "Instagram", placeholder: "@tuempresa o instagram.com/tuempresa" },
    { type: "facebook", label: "Facebook", placeholder: "https://facebook.com/empresa" },
    { type: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@empresa" },
    { type: "linkedin", label: "LinkedIn", placeholder: "Próximamente", comingSoon: true },
    { type: "youtube", label: "YouTube", placeholder: "https://youtube.com/@empresa" },
];

export const POLISHED_CARD_CLASS = "rounded-xl border shadow-card transition-all duration-300 hover:shadow-card-hover animate-fade-in";

export type IconBadgeVariant = "default" | "primary" | "accent" | "success" | "warning" | "destructive";

export const ICON_BADGE_VARIANT_CLASS: Record<IconBadgeVariant, string> = {
    default: "bg-secondary text-primary",
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent-foreground/20 text-accent-foreground",
    success: "bg-success/20 text-success",
    warning: "bg-warning/20 text-warning",
    destructive: "bg-destructive/20 text-destructive",
};

export const IconBadge = ({ icon: Icon, variant = "default", className, iconClassName }: { icon: LucideIcon; variant?: IconBadgeVariant; className?: string; iconClassName?: string }) => (
    <div className={`flex items-center justify-center rounded-lg p-2.5 ${ICON_BADGE_VARIANT_CLASS[variant]} ${className || ""}`}>
        <Icon className={iconClassName || "h-5 w-5"} />
    </div>
);

export const selectableCardClass = (selected: boolean) =>
    `w-full rounded-xl border p-5 shadow-card transition-all duration-200 ${selected ? "border-primary bg-primary/5 shadow-card-hover scale-[1.02]" : "hover:border-primary/50 hover:shadow-card-hover"}`;

export const staggerDelay = (index: number) => ({ animationDelay: `${Math.min(index, 8) * 50}ms` });

export const LoadingOverlay = ({ label = "Guardando..." }: { label?: string }) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm animate-fade-in">
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-8 py-6 shadow-card-hover">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">{label}</p>
        </div>
    </div>
);

export const SelectableOptionCard = ({ selected, icon, label, description, onClick }: { selected: boolean; icon: LucideIcon; label: string; description: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} className={`${selectableCardClass(selected)} flex flex-col items-center text-center`}>
        <IconBadge icon={icon} variant={selected ? "primary" : "default"} className={`mb-4 h-14 w-14 rounded-full ${selected ? "animate-scale-in" : ""}`} iconClassName="h-7 w-7" />
        <p className="text-base font-semibold">{label}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
    </button>
);

export const CATEGORY_LABELS: Record<string, string> = {
    identity: "Identidad",
    classification: "Clasificación comercial",
    offer: "Oferta comercial",
    icp: "Cliente ideal inferido",
    communication: "Comunicación y tono",
    faqs: "FAQs candidatas",
    locations: "Ubicaciones posibles",
    hours: "Horarios visibles",
    contacts: "Contactos y canales",
    marketing: "Marketing y contenido",
    legal: "Información legal visible",
};

export const SOURCE_TYPE_LABELS: Record<string, string> = {
    website: "Sitio web",
    landing_page: "Landing page",
    instagram: "Instagram",
    facebook: "Facebook",
    tiktok: "TikTok",
    linkedin: "LinkedIn",
    youtube: "YouTube",
    google_maps: "Google Maps",
    other: "Otra fuente",
};

export const STATUS_LABELS: Record<string, string> = {
    draft: "Borrador",
    sources_ready: "Fuentes listas",
    scraping: "Procesando",
    review_context: "Revisar contexto",
    collecting_answers: "Completando información",
    base_context_complete: "Contexto base completo",
    objective_selected: "Objetivo seleccionado",
    locations_configured: "Sedes configuradas",
    agenda_configured: "Agenda configurada",
    lead_fields_configured: "Datos del lead configurados",
    style_configured: "Estilo configurado",
    generating_bot: "Generando asistente",
    ready_for_technical_review: "Listo para revisión técnica",
    pending: "Pendiente",
    queued: "En cola",
    processing: "Procesando",
    completed: "Completada",
    partial: "Parcial",
    platform_blocked: "Plataforma bloqueada",
    failed: "Fallida",
};

export const fieldLabel = (key: string) => key
    ? CONTEXT_FIELD_LABELS[key] || key
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")
    : "";

export const sourceTypeLabel = (type?: string | null) => type ? SOURCE_TYPE_LABELS[type] || fieldLabel(type) : "Fuente";

/**
 * Señales de que un mensaje ya viene en español (acentos, signos de apertura o
 * palabras que el backend usa en sus validaciones). Se prefiere dejar pasar un
 * mensaje dudoso antes que tapar uno bueno con un genérico.
 */
const looksSpanish = (value: string) => /[áéíóúñü¿¡]/i.test(value)
    || /\b(no se pudo|no tienes|debes|debe|revisa|falta|faltan|inv[aá]lid\w*|requiere|selecciona|agrega|m[aá]ximo|m[ií]nimo|configura\w*|intenta|ya existe|caracteres)\b/i.test(value);

/** Marcadores típicos del inglés de supabase-js, Postgres o el navegador. */
const looksEnglish = (value: string) => /\b(the|failed|invalid|request|cannot|unable|must|required|unexpected|missing|does not|was not|is not|not found|error)\b/i.test(value);

export const toSpanishError = (message?: string | null) => {
    const value = String(message || "").trim();
    if (!value) return "No se pudo completar la acción.";
    const lower = value.toLowerCase();
    const httpMatch = value.match(/HTTP\s+(\d+)/i);
    if (lower.includes("tiktok did not expose public profile metadata")
        || lower.includes("tiktok public profile metadata is incomplete")
        || lower.includes("tiktok no expuso datos públicos")) {
        return "TikTok no expuso datos públicos utilizables. El perfil existe, pero no tiene biografía, videos o contenido adicional disponible para extraer.";
    }
    if (lower.includes("no expuso datos públicos utilizables")) {
        return value;
    }
    if (lower.includes("this account does not have any videos posted")) {
        return "La cuenta existe, pero no tiene videos públicos para extraer.";
    }
    if (lower.includes("linkedin blocked automated public extraction")) {
        return "LinkedIn bloqueó la extracción pública automatizada. La fuente queda registrada como no disponible públicamente.";
    }
    if (lower.includes("platform requires authentication") || lower.includes("requires authentication")) {
        return "La plataforma requiere inicio de sesión para mostrar esa información pública.";
    }
    if (lower.includes("blocked public extraction")) {
        return "La plataforma bloqueó la extracción pública automatizada.";
    }
    if (lower.includes("public page did not expose readable content")) {
        return "La fuente pública existe o fue proporcionada, pero no expuso contenido legible para extraer. Se acepta como fuente parcial si no es el sitio web obligatorio.";
    }
    if (lower.includes("website did not expose crawlable public content")) {
        return "El sitio web no expuso contenido público rastreable.";
    }
    if (lower.includes("website crawler failed")) {
        return "El rastreador del sitio web no pudo completar el análisis.";
    }
    if (lower.includes("only http and https urls are allowed")) {
        return "Solo se permiten URLs con HTTP o HTTPS.";
    }
    if (lower.includes("local or metadata hosts are not allowed")) {
        return "No se permiten direcciones locales, privadas o de metadata cloud.";
    }
    if (httpMatch) {
        return `La fuente devolvió HTTP ${httpMatch[1]}; no se pudo extraer contenido público utilizable.`;
    }
    if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("load failed")) {
        return "No se pudo conectar con el servicio. Revisa la conexión e intenta nuevamente.";
    }
    // supabase-js habla en inglés cuando no puede leer el cuerpo de la
    // respuesta: esos textos llegaban tal cual al cliente.
    if (lower.includes("edge function returned a non-2xx")) {
        return "El servidor rechazó la operación. Revisa los datos marcados e intenta de nuevo.";
    }
    if (lower.includes("failed to send a request to the edge function")) {
        return "No se pudo contactar al servidor. Revisa tu conexión e intenta de nuevo.";
    }
    if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborted")) {
        return "La operación tardó demasiado. Intenta de nuevo.";
    }
    if (lower.includes("jwt expired") || lower.includes("unauthorized") || lower.includes("not authenticated")) {
        return "Tu sesión expiró. Vuelve a iniciar sesión.";
    }
    if (lower.includes("row-level security") || lower.includes("permission denied")) {
        return "No tienes permiso para hacer este cambio.";
    }
    // El backend ya responde en español, así que su mensaje pasa intacto. Lo
    // que NO puede pasar es que un texto en inglés llegue al negocio: si no
    // hay ninguna señal de español, se traduce a un mensaje genérico y el
    // original queda en consola para poder darle su propia traducción después.
    if (looksSpanish(value)) return value;
    if (looksEnglish(value)) {
        console.warn("[toSpanishError] mensaje sin traducir:", value);
        return "No se pudo completar la acción. Revisa los datos e intenta de nuevo.";
    }
    return value;
};

export const questionInputPlaceholder = (question: DynamicQuestionV1) => {
    if (question.fieldKey === "faqs") return "Escribe aquí entre 3 y 20 preguntas frecuentes con su respuesta. Si tienes más contexto útil, aprovecha y agrega varias...";
    if (question.fieldKey === "country") return "Escribe aquí el país principal...";
    return "Escribe aquí la respuesta real del negocio...";
};

export const questionFormatHelp = (question: DynamicQuestionV1) => DYNAMIC_FIELD_PLACEHOLDERS[question.fieldKey];

export const valueToText = (value: unknown) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map((item) => typeof item === "string" ? item : JSON.stringify(item)).join("\n");
    return JSON.stringify(value, null, 2);
};

export const editorValue = (original: unknown, text: string): unknown => {
    if (Array.isArray(original)) return text.split("\n").map((item) => item.trim()).filter(Boolean);
    if (original && typeof original === "object") {
        try {
            return JSON.parse(text);
        } catch {
            return text;
        }
    }
    return text.trim();
};

export const normalizeText = (value: string) => value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export const getProjectContextText = (project: OnboardingBreProjectV1, key: string) => valueToText(project.contextFields.find((field) => field.key === key)?.value).trim();

export const isEcuadorProject = (project: OnboardingBreProjectV1) => normalizeText(getProjectContextText(project, "country")).includes("ecuador");

export const singularLocationLabel = (locationTerm?: string | null) => {
    const normalized = normalizeText(locationTerm || "sede");
    if (normalized === "agencias") return "Agencia";
    if (normalized === "sucursales") return "Sucursal";
    if (normalized === "locales") return "Local";
    if (normalized === "oficinas") return "Oficina";
    if (normalized === "puntos de atencion") return "Punto de atención";
    return "Sede";
};

export const CAPACITY_OPTIONS = [1, 2, 3, 4, 5, 10] as const;

export const MEETING_DURATION_OPTIONS = [15, 30, 60, 120] as const;

export const InfoSeal = ({ info }: { info: InfoSealV1 }) => (
    <Popover>
        <PopoverTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Ver información del campo">
                <CircleHelp className="h-4 w-4" />
            </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] space-y-3 text-sm">
            <div>
                <p className="font-semibold">Qué significa</p>
                <p className="text-muted-foreground">{info.definition}</p>
            </div>
            <div>
                <p className="font-semibold">Ejemplos</p>
                <p className="text-muted-foreground">{info.examples.join(" · ")}</p>
            </div>
            <div>
                <p className="font-semibold">Por qué se pide</p>
                <p className="text-muted-foreground">{info.reason}</p>
            </div>
            <div>
                <p className="font-semibold">Formato esperado</p>
                <p className="text-muted-foreground">{info.expectedFormat}</p>
            </div>
        </PopoverContent>
    </Popover>
);
