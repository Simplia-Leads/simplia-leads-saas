import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ONBOARDING_PATH, onboardingProjectPath } from "@/app/routes";
import {
    AlertCircle,
    ArrowLeft,
    Bot,
    Building2,
    CalendarClock,
    CalendarDays,
    Check,
    CheckCircle2,
    ChevronRight,
    CirclePlus,
    CircleHelp,
    Clock3,
    ExternalLink,
    Facebook,
    FileText,
    Globe2,
    Instagram,
    Linkedin,
    ListChecks,
    Loader2,
    LogOut,
    MapPin,
    Music2,
    Plus,
    Receipt,
    RefreshCw,
    Save,
    ShieldCheck,
    Smile,
    Sparkles,
    Target,
    TrendingUp,
    Wifi,
    Youtube,
    type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { fetchNotificationSettings, saveNotificationSettings, type OrganizationNotificationSettings } from "@/infrastructure/supabase/OrganizationSettingsClient";
import {
    getIntegrationsStatus,
    requestActivation,
    saveGoogleCalendarCredential,
    saveMicrosoftCredential,
    savePendingMetaAds,
    savePendingMetaCapi,
    setIntegrationProviders,
    type OrganizationIntegrationsStatus,
} from "@/infrastructure/supabase/OrganizationIntegrationsClient";
import { CATALOG_DEFAULT_LIMITS, validateCatalogItems, type CatalogItem } from "@/domain/bre/catalog";
import { emptyQualifyingTree, validateQualifyingTree, type QualifyingTree } from "@/domain/bre/qualifyingTree";
import { collectQualifyingWarnings, qualifyingQuestionNumbering } from "@/domain/bre/qualifyingWarnings";
import { enumerateQualifyingRoutes } from "@/domain/bre/qualifyingRoutes";
import { CatalogEditor } from "@/shared/ui/catalog/CatalogEditor";
import { MetaWhatsAppAttributionInfo } from "@/components/meta/MetaWhatsAppAttributionInfo";
import { QualifyingTreeEditor } from "@/shared/ui/qualifying/QualifyingTreeEditor";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { PasswordInput } from "@/shared/ui/forms/PasswordInput";
import { BrandPattern, BrandWordmark } from "@/shared/ui/brand";
import {
    EmailCalendarSetupPanel,
    GoogleCalendarIntegrationCard as SharedGoogleCalendarIntegrationCard,
    MicrosoftIntegrationCard,
} from "@/shared/ui/integrations/EmailCalendarIntegrationCards";
import { OpenAiBotKeyCard } from "@/shared/ui/integrations/OpenAiBotKeyCard";
import { BUSINESS_DATA_CURRENCIES, emptyInternalBusinessData } from "@/domain/business/internalBusinessData";
import type {
    BreAgendaConfigV1,
    BreLeadCaptureFieldV1,
    BreLocationV1,
    BreOperationalObjective,
    BreStylePreferenceV1,
    BreSourceType,
    BreWeeklyHourV1,
    ContextFieldV1,
    InfoSealV1,
    InternalBusinessDataV1,
    MoneyMetricV1,
    OnboardingBreProjectV1,
    DynamicQuestionV1,
} from "../domain/types";
import { DYNAMIC_CONTEXT_FIELD_KEYS } from "../domain/types";
import { onboardingBreApiClient } from "../infrastructure/OnboardingBreApiClient";
import {
    BUSINESS_MODEL_OPTIONS,
    CONTEXT_FIELD_LABELS,
    DEFAULT_LEAD_FIELDS,
    DYNAMIC_FIELD_PLACEHOLDERS,
    EMOJI_MODE_OPTIONS,
    INTERNAL_INFO_SEALS,
    OBJECTIVE_OPTIONS,
    OPERATIONAL_INFO_SEALS,
    WEEKDAY_LABELS,
    areProvidedSourcesReady,
    buildConnectStepRequirements,
    connectStepProgress,
    buildGoogleCalendarAuthUrl,
    buildMicrosoftAuthUrl,
    buildSuggestedLocationsFromContext,
    emptyAgendaConfig,
    emptyLocation,
    enforceMeetingRequiredLeadFields,
    formatWeeklyHours,
    hydrateLocationForEditor,
    inferIanaTimezoneFromContext,
    isMeetingRequiredLeadField,
    normalizeLeadCaptureFieldLabel,
    normalizeLeadCaptureFieldsForUi,
    validateAgendaConfig,
    validateInternalBusinessData,
    validateLeadCaptureFields,
    validateLocations,
    validateStylePreference,
} from "../model/onboardingBreModel";

const projectKey = (projectId: string) => ["onboarding-bre", "project", projectId] as const;
const SOURCE_FIELDS: Array<{ type: BreSourceType; label: string; placeholder: string; required?: boolean; comingSoon?: boolean }> = [
    { type: "website", label: "Sitio web oficial", placeholder: "https://empresa.com", required: true },
    { type: "instagram", label: "Instagram", placeholder: "https://instagram.com/empresa" },
    { type: "facebook", label: "Facebook", placeholder: "https://facebook.com/empresa" },
    { type: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@empresa" },
    { type: "linkedin", label: "LinkedIn", placeholder: "Próximamente", comingSoon: true },
    { type: "youtube", label: "YouTube", placeholder: "https://youtube.com/@empresa" },
];

const POLISHED_CARD_CLASS = "rounded-xl border shadow-card transition-all duration-300 hover:shadow-card-hover animate-fade-in";

type IconBadgeVariant = "default" | "primary" | "accent" | "success" | "warning" | "destructive";
const ICON_BADGE_VARIANT_CLASS: Record<IconBadgeVariant, string> = {
    default: "bg-secondary text-primary",
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent-foreground/20 text-accent-foreground",
    success: "bg-success/20 text-success",
    warning: "bg-warning/20 text-warning",
    destructive: "bg-destructive/20 text-destructive",
};
const IconBadge = ({ icon: Icon, variant = "default", className, iconClassName }: { icon: LucideIcon; variant?: IconBadgeVariant; className?: string; iconClassName?: string }) => (
    <div className={`flex items-center justify-center rounded-lg p-2.5 ${ICON_BADGE_VARIANT_CLASS[variant]} ${className || ""}`}>
        <Icon className={iconClassName || "h-5 w-5"} />
    </div>
);

const selectableCardClass = (selected: boolean) =>
    `w-full rounded-xl border p-5 shadow-card transition-all duration-200 ${selected ? "border-primary bg-primary/5 shadow-card-hover scale-[1.02]" : "hover:border-primary/50 hover:shadow-card-hover"}`;

const staggerDelay = (index: number) => ({ animationDelay: `${Math.min(index, 8) * 50}ms` });

const LoadingOverlay = ({ label = "Guardando..." }: { label?: string }) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm animate-fade-in">
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-8 py-6 shadow-card-hover">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium text-muted-foreground">{label}</p>
        </div>
    </div>
);

const SelectableOptionCard = ({ selected, icon, label, description, onClick }: { selected: boolean; icon: LucideIcon; label: string; description: string; onClick: () => void }) => (
    <button type="button" onClick={onClick} className={`${selectableCardClass(selected)} flex flex-col items-center text-center`}>
        <IconBadge icon={icon} variant={selected ? "primary" : "default"} className={`mb-4 h-14 w-14 rounded-full ${selected ? "animate-scale-in" : ""}`} iconClassName="h-7 w-7" />
        <p className="text-base font-semibold">{label}</p>
        <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
    </button>
);

const CATEGORY_LABELS: Record<string, string> = {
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

const SOURCE_TYPE_LABELS: Record<string, string> = {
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

const STATUS_LABELS: Record<string, string> = {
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

const fieldLabel = (key: string) => key
    ? CONTEXT_FIELD_LABELS[key] || key
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ")
    : "";

const sourceTypeLabel = (type?: string | null) => type ? SOURCE_TYPE_LABELS[type] || fieldLabel(type) : "Fuente";

const toSpanishError = (message?: string | null) => {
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
    if (lower.includes("failed to fetch") || lower.includes("networkerror")) {
        return "No se pudo conectar con el servicio. Revisa la conexión e intenta nuevamente.";
    }
    return value;
};

const questionInputPlaceholder = (question: DynamicQuestionV1) => {
    if (question.fieldKey === "faqs") return "Escribe aquí entre 3 y 20 preguntas frecuentes con su respuesta. Si tienes más contexto útil, aprovecha y agrega varias...";
    if (question.fieldKey === "country") return "Escribe aquí el país principal...";
    return "Escribe aquí la respuesta real del negocio...";
};

const questionFormatHelp = (question: DynamicQuestionV1) => DYNAMIC_FIELD_PLACEHOLDERS[question.fieldKey];

const valueToText = (value: unknown) => {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map((item) => typeof item === "string" ? item : JSON.stringify(item)).join("\n");
    return JSON.stringify(value, null, 2);
};

const editorValue = (original: unknown, text: string): unknown => {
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

type AiBrainFilterPreview = {
    rule_key: string;
    question: string;
    gate_type: "blocking" | "non_blocking";
    placement: string;
    reason: string;
};

type PromptTemplatePreview = {
    name: string;
    content: string;
    group: "universal" | "objective" | "faq" | "other";
};

const normalizeText = (value: string) => value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const getProjectContextText = (project: OnboardingBreProjectV1, key: string) => valueToText(project.contextFields.find((field) => field.key === key)?.value).trim();

const isEcuadorProject = (project: OnboardingBreProjectV1) => normalizeText(getProjectContextText(project, "country")).includes("ecuador");

type DataProtectionUiRecommendation = {
    key: string;
    countryLabel: string;
    lawName: string;
    sourceUrl: string;
    legalText: string;
    aliases: string[];
};

const DATA_PROTECTION_UI_RECOMMENDATIONS: DataProtectionUiRecommendation[] = [
    {
        key: "ecuador",
        countryLabel: "Ecuador",
        lawName: "Ley Orgánica de Protección de Datos Personales (LOPDP)",
        sourceUrl: "https://www.finanzaspopulares.gob.ec/wp-content/uploads/2021/07/ley_organica_de_proteccion_de_datos_personales.pdf",
        aliases: ["ecuador", "quito", "guayaquil", "cuenca"],
        legalText: "¡Recuerde! Al registrar sus datos, está aceptando que sean tratados conforme a la Ley Orgánica de Protección de Datos Personales (LOPDP) de Ecuador. Puede solicitar el acceso, corrección o eliminación de sus datos en cualquier momento.",
    },
    {
        key: "spain",
        countryLabel: "España",
        lawName: "RGPD/GDPR y Ley Orgánica 3/2018 (LOPDGDD)",
        sourceUrl: "https://www.boe.es/buscar/act.php?id=BOE-A-2018-16673",
        aliases: ["espana", "españa", "madrid", "barcelona", "valencia", "sevilla"],
        legalText: "Al facilitar sus datos, autoriza que sean tratados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Reglamento General de Protección de Datos (RGPD) y la Ley Orgánica 3/2018 de España. Puede solicitar acceso, rectificación, supresión, oposición, limitación o portabilidad de sus datos por los canales oficiales del negocio.",
    },
    {
        key: "european_union",
        countryLabel: "Unión Europea / Espacio Económico Europeo",
        lawName: "Reglamento General de Protección de Datos (GDPR/RGPD)",
        sourceUrl: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        aliases: [
            "union europea", "unión europea", "european union", "europa", "eea", "espacio economico europeo", "espacio económico europeo",
            "alemania", "berlin", "francia", "paris", "italia", "roma", "portugal", "lisboa", "paises bajos", "países bajos", "holanda", "amsterdam",
            "belgica", "bélgica", "bruselas", "irlanda", "dublin", "dublín", "polonia", "varsovia", "suecia", "estocolmo", "dinamarca", "copenhague",
            "finlandia", "helsinki", "austria", "viena", "grecia", "atenas", "chequia", "republica checa", "república checa", "praga", "hungria", "hungría",
            "budapest", "rumania", "bucarest", "bulgaria", "sofia", "croacia", "zagreb", "eslovenia", "liubliana", "eslovaquia", "bratislava",
            "estonia", "tallin", "tallinn", "letonia", "riga", "lituania", "vilna", "luxemburgo", "malta", "chipre", "nicosia",
            "noruega", "oslo", "islandia", "reikiavik", "reykjavik", "liechtenstein", "vaduz",
        ],
        legalText: "Al facilitar sus datos, autoriza que sean tratados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Reglamento General de Protección de Datos (GDPR/RGPD). Puede ejercer sus derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad por los canales oficiales del negocio.",
    },
    {
        key: "united_kingdom",
        countryLabel: "Reino Unido",
        lawName: "UK GDPR y Data Protection Act 2018",
        sourceUrl: "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/",
        aliases: ["reino unido", "united kingdom", "uk", "londres", "london", "england"],
        legalText: "Al facilitar sus datos, autoriza que sean tratados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al UK GDPR y la Data Protection Act 2018. Puede solicitar acceso, rectificación, eliminación, oposición o limitación del tratamiento por los canales oficiales del negocio.",
    },
    {
        key: "california",
        countryLabel: "California, Estados Unidos",
        lawName: "California Consumer Privacy Act (CCPA) y California Privacy Rights Act (CPRA)",
        sourceUrl: "https://oag.ca.gov/privacy/ccpa",
        aliases: ["california", "los angeles", "san francisco", "san diego"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la CCPA/CPRA de California cuando aplique. Puede solicitar acceso, corrección, eliminación u optar por limitar ciertos usos de su información personal por los canales oficiales del negocio.",
    },
    {
        key: "virginia",
        countryLabel: "Virginia, Estados Unidos",
        lawName: "Virginia Consumer Data Protection Act (VCDPA)",
        sourceUrl: "https://law.lis.virginia.gov/vacodefull/title59.1/chapter53/",
        aliases: ["virginia", "richmond", "virginia beach"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Virginia Consumer Data Protection Act (VCDPA) cuando aplique. Puede solicitar acceso, corrección, eliminación, portabilidad u oposición a ciertos tratamientos por los canales oficiales del negocio.",
    },
    {
        key: "colorado",
        countryLabel: "Colorado, Estados Unidos",
        lawName: "Colorado Privacy Act (CPA)",
        sourceUrl: "https://coag.gov/resources/colorado-privacy-act/",
        aliases: ["colorado", "denver", "boulder", "colorado springs"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Colorado Privacy Act (CPA) cuando aplique. Puede solicitar acceso, corrección, eliminación, portabilidad u oposición a ciertos tratamientos por los canales oficiales del negocio.",
    },
    {
        key: "connecticut",
        countryLabel: "Connecticut, Estados Unidos",
        lawName: "Connecticut Data Privacy Act (CTDPA)",
        sourceUrl: "https://portal.ct.gov/ag/sections/privacy/the-connecticut-data-privacy-act",
        aliases: ["connecticut", "hartford", "new haven", "stamford"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Connecticut Data Privacy Act (CTDPA) cuando aplique. Puede solicitar acceso, corrección, eliminación, portabilidad u oposición a ciertos tratamientos por los canales oficiales del negocio.",
    },
    {
        key: "utah",
        countryLabel: "Utah, Estados Unidos",
        lawName: "Utah Consumer Privacy Act (UCPA)",
        sourceUrl: "https://le.utah.gov/xcode/Title13/Chapter61/13-61.html",
        aliases: ["utah", "salt lake city", "provo"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Utah Consumer Privacy Act (UCPA) cuando aplique. Puede solicitar acceso, eliminación, portabilidad u oposición a ciertos usos de su información por los canales oficiales del negocio.",
    },
    {
        key: "texas",
        countryLabel: "Texas, Estados Unidos",
        lawName: "Texas Data Privacy and Security Act (TDPSA)",
        sourceUrl: "https://statutes.capitol.texas.gov/Docs/BC/htm/BC.541.htm",
        aliases: ["texas", "houston", "dallas", "austin", "san antonio"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Texas Data Privacy and Security Act (TDPSA) cuando aplique. Puede solicitar acceso, corrección, eliminación, portabilidad u oposición a ciertos tratamientos por los canales oficiales del negocio.",
    },
    {
        key: "oregon",
        countryLabel: "Oregon, Estados Unidos",
        lawName: "Oregon Consumer Privacy Act (OCPA)",
        sourceUrl: "https://www.doj.state.or.us/consumer-protection/sales-scams-fraud/consumer-privacy/",
        aliases: ["oregon", "portland", "salem", "eugene"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Oregon Consumer Privacy Act (OCPA) cuando aplique. Puede solicitar acceso, corrección, eliminación, portabilidad u oposición a ciertos tratamientos por los canales oficiales del negocio.",
    },
    {
        key: "united_states",
        countryLabel: "Estados Unidos",
        lawName: "Normativa de privacidad aplicable según estado y sector",
        sourceUrl: "https://www.ftc.gov/business-guidance/privacy-security",
        aliases: ["estados unidos", "usa", "united states", "miami", "new york", "nueva york", "florida", "texas"],
        legalText: "Al compartir sus datos, queda informado de que serán usados para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado conforme a la normativa de privacidad aplicable en su estado y sector. Puede solicitar acceso, corrección o eliminación de su información por los canales oficiales del negocio.",
    },
    {
        key: "quebec",
        countryLabel: "Quebec, Canadá",
        lawName: "Act respecting the protection of personal information in the private sector, modernizada por Law 25",
        sourceUrl: "https://www.legisquebec.gouv.qc.ca/en/document/cs/P-39.1",
        aliases: ["quebec", "québec", "montreal", "montréal", "quebec city", "ciudad de quebec"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la normativa de protección de información personal del sector privado de Quebec, incluyendo las obligaciones modernizadas por Law 25 cuando aplique. Puede solicitar acceso, rectificación, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "canada",
        countryLabel: "Canadá",
        lawName: "Personal Information Protection and Electronic Documents Act (PIPEDA)",
        sourceUrl: "https://laws-lois.justice.gc.ca/eng/acts/P-8.6/",
        aliases: ["canada", "canadá", "toronto", "ottawa", "vancouver", "calgary", "alberta", "british columbia", "columbia britanica", "columbia británica"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a PIPEDA y la normativa provincial aplicable en Canadá cuando corresponda. Puede solicitar acceso, corrección o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "australia",
        countryLabel: "Australia",
        lawName: "Privacy Act 1988 y Australian Privacy Principles (APPs)",
        sourceUrl: "https://www.oaic.gov.au/privacy/privacy-legislation/the-privacy-act",
        aliases: ["australia", "sydney", "melbourne", "brisbane", "perth", "adelaide", "canberra"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Privacy Act 1988 y los Australian Privacy Principles cuando apliquen. Puede solicitar acceso o corrección de su información por los canales oficiales del negocio.",
    },
    {
        key: "new_zealand",
        countryLabel: "Nueva Zelanda",
        lawName: "Privacy Act 2020",
        sourceUrl: "https://www.legislation.govt.nz/act/public/2020/0031/latest/LMS23223.html",
        aliases: ["nueva zelanda", "new zealand", "auckland", "wellington", "christchurch"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Privacy Act 2020 de Nueva Zelanda cuando aplique. Puede solicitar acceso o corrección de su información por los canales oficiales del negocio.",
    },
    {
        key: "switzerland",
        countryLabel: "Suiza",
        lawName: "Federal Act on Data Protection (FADP/nFADP)",
        sourceUrl: "https://www.edoeb.admin.ch/edoeb/en/home/datenschutz/grundlagen.html",
        aliases: ["suiza", "switzerland", "zurich", "zürich", "ginebra", "geneva", "bern", "berna", "basel"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Federal Act on Data Protection (FADP) de Suiza cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "colombia",
        countryLabel: "Colombia",
        lawName: "Ley Estatutaria 1581 de 2012",
        sourceUrl: "https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981",
        aliases: ["colombia", "bogota", "bogotá", "medellin", "medellín", "cali"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley 1581 de 2012 de Colombia. Puede conocer, actualizar, rectificar o solicitar la supresión de sus datos por los canales oficiales del negocio.",
    },
    {
        key: "mexico",
        countryLabel: "México",
        lawName: "Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP)",
        sourceUrl: "https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf",
        aliases: ["mexico", "méxico", "ciudad de mexico", "ciudad de méxico", "cdmx", "guadalajara", "monterrey"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares de México. Puede ejercer sus derechos ARCO por los canales oficiales del negocio.",
    },
    {
        key: "peru",
        countryLabel: "Perú",
        lawName: "Ley N.° 29733 de Protección de Datos Personales",
        sourceUrl: "https://www.gob.pe/institucion/minjus/informes-publicaciones/315948-ley-de-proteccion-de-datos-personales-y-su-reglamento",
        aliases: ["peru", "perú", "lima", "arequipa"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley N.° 29733 de Protección de Datos Personales de Perú. Puede solicitar acceso, rectificación, cancelación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "brazil",
        countryLabel: "Brasil",
        lawName: "Lei Geral de Proteção de Dados Pessoais (LGPD)",
        sourceUrl: "https://www.planalto.gov.br/ccivil_03.old/_ato2015-2018/2018/lei/l13709.htm",
        aliases: ["brasil", "brazil", "sao paulo", "são paulo", "rio de janeiro"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Lei Geral de Proteção de Dados Pessoais (LGPD) de Brasil. Puede solicitar confirmación, acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "argentina",
        countryLabel: "Argentina",
        lawName: "Ley 25.326 de Protección de los Datos Personales",
        sourceUrl: "https://www.argentina.gob.ar/normativa/nacional/ley-25326-64790",
        aliases: ["argentina", "buenos aires", "cordoba", "córdoba"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley 25.326 de Protección de los Datos Personales de Argentina. Puede solicitar acceso, rectificación, actualización o supresión por los canales oficiales del negocio.",
    },
    {
        key: "chile",
        countryLabel: "Chile",
        lawName: "Ley 19.628 sobre Protección de la Vida Privada",
        sourceUrl: "https://www.bcn.cl/leychile/navegar?idNorma=141599",
        aliases: ["chile", "santiago", "santiago de chile"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la normativa chilena de protección de datos personales. Puede solicitar acceso, rectificación, cancelación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "uruguay",
        countryLabel: "Uruguay",
        lawName: "Ley N.° 18.331 de Protección de Datos Personales",
        sourceUrl: "https://www.impo.com.uy/bases/leyes/18331-2008",
        aliases: ["uruguay", "montevideo"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley N.° 18.331 de Protección de Datos Personales de Uruguay. Puede ejercer sus derechos de acceso, rectificación, actualización, inclusión o supresión por los canales oficiales del negocio.",
    },
    {
        key: "panama",
        countryLabel: "Panamá",
        lawName: "Ley 81 de 2019 sobre Protección de Datos Personales",
        sourceUrl: "https://www.antai.gob.pa/ley-81-de-2019/",
        aliases: ["panama", "panamá"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley 81 de 2019 sobre Protección de Datos Personales de Panamá. Puede solicitar acceso, rectificación, cancelación, oposición o portabilidad por los canales oficiales del negocio.",
    },
    {
        key: "costa_rica",
        countryLabel: "Costa Rica",
        lawName: "Ley N.° 8968 de Protección de la Persona frente al Tratamiento de sus Datos Personales",
        sourceUrl: "https://www.pgrweb.go.cr/scij/Busqueda/Normativa/Normas/nrm_texto_completo.aspx?nValor1=1&nValor2=70975",
        aliases: ["costa rica", "san jose", "san josé"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley N.° 8968 de Costa Rica. Puede solicitar acceso, rectificación, cancelación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "dominican_republic",
        countryLabel: "República Dominicana",
        lawName: "Ley 172-13 sobre Protección de Datos de Carácter Personal",
        sourceUrl: "https://www.indotel.gob.do/media/6200/ley-no-172-13.pdf",
        aliases: ["republica dominicana", "república dominicana", "santo domingo"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Ley 172-13 sobre Protección de Datos de Carácter Personal de República Dominicana. Puede solicitar acceso, rectificación, cancelación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "india",
        countryLabel: "India",
        lawName: "Digital Personal Data Protection Act, 2023 (DPDP Act)",
        sourceUrl: "https://www.meity.gov.in/writereaddata/files/Digital%20Personal%20Data%20Protection%20Act%202023.pdf",
        aliases: ["india", "delhi", "new delhi", "nueva delhi", "mumbai", "bombay", "bangalore", "bengaluru", "hyderabad", "chennai"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Digital Personal Data Protection Act, 2023 de India cuando aplique. Puede solicitar acceso, corrección, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "singapore",
        countryLabel: "Singapur",
        lawName: "Personal Data Protection Act 2012 (PDPA)",
        sourceUrl: "https://www.pdpc.gov.sg/Overview-of-PDPA/The-Legislation/Personal-Data-Protection-Act",
        aliases: ["singapur", "singapore"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Personal Data Protection Act 2012 (PDPA) de Singapur cuando aplique. Puede solicitar acceso, corrección o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "malaysia",
        countryLabel: "Malasia",
        lawName: "Personal Data Protection Act 2010 (PDPA)",
        sourceUrl: "https://www.pdp.gov.my/",
        aliases: ["malasia", "malaysia", "kuala lumpur", "penang", "johor"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Personal Data Protection Act 2010 (PDPA) de Malasia cuando aplique. Puede solicitar acceso, corrección o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "thailand",
        countryLabel: "Tailandia",
        lawName: "Personal Data Protection Act B.E. 2562 (PDPA)",
        sourceUrl: "https://www.mdes.go.th/law/detail/5069-Personal-Data-Protection-Act-B-E--2562--2019-",
        aliases: ["tailandia", "thailand", "bangkok", "phuket", "chiang mai"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Personal Data Protection Act de Tailandia cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "indonesia",
        countryLabel: "Indonesia",
        lawName: "Personal Data Protection Law (Law No. 27 of 2022)",
        sourceUrl: "https://peraturan.bpk.go.id/Details/229798/uu-no-27-tahun-2022",
        aliases: ["indonesia", "yakarta", "jakarta", "bali", "surabaya"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Personal Data Protection Law de Indonesia cuando aplique. Puede solicitar acceso, corrección, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "philippines",
        countryLabel: "Filipinas",
        lawName: "Data Privacy Act of 2012",
        sourceUrl: "https://privacy.gov.ph/data-privacy-act/",
        aliases: ["filipinas", "philippines", "manila", "cebu", "davao"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Data Privacy Act of 2012 de Filipinas cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "japan",
        countryLabel: "Japón",
        lawName: "Act on the Protection of Personal Information (APPI)",
        sourceUrl: "https://www.ppc.go.jp/en/legal/",
        aliases: ["japon", "japón", "japan", "tokio", "tokyo", "osaka", "kyoto", "yokohama"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Act on the Protection of Personal Information (APPI) de Japón cuando aplique. Puede solicitar divulgación, corrección, suspensión de uso o eliminación por los canales oficiales del negocio.",
    },
    {
        key: "south_korea",
        countryLabel: "Corea del Sur",
        lawName: "Personal Information Protection Act (PIPA)",
        sourceUrl: "https://www.pipc.go.kr/eng/user/ltn/lawInfo.do",
        aliases: ["corea del sur", "south korea", "korea", "seul", "seúl", "seoul", "busan", "incheon"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Personal Information Protection Act (PIPA) de Corea del Sur cuando aplique. Puede solicitar acceso, corrección, eliminación o suspensión del tratamiento por los canales oficiales del negocio.",
    },
    {
        key: "china",
        countryLabel: "China",
        lawName: "Personal Information Protection Law (PIPL)",
        sourceUrl: "https://www.gov.cn/xinwen/2021-08/20/content_5632486.htm",
        aliases: ["china", "beijing", "pekin", "pekín", "shanghai", "shenzhen", "guangzhou"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Personal Information Protection Law (PIPL) de China cuando aplique. Puede solicitar acceso, copia, corrección, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "hong_kong",
        countryLabel: "Hong Kong",
        lawName: "Personal Data (Privacy) Ordinance (PDPO)",
        sourceUrl: "https://www.pcpd.org.hk/english/data_privacy_law/ordinance_at_a_Glance/ordinance.html",
        aliases: ["hong kong", "hongkong"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Personal Data (Privacy) Ordinance (PDPO) de Hong Kong cuando aplique. Puede solicitar acceso o corrección de sus datos por los canales oficiales del negocio.",
    },
    {
        key: "taiwan",
        countryLabel: "Taiwán",
        lawName: "Personal Data Protection Act (PDPA)",
        sourceUrl: "https://law.moj.gov.tw/ENG/LawClass/LawAll.aspx?pcode=I0050021",
        aliases: ["taiwan", "taiwán", "taipei", "taichung", "kaohsiung"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Personal Data Protection Act de Taiwán cuando aplique. Puede solicitar consulta, copia, corrección, eliminación o suspensión del tratamiento por los canales oficiales del negocio.",
    },
    {
        key: "vietnam",
        countryLabel: "Vietnam",
        lawName: "Decree No. 13/2023/ND-CP on Personal Data Protection",
        sourceUrl: "https://vanban.chinhphu.vn/?pageid=27160&docid=207307",
        aliases: ["vietnam", "viet nam", "hanoi", "hanói", "ho chi minh", "saigon", "saigón"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al marco vietnamita de protección de datos personales, incluyendo el Decree No. 13/2023/ND-CP cuando aplique. Puede solicitar acceso, corrección, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "turkey",
        countryLabel: "Turquía",
        lawName: "Law No. 6698 on the Protection of Personal Data (KVKK)",
        sourceUrl: "https://www.kvkk.gov.tr/Icerik/6649/Personal-Data-Protection-Law",
        aliases: ["turquia", "turquía", "turkey", "istanbul", "estambul", "ankara", "izmir"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Law No. 6698 on the Protection of Personal Data (KVKK) de Turquía cuando aplique. Puede solicitar información, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "israel",
        countryLabel: "Israel",
        lawName: "Protection of Privacy Law, 5741-1981",
        sourceUrl: "https://www.gov.il/en/departments/the_privacy_protection_authority/govil-landing-page",
        aliases: ["israel", "tel aviv", "jerusalem", "jerusalén", "haifa"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la normativa de protección de privacidad de Israel cuando aplique. Puede solicitar acceso, corrección o eliminación por los canales oficiales del negocio.",
    },
    {
        key: "united_arab_emirates",
        countryLabel: "Emiratos Árabes Unidos",
        lawName: "Federal Decree-Law No. 45 of 2021 on Personal Data Protection",
        sourceUrl: "https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws",
        aliases: ["emiratos arabes unidos", "emiratos árabes unidos", "uae", "dubai", "abu dhabi", "sharjah"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la normativa de protección de datos personales de Emiratos Árabes Unidos cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "saudi_arabia",
        countryLabel: "Arabia Saudita",
        lawName: "Personal Data Protection Law (PDPL)",
        sourceUrl: "https://sdaia.gov.sa/en/SDAIA/about/Files/Personal%20Data%20English%20V2-23April2023-%20Reviewed-.pdf",
        aliases: ["arabia saudita", "saudi arabia", "riyadh", "riad", "jeddah", "jedda"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Personal Data Protection Law (PDPL) de Arabia Saudita cuando aplique. Puede solicitar acceso, corrección, eliminación o retirar su consentimiento por los canales oficiales del negocio.",
    },
    {
        key: "qatar",
        countryLabel: "Qatar",
        lawName: "Law No. 13 of 2016 concerning Personal Data Privacy Protection",
        sourceUrl: "https://www.motc.gov.qa/en/documents/document/law-no-13-2016-personal-data-privacy-protection",
        aliases: ["qatar", "doha"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la normativa de privacidad de datos personales de Qatar cuando aplique. Puede solicitar acceso, corrección o eliminación por los canales oficiales del negocio.",
    },
    {
        key: "south_africa",
        countryLabel: "Sudáfrica",
        lawName: "Protection of Personal Information Act (POPIA)",
        sourceUrl: "https://www.justice.gov.za/inforeg/legal/InfoRegSA-act-2013-004.pdf",
        aliases: ["sudafrica", "sudáfrica", "south africa", "johannesburg", "cape town", "ciudad del cabo", "pretoria", "durban"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Protection of Personal Information Act (POPIA) de Sudáfrica cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "kenya",
        countryLabel: "Kenia",
        lawName: "Data Protection Act, 2019",
        sourceUrl: "https://www.odpc.go.ke/dpa-act/",
        aliases: ["kenia", "kenya", "nairobi", "mombasa"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Data Protection Act, 2019 de Kenia cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "nigeria",
        countryLabel: "Nigeria",
        lawName: "Nigeria Data Protection Act, 2023",
        sourceUrl: "https://ndpc.gov.ng/Files/Nigeria_Data_Protection_Act_2023.pdf",
        aliases: ["nigeria", "lagos", "abuja", "kano"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Nigeria Data Protection Act, 2023 cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
    {
        key: "ghana",
        countryLabel: "Ghana",
        lawName: "Data Protection Act, 2012 (Act 843)",
        sourceUrl: "https://www.dataprotection.org.gh/",
        aliases: ["ghana", "accra", "kumasi"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Data Protection Act, 2012 de Ghana cuando aplique. Puede solicitar acceso, corrección o eliminación por los canales oficiales del negocio.",
    },
    {
        key: "morocco",
        countryLabel: "Marruecos",
        lawName: "Law No. 09-08 on the protection of individuals with regard to personal data processing",
        sourceUrl: "https://www.cndp.ma/",
        aliases: ["marruecos", "morocco", "casablanca", "rabat", "marrakech"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme a la Law No. 09-08 de Marruecos cuando aplique. Puede solicitar acceso, rectificación, oposición o eliminación por los canales oficiales del negocio.",
    },
    {
        key: "jamaica",
        countryLabel: "Jamaica",
        lawName: "Data Protection Act, 2020",
        sourceUrl: "https://www.moj.gov.jm/laws/data-protection-act-2020",
        aliases: ["jamaica", "kingston", "montego bay"],
        legalText: "Al facilitar sus datos, autoriza su tratamiento para gestionar su solicitud, agendar la atención y realizar seguimiento relacionado, conforme al Data Protection Act, 2020 de Jamaica cuando aplique. Puede solicitar acceso, corrección, eliminación u oposición por los canales oficiales del negocio.",
    },
];

const dataProtectionRecommendationForProject = (project: OnboardingBreProjectV1) => {
    const haystack = normalizeText([
        getProjectContextText(project, "country"),
        getProjectContextText(project, "applicable_legal_country"),
        getProjectContextText(project, "visible_cities"),
        getProjectContextText(project, "possible_locations"),
    ].filter(Boolean).join(" "));
    return DATA_PROTECTION_UI_RECOMMENDATIONS.find((item) =>
        item.aliases.some((alias) => haystack.includes(normalizeText(alias))),
    ) || null;
};

const singularLocationLabel = (locationTerm?: string | null) => {
    const normalized = normalizeText(locationTerm || "sede");
    if (normalized === "agencias") return "Agencia";
    if (normalized === "sucursales") return "Sucursal";
    if (normalized === "locales") return "Local";
    if (normalized === "oficinas") return "Oficina";
    if (normalized === "puntos de atencion") return "Punto de atención";
    return "Sede";
};

const CAPACITY_OPTIONS = [1, 2, 3, 4, 5, 10] as const;
const MEETING_DURATION_OPTIONS = [15, 30, 60, 120] as const;

const promptBlock = (project: OnboardingBreProjectV1, key: string) => project.promptVersion?.blocks.find((block) => block.blockKey === key);

const metadataArray = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];
const metadataRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

const groupedMetadataArray = (value: unknown, key: string) => metadataArray<string>(metadataRecord(value)[key]);
const isResponseTemplateName = (name: string) => /^PLANTILLA_[A-Z0-9_]+$/.test(String(name || "").trim());

const templateEntriesFromMetadata = (value: unknown, group: PromptTemplatePreview["group"]): PromptTemplatePreview[] => metadataArray<Record<string, unknown>>(value)
    .map((entry) => ({
        name: String(entry.name || "").trim(),
        content: String(entry.content || "").trim(),
        group,
    }))
    .filter((entry) => isResponseTemplateName(entry.name));

const uniqueTemplateNames = (items: Array<{ name: string }>) => Array.from(new Set(items.map((item) => item.name).filter(isResponseTemplateName)));

const matcherTemplateNames = (matcherConfig: Record<string, unknown>) => {
    const names = new Set<string>();
    Object.values(matcherConfig || {}).forEach((entries) => {
        metadataArray<Record<string, unknown>>(entries).forEach((entry) => {
            const template = String(entry.template || "").trim();
            if (isResponseTemplateName(template)) names.add(template);
        });
    });
    return Array.from(names);
};

const defaultBrainFilters = (project: OnboardingBreProjectV1): AiBrainFilterPreview[] => {
    const isAppointments = project.operationalObjective?.objective !== "meetings";
    return isAppointments ? [
        {
            rule_key: "welcome_intent",
            question: "Detectar preguntas directas, interes comercial, ubicaciones, horarios o intencion de agendar.",
            gate_type: "non_blocking",
            placement: "welcome",
            reason: "Responde dudas sin perder el flujo hacia la cita.",
        },
        {
            rule_key: "location_required",
            question: "No confirmar cita sin sede, agencia o sucursal elegida.",
            gate_type: "blocking",
            placement: "before_scheduling",
            reason: "La cita presencial necesita lugar real de atencion.",
        },
        {
            rule_key: "location_business_hours",
            question: "Validar fecha y hora contra horario semanal de la sede.",
            gate_type: "blocking",
            placement: "before_scheduling",
            reason: "Evita citas fuera de atencion o en dias no laborables.",
        },
        {
            rule_key: "lead_required_fields",
            question: "Validar datos obligatorios definidos para el lead.",
            gate_type: "blocking",
            placement: "before_scheduling",
            reason: "Evita confirmar sin datos minimos de seguimiento.",
        },
    ] : [
        {
            rule_key: "qualification_filters",
            question: "Completar producto, necesidad, volumen o frecuencia y rango de inversion antes de agendar.",
            gate_type: "blocking",
            placement: "after_welcome",
            reason: "La reunion debe llegar con contexto comercial util.",
        },
        {
            rule_key: "data_consent_required",
            question: "Pedir consentimiento antes de solicitar nombre, correo o telefono.",
            gate_type: "blocking",
            placement: "before_scheduling",
            reason: "Protege la captura de datos personales.",
        },
        {
            rule_key: "meeting_availability",
            question: "Validar fecha pasada, no hoy, dia habil, hora exacta, horario permitido y conflicto de agenda.",
            gate_type: "blocking",
            placement: "before_scheduling",
            reason: "La disponibilidad debe ser deterministica.",
        },
    ];
};

const buildAiBrainReview = (project: OnboardingBreProjectV1) => {
    const isAppointments = project.operationalObjective?.objective !== "meetings";
    const country = getProjectContextText(project, "country") || "No definido";
    const filterMetadata = promptBlock(project, "filters_block")?.metadata;
    const templateMetadata = promptBlock(project, "templates_block")?.metadata;
    const variableMetadata = promptBlock(project, "variables_block")?.metadata;
    const lopdpMetadata = promptBlock(project, "lopdp_block")?.metadata;
    const objectiveMetadata = promptBlock(project, "objective_config")?.metadata;
    const decisionSummary = metadataRecord((objectiveMetadata as Record<string, unknown> | undefined)?.decisionSummary);
    const aiBrainDecisionNotes = metadataArray<string>((objectiveMetadata as Record<string, unknown> | undefined)?.aiBrainDecisionNotes);
    const aiBrainRuntime = metadataRecord((objectiveMetadata as Record<string, unknown> | undefined)?.aiBrainRuntime);
    const filters = metadataArray<AiBrainFilterPreview>((filterMetadata as Record<string, unknown> | undefined)?.filters);
    const templateGroups = metadataRecord((templateMetadata as Record<string, unknown> | undefined)?.templateGroups);
    const templateEntries = metadataRecord((templateMetadata as Record<string, unknown> | undefined)?.templateEntries);
    const templateCounts = metadataRecord((templateMetadata as Record<string, unknown> | undefined)?.templateCounts);
    const variableGroups = metadataRecord((variableMetadata as Record<string, unknown> | undefined)?.variableGroups);
    const universalTemplates = groupedMetadataArray(templateGroups, "universal").length
        ? groupedMetadataArray(templateGroups, "universal")
        : metadataArray<string>((templateMetadata as Record<string, unknown> | undefined)?.universalTemplates);
    const objectiveTemplates = isAppointments
        ? groupedMetadataArray(templateGroups, "appointments")
        : groupedMetadataArray(templateGroups, "meetings");
    const fallbackObjectiveTemplates = metadataArray<string>((templateMetadata as Record<string, unknown> | undefined)?.objectiveTemplates);
    const universalVariables = groupedMetadataArray(variableGroups, "universal");
    const objectiveVariables = isAppointments
        ? groupedMetadataArray(variableGroups, "appointments")
        : groupedMetadataArray(variableGroups, "meetings");
    const variables = metadataArray<string>((variableMetadata as Record<string, unknown> | undefined)?.variables);
    const activeFilters = filters.length ? filters : defaultBrainFilters(project);
    const activeUniversalTemplates = universalTemplates.length ? universalTemplates : [
        "PLANTILLA_LOPDP",
        "PLANTILLA_NO_INTERES",
        "PLANTILLA_CLIENTE_INTERESADO",
        "PLANTILLA_AGRADECIMIENTO_UTIL",
        "PLANTILLA_AGRADECIMIENTO_LIMITADO",
        "PLANTILLA_LENGUAJE_OFENSIVO_CIERRE",
        "PLANTILLA_NO_AYUDA",
        "PLANTILLA_EQUIVOCACION_CHAT",
        "PLANTILLA_NO_APLICA",
        "PLANTILLA_CLIENTE_TIENE_DUDAS",
    ];
    const activeObjectiveTemplates = objectiveTemplates.length ? objectiveTemplates : fallbackObjectiveTemplates.length ? fallbackObjectiveTemplates : isAppointments
        ? [
            "PLANTILLA_BIENVENIDA",
            "PLANTILLA_BIENVENIDA_FALTAN_DATOS",
            "PLANTILLA_BIENVENIDA_CON_DATOS",
            "PLANTILLA_BIENVENIDA_SIN_DATOS",
            "PLANTILLA_INTERES_CON_CIUDAD",
            "PLANTILLA_INTERES_CON_AGENCIA",
            "PLANTILLA_CIUDADES",
            "PLANTILLA_SECTOR_MATCH_CIUDAD_DEDUCIDA",
            "PLANTILLA_UBICACION_DESCONOCIDA",
            "PLANTILLA_CIUDADAGENCIA_NO_REGISTRADA",
            "PLANTILLA_CIUDAD_SIN_AGENCIA",
            "PLANTILLA_CIUDAD_SIN_AGENCIA_INSISTE",
            "PLANTILLA_UBICACIONES_SIN_CIUDAD",
            "PLANTILLA_UBICACIONES_CON_CIUDAD",
            "PLANTILLA_REFERENCIA_CERCANA_SIN_CIUDAD",
            "PLANTILLA_REFERENCIA_MATCH",
            "PLANTILLA_DATOS_CITA",
            "PLANTILLA_DATOS_INCOMPLETOS",
            "PLANTILLA_FECHA_PASADA",
            "PLANTILLA_NO_AGENDAR_HOY",
            "PLANTILLA_DIA_NO_HABIL",
            "PLANTILLA_HORA_INTERVALO",
            "PLANTILLA_HORA_FUERA_DE_ATENCION",
            "PLANTILLA_HORA_OCUPADA",
            "PLANTILLA_MIS_CITAS",
            "PLANTILLA_LISTADO_CITAS_PARA_ELIMINAR",
            "PLANTILLA_SIN_CITAS",
            "PLANTILLA_NUMERO_OBLIGATORIO",
            "PLANTILLA_CANCELACION_CITA_ABORTADA",
            "PLANTILLA_CITA_CANCELADA",
            "PLANTILLA_VISITA_SIN_CITA",
            "PLANTILLA_CONFIRMACION",
        ]
        : [
            "PLANTILLA_BIENVENIDA",
            "PLANTILLA_BIENVENIDA_FALTAN_DATOS",
            "PLANTILLA_BIENVENIDA_CON_DATOS",
            "PLANTILLA_BIENVENIDA_SIN_DATOS",
            "PLANTILLA_PEDIR_UBICACION_REUNION",
            "PLANTILLA_FECHA_PASADA",
            "PLANTILLA_NO_AGENDAR_HOY",
            "PLANTILLA_DIA_NO_HABIL",
            "PLANTILLA_HORA_NO_EN_PUNTO",
            "PLANTILLA_HORA_FUERA_DE_ATENCION",
            "PLANTILLA_HORA_OCUPADA",
            "PLANTILLA_MOSTRAR_HORARIOS",
            "PLANTILLA_DATOS_REUNION",
            "PLANTILLA_DATOS_REUNION_INCOMPLETOS",
            "PLANTILLA_CONFIRMACION_REUNION",
            "PLANTILLA_CONSULTA_UNA_REUNION",
            "PLANTILLA_CONSULTA_VARIAS_REUNIONES",
            "PLANTILLA_CONSULTA_SIN_REUNIONES",
            "PLANTILLA_LISTADO_REUNIONES_PARA_CANCELAR",
            "PLANTILLA_NUMERO_OBLIGATORIO",
            "PLANTILLA_CANCELACION_ABORTADA",
        ];
    const fallbackUniversalVariables = isAppointments ? [
        "nombre",
        "apellido",
        "nombre_apellido",
        "telefono",
        "correo",
        "canal",
        "consentimiento_datos",
        "lopdp_enviado",
        "intencion_pendiente",
        "ultima_plantilla_enviada",
    ] : [
        "nombre",
        "apellido",
        "nombre_apellido",
        "correo",
        "telefono",
        "canal",
        "consentimiento_datos",
        "lopdp_enviado",
        "fecha_base_oficial",
        "hora_base_oficial",
        "zona_horaria",
    ];
    const activeUniversalVariables = universalVariables.length ? universalVariables : fallbackUniversalVariables;
    const activeObjectiveVariables = objectiveVariables.length ? objectiveVariables : isAppointments
        ? ["sede_confirmada", "ciudad_o_zona", "referencia_ubicacion", "appointment_timezone", "time_zone", "fecha_cita", "hora_cita", "fecha_cita_normalizada", "hora_cita_normalizada", "fecha_base_oficial", "hora_base_oficial", "CONDICION_CANAL_NO_WHATSAPP", "ORDEN_DATOS_POR_CANAL", "dia_semana", "horario_sede_texto", "CITAS_AGENDADAS", "LISTA_MIS_CITAS"]
        : ["business_timezone", "requester_timezone", "requester_city", "requester_region", "requester_country", "producto_interes", "necesidad_principal", "volumen_o_frecuencia", "rango_inversion", "lead_clasificacion", "fecha_reunion", "hora_reunion", "fecha_reunion_normalizada_usuario", "hora_reunion_normalizada_usuario", "fecha_reunion_normalizada", "hora_reunion_normalizada", "fecha_usuario", "hora_usuario", "fecha_negocio", "hora_negocio", "inicio_evento", "fin_evento", "descripcion_evento", "REUNIONES_AGENDADAS", "LISTA_MIS_REUNIONES_CONSULTA"];
    const activeVariables = variables.length ? variables : [...activeUniversalVariables, ...activeObjectiveVariables];
    const promptTemplateEntries = [
        ...templateEntriesFromMetadata(templateEntries.universal, "universal"),
        ...templateEntriesFromMetadata(templateEntries.objective, "objective"),
        ...templateEntriesFromMetadata(templateEntries.faqs, "faq"),
    ];
    const fallbackPromptTemplateEntries = [
        ...activeUniversalTemplates.map((name) => ({ name, content: "", group: "universal" as const })),
        ...activeObjectiveTemplates.map((name) => ({ name, content: "", group: "objective" as const })),
    ];
    const activePromptTemplateEntries = promptTemplateEntries.length ? promptTemplateEntries : fallbackPromptTemplateEntries;
    const activeMatcherTemplateNames = matcherTemplateNames(project.matcherVersion?.matcherConfig || {});
    const lopdpStatus = String((lopdpMetadata as Record<string, unknown> | undefined)?.status || (isEcuadorProject(project) ? "generated" : "pending_legal_review"));
    const locationReferences = project.locations.map((location) => ({
        locationName: location.name,
        address: location.address,
        aliases: location.references
            .filter((reference) => reference.referenceType === "alias")
            .map((reference) => reference.value),
        cities: location.references
            .filter((reference) => reference.referenceType === "city")
            .map((reference) => reference.value),
        sectors: location.references
            .filter((reference) => reference.referenceType === "sector")
            .map((reference) => reference.value),
        geoProfile: location.references
            .filter((reference) => reference.referenceType === "phrase")
            .map((reference) => reference.value),
    }));
    return {
        objectiveLabel: isAppointments ? "Citas agendadas" : "Reuniones agendadas",
        objectiveTemplateLabel: isAppointments ? "Plantillas universales para citas agendadas" : "Plantillas universales para reuniones agendadas",
        objectiveVariableLabel: isAppointments ? "Datos operativos para citas agendadas" : "Datos operativos para reuniones agendadas",
        country,
        filters: activeFilters.filter((filter) => filter.gate_type !== "blocking"),
        gates: activeFilters.filter((filter) => filter.gate_type === "blocking"),
        lopdpStatus,
        lopdpDecision: String((lopdpMetadata as Record<string, unknown> | undefined)?.decision || (isEcuadorProject(project)
            ? "Ecuador detectado: se genera texto LOPDP y se ubica antes de pedir datos personales o antes de confirmar si no se envio."
            : "Pais distinto de Ecuador: se requiere texto legal manual antes de generar la version candidata.")),
        universalTemplates: activeUniversalTemplates,
        objectiveTemplates: activeObjectiveTemplates,
        universalVariables: activeUniversalVariables,
        objectiveVariables: activeObjectiveVariables,
        variables: activeVariables,
        promptTemplateEntries: activePromptTemplateEntries,
        promptTemplateCount: Number(templateCounts.promptCandidate || uniqueTemplateNames(activePromptTemplateEntries).length || 0),
        matcherTemplateCount: Number(templateCounts.matcherDeterministic || activeMatcherTemplateNames.length || 0),
        matcherTemplateNames: activeMatcherTemplateNames,
        matcherLabels: project.matcherVersion?.labels || ["bienvenida", "solicita_informacion", "interesado", "desinteresado", "cita_agendada", "tiene_dudas"],
        locationReferences,
        compilerProfile: String(decisionSummary.compilerProfile || (isAppointments ? "Perfil de citas agendadas" : "Perfil de reuniones agendadas")),
        aiBrainContract: String(decisionSummary.aiBrainContract || "El AI Brain decide en estructura y el compilador construye el prompt final."),
        aiBrainDecisionNotes,
        aiBrainModel: String(aiBrainRuntime.model || "No registrado"),
        aiBrainMode: String(aiBrainRuntime.mode || "No registrado"),
        aiBrainFallback: Boolean(aiBrainRuntime.fallback),
    };
};

const InfoSeal = ({ info }: { info: InfoSealV1 }) => (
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

const AppShell = ({ children, projectName }: { children: React.ReactNode; projectName?: string }) => {
    const { signOut, role, accessState } = useAuth();
    const navigate = useNavigate();
    const onboardingExpired = accessState?.status === "onboarding" && !accessState.accessAllowed;
    const activationPaused = accessState?.status === "activation_pending";
    return (
        <div className="min-h-screen bg-background">
            <header className="sticky top-0 z-30 animate-fade-in border-b border-border bg-white/95 shadow-sm backdrop-blur">
                <div className="mx-auto flex w-full max-w-[1800px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
                    <div className="flex min-w-0 items-center gap-3">
                        <BrandWordmark compact className="hidden sm:inline-flex" />
                        <div className="rounded-xl bg-primary/10 p-2 text-primary shadow-card transition-shadow duration-300 hover:shadow-card-hover"><Sparkles className="h-5 w-5" /></div>
                        <div className="min-w-0">
                            <p className="font-display font-semibold text-[#071D4F]">Configuración inicial</p>
                            <p className="truncate text-sm text-muted-foreground">{projectName || "Contexto base del negocio"}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                                // Navegar ANTES de signOut() a propósito: si se
                                // espera a que termine, el ProtectedRoute de esta
                                // misma página sigue montado el tiempo suficiente
                                // para ver user=null primero y disparar su propio
                                // <Navigate to="/login" state={{from: location}}/>
                                // -- con la URL de ESTE onboarding -- que puede
                                // ganarle al navigate("/login") explícito de abajo.
                                // Si eso pasa, quien inicie sesión después en la
                                // misma pestaña (p. ej. un admin) hereda ese
                                // "from" ajeno y termina aterrizando en el
                                // onboarding de otro negocio en vez de en /admin.
                                // Navegar primero desmonta este árbol antes de que
                                // exista ese "from" que heredar.
                                navigate("/login", { replace: true });
                                void signOut();
                            }}
                            aria-label="Cerrar sesión"
                        >
                            <LogOut className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </header>
            {role !== "platform_admin" && (accessState?.status === "onboarding" || activationPaused) && (
                <div className={`border-b px-4 py-3 text-sm ${onboardingExpired ? "border-red-200 bg-red-50 text-red-900" : activationPaused ? "border-blue-200 bg-blue-50 text-blue-950" : "border-amber-200 bg-amber-50 text-amber-950"}`}>
                    <div className="mx-auto flex w-full max-w-[1800px] items-center gap-2 sm:px-2 lg:px-6">
                        <CalendarClock className="h-4 w-4 shrink-0" />
                        {activationPaused ? (
                            <span><strong>Tu parte está completa.</strong> El reloj está pausado mientras Simplia configura Chatwoot y ejecuta la sincronización inicial.</span>
                        ) : onboardingExpired ? (
                            <span><strong>El plazo de onboarding venció.</strong> Tu información quedó bloqueada; contacta a Simplia para una reactivación administrativa.</span>
                        ) : (
                            <span>
                                Completa el onboarding antes de <strong>{accessState?.onboardingDueAt ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short" }).format(new Date(accessState.onboardingDueAt)) : "la fecha indicada"}</strong>.
                                Te recordaremos cuando resten 72 y 24 horas.
                            </span>
                        )}
                    </div>
                </div>
            )}
            <main className="relative mx-auto w-full max-w-[1800px] overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
                <BrandPattern variant="dots" className="right-4 top-4 -z-0 opacity-20" />
                <div className="relative z-10">
                {onboardingExpired ? (
                    <div className="mx-auto max-w-xl py-16">
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>Onboarding bloqueado</AlertTitle>
                            <AlertDescription>
                                No se crearán más datos hasta que Simplia reactive esta prueba. Puedes entrar al Centro de Ayuda para solicitar soporte.
                            </AlertDescription>
                        </Alert>
                        <Button asChild className="mt-4 w-full"><Link to="/ayuda">Ir al Centro de Ayuda</Link></Button>
                    </div>
                ) : children}
                </div>
            </main>
        </div>
    );
};

// Solo lectura para platform_admin: los proyectos los crea cada negocio en su
// primer login (SingleProjectRedirect); la gestión comercial vive en /admin.
const ProjectList = () => {
    const navigate = useNavigate();
    const projectsQuery = useQuery({
        queryKey: ["onboarding-bre", "projects"],
        queryFn: () => onboardingBreApiClient.listProjects(),
    });

    return (
        <AppShell>
            <div>
                <section>
                    <div className="mb-5">
                        <h1 className="text-2xl font-bold tracking-tight">Proyectos de configuración</h1>
                        <p className="mt-1 text-muted-foreground">Todos los onboardings de los negocios. La gestión de planes, activaciones y suscripciones está en el <Link to="/admin" className="font-medium text-primary hover:underline">portal interno</Link>.</p>
                    </div>
                    {projectsQuery.isLoading ? (
                        <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Cargando proyectos...</div>
                    ) : projectsQuery.error ? (
                        <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>No se pudieron cargar</AlertTitle><AlertDescription>{toSpanishError(projectsQuery.error.message)}</AlertDescription></Alert>
                    ) : projectsQuery.data?.projects.length ? (
                        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                            {projectsQuery.data.projects.map((project, index) => (
                                <Card key={project.id} className={`cursor-pointer ${POLISHED_CARD_CLASS}`} style={staggerDelay(index)} onClick={() => navigate(onboardingProjectPath(project.id))}>
                                    <CardHeader>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <IconBadge icon={Building2} variant="primary" />
                                                <CardTitle className="text-lg">{project.name}</CardTitle>
                                            </div>
                                            <Badge variant={project.status === "base_context_complete" ? "default" : "secondary"}>{STATUS_LABELS[project.status]}</Badge>
                                        </div>
                                        <CardDescription>Actualizado {new Date(project.updatedAt).toLocaleString()}</CardDescription>
                                    </CardHeader>
                                    <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                                        <span>{project.assignedUserIds.length} miembro(s)</span>
                                        <ChevronRight className="h-4 w-4" />
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    ) : (
                        <Card className="animate-fade-in"><CardContent className="py-10 text-center text-muted-foreground">No hay proyectos todavía: aparecerán aquí cuando los negocios se registren y comiencen su onboarding.</CardContent></Card>
                    )}
                </section>
            </div>
        </AppShell>
    );
};

type WizardStage =
    | "before_start"
    | "sources"
    | "processing"
    | "gaps"
    | "internal"
    | "catalog"
    | "qualifying"
    | "objective"
    | "locations"
    | "agenda"
    | "lead_fields"
    | "style"
    | "generate"
    | "review"
    | "connect";
const STAGES: Array<{ key: WizardStage; label: string }> = [
    { key: "before_start", label: "Antes de empezar" },
    { key: "sources", label: "Fuentes" },
    { key: "processing", label: "Análisis" },
    { key: "gaps", label: "Confirmar información" },
    { key: "internal", label: "Datos internos" },
    { key: "catalog", label: "Productos y servicios" },
    { key: "qualifying", label: "Preguntas filtro" },
    { key: "objective", label: "Objetivo" },
    { key: "locations", label: "Sedes" },
    { key: "agenda", label: "Agenda" },
    { key: "lead_fields", label: "Datos del lead" },
    { key: "style", label: "Estilo" },
    { key: "generate", label: "Generar" },
    { key: "review", label: "Activar asistente" },
    { key: "connect", label: "Activación" },
];

const BeforeStartStep = ({ onContinue }: { onContinue: () => void }) => (
    <div className="mx-auto max-w-5xl space-y-6">
        <div>
            <h2 className="text-2xl font-bold">Antes de empezar</h2>
            <p className="mt-1 text-muted-foreground">Prepara estos accesos y datos para completar la configuración sin pausas operativas.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
            {[
                { icon: Globe2, title: "Navegador y equipo", text: "Usa Chrome, Edge, Safari o Firefox actualizado. Para configurar claves, archivos y cuentas externas, recomendamos computador de escritorio o laptop." },
                { icon: Wifi, title: "Conexión estable", text: "El análisis público y la carga de documentos funcionan mejor con internet estable. Las redes sociales pueden tardar o bloquear lectura pública." },
                { icon: Globe2, title: "Sitio web y redes públicas", text: "Ten listo tu sitio oficial y perfiles públicos. LinkedIn sigue marcado como Próximamente dentro del flujo." },
                { icon: Receipt, title: "Datos internos", text: "Necesitarás ticket promedio, LTV, CAC y modelo de negocio. Estos datos no se pueden obtener de internet." },
                { icon: CalendarDays, title: "Correo y calendario", text: "Prepara una cuenta empresarial de Google o Microsoft 365, además del cliente OAuth cuando llegues a Activación." },
                { icon: Bot, title: "OpenAI del asistente", text: "Tu negocio debe traer su API key de OpenAI con saldo para que el asistente conversacional responda." },
                { icon: Facebook, title: "Meta y WhatsApp", text: "Si usarás canales de Meta, prepara Business Manager, permisos de administrador, número de WhatsApp liberado y tokens permanentes." },
                { icon: FileText, title: "Catálogo", text: "Si tienes productos o servicios, trae Excel, PDF, Word, CSV, TXT o MD con texto seleccionable, no escaneos." },
            ].map(({ icon: Icon, title, text }, index) => (
                <Card key={title} className={POLISHED_CARD_CLASS} style={staggerDelay(index)}>
                    <CardContent className="flex gap-3 p-4">
                        <IconBadge icon={Icon} variant="primary" />
                        <div>
                            <p className="font-semibold">{title}</p>
                            <p className="mt-1 text-sm leading-6 text-muted-foreground">{text}</p>
                        </div>
                    </CardContent>
                </Card>
            ))}
        </div>
        <Alert>
            <ShieldCheck className="h-4 w-4" />
            <AlertTitle>Las claves se pegan solo en la plataforma</AlertTitle>
            <AlertDescription>No envíes contraseñas, API keys ni tokens por WhatsApp, correo o documentos. Los campos seguros aparecerán cuando correspondan.</AlertDescription>
        </Alert>
        <div className="flex justify-end">
            <Button size="lg" onClick={onContinue}>Comenzar configuración <ChevronRight className="ml-2 h-4 w-4" /></Button>
        </div>
    </div>
);

const WizardProgress = ({
    stage,
    stages = STAGES,
    canVisitStage,
    isStageFilled,
    onSelectStage,
}: {
    stage: WizardStage;
    stages?: typeof STAGES;
    canVisitStage?: (stage: WizardStage) => boolean;
    isStageFilled?: (stage: WizardStage) => boolean;
    onSelectStage?: (stage: WizardStage) => void;
}) => {
    const active = stages.findIndex((item) => item.key === stage);
    return (
        <div className="mb-8 overflow-x-auto pb-2 custom-scrollbar">
            <div className="flex items-center">
                {stages.map((item, index) => {
                    const selectable = Boolean(canVisitStage?.(item.key));
                    const isActive = index === active;
                    const isCompleted = isStageFilled ? isStageFilled(item.key) : index < active;
                    const circleClass = isActive
                        ? "gradient-primary text-primary-foreground ring-4 ring-primary/15 shadow-card-hover animate-pulse-glow"
                        : isCompleted
                            ? "bg-success text-success-foreground shadow-card"
                            : "bg-muted text-muted-foreground";
                    const labelClass = isActive
                        ? "font-semibold text-primary"
                        : isCompleted
                            ? "font-medium text-success"
                            : "text-muted-foreground";
                    return (
                        <div key={item.key} className="flex flex-1 items-center last:flex-none">
                            <button
                                type="button"
                                disabled={!selectable}
                                onClick={() => onSelectStage?.(item.key)}
                                className={`flex items-center gap-2 rounded-full text-left transition-colors duration-300 ${selectable ? "cursor-pointer hover:text-primary" : "cursor-default"}`}
                                title={selectable ? `Ir a ${item.label}` : undefined}
                            >
                                <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold transition-all duration-300 ${circleClass}`}>
                                    {isCompleted ? <Check key="check" className="h-4 w-4 animate-scale-in" /> : <span key="number">{index + 1}</span>}
                                </div>
                                <span className={`whitespace-nowrap text-sm transition-colors duration-300 ${labelClass}`}>{item.label}</span>
                            </button>
                            {index < stages.length - 1 && <div className={`mx-3 h-px flex-1 transition-colors duration-500 ${isCompleted ? "bg-success" : "bg-border"}`} />}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

const SOURCE_TYPE_ICONS: Record<string, LucideIcon> = {
    website: Globe2,
    instagram: Instagram,
    facebook: Facebook,
    tiktok: Music2,
    linkedin: Linkedin,
    youtube: Youtube,
    other: Globe2,
};

const SourcesStep = ({ project, onStarted }: { project: OnboardingBreProjectV1; onStarted: () => void }) => {
    const queryClient = useQueryClient();
    const initial = Object.fromEntries(SOURCE_FIELDS.map((item) => [item.type, project.sources.find((source) => source.type === item.type && source.origin === "user")?.url || ""]));
    const [urls, setUrls] = useState<Record<string, string>>(initial);
    const [otherUrls, setOtherUrls] = useState(project.sources.filter((source) => source.type === "other" && source.origin === "user").map((source) => source.url));
    const processMutation = useMutation({
        mutationFn: async () => {
            const sources = [
                ...SOURCE_FIELDS.filter((item) => !item.comingSoon)
                    .map((item) => ({ type: item.type, url: urls[item.type]?.trim() })).filter((item) => item.url),
                ...otherUrls.map((url) => ({ type: "other" as const, url: url.trim() })).filter((item) => item.url),
            ];
            const saved = await onboardingBreApiClient.saveSources({ projectId: project.id, sources });
            queryClient.setQueryData(projectKey(project.id), saved);
            return onboardingBreApiClient.startScrape(project.id, crypto.randomUUID());
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: projectKey(project.id) });
            onStarted();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const discovered = project.sources.filter((source) => source.origin === "discovered");
    return (
        <div className="space-y-6">
            {processMutation.isPending && <LoadingOverlay label="Guardando fuentes e iniciando análisis..." />}
            <div>
                <h2 className="text-2xl font-bold">Fuentes públicas</h2>
                <p className="mt-1 text-muted-foreground">El sitio web es obligatorio. Las redes pueden omitirse; si registras una, debe producir evidencia pública útil o retirarse antes de continuar.</p>
            </div>
            <Alert><ShieldCheck className="h-4 w-4" /><AlertTitle>Procesamiento público y seguro</AlertTitle><AlertDescription>No se usarán cuentas personales, proxies pagados, evasión de CAPTCHA ni contenido privado.</AlertDescription></Alert>
            <Card className="shadow-card animate-fade-in">
                <CardContent className="grid gap-5 pt-6 md:grid-cols-2 xl:grid-cols-3">
                    {SOURCE_FIELDS.map((item) => {
                        const SourceIcon = SOURCE_TYPE_ICONS[item.type] || Globe2;
                        return (
                            <div key={item.type} className="space-y-2">
                                <Label htmlFor={`source-${item.type}`} className="flex items-center gap-1.5">
                                    <SourceIcon className="h-3.5 w-3.5 text-muted-foreground" />
                                    {item.label}
                                    {item.required && <span className="ml-1 text-destructive">*</span>}
                                    {item.comingSoon && <Badge variant="secondary" className="ml-1">Próximamente</Badge>}
                                </Label>
                                <Input
                                    id={`source-${item.type}`}
                                    type="url"
                                    value={item.comingSoon ? "" : urls[item.type] || ""}
                                    onChange={(event) => setUrls((current) => ({ ...current, [item.type]: event.target.value }))}
                                    placeholder={item.placeholder}
                                    disabled={item.comingSoon}
                                />
                            </div>
                        );
                    })}
                </CardContent>
            </Card>
            <Card className="shadow-card animate-fade-in">
                <CardHeader><CardTitle className="text-lg">Otras fuentes públicas</CardTitle><CardDescription>Puedes agregar páginas o redes adicionales; se procesarán con el adaptador web genérico.</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                    {otherUrls.map((url, index) => (
                        <div key={index} className="flex gap-2">
                            <Input value={url} onChange={(event) => setOtherUrls((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder="https://otra-fuente.com/perfil" />
                            <Button variant="outline" onClick={() => setOtherUrls((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Quitar</Button>
                        </div>
                    ))}
                    <Button variant="outline" onClick={() => setOtherUrls((current) => [...current, ""])}><Plus className="mr-2 h-4 w-4" />Agregar otra fuente</Button>
                </CardContent>
            </Card>
            {discovered.length > 0 && (
                <Card className="shadow-card animate-fade-in"><CardHeader><CardTitle className="text-lg">Fuentes descubiertas</CardTitle></CardHeader><CardContent className="space-y-2">{discovered.map((source, index) => <div key={source.id} className="flex animate-fade-in items-center justify-between rounded-lg border p-3 text-sm transition-colors duration-200 hover:bg-muted/40" style={staggerDelay(index)}><span className="truncate">{source.url}</span><Badge variant="secondary">{sourceTypeLabel(source.type)}</Badge></div>)}</CardContent></Card>
            )}
            <div className="flex justify-end">
                <Button size="lg" disabled={processMutation.isPending || !urls.website?.trim()} onClick={() => processMutation.mutate()}>
                    {processMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Globe2 className="mr-2 h-4 w-4" />}
                    Guardar e iniciar análisis
                </Button>
            </div>
        </div>
    );
};

const FriendlyProgressCard = ({
    state,
    title,
    description,
    action,
}: {
    state: "working" | "attention" | "done";
    title: string;
    description: string;
    action?: ReactNode;
}) => {
    const Icon = state === "working" ? Loader2 : state === "attention" ? AlertCircle : CheckCircle2;
    const iconClass = state === "working" ? "animate-spin" : "";
    const badgeVariant: IconBadgeVariant = state === "working" ? "primary" : state === "attention" ? "destructive" : "success";
    return (
        <Card className={`shadow-card animate-fade-in ${state === "working" ? "animate-pulse-glow" : ""}`}>
            <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
                <IconBadge key={state} icon={Icon} variant={badgeVariant} className="h-16 w-16 animate-scale-in rounded-full" iconClassName={`h-8 w-8 ${iconClass}`} />
                <div>
                    <p className="text-lg font-semibold">{title}</p>
                    <p className="mt-1 text-muted-foreground">{description}</p>
                </div>
                {action}
            </CardContent>
        </Card>
    );
};

const formatDurationMs = (durationMs: number) => {
    const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
};

// Cuenta desde que se encoló (createdAt), no desde que el worker de Cloud Run
// efectivamente arrancó (startedAt) — ese arranque en frío puede tardar
// varios minutos, y durante esa ventana "tiempo transcurrido" debe seguir
// avanzando igual (incidente 2026-09-16: se quedaba mudo/"en cola" esos
// minutos porque usaba startedAt, que sigue null hasta que el contenedor
// arranca de verdad).
const formatElapsedFrom = (anchor?: string | null) => {
    if (!anchor) return "0s";
    const elapsedMs = Date.now() - new Date(anchor).getTime();
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return "0s";
    return formatDurationMs(elapsedMs);
};

// Estimados calibrados con corridas reales (2026-09-16, Test 4/Prodeseg,
// dos mediciones live vía Cloud Run + bre.scrape_runs): arranque en frío del
// contenedor 2m48s y 4m13s; sitio web ~59s; redes sociales en PARALELO
// (Instagram y Facebook arrancaron con 0.3s de diferencia y terminaron con
// 0.06s de diferencia) ~49s cada una — el tiempo de redes NO se suma entre
// sí porque corren a la vez, solo se suma una vez al de sitio web.
const analysisPhaseLabel = (run: OnboardingBreProjectV1["latestRun"]) => {
    if (!run) return "Preparando cola de análisis.";
    if (run.finishedAt) return "Análisis terminado.";
    if (!run.startedAt) return "Arrancando el contenedor de análisis en la nube (normalmente tarda 2 a 4 minutos en arrancar — esto es lo más lento del proceso).";
    if (run.sourcesCompleted <= 0) return "Revisando tu sitio web (normalmente ~1 minuto).";
    if (run.sourcesCompleted < run.sourcesTotal) return "Revisando tus redes sociales, todas en paralelo a la vez (normalmente ~1 minuto más).";
    return "Guardando los resultados.";
};

const analysisTimingLabel = (run: OnboardingBreProjectV1["latestRun"]) => {
    if (!run) return "Preparando cola de análisis.";
    const elapsedAnchor = run.createdAt || run.startedAt;
    if (run.finishedAt) return `Terminado en ${formatElapsedFrom(elapsedAnchor)}.`;
    const progress = run.sourcesTotal > 0 ? `${run.sourcesCompleted} de ${run.sourcesTotal} fuentes listas.` : "";
    return `Tiempo transcurrido: ${formatElapsedFrom(elapsedAnchor)}. ${analysisPhaseLabel(run)} ${progress}`;
};

const ProcessingStep = ({
    project,
    onBack,
    onContinue,
}: {
    project: OnboardingBreProjectV1;
    onBack: () => void;
    onContinue: () => void;
}) => {
    const queryClient = useQueryClient();
    const [, setClockTick] = useState(0);
    const retryMutation = useMutation({
        mutationFn: (sourceId: string) => onboardingBreApiClient.retrySource(project.id, sourceId, crypto.randomUUID()),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(project.id) }),
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const run = project.latestRun;
    const website = project.sources.find((source) => source.type === "website");
    const websiteComplete = website?.status === "completed";
    const processing = project.status === "scraping";
    const progressBySource = new Map((run?.sourceProgress || []).map((source) => [source.sourceId, source]));
    const displaySources = project.sources.map((source) => ({
        ...source,
        sourceId: source.id,
        sourceType: source.type,
        ...(source.id ? progressBySource.get(source.id) : {}),
    }));
    const unresolvedProvidedSources = project.sources.filter((source) =>
        source.origin === "user"
        && ["failed", "platform_blocked"].includes(source.status)
        && !source.retryLimitReached
    );
    const canContinueToContext = !processing
        && websiteComplete
        && unresolvedProvidedSources.length === 0
        && project.contextFields.length > 0;
    const isPreparing = processing || (websiteComplete && project.contextFields.length === 0);
    const needsAttention = !isPreparing && (!websiteComplete || unresolvedProvidedSources.length > 0);
    const friendlyState: "working" | "attention" | "done" = isPreparing ? "working" : needsAttention ? "attention" : "done";
    const friendlyTitle = isPreparing ? "Estamos preparando tu negocio" : needsAttention ? "Necesitamos tu ayuda con una fuente" : "Todo listo para continuar";
    const friendlyDescription = isPreparing
        ? "Estamos leyendo tu sitio web y tus redes para preparar tu asistente. Esto puede tardar unos minutos."
        : needsAttention
            ? "Revisa las fuentes marcadas abajo e inténtalo de nuevo."
            : "Ya revisamos tu información pública. Continúa para revisar los datos de tu negocio.";
    useEffect(() => {
        if (!processing) return undefined;
        const interval = window.setInterval(() => setClockTick((current) => current + 1), 1000);
        return () => window.clearInterval(interval);
    }, [processing]);
    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <FriendlyProgressCard state={friendlyState} title={friendlyTitle} description={friendlyDescription} />
            <Alert>
                <Clock3 className="h-4 w-4" />
                <AlertTitle>Tiempo de análisis</AlertTitle>
                <AlertDescription>{analysisTimingLabel(run)}</AlertDescription>
            </Alert>
            <div className="space-y-3">
                {displaySources.map((source: any, index: number) => {
                    const sourceDone = source.status === "completed" || source.status === "partial" || source.retryLimitReached;
                    const sourceNeedsAttention = ["failed", "platform_blocked"].includes(source.status) && !source.retryLimitReached;
                    return (
                        <Card key={source.sourceId || source.id} className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(index)}>
                            <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex min-w-0 items-center gap-2">
                                    {sourceNeedsAttention ? <AlertCircle className="h-4 w-4 flex-shrink-0 text-destructive" /> : sourceDone ? <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-success" /> : <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-muted-foreground" />}
                                    <p className="truncate font-medium">{sourceTypeLabel(source.sourceType || source.type)}</p>
                                </div>
                                {["failed", "platform_blocked", "partial"].includes(source.status) && source.sourceId && !source.retryLimitReached && (
                                    <Button variant="outline" size="sm" disabled={retryMutation.isPending || project.status === "scraping"} onClick={() => retryMutation.mutate(source.sourceId)}><RefreshCw className="mr-2 h-4 w-4" />Reintentar</Button>
                                )}
                            </CardContent>
                        </Card>
                    );
                })}
            </div>
            {website && ["failed", "platform_blocked", "partial"].includes(website.status) && (
                <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>El sitio web es obligatorio</AlertTitle><AlertDescription>Corrige la fuente o reintenta. El sitio oficial debe producir contenido público utilizable.</AlertDescription></Alert>
            )}
            {websiteComplete && unresolvedProvidedSources.length > 0 && (
                <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Hay fuentes proporcionadas sin evidencia</AlertTitle><AlertDescription>Reintenta estas fuentes o vuelve a Fuentes para retirarlas.</AlertDescription></Alert>
            )}
            {project.status !== "scraping" && (
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
                    <Button variant="outline" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" />Revisar fuentes</Button>
                    {canContinueToContext && <Button onClick={onContinue}>Continuar <ChevronRight className="ml-2 h-4 w-4" /></Button>}
                </div>
            )}
        </div>
    );
};

const ContextFieldCard = ({ projectId, field }: { projectId: string; field: ContextFieldV1 }) => {
    const queryClient = useQueryClient();
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(valueToText(field.value));
    useEffect(() => {
        setText(valueToText(field.value));
    }, [field.value]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveContextField(projectId, field.key, editorValue(field.value, text)),
        onSuccess: (project) => {
            queryClient.setQueryData(projectKey(projectId), project);
            setEditing(false);
            toast.success("Campo actualizado");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    return (
        <div className={`${POLISHED_CARD_CLASS} bg-card p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium">{fieldLabel(field.key)}</p>
                <Button variant="ghost" size="sm" onClick={() => setEditing((current) => !current)}>{editing ? "Cancelar" : "Editar"}</Button>
            </div>
            {editing ? (
                <div className="mt-3 space-y-3"><Textarea rows={Math.min(10, Math.max(3, text.split("\n").length + 1))} value={text} onChange={(event) => setText(event.target.value)} /><Button size="sm" disabled={mutation.isPending || !text.trim()} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar corrección</Button></div>
            ) : <div className="mt-3 whitespace-pre-wrap text-sm text-foreground">{valueToText(field.value) || <span className="italic text-muted-foreground">No encontrado</span>}</div>}
        </div>
    );
};

const GapsStep = ({ project, onContinue }: { project: OnboardingBreProjectV1; onContinue: () => void }) => {
    const queryClient = useQueryClient();
    const [totalQuestions] = useState(() => project.dynamicQuestions.length);
    const currentQuestion = project.dynamicQuestions[0];
    const [answers, setAnswers] = useState<Record<string, string>>({});
    useEffect(() => {
        if (!currentQuestion) return;
        setAnswers((current) => current[currentQuestion.fieldKey] !== undefined ? current : { ...current, [currentQuestion.fieldKey]: valueToText(currentQuestion.suggestedValue) });
    }, [currentQuestion?.fieldKey]);
    const reviewedFields = project.contextFields.filter((field) => (DYNAMIC_CONTEXT_FIELD_KEYS as readonly string[]).includes(field.key));
    const grouped = useMemo(() => project.contextFields
        .filter((field) => field.status !== "not_found" || field.requiredForBase)
        .reduce<Record<string, ContextFieldV1[]>>((result, field) => {
        result[field.category] = [...(result[field.category] || []), field];
        return result;
    }, {}), [project.contextFields]);
    const mutation = useMutation({
        mutationFn: ({ fieldKey, value, action }: { fieldKey: any; value: unknown; action: "confirm" | "correct" }) => onboardingBreApiClient.saveContextAnswer({ projectId: project.id, fieldKey, value, action }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Respuesta guardada");
            if (updated.dynamicQuestions.length === 0) onContinue();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    if (!currentQuestion) return (
        <div className="space-y-6">
            <div className="flex items-center gap-3">
                <IconBadge key="done" icon={CheckCircle2} variant="success" className="h-12 w-12 animate-scale-in rounded-full" iconClassName="h-6 w-6" />
                <div>
                    <h2 className="text-2xl font-bold">Ya tienes todo lo necesario</h2>
                    <p className="mt-1 text-muted-foreground">Puedes continuar, o si quieres, revisar y corregir la información que encontramos de tu negocio.</p>
                </div>
            </div>
            {reviewedFields.length > 0 && (
                <Accordion type="single" collapsible className="animate-fade-in">
                    <AccordionItem value="review-all">
                        <AccordionTrigger>Revisar toda mi información</AccordionTrigger>
                        <AccordionContent>
                            <div className="space-y-6 pt-2">
                                {Object.entries(grouped).map(([category, fields]) => (
                                    <section key={category} className="space-y-3"><h3 className="text-lg font-semibold">{CATEGORY_LABELS[category] || category}</h3><div className="grid gap-3 lg:grid-cols-2">{fields.map((field) => <ContextFieldCard key={field.key} projectId={project.id} field={field} />)}</div></section>
                                ))}
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            )}
            <div className="flex justify-end"><Button size="lg" onClick={onContinue}>Continuar a datos internos <ChevronRight className="ml-2 h-4 w-4" /></Button></div>
        </div>
    );
    const answeredCount = totalQuestions - project.dynamicQuestions.length;
    const hasSuggestion = currentQuestion.suggestedValue !== null && currentQuestion.suggestedValue !== undefined && currentQuestion.reason !== "not_found";
    const isSuggestionUnedited = hasSuggestion && (answers[currentQuestion.fieldKey] || "").trim() === valueToText(currentQuestion.suggestedValue).trim();
    return (
        <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
            {mutation.isPending && <LoadingOverlay label="Guardando respuesta..." />}
            <div>
                <h2 className="text-2xl font-bold">Confirma tu información</h2>
                <p className="mt-1 text-muted-foreground">Pregunta {answeredCount + 1} de {totalQuestions}</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full gradient-primary transition-all duration-500" style={{ width: `${(answeredCount / totalQuestions) * 100}%` }} /></div>
            </div>
            <Card key={currentQuestion.fieldKey} className="shadow-card animate-fade-in">
                <CardHeader><div className="flex items-start justify-between gap-3"><div><CardTitle className="text-lg">{currentQuestion.label}</CardTitle><CardDescription className="mt-1">{currentQuestion.prompt}</CardDescription></div><InfoSeal info={currentQuestion.infoSeal} /></div></CardHeader>
                <CardContent className="space-y-4">
                    {currentQuestion.alternatives && currentQuestion.alternatives.length > 0 && <div className="flex flex-wrap gap-2">{currentQuestion.alternatives.map((alternative, index) => <Button key={index} type="button" variant="outline" size="sm" onClick={() => setAnswers((current) => ({ ...current, [currentQuestion.fieldKey]: valueToText(alternative.value) }))}>{valueToText(alternative.value)}</Button>)}</div>}
                    <div className="space-y-2">
                        <Label htmlFor={`gap-${currentQuestion.fieldKey}`}>Tu respuesta</Label>
                        <Textarea id={`gap-${currentQuestion.fieldKey}`} rows={currentQuestion.fieldKey === "faqs" ? 6 : 3} value={answers[currentQuestion.fieldKey] || ""} onChange={(event) => setAnswers((current) => ({ ...current, [currentQuestion.fieldKey]: event.target.value }))} placeholder={questionInputPlaceholder(currentQuestion)} />
                        <div className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                            <p className="font-medium text-foreground">Formato sugerido</p>
                            <p className="mt-1">{currentQuestion.infoSeal.expectedFormat}</p>
                            {questionFormatHelp(currentQuestion) && <p className="mt-2 whitespace-pre-wrap">{questionFormatHelp(currentQuestion)}</p>}
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {hasSuggestion && <Button variant="outline" disabled={mutation.isPending || !isSuggestionUnedited} onClick={() => mutation.mutate({ fieldKey: currentQuestion.fieldKey, value: currentQuestion.suggestedValue, action: "confirm" })}><Check className="mr-2 h-4 w-4" />Confirmar sugerencia</Button>}
                        <Button disabled={mutation.isPending || !answers[currentQuestion.fieldKey]?.trim() || isSuggestionUnedited} onClick={() => mutation.mutate({ fieldKey: currentQuestion.fieldKey, value: editorValue(currentQuestion.suggestedValue, answers[currentQuestion.fieldKey]), action: "correct" })}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar y continuar</Button>
                    </div>
                    {hasSuggestion && (
                        <p className="text-xs text-muted-foreground">
                            {isSuggestionUnedited
                                ? "Este es el texto que encontramos automáticamente. Confírmalo tal cual, o corrígelo abajo para poder guardarlo."
                                : "Modificaste el texto sugerido: guarda tu corrección para continuar."}
                        </p>
                    )}
                </CardContent>
            </Card>
        </div>
    );
};

const MoneyCard = ({ label, info, value, error, onChange, icon, style }: { label: string; info: InfoSealV1; value: MoneyMetricV1; error?: string; onChange: (value: MoneyMetricV1) => void; icon?: LucideIcon; style?: React.CSSProperties }) => (
    <Card className="shadow-card animate-fade-in" style={style}>
        <CardHeader><div className="flex items-start justify-between"><div className="flex items-center gap-3">{icon && <IconBadge icon={icon} variant="primary" />}<div><CardTitle className="text-lg">{label}</CardTitle><CardDescription>Obligatorio</CardDescription></div></div><InfoSeal info={info} /></div></CardHeader>
        <CardContent className="space-y-4">
            <div className="grid grid-cols-[120px_1fr] gap-3">
                <Select value={value.currency} onValueChange={(currency) => onChange({ ...value, currency })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{BUSINESS_DATA_CURRENCIES.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent></Select>
                <Select value={value.mode} onValueChange={(mode: "single" | "range") => onChange({ ...value, mode })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="single">Valor único</SelectItem><SelectItem value="range">Rango</SelectItem></SelectContent></Select>
            </div>
            {value.mode === "single" ? <Input type="number" min="0" step="0.01" placeholder="Valor estimado" value={value.value ?? ""} onChange={(event) => onChange({ ...value, value: event.target.value === "" ? null : Number(event.target.value) })} /> : <div className="grid grid-cols-2 gap-3"><Input type="number" min="0" step="0.01" placeholder="Mínimo" value={value.min ?? ""} onChange={(event) => onChange({ ...value, min: event.target.value === "" ? null : Number(event.target.value) })} /><Input type="number" min="0" step="0.01" placeholder="Máximo" value={value.max ?? ""} onChange={(event) => onChange({ ...value, max: event.target.value === "" ? null : Number(event.target.value) })} /></div>}
            {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
    </Card>
);

const InternalStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [data, setData] = useState<InternalBusinessDataV1>(project.internalData || emptyInternalBusinessData());
    const [errors, setErrors] = useState<Record<string, string>>({});
    // El intento de finalize_base_context ya NO vive aquí: se decoupleó a un
    // efecto en segundo plano en el componente padre (ver
    // `useFinalizeBaseContextWhenReady`) para que corra sin importar en qué
    // paso esté el usuario — Catálogo y Preguntas filtro ya no dependen de
    // pasar por este guardado para desbloquearse (2026-09-16: ninguno de los
    // dos lee context_fields, así que no tienen nada que esperar).
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveInternalData(project.id, data),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success(updated.status === "scraping"
                ? "Datos internos guardados. Puedes seguir con Catálogo y Preguntas filtro mientras el análisis del sitio/redes termina en segundo plano."
                : "Datos internos guardados. Continuamos con tus productos y servicios.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateInternalBusinessData(data);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Datos internos obligatorios</h2><p className="mt-1 text-muted-foreground">No podemos obtener estos datos automáticamente de tu sitio web o redes; necesitamos que los ingreses tú.</p></div>
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
                <MoneyCard label="Ticket promedio" info={INTERNAL_INFO_SEALS.averageTicket} value={data.averageTicket} error={errors.averageTicket} onChange={(averageTicket) => setData((current) => ({ ...current, averageTicket }))} icon={Receipt} style={staggerDelay(0)} />
                <MoneyCard label="LTV del cliente" info={INTERNAL_INFO_SEALS.ltv} value={data.ltv} error={errors.ltv} onChange={(ltv) => setData((current) => ({ ...current, ltv }))} icon={TrendingUp} style={staggerDelay(1)} />
                <MoneyCard label="CAC del negocio" info={INTERNAL_INFO_SEALS.cac} value={data.cac} error={errors.cac} onChange={(cac) => setData((current) => ({ ...current, cac }))} icon={Target} style={staggerDelay(2)} />
                <Card className="shadow-card animate-fade-in" style={staggerDelay(3)}><CardHeader><div className="flex items-start justify-between"><div><CardTitle className="text-lg">Modelo de negocio</CardTitle><CardDescription>Obligatorio, selección múltiple</CardDescription></div><InfoSeal info={INTERNAL_INFO_SEALS.businessModels} /></div></CardHeader><CardContent className="space-y-3"><div className="grid grid-cols-2 gap-2">{BUSINESS_MODEL_OPTIONS.map((model) => <label key={model} className="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm transition-colors duration-200 hover:bg-muted/40"><Checkbox checked={data.businessModels.includes(model)} onCheckedChange={(checked) => setData((current) => ({ ...current, businessModels: checked ? [...current.businessModels, model] : current.businessModels.filter((item) => item !== model) }))} /><span>{model}</span></label>)}</div>{data.businessModels.includes("Otro") && <Input placeholder="Describe el otro modelo" value={data.otherBusinessModel || ""} onChange={(event) => setData((current) => ({ ...current, otherBusinessModel: event.target.value }))} />}{(errors.businessModels || errors.otherBusinessModel) && <p className="text-sm text-destructive">{errors.businessModels || errors.otherBusinessModel}</p>}</CardContent></Card>
            </div>
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{project.status === "scraping" ? "Guardar datos internos" : "Guardar y continuar a objetivo"}</Button></div>
        </div>
    );
};

const CatalogStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [items, setItems] = useState<CatalogItem[]>(project.catalog?.items || []);
    const [errors, setErrors] = useState<string[]>([]);
    const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
    const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(null);

    const applyProject = (updated: OnboardingBreProjectV1) => {
        queryClient.setQueryData(projectKey(project.id), updated);
    };

    // Mientras haya documentos indexándose se refresca solo: la ingesta corre en
    // un worker aparte y el negocio no debería tener que recargar para verlo.
    const hasPendingDocuments = (project.catalog?.documents || []).some(
        (document) => document.status === "queued" || document.status === "processing" || document.status === "uploaded",
    );
    useEffect(() => {
        if (!hasPendingDocuments) return;
        const timer = window.setInterval(() => {
            queryClient.invalidateQueries({ queryKey: projectKey(project.id) });
        }, 5000);
        return () => window.clearInterval(timer);
    }, [hasPendingDocuments, project.id, queryClient]);

    const uploadMutation = useMutation({
        mutationFn: (file: File) => onboardingBreApiClient.uploadCatalogDocument(project.id, file),
        onMutate: (file: File) => setUploadingFileName(file.name),
        onSuccess: (updated) => {
            applyProject(updated);
            toast.success("Documento subido. Lo estamos indexando.");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
        onSettled: () => setUploadingFileName(null),
    });

    const deleteMutation = useMutation({
        mutationFn: (documentId: string) => onboardingBreApiClient.deleteCatalogDocument(project.id, documentId),
        onMutate: (documentId: string) => setDeletingDocumentId(documentId),
        onSuccess: (updated) => {
            applyProject(updated);
            toast.success("Documento eliminado.");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
        onSettled: () => setDeletingDocumentId(null),
    });

    const saveMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveCatalogItems(project.id, items),
        onSuccess: (updated) => {
            applyProject(updated);
            toast.success("Catálogo guardado. Continuamos con las preguntas filtro.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const submit = () => {
        const nextErrors = validateCatalogItems(items, project.catalog?.limits);
        setErrors(nextErrors);
        if (nextErrors.length === 0) saveMutation.mutate();
    };

    return (
        <div className="space-y-6">
            {saveMutation.isPending && <LoadingOverlay />}
            <div>
                <h2 className="text-2xl font-bold">Productos y servicios</h2>
                <p className="mt-1 text-muted-foreground">
                    Aquí le dices al asistente qué vendes. Usa el catálogo para responder consultas sobre productos,
                    servicios, precios y condiciones cuando el lead las hace; no envía toda la lista automáticamente
                    ni sustituye las preguntas filtro. Si un detalle no está confirmado, no debe inventarlo.
                </p>
            </div>

            {errors.length > 0 && (
                <Alert variant="destructive">
                    <AlertDescription>
                        <ul className="list-disc space-y-1 pl-4">
                            {errors.map((error) => <li key={error}>{error}</li>)}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}

            <CatalogEditor
                items={items}
                onItemsChange={setItems}
                documents={project.catalog?.documents || []}
                limits={project.catalog?.limits || CATALOG_DEFAULT_LIMITS}
                usage={project.catalog?.usage || { files: 0, totalBytes: 0, chunks: 0 }}
                onUpload={(file) => uploadMutation.mutate(file)}
                onDeleteDocument={(documentId) => deleteMutation.mutate(documentId)}
                uploadingFileName={uploadingFileName}
                deletingDocumentId={deletingDocumentId}
                disabled={saveMutation.isPending}
            />

            <div className="flex justify-end">
                <Button size="lg" disabled={saveMutation.isPending} onClick={submit}>
                    {saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar y continuar a preguntas filtro
                </Button>
            </div>
        </div>
    );
};

const QualifyingStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [tree, setTree] = useState<QualifyingTree>(project.qualifyingTree || emptyQualifyingTree());
    const [errors, setErrors] = useState<string[]>([]);
    const numbering = useMemo(() => qualifyingQuestionNumbering(tree.questions), [tree.questions]);
    const warnings = useMemo(() => collectQualifyingWarnings(tree), [tree]);

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveQualifyingTree(project.id, tree),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success(tree.config.enabled
                ? "Preguntas filtro guardadas. Continuamos al objetivo operativo."
                : "Continuamos al objetivo operativo sin preguntas filtro.");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });

    const submit = () => {
        const nextErrors = validateQualifyingTree(tree);
        setErrors(nextErrors);
        if (nextErrors.length === 0) mutation.mutate();
    };

    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div>
                <h2 className="text-2xl font-bold">Preguntas filtro</h2>
                <p className="mt-1 text-muted-foreground">
                    Este árbol califica al lead antes de agendar: cada respuesta decide la siguiente pregunta, si
                    continúa a la agenda o si no aplica. Solo se recorren las preguntas de la rama elegida. Para
                    pedir nombre, teléfono, correo u otros datos personales, usa «Datos del lead».
                </p>
            </div>

            {errors.length > 0 && (
                <Alert variant="destructive">
                    <AlertDescription>
                        <ul className="list-disc space-y-1 pl-4">
                            {errors.map((error) => <li key={error}>{error}</li>)}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}

            {warnings.length > 0 && (
                <Alert className="border-amber-200 bg-amber-50 text-amber-900">
                    <AlertTitle>Avisos: esto no impide guardar, pero revísalo</AlertTitle>
                    <AlertDescription>
                        <ul className="list-disc space-y-1 pl-4">
                            {warnings.map((warning) => <li key={warning.id}>{warning.message}</li>)}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}

            <QualifyingTreeEditor
                value={tree}
                onChange={setTree}
                catalogItemNames={(project.catalog?.items || []).map((item) => item.name).filter(Boolean)}
                numbering={numbering}
                warnings={warnings}
                routePreviews={enumerateQualifyingRoutes(tree)}
                disabled={mutation.isPending}
            />

            <div className="flex justify-end">
                <Button size="lg" disabled={mutation.isPending} onClick={submit}>
                    {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar y continuar a objetivo
                </Button>
            </div>
        </div>
    );
};

const ObjectiveStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: (objective: BreOperationalObjective) => void }) => {
    const queryClient = useQueryClient();
    const [objective, setObjective] = useState<BreOperationalObjective>(project.operationalObjective?.objective || "appointments");
    // "Objetivo" (y todo lo que sigue) sí necesita el contexto base cerrado de
    // verdad — a diferencia de Catálogo/Preguntas filtro, esto SÍ lee
    // context_fields para compilar el prompt. Mientras no esté listo, en vez
    // de dejar que el guardado falle con un error genérico del servidor,
    // explicamos la causa real y ofrecemos actualizar en vez de adivinar.
    const baseContextPending = !project.completionEvent;
    const pendingReason = !project.internalData
        ? "Aún falta guardar \"Datos internos\"."
        : project.dynamicQuestions.length > 0
            ? "Aún faltan respuestas en \"Confirmar información\"."
            : project.status === "scraping"
                ? "El análisis del sitio web/redes sigue trabajando en segundo plano."
                : "Terminando de cerrar el contexto base — esto suele tardar solo unos segundos.";
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveOperationalObjective({
            projectId: project.id,
            objective,
            calendarEmail: null,
            locationTerm: objective === "appointments" ? "sedes" : null,
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Objetivo operativo guardado");
            onSaved(objective);
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Objetivo operativo</h2><p className="mt-1 text-muted-foreground">Selecciona si el asistente debe agendar citas presenciales o reuniones comerciales.</p></div>
            {baseContextPending && (
                <Alert>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <AlertTitle>Todavía no puedes guardar el objetivo</AlertTitle>
                    <AlertDescription className="space-y-2">
                        <p>{pendingReason} Este paso sí necesita el contexto base completo (a diferencia de Catálogo y Preguntas filtro, que puedes llenar en cualquier momento).</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => queryClient.invalidateQueries({ queryKey: projectKey(project.id) })}>
                            <RefreshCw className="mr-2 h-4 w-4" />Actualizar
                        </Button>
                    </AlertDescription>
                </Alert>
            )}
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Tipo de agendamiento</CardTitle><CardDescription>Esta elección determina las siguientes preguntas del onboarding: agenda, sedes y datos que pedirá el asistente.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.objective} /></div></CardHeader><CardContent className="grid gap-3 md:grid-cols-2">{OBJECTIVE_OPTIONS.map((option) => <SelectableOptionCard key={option.value} selected={objective === option.value} icon={option.value === "meetings" ? CalendarDays : MapPin} label={option.label} description={option.description} onClick={() => setObjective(option.value)} />)}</CardContent></Card>
            {objective === "meetings" && (
                <Alert><CalendarDays className="h-4 w-4" /><AlertTitle>Reuniones con Google Meet</AlertTitle><AlertDescription>Esta rama tiene un costo único adicional de USD 300. La cuenta de Google (Calendar + Gmail) se conecta más adelante, en el paso "Activación".</AlertDescription></Alert>
            )}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending || baseContextPending} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar objetivo</Button></div>
        </div>
    );
};

const summarizeSchedule = (weeklyHours?: BreWeeklyHourV1[] | null) => {
    const enabled = (weeklyHours || []).filter((item) => item.enabled);
    if (!enabled.length) return "Sin horario configurado";
    const [first, ...rest] = enabled;
    const firstLabel = `${WEEKDAY_LABELS[first.day]} ${first.startTime}-${first.endTime}`;
    return rest.length ? `${firstLabel} y ${rest.length} día(s) más` : firstLabel;
};

const LocationsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const locationTerm = "sedes";
    const locationCardLabel = singularLocationLabel(locationTerm);
    const suggestedLocations = project.locations.length
        ? project.locations.map(hydrateLocationForEditor)
        : buildSuggestedLocationsFromContext(project.contextFields).map(hydrateLocationForEditor);
    const [locations, setLocations] = useState<BreLocationV1[]>(suggestedLocations.length ? suggestedLocations : [emptyLocation()]);
    const [openLocation, setOpenLocation] = useState<string>("0");
    const [errors, setErrors] = useState<string[]>([]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveLocations({
            projectId: project.id,
            locationTerm,
            locations: locations.map((location) => ({
                ...location,
                status: "confirmed",
                hours: formatWeeklyHours(location.weeklyHours || [], location.scheduleNotes),
            })),
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Sedes guardadas y enriquecidas");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateLocation = (index: number, patch: Partial<BreLocationV1>) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
    const submit = () => {
        const nextErrors = validateLocations(locations);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    const updateLocationHour = (locationIndex: number, hourIndex: number, patch: Partial<NonNullable<BreLocationV1["weeklyHours"]>[number]>) => setLocations((current) => current.map((location, itemIndex) => {
        if (itemIndex !== locationIndex) return location;
        const weeklyHours = location.weeklyHours || emptyAgendaConfig().weeklyHours.map((item) => ({ ...item }));
        return {
            ...location,
            weeklyHours: weeklyHours.map((hour, currentHourIndex) => currentHourIndex === hourIndex ? { ...hour, ...patch } : hour),
        };
    }));
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay label="Guardando sedes..." />}
            <div><h2 className="text-2xl font-bold">Sedes para citas</h2><p className="mt-1 text-muted-foreground">Confirma todas tus ubicaciones reales. Las que sugerimos abajo son solo una referencia inicial; aquí defines la información final.</p></div>
            <Alert><MapPin className="h-4 w-4" /><AlertTitle>Preparamos cada sede automáticamente</AlertTitle><AlertDescription>Después de guardar, tu asistente aprende a reconocer cada sede por nombre, ciudad y frases comunes que usan tus clientes.</AlertDescription></Alert>
            {!project.locations.length && suggestedLocations.length > 0 && (
                <Alert>
                    <CheckCircle2 className="h-4 w-4" />
                    <AlertTitle>Ubicaciones precargadas desde contexto y Google Maps</AlertTitle>
                    <AlertDescription>Ya te dejamos {suggestedLocations.length} {suggestedLocations.length === 1 ? "ubicación sugerida" : "ubicaciones sugeridas"}. Primero usamos lo que encontramos en tu sitio web y redes; si faltaba nombre, dirección, horario o link, lo completamos con Google Maps cuando había información disponible. Puedes editar, quitar o agregar antes de guardar.</AlertDescription>
                </Alert>
            )}
            <Accordion type="single" collapsible value={openLocation} onValueChange={setOpenLocation} className="space-y-3">
                {locations.map((location, index) => (
                    <AccordionItem key={index} value={String(index)} className={`${POLISHED_CARD_CLASS} overflow-hidden`} style={staggerDelay(index)}>
                        <div className="flex items-center gap-2 pl-4 pr-4">
                            <AccordionTrigger className="flex-1 gap-3 py-4 text-left hover:no-underline">
                                <div className="flex min-w-0 items-center gap-3">
                                    <IconBadge icon={MapPin} variant="primary" />
                                    <div className="min-w-0">
                                        <p className="font-semibold">{location.name || `${locationCardLabel} ${index + 1}`}</p>
                                        <p className="mt-0.5 truncate text-xs text-muted-foreground">{location.address || "Sin dirección todavía"} · {summarizeSchedule(location.weeklyHours)}</p>
                                    </div>
                                </div>
                            </AccordionTrigger>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={locations.length === 1}
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setLocations((current) => current.filter((_, itemIndex) => itemIndex !== index));
                                }}
                            >
                                Quitar
                            </Button>
                        </div>
                        <AccordionContent className="px-4">
                            <div className="grid gap-3 md:grid-cols-2">
                                <div className="space-y-2"><Label>Nombre</Label><Input value={location.name} onChange={(event) => updateLocation(index, { name: event.target.value })} placeholder="Ej. Sede Norte" /></div>
                                <div className="space-y-2"><Label>Google Maps opcional</Label><Input value={location.googleMapsUrl || ""} onChange={(event) => updateLocation(index, { googleMapsUrl: event.target.value })} placeholder="https://maps.app.goo.gl/..." /></div>
                                <div className="space-y-2 md:col-span-2"><Label>Ubicación</Label><Textarea value={location.address} onChange={(event) => updateLocation(index, { address: event.target.value })} placeholder="Dirección completa, ciudad y referencia" /></div>
                                <div className="space-y-3 md:col-span-2">
                                    <div>
                                        <Label>Horario de esta sede</Label>
                                        <p className="mt-1 text-xs text-muted-foreground">Activa los días que atiende esta sede y define su hora de inicio y fin.</p>
                                    </div>
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        {(location.weeklyHours || []).map((item, hourIndex) => (
                                            <div key={item.day} className={`grid items-center gap-2 rounded-lg border p-3 transition-colors duration-200 grid-cols-[110px_1fr_1fr] ${item.enabled ? "border-primary/20 bg-primary/5" : ""}`}>
                                                <label className="flex items-center gap-2 text-sm font-medium">
                                                    <Checkbox checked={item.enabled} onCheckedChange={(checked) => updateLocationHour(index, hourIndex, { enabled: Boolean(checked) })} />
                                                    {WEEKDAY_LABELS[item.day]}
                                                </label>
                                                <Input type="time" disabled={!item.enabled} value={item.startTime} onChange={(event) => updateLocationHour(index, hourIndex, { startTime: event.target.value })} />
                                                <Input type="time" disabled={!item.enabled} value={item.endTime} onChange={(event) => updateLocationHour(index, hourIndex, { endTime: event.target.value })} />
                                            </div>
                                        ))}
                                    </div>
                                    <Textarea value={location.scheduleNotes || ""} onChange={(event) => updateLocation(index, { scheduleNotes: event.target.value })} placeholder="Notas opcionales por sede: feriados, almuerzo, atención solo con cita previa, etc." />
                                </div>
                            </div>
                        </AccordionContent>
                    </AccordionItem>
                ))}
            </Accordion>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa las sedes</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-between"><Button variant="outline" onClick={() => setLocations((current) => { setOpenLocation(String(current.length)); return [...current, emptyLocation()]; })}><Plus className="mr-2 h-4 w-4" />Agregar sede</Button><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar sedes</Button></div>
        </div>
    );
};

const AgendaStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const isAppointments = project.operationalObjective?.objective === "appointments";
    const inferredTimezone = useMemo(
        () => inferIanaTimezoneFromContext(project.contextFields),
        [project.contextFields],
    );
    const [agenda, setAgenda] = useState<BreAgendaConfigV1>(() => ({
        ...emptyAgendaConfig(),
        timezone: inferredTimezone,
        ...(project.agendaConfig || {}),
    }));
    const [errors, setErrors] = useState<string[]>([]);
    useEffect(() => {
        if (!project.agendaConfig && !isAppointments) {
            setAgenda((current) => ({ ...current, timezone: inferredTimezone }));
        }
    }, [inferredTimezone, isAppointments, project.agendaConfig]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveAgendaConfig({
            projectId: project.id,
            agenda: isAppointments
                ? {
                    ...agenda,
                    timezone: agenda.timezone || inferredTimezone,
                    durationMinutes: 0,
                    weeklyHours: emptyAgendaConfig().weeklyHours,
                }
                : { ...agenda, timezone: agenda.timezone.trim() },
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Agenda guardada");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateHour = (index: number, patch: Partial<BreAgendaConfigV1["weeklyHours"][number]>) => setAgenda((current) => ({ ...current, weeklyHours: current.weeklyHours.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) }));
    const submit = () => {
        const agendaToValidate = isAppointments
            ? { ...agenda, timezone: agenda.timezone || inferredTimezone, durationMinutes: 0, weeklyHours: emptyAgendaConfig().weeklyHours }
            : { ...agenda, timezone: agenda.timezone.trim() };
        const nextErrors = validateAgendaConfig(
            agendaToValidate,
            project.operationalObjective?.objective,
        );
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Agenda común</h2><p className="mt-1 text-muted-foreground">{isAppointments ? "Define reglas comunes de agendamiento. Los horarios de atención ya se configuran por sede." : "Define horarios, intervalos, duración, cupos y disponibilidad para reuniones."}</p></div>
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <div className="flex items-start justify-between">
                        <div>
                            <CardTitle>Reglas generales</CardTitle>
                            <CardDescription>Estos valores determinan cómo se calcula la disponibilidad y se evitan los conflictos de horario.</CardDescription>
                        </div>
                        <InfoSeal info={OPERATIONAL_INFO_SEALS.agenda} />
                    </div>
                </CardHeader>
                <CardContent className={`grid gap-3 ${isAppointments ? "md:grid-cols-2" : "md:grid-cols-4"}`}>
                    {!isAppointments && (
                        <div className="space-y-2">
                            <Label>Zona horaria del negocio</Label>
                            <Input
                                value={agenda.timezone}
                                onChange={(event) => setAgenda((current) => ({ ...current, timezone: event.target.value }))}
                                placeholder="America/Guayaquil"
                            />
                            <p className="text-xs text-muted-foreground">
                                Se usa para agendar reuniones. Debe estar en formato IANA, por ejemplo America/Guayaquil o Europe/Madrid.
                            </p>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label>Intervalo</Label>
                        <Select value={String(agenda.startIntervalMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, startIntervalMinutes: Number(value) as 15 | 30 | 60 }))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="15">15 minutos</SelectItem>
                                <SelectItem value="30">30 minutos</SelectItem>
                                <SelectItem value="60">60 minutos</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                    {!isAppointments && (
                        <div className="space-y-2">
                            <Label>Duración</Label>
                            <Select value={String(agenda.durationMinutes)} onValueChange={(value) => setAgenda((current) => ({ ...current, durationMinutes: Number(value) }))}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    {MEETING_DURATION_OPTIONS.map((minutes) => (
                                        <SelectItem key={minutes} value={String(minutes)}>
                                            {minutes === 120 ? "2 horas" : `${minutes} minutos`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label>Cupos</Label>
                        <Select value={isAppointments && agenda.capacityPerSlot === 0 ? "unlimited" : String(agenda.capacityPerSlot)} onValueChange={(value) => setAgenda((current) => ({ ...current, capacityPerSlot: value === "unlimited" ? 0 : Number(value) }))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {isAppointments && <SelectItem value="unlimited">Ilimitado</SelectItem>}
                                {CAPACITY_OPTIONS.map((capacity) => (
                                    <SelectItem key={capacity} value={String(capacity)}>
                                        {capacity} {capacity === 1 ? "cupo" : "cupos"}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </CardContent>
            </Card>
            {isAppointments ? (
                <Alert><MapPin className="h-4 w-4" /><AlertTitle>Horarios configurados por sede</AlertTitle><AlertDescription>Como elegiste citas, cada sede tiene su propio horario y zona horaria. Aquí solo se configuran intervalo, cupos y notas comunes.</AlertDescription></Alert>
            ) : (
                <Card className="shadow-card animate-fade-in"><CardHeader><CardTitle>Horarios semanales para reuniones</CardTitle><CardDescription>Estos horarios aplican a la disponibilidad del calendario de reuniones.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{agenda.weeklyHours.map((item, index) => <div key={item.day} className={`grid items-center gap-2 rounded-lg border p-3 transition-colors duration-200 grid-cols-[110px_1fr_1fr] ${item.enabled ? "border-primary/20 bg-primary/5" : ""}`}><label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={item.enabled} onCheckedChange={(checked) => updateHour(index, { enabled: Boolean(checked) })} />{WEEKDAY_LABELS[item.day]}</label><Input type="time" disabled={!item.enabled} value={item.startTime} onChange={(event) => updateHour(index, { startTime: event.target.value })} /><Input type="time" disabled={!item.enabled} value={item.endTime} onChange={(event) => updateHour(index, { endTime: event.target.value })} /></div>)}</CardContent></Card>
            )}
            <Textarea value={agenda.notes || ""} onChange={(event) => setAgenda((current) => ({ ...current, notes: event.target.value }))} placeholder="Notas opcionales: días especiales, restricciones comerciales o reglas internas." />
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa la agenda</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar agenda</Button></div>
        </div>
    );
};

const LeadFieldsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const objective = project.operationalObjective?.objective;
    const initialFields = useMemo(
        () => normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(
            project.leadCaptureFields.length ? project.leadCaptureFields : DEFAULT_LEAD_FIELDS,
            objective,
        )),
        [project.leadCaptureFields, objective],
    );
    const [fields, setFields] = useState<BreLeadCaptureFieldV1[]>(initialFields);
    const [errors, setErrors] = useState<string[]>([]);
    useEffect(() => {
        setFields(initialFields);
    }, [initialFields]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveLeadCaptureFields({
            projectId: project.id,
            fields: normalizeLeadCaptureFieldsForUi(enforceMeetingRequiredLeadFields(fields, objective)),
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Datos del lead guardados");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const updateField = (index: number, patch: Partial<BreLeadCaptureFieldV1>) => setFields((current) => current.map((field, fieldIndex) => {
        if (fieldIndex !== index) return field;
        const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
        const safePatch = isLocked ? { ...patch, enabled: true, required: true } : patch;
        const next = { ...field, ...safePatch };
        if (safePatch.enabled === false) {
            next.required = false;
            next.captureTiming = "when_scheduling";
            next.blocksEarlyFlow = false;
        }
        if (safePatch.required === false) {
            next.blocksEarlyFlow = false;
        }
        if (safePatch.captureTiming === "when_scheduling") {
            next.blocksEarlyFlow = false;
        }
        return normalizeLeadCaptureFieldLabel(next);
    }));
    const submit = () => {
        const nextErrors = validateLeadCaptureFields(fields, objective);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Datos que pedirá el asistente al lead</h2><p className="mt-1 text-muted-foreground">Aquí se configuran nombre, teléfono, correo y otros datos del lead. La fecha y hora de la cita o reunión se eligen aparte, en la agenda. Al agendar, el motor pregunta los datos obligatorios; un dato opcional de esta etapa no se solicita automáticamente.</p></div>
            <Alert><FileText className="h-4 w-4" /><AlertTitle>Orden del diálogo</AlertTitle><AlertDescription>Una duda concreta sobre productos se responde primero. Los datos «Al inicio» se piden después, uno por uno; solo «Bloquear flujo» pausa el avance comercial, sin impedir respuestas informativas. Si el lead pide cotización, asesoría o agenda, recorre la rama de preguntas filtro. Los datos «Cuando vaya a agendar» se solicitan antes de reservar. Un dato ya recibido no se repite.</AlertDescription></Alert>
            <Alert><FileText className="h-4 w-4" /><AlertTitle>Regla por canal</AlertTitle><AlertDescription>Si el lead viene de WhatsApp, el asistente no pedirá teléfono salvo que lo marques estrictamente obligatorio.</AlertDescription></Alert>
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Campos de captura</CardTitle><CardDescription>Activa campos, define si son obligatorios y cuándo deben bloquear el flujo.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.leadFields} /></div></CardHeader><CardContent className="space-y-3">{fields.map((field, index) => {
                const isCustom = field.fieldKey === "custom";
                const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
                const showTiming = field.enabled;
                const asksAtStart = field.captureTiming === "conversation_start";
                return (
                    <div key={`${field.fieldKey}-${index}`} className="grid animate-fade-in gap-3 rounded-lg border p-3 shadow-card transition-all duration-300 hover:shadow-card-hover md:grid-cols-[1fr_120px_140px]" style={staggerDelay(index)}>
                        {isCustom ? <div className="md:col-span-3 space-y-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor={`lead-label-${index}`}>Nombre del dato que verá el cliente</Label>
                                <Input id={`lead-label-${index}`} value={field.label}
                                    placeholder="Ej. la cantidad de vehículos o la fecha de vencimiento de la póliza"
                                    onChange={(event) => updateField(index, { label: event.target.value })} />
                                <p className="text-xs text-muted-foreground">Escribe solo el dato que quieres conocer; el asistente formulará la pregunta.</p>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-[minmax(220px,360px)_1fr]">
                                <div className="grid gap-1.5">
                                    <Label>Tipo de respuesta</Label>
                                    <Select value={field.valueType || "text"} onValueChange={(value) => updateField(index, {
                                        valueType: value as BreLeadCaptureFieldV1["valueType"],
                                        choiceOptions: value === "choice" ? (field.choiceOptions || []) : [],
                                    })}>
                                        <SelectTrigger aria-label="Tipo de respuesta"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="text">Texto libre</SelectItem><SelectItem value="number">Número</SelectItem>
                                            <SelectItem value="choice">Opciones predefinidas</SelectItem><SelectItem value="date">Fecha de un dato del lead</SelectItem>
                                            {field.valueType === "file" && <SelectItem value="file" disabled>Archivo (no disponible)</SelectItem>}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <p className="self-end text-xs text-muted-foreground">
                                    {field.valueType === "number" ? "Para cantidades, como número de vehículos o personas. No lo uses para teléfonos o identificaciones."
                                        : field.valueType === "choice" ? "Para guardar una respuesta de una lista cerrada; no cambia la ruta de preguntas filtro."
                                        : field.valueType === "date" ? "Para una fecha propia del lead, como el vencimiento de una póliza. Se guarda como AAAA-MM-DD; no es la fecha de la cita o reunión."
                                        : "Para respuestas abiertas, como profesión o motivo de consulta."}
                                </p>
                            </div>
                            {field.valueType === "choice" && <div className="grid gap-1.5">
                                <Label htmlFor={`lead-options-${index}`}>Respuestas permitidas</Label>
                                <Input id={`lead-options-${index}`} placeholder="Ej. Individual, Familiar, Empresarial"
                                    value={(field.choiceOptions || []).join(", ")}
                                    onChange={(event) => updateField(index, {
                                        choiceOptions: event.target.value.split(",").map((option) => option.trim()),
                                    })} />
                                <p className="text-xs text-muted-foreground">Sepáralas con comas. El cliente elegirá una; si la respuesta decide otra ruta, usa Preguntas filtro.</p>
                            </div>}
                            <details className="text-xs text-muted-foreground">
                                <summary className="cursor-pointer">Identificador interno (avanzado)</summary>
                                <div className="mt-2 grid gap-1.5">
                                    <Label htmlFor={`lead-key-${index}`}>Clave para guardar el dato</Label>
                                    <Input id={`lead-key-${index}`} value={field.customKey || ""} placeholder="dato_1"
                                        onChange={(event) => updateField(index, {
                                            customKey: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40),
                                        })} />
                                    <p>Se genera automáticamente y el cliente no la ve. Evita cambiarla después de usar el campo.</p>
                                </div>
                            </details>
                            <Button type="button" variant="ghost" onClick={() => setFields((current) => current.filter((_, position) => position !== index))}>Quitar dato</Button>
                            {field.valueType === "file" && <p className="text-xs text-muted-foreground">La recepción de archivos está deshabilitada. Desactiva este campo o cambia su tipo antes de continuar.</p>}
                        </div> : <Input value={field.label} readOnly disabled aria-label={field.label} />}
                        <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.enabled} disabled={isLocked || (field.valueType === "file" && !field.enabled)} onCheckedChange={(checked) => updateField(index, { enabled: Boolean(checked), required: checked ? field.required : false })} />Activo</label>
                        <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.required} disabled={!field.enabled || isLocked} onCheckedChange={(checked) => updateField(index, { required: Boolean(checked) })} />Obligatorio</label>
                        <p className="md:col-span-3 text-xs text-muted-foreground">{field.reason}{isLocked && " Obligatorio para reuniones: no se puede desactivar."}</p>
                        {showTiming && (
                            <div className="md:col-span-3 grid animate-fade-in gap-3 rounded-lg bg-muted/35 p-3 md:grid-cols-[minmax(240px,360px)_1fr]">
                                <div className="space-y-1">
                                    <Label>Cuándo pedir este dato</Label>
                                    <Select value={field.captureTiming || "when_scheduling"} onValueChange={(value) => updateField(index, { captureTiming: value as BreLeadCaptureFieldV1["captureTiming"] })}>
                                        <SelectTrigger><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="when_scheduling">Cuando vaya a agendar</SelectItem>
                                            <SelectItem value="conversation_start">Al inicio de la conversación</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-xs text-muted-foreground">Al inicio se pide en la bienvenida, antes de las preguntas filtro. Si se pide al agendar, llega después de la rama de calificación y solo bloquea la confirmación cuando es obligatorio.</p>
                                </div>
                                {asksAtStart && field.required ? (
                                    <div className="rounded-lg border bg-background p-3">
                                        <label className="flex items-start gap-2 text-sm">
                                            <Checkbox checked={Boolean(field.blocksEarlyFlow)} onCheckedChange={(checked) => updateField(index, { blocksEarlyFlow: Boolean(checked) })} />
                                            <span>
                                                <span className="font-medium">Bloquear flujo si no entrega este dato al inicio</span>
                                                <span className="mt-1 block text-xs text-muted-foreground">Si queda desactivado, el asistente puede responder preguntas del negocio y volverá a pedir el dato antes de confirmar el agendamiento.</span>
                                            </span>
                                        </label>
                                    </div>
                                ) : !field.required && asksAtStart ? (
                                    <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                        Este dato se pedirá al inicio como dato opcional. Si el usuario no lo entrega, el asistente continuará el flujo y no lo usará como bloqueo.
                                    </div>
                                ) : !field.required ? (
                                    <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                        Un dato opcional configurado «Cuando vaya a agendar» no se pregunta automáticamente. Si necesitas obtenerlo en esa etapa, márcalo como obligatorio.
                                    </div>
                                ) : (
                                    <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                        Este dato será obligatorio al momento de agendar. No se convertirá en filtro bloqueante de bienvenida.
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}<Button type="button" variant="outline" onClick={() => setFields((current) => [...current, {
                fieldKey: "custom", customKey: `dato_${current.filter((field) => field.fieldKey === "custom").length + 1}`,
                label: "", enabled: true, required: false, captureTiming: "when_scheduling", blocksEarlyFlow: false,
                valueType: "text", choiceOptions: [], isSensitive: false,
            }])}><Plus className="mr-2 h-4 w-4" />Agregar dato personalizado</Button></CardContent></Card>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa los campos</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar datos del lead</Button></div>
        </div>
    );
};

const StyleStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const [stylePreference, setStylePreference] = useState<BreStylePreferenceV1>(project.stylePreference || { emojiMode: "moderate" });
    const [errors, setErrors] = useState<string[]>([]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveStylePreference({ projectId: project.id, stylePreference }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Preferencia de estilo guardada");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateStylePreference(stylePreference);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay />}
            <div><h2 className="text-2xl font-bold">Preferencia de emojis</h2><p className="mt-1 text-muted-foreground">Esta decisión afecta la redacción de plantillas, no la estructura de datos.</p></div>
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Estilo final</CardTitle><CardDescription>Tu asistente usará esta preferencia en todos sus mensajes.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.stylePreference} /></div></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">{EMOJI_MODE_OPTIONS.map((option) => <SelectableOptionCard key={option.value} selected={stylePreference.emojiMode === option.value} icon={option.value === "moderate" ? Smile : option.value === "none" ? FileText : Sparkles} label={option.label} description={option.description} onClick={() => setStylePreference({ emojiMode: option.value })} />)}</CardContent></Card>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa el estilo</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar estilo</Button></div>
        </div>
    );
};

const ReviewPillList = ({ items }: { items: string[] }) => (
    <div className="mt-2 flex max-h-36 flex-wrap gap-1 overflow-auto pr-1">
        {items.map((item) => (
            <Badge key={item} variant="outline" className="max-w-full break-all font-mono text-[11px]">
                {item}
            </Badge>
        ))}
    </div>
);

const ReviewMetricCard = ({ title, value, helper, style }: { title: string; value: string; helper: string; style?: React.CSSProperties }) => (
    <div className="animate-fade-in rounded-2xl border bg-background p-4 shadow-card transition-shadow duration-300 hover:shadow-card-hover" style={style}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
        <p className="mt-2 font-display text-xl font-bold tracking-tight text-foreground animate-number-count">{value}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{helper}</p>
    </div>
);

const ReviewInfoBox = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="rounded-xl border bg-muted/20 p-4">
        <p className="font-semibold">{title}</p>
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
);

const ReviewAccordionItem = ({ value, title, description, children }: { value: string; title: string; description: string; children: ReactNode }) => (
    <AccordionItem value={value} className="rounded-2xl border bg-background px-4 shadow-card">
        <AccordionTrigger className="gap-4 py-4 text-left hover:no-underline">
            <div>
                <p className="text-base font-semibold text-foreground">{title}</p>
                <p className="mt-1 text-sm font-normal text-muted-foreground">{description}</p>
            </div>
        </AccordionTrigger>
        <AccordionContent className="pb-5">
            {children}
        </AccordionContent>
    </AccordionItem>
);

const AiBrainDecisionPanel = ({ project }: { project: OnboardingBreProjectV1 }) => {
    const review = buildAiBrainReview(project);
    return (
        <Card className="overflow-hidden">
            <CardHeader className="border-b bg-muted/20">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <CardTitle>Revisión del AI Brain</CardTitle>
                        <CardDescription>Resumen ejecutivo y secciones desplegables para auditar la versión candidata.</CardDescription>
                    </div>
                    <Badge variant="secondary">{review.objectiveLabel}</Badge>
                </div>
            </CardHeader>
            <CardContent className="space-y-5 p-5 text-sm">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <ReviewMetricCard title="Prompt candidato" value={`${review.promptTemplateCount} plantillas`} helper="Se tienen estas plantillas de respuesta reales insertadas en el documento final." style={staggerDelay(0)} />
                    <ReviewMetricCard title="Matcher" value={`${review.matcherTemplateCount} plantillas`} helper="Se tienen estas plantillas de respuesta mapeadas desde el prompt para clasificar el pipeline." style={staggerDelay(1)} />
                    <ReviewMetricCard title="Modelo AI Brain" value={review.aiBrainModel} helper={review.aiBrainFallback ? "Fallback determinístico activo." : `Modo ${review.aiBrainMode}.`} style={staggerDelay(2)} />
                    <ReviewMetricCard title="Datos operativos" value={`${review.variables.length} marcadores`} helper="Usados dentro de memoria, agenda y condiciones." style={staggerDelay(3)} />
                </div>

                <Accordion type="multiple" defaultValue={["decisions", "templates"]} className="space-y-3">
                    <ReviewAccordionItem value="decisions" title="Decisiones principales" description="Perfil, protección de datos, modelo y matcher determinístico.">
                        <div className="grid gap-3 lg:grid-cols-2">
                            <ReviewInfoBox title="Perfil del compilador">
                                <p>{review.compilerProfile}</p>
                                <p className="mt-2 text-xs">{review.aiBrainContract}</p>
                            </ReviewInfoBox>
                            <ReviewInfoBox title="Protección de datos">
                                <p>País: {review.country}</p>
                                <Badge className="mt-2" variant={review.lopdpStatus === "generated" ? "default" : "outline"}>{review.lopdpStatus === "generated" ? "Texto listo" : "Pendiente legal"}</Badge>
                                <p className="mt-2">{review.lopdpDecision}</p>
                            </ReviewInfoBox>
                            <ReviewInfoBox title="Matcher determinístico">
                                <p>No usa IA en runtime. Solo puede devolver etiquetas permitidas.</p>
                                <div className="mt-2 flex flex-wrap gap-1">{review.matcherLabels.map((label) => <Badge key={label} variant="outline">{label}</Badge>)}</div>
                            </ReviewInfoBox>
                            <ReviewInfoBox title="Modelo del AI Brain">
                                <p>{review.aiBrainModel}</p>
                                <Badge className="mt-2" variant={review.aiBrainFallback ? "outline" : "default"}>
                                    {review.aiBrainFallback ? "Fallback determinístico" : "OpenAI activo"}
                                </Badge>
                                <p className="mt-2 text-xs">Modo: {review.aiBrainMode}</p>
                            </ReviewInfoBox>
                        </div>
                        {review.aiBrainDecisionNotes.length > 0 && (
                            <div className="mt-3 rounded-xl border bg-muted/20 p-4">
                                <p className="font-semibold">Notas auditables</p>
                                <ul className="mt-2 space-y-1 text-muted-foreground">
                                    {review.aiBrainDecisionNotes.map((note) => (
                                        <li key={note}>• {note}</li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </ReviewAccordionItem>

                    <ReviewAccordionItem value="rules" title="Filtros y gates" description="Reglas recomendadas y bloqueos que protegen el flujo antes de confirmar una cita o reunión.">
                        <div className="grid gap-3 lg:grid-cols-2">
                            <ReviewInfoBox title="Filtros recomendados">
                                <div className="space-y-3">
                                    {review.filters.map((filter) => (
                                        <div key={filter.rule_key} className="rounded-lg bg-background p-3">
                                            <p className="font-mono text-xs font-semibold text-foreground">{filter.rule_key}</p>
                                            <p>{filter.question}</p>
                                            <p className="mt-1 text-xs">Motivo: {filter.reason}</p>
                                        </div>
                                    ))}
                                    {!review.filters.length && <p>No hay filtros orientativos; el flujo se apoya en gates bloqueantes.</p>}
                                </div>
                            </ReviewInfoBox>
                            <ReviewInfoBox title="Gates bloqueantes">
                                <div className="space-y-3">
                                    {review.gates.map((gate) => (
                                        <div key={gate.rule_key} className="rounded-lg bg-background p-3">
                                            <p className="font-mono text-xs font-semibold text-foreground">{gate.rule_key}</p>
                                            <p>{gate.question}</p>
                                            <p className="mt-1 text-xs">Bloquea en: {gate.placement}</p>
                                        </div>
                                    ))}
                                </div>
                            </ReviewInfoBox>
                        </div>
                    </ReviewAccordionItem>

                    <ReviewAccordionItem value="templates" title="Plantillas del prompt y matcher" description="Listado auditable de plantillas, su tipo y el contenido que se insertó en la versión candidata.">
                        <div className="mb-4 grid gap-3 lg:grid-cols-2">
                            <ReviewInfoBox title="Plantillas universales">
                                <p>Bienvenida, LOPDP, agradecimientos, cierre, dudas y fuera de contexto.</p>
                                <ReviewPillList items={review.universalTemplates} />
                            </ReviewInfoBox>
                            <ReviewInfoBox title={review.objectiveTemplateLabel}>
                                <p>Plantillas específicas del objetivo elegido.</p>
                                <ReviewPillList items={review.objectiveTemplates} />
                            </ReviewInfoBox>
                        </div>
                        <div className="grid gap-3 lg:grid-cols-2">
                            {review.promptTemplateEntries.map((template) => (
                                <div key={`${template.group}-${template.name}`} className="rounded-xl border bg-muted/20 p-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="font-mono text-xs font-semibold">{template.name}</p>
                                        <Badge variant={template.group === "faq" ? "secondary" : "outline"}>
                                            {template.group === "universal" ? "Universal" : template.group === "objective" ? review.objectiveLabel : "FAQ"}
                                        </Badge>
                                    </div>
                                    {template.content ? (
                                        <pre className="mt-3 max-h-52 overflow-auto whitespace-pre-wrap rounded-md bg-background p-3 text-xs leading-relaxed text-foreground">{template.content}</pre>
                                    ) : (
                                        <p className="mt-3 text-xs text-muted-foreground">Esta versión anterior no guardó el contenido individual. Regenera candidato para ver el contenido completo.</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    </ReviewAccordionItem>

                    <ReviewAccordionItem value="markers" title="Datos operativos y memoria" description="Marcadores usados por el prompt cuando necesita recordar canal, consentimiento, fechas o disponibilidad.">
                        <div className="grid gap-3 lg:grid-cols-2">
                            <ReviewInfoBox title="Marcadores de memoria">
                                <p>Se usan dentro de condiciones del prompt, no como bloque literal.</p>
                                <ReviewPillList items={review.universalVariables} />
                            </ReviewInfoBox>
                            <ReviewInfoBox title={`${review.objectiveLabel}: datos de operación`}>
                                <p>Disponibilidad, agenda, confirmación y seguimiento del objetivo elegido.</p>
                                <ReviewPillList items={review.objectiveVariables} />
                            </ReviewInfoBox>
                        </div>
                    </ReviewAccordionItem>

                    {review.locationReferences.length > 0 && (
                        <ReviewAccordionItem value="locations" title="Referencias generadas por sede" description="Alias, ciudades, sectores y ficha geográfica enriquecida que alimentan el prompt de ubicación.">
                            <div className="grid gap-3 lg:grid-cols-2">
                                {review.locationReferences.map((location) => (
                                    <div key={location.locationName} className="rounded-xl border bg-muted/20 p-3">
                                        <p className="font-semibold">{location.locationName}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">{location.address}</p>
                                        {location.aliases.length > 0 && <><p className="mt-3 text-xs font-semibold text-muted-foreground">Alias operativos</p><ReviewPillList items={location.aliases} /></>}
                                        {location.cities.length > 0 && <><p className="mt-3 text-xs font-semibold text-muted-foreground">Ciudades o zonas</p><ReviewPillList items={location.cities} /></>}
                                        {location.sectors.length > 0 && <><p className="mt-3 text-xs font-semibold text-muted-foreground">Sectores o referencias cortas</p><ReviewPillList items={location.sectors} /></>}
                                        {location.geoProfile.length > 0 && (
                                            <div className="mt-3 rounded-lg bg-background p-3">
                                                <p className="text-xs font-semibold text-muted-foreground">Ficha geográfica enriquecida</p>
                                                <ul className="mt-2 space-y-1 text-sm">
                                                    {location.geoProfile.map((value) => <li key={`${location.locationName}-phrase-${value}`}>• {value}</li>)}
                                                </ul>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </ReviewAccordionItem>
                    )}
                </Accordion>
            </CardContent>
        </Card>
    );
};

const GenerateStep = ({ project, onReady }: { project: OnboardingBreProjectV1; onReady: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Bajo "Entrar como administrador" el admin ve exactamente lo que ve el
    // negocio (ver ConnectStep más abajo); fuera de eso conserva su atajo de
    // revisión técnica.
    const isTechnicalReviewer = role === "platform_admin" && !isAdminViewingAs;
    const queryClient = useQueryClient();
    const legalRecommendation = useMemo(() => dataProtectionRecommendationForProject(project), [project]);
    const showLegalTextCard = !isEcuadorProject(project);
    const [legalTextOverride, setLegalTextOverride] = useState(() => showLegalTextCard ? legalRecommendation?.legalText || "" : "");
    useEffect(() => {
        if (!showLegalTextCard) {
            setLegalTextOverride("");
            return;
        }
        setLegalTextOverride((current) => current.trim() ? current : legalRecommendation?.legalText || "");
    }, [showLegalTextCard, legalRecommendation?.key, legalRecommendation?.legalText]);
    const requiresManualLegalText = showLegalTextCard && legalTextOverride.trim().length < 20;
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.generateBotVersion(project.id, { legalTextOverride: showLegalTextCard ? legalTextOverride.trim() || undefined : undefined }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success("Versión candidata generada");
            onReady();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const alreadyReady = project.status === "ready_for_technical_review";
    return (
        <div className="space-y-6">
            {mutation.isPending && <LoadingOverlay label="Generando tu asistente..." />}
            <div><h2 className="text-2xl font-bold">Generar tu asistente</h2><p className="mt-1 text-muted-foreground">Vamos a preparar tu asistente virtual con toda la información que configuraste.</p></div>
            <div className="grid gap-4 md:grid-cols-3">
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(0)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={Target} variant="primary" /><CardTitle className="text-lg">Objetivo</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.operationalObjective?.objective === "meetings" ? "Reuniones" : "Citas"}</p></CardContent></Card>
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(1)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={CalendarClock} variant="primary" /><CardTitle className="text-lg">Agenda</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.agendaConfig ? `${project.agendaConfig.startIntervalMinutes} min · ${project.agendaConfig.capacityPerSlot === 0 ? "cupos ilimitados" : `${project.agendaConfig.capacityPerSlot} cupo(s)`}${project.operationalObjective?.objective === "meetings" ? ` · ${project.agendaConfig.durationMinutes} min` : ""}` : "Pendiente"}</p></CardContent></Card>
                <Card className={`${POLISHED_CARD_CLASS}`} style={staggerDelay(2)}><CardHeader><div className="flex items-center gap-3"><IconBadge icon={ListChecks} variant="primary" /><CardTitle className="text-lg">Campos</CardTitle></div></CardHeader><CardContent><p className="font-display text-lg font-bold">{project.leadCaptureFields.filter((field) => field.enabled).length} activos</p></CardContent></Card>
            </div>
            {showLegalTextCard && (
                <Card className="shadow-card animate-fade-in">
                    <CardHeader>
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <CardTitle>Texto de protección de datos personales</CardTitle>
                                <CardDescription>
                                    {legalRecommendation
                                        ? `Detectamos ${legalRecommendation.countryLabel}. Se prellenó una recomendación basada en ${legalRecommendation.lawName}; puede editarla antes de generar.`
                                        : "No encontramos una recomendación automática para el país detectado. Ingrese el aviso legal aplicable antes de generar."}
                                </CardDescription>
                            </div>
                            <ShieldCheck className="h-5 w-5 text-primary" />
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        {legalRecommendation?.sourceUrl && (
                            <a className="inline-flex items-center gap-1 text-xs text-primary hover:underline" href={legalRecommendation.sourceUrl} target="_blank" rel="noreferrer">
                                Ver referencia normativa <ExternalLink className="h-3 w-3" />
                            </a>
                        )}
                        <Textarea
                            rows={5}
                            value={legalTextOverride}
                            onChange={(event) => setLegalTextOverride(event.target.value)}
                            placeholder="Ej. Al compartir sus datos, autoriza su tratamiento para contacto comercial, seguimiento y agendamiento conforme a la normativa aplicable de su país. Puede solicitar acceso, corrección o eliminación de sus datos por los canales oficiales del negocio."
                        />
                        <p className="text-xs text-muted-foreground">Este texto se insertará en el bloque de protección de datos y quedará auditado dentro de la versión candidata. Debe revisarse legalmente antes de publicar en producción.</p>
                    </CardContent>
                </Card>
            )}
            <Alert><Bot className="h-4 w-4" /><AlertTitle>Revisamos todo antes de activarlo</AlertTitle><AlertDescription>Tu asistente se prepara automáticamente. Nuestro equipo hace una última verificación técnica antes de activarlo con tus clientes.</AlertDescription></Alert>
            <div className="flex justify-end">{alreadyReady ? <Button size="lg" onClick={onReady}>{isTechnicalReviewer ? "Ver revisión técnica" : "Continuar"}</Button> : <Button size="lg" disabled={mutation.isPending || (requiresManualLegalText && legalTextOverride.trim().length < 20)} onClick={() => mutation.mutate()}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bot className="mr-2 h-4 w-4" />}Generar mi asistente</Button>}</div>
        </div>
    );
};

const N8nBotWebhookCard = ({ project }: { project: OnboardingBreProjectV1 }) => {
    const objectiveLabel = project.operationalObjective?.objective === "meetings" ? "reuniones" : "citas";
    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">Webhook del bot (n8n)</CardTitle>
                <CardDescription>
                    Se crea automáticamente en la cuenta de Chatwoot del negocio, según el objetivo elegido ({objectiveLabel}) — no requiere ningún dato manual.
                    Si Chatwoot aún no está conectado, se crea en cuanto se conecte.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {project.n8nBotWebhook?.webhookUrl ? (
                    <Alert>
                        <CheckCircle2 className="h-4 w-4" />
                        <AlertTitle>Webhook asignado</AlertTitle>
                        <AlertDescription className="break-all">{project.n8nBotWebhook.webhookUrl}</AlertDescription>
                    </Alert>
                ) : (
                    <p className="text-sm text-muted-foreground">Se asignará automáticamente en cuanto se seleccione el objetivo operativo del proyecto.</p>
                )}
            </CardContent>
        </Card>
    );
};

const ReviewStep = ({ project, onContinue }: { project: OnboardingBreProjectV1; onContinue: () => void }) => {
    const { role } = useAuth();
    const isTechnicalReviewer = role === "platform_admin";
    const queryClient = useQueryClient();
    const canRegenerate = Boolean(isEcuadorProject(project) || dataProtectionRecommendationForProject(project));
    const review = buildAiBrainReview(project);
    const currentPrompt = project.promptVersion?.compiledPrompt || "";
    const currentMatcher = project.matcherVersion?.matcherCode || "";
    const [isEditingPrompt, setIsEditingPrompt] = useState(false);
    const [promptDraft, setPromptDraft] = useState(currentPrompt);
    const [isEditingMatcher, setIsEditingMatcher] = useState(false);
    const [matcherDraft, setMatcherDraft] = useState(currentMatcher);
    useEffect(() => {
        if (!isEditingPrompt) setPromptDraft(currentPrompt);
    }, [currentPrompt, isEditingPrompt]);
    useEffect(() => {
        if (!isEditingMatcher) setMatcherDraft(currentMatcher);
    }, [currentMatcher, isEditingMatcher]);
    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.generateBotVersion(project.id),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            toast.success("Nueva versión candidata generada");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const savePromptMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.savePromptCandidate({
            projectId: project.id,
            promptVersionId: project.promptVersion?.id || "",
            compiledPrompt: promptDraft,
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            setIsEditingPrompt(false);
            toast.success("Prompt candidato guardado");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const saveMatcherMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveMatcherCandidate({
            projectId: project.id,
            matcherVersionId: project.matcherVersion?.id || "",
            matcherCode: matcherDraft,
        }),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(project.id), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
            setIsEditingMatcher(false);
            toast.success("Matcher determinístico guardado");
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const promptHasChanges = promptDraft !== currentPrompt;
    const matcherHasChanges = matcherDraft !== currentMatcher;
    return (
        <div className="space-y-6">
            {(mutation.isPending || savePromptMutation.isPending || saveMatcherMutation.isPending) && <LoadingOverlay />}
            <div className="flex flex-wrap items-start justify-between gap-3">
                {isTechnicalReviewer ? (
                    <div><h2 className="text-2xl font-bold">Listo para revisión técnica</h2><p className="mt-1 text-muted-foreground">El onboarding operativo quedó completo. Prompt y matcher están versionados como candidatos; n8n no se publica automáticamente.</p></div>
                ) : (
                    <div><h2 className="text-2xl font-bold">Tu asistente está casi listo</h2><p className="mt-1 text-muted-foreground">Ya configuraste todo lo necesario. Conecta las últimas integraciones y podrás verlo en acción.</p></div>
                )}
                {isTechnicalReviewer && (
                    <Button variant="outline" disabled={mutation.isPending || !canRegenerate} onClick={() => mutation.mutate()} title={canRegenerate ? "Crear una nueva versión candidata con el compilador actual" : "Regresa al paso Generación para ingresar el texto legal manual antes de regenerar."}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bot className="mr-2 h-4 w-4" />}Regenerar candidato</Button>
                )}
            </div>
            {!isTechnicalReviewer && (
                <SectionCard title="Tu asistente está listo" subtitle="Nuestro equipo revisa los últimos detalles técnicos antes de activarlo. Te avisaremos en cuanto esté disponible." icon={CheckCircle2}>
                    <p className="text-sm text-muted-foreground">No necesitas hacer nada más en este paso. Continúa para conectar las últimas integraciones de tu negocio.</p>
                </SectionCard>
            )}
            {isTechnicalReviewer && <AiBrainDecisionPanel project={project} />}
            {isTechnicalReviewer && <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <CardTitle>Prompt candidato</CardTitle>
                                <CardDescription>Documento final versionado {project.promptVersion?.versionNumber || "-"} · {(isEditingPrompt ? promptDraft : currentPrompt).length} caracteres · se tienen {review.promptTemplateCount} plantilla(s) de respuesta</CardDescription>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {isEditingPrompt ? (
                                    <>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={savePromptMutation.isPending}
                                            onClick={() => {
                                                setPromptDraft(currentPrompt);
                                                setIsEditingPrompt(false);
                                            }}
                                        >
                                            Cancelar
                                        </Button>
                                        <Button
                                            size="sm"
                                            disabled={!project.promptVersion || !promptHasChanges || promptDraft.trim().length < 100 || savePromptMutation.isPending}
                                            onClick={() => savePromptMutation.mutate()}
                                        >
                                            {savePromptMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                            Guardar
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={!project.promptVersion}
                                        onClick={() => setIsEditingPrompt(true)}
                                    >
                                        Editar
                                    </Button>
                                )}
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        <Textarea
                            readOnly={!isEditingPrompt}
                            rows={24}
                            value={promptDraft}
                            onChange={(event) => setPromptDraft(event.target.value)}
                            className={isEditingPrompt ? "font-mono" : undefined}
                        />
                        {isEditingPrompt && (
                            <p className="text-xs text-muted-foreground">
                                Esta edición actualiza la versión candidata actual y queda auditada. Si cambias plantillas o lógica, revisa también el matcher.
                            </p>
                        )}
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <CardTitle>Matcher determinístico</CardTitle>
                                <CardDescription>Versión {project.matcherVersion?.versionNumber || "-"} · {(isEditingMatcher ? matcherDraft : currentMatcher).length} caracteres · se tienen {review.matcherTemplateCount} plantilla(s) de respuesta mapeada(s)</CardDescription>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {isEditingMatcher ? (
                                    <>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={saveMatcherMutation.isPending}
                                            onClick={() => {
                                                setMatcherDraft(currentMatcher);
                                                setIsEditingMatcher(false);
                                            }}
                                        >
                                            Cancelar
                                        </Button>
                                        <Button
                                            size="sm"
                                            disabled={!project.matcherVersion || !matcherHasChanges || matcherDraft.trim().length < 100 || saveMatcherMutation.isPending}
                                            onClick={() => saveMatcherMutation.mutate()}
                                        >
                                            {saveMatcherMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                            Guardar
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={!project.matcherVersion}
                                        onClick={() => setIsEditingMatcher(true)}
                                    >
                                        Editar
                                    </Button>
                                )}
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                        <p>Labels: {project.matcherVersion?.labels.join(", ") || "-"}</p>
                        <Textarea
                            readOnly={!isEditingMatcher}
                            rows={24}
                            value={matcherDraft}
                            onChange={(event) => setMatcherDraft(event.target.value)}
                            className={isEditingMatcher ? "font-mono" : undefined}
                        />
                        {isEditingMatcher && (
                            <p className="text-xs text-muted-foreground">
                                Esta edición actualiza el matcher candidato actual y queda auditada. Úsalo para alinear etiquetas, plantillas y condiciones con el prompt editado.
                            </p>
                        )}
                    </CardContent>
                </Card>
            </div>}
            <div className="flex justify-end">
                <Button onClick={onContinue}>
                    Continuar a conexión del dashboard
                    <ChevronRight className="ml-2 h-4 w-4" />
                </Button>
            </div>
        </div>
    );
};

const MetaAdsCard = ({
    configured,
    onSaved,
}: {
    configured: boolean;
    onSaved: () => void;
}) => {
    const [adAccountId, setAdAccountId] = useState("");
    const [longLivedToken, setLongLivedToken] = useState("");
    const [saving, setSaving] = useState(false);

    const handleSave = async () => {
        setSaving(true);
        try {
            await savePendingMetaAds(adAccountId.trim(), longLivedToken.trim());
            toast.success("Meta Ads Insights guardado");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo guardar Meta Ads Insights.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {saving && <LoadingOverlay label="Guardando Meta Ads Insights..." />}
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                        Meta Ads Insights
                        <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                    </CardTitle>
                    <CardDescription>
                        Solo si anuncias en Meta: trae el rendimiento de tus campañas al dashboard. Necesitas el ID de
                        cuenta publicitaria y un token de larga duración.{" "}
                        <a href="https://www.loom.com/share/6f4e3e48acad444b86f8cb24f644701b" target="_blank" rel="noreferrer" className="underline">Ver video guía</a>
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {configured && (
                        <Alert>
                            <CheckCircle2 className="h-4 w-4" />
                            <AlertTitle>Meta Ads Insights configurado</AlertTitle>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="meta-ad-account">ID de cuenta publicitaria</Label>
                        <Input id="meta-ad-account" value={adAccountId} onChange={(event) => setAdAccountId(event.target.value)} placeholder="act_1234567890" disabled={saving} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="meta-token">Token de larga duración</Label>
                        <PasswordInput id="meta-token" autoComplete="off" value={longLivedToken} onChange={(event) => setLongLivedToken(event.target.value)} disabled={saving} />
                        <p className="text-xs text-muted-foreground">Se usa tanto para Meta Ads Insights como para Meta CAPI abajo.</p>
                    </div>
                    <Button size="sm" variant="outline" disabled={saving || !adAccountId.trim() || !longLivedToken.trim()} onClick={handleSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar Meta Ads Insights
                    </Button>
                </CardContent>
            </Card>
        </>
    );
};

const MetaCapiCard = ({
    project,
    adsConfigured,
    configured,
    onSaved,
}: {
    project: OnboardingBreProjectV1;
    adsConfigured: boolean;
    configured: boolean;
    onSaved: () => void;
}) => {
    const [datasetId, setDatasetId] = useState("");
    // La cuenta de WhatsApp es opcional: es lo que luego permite saber de que anuncio vino
    // cada cliente. Si se deja vacia, el negocio la puede agregar despues desde Integraciones.
    const [whatsappAccountId, setWhatsappAccountId] = useState("");
    const [saving, setSaving] = useState(false);
    const websiteUrl = project.sources.find((source) => source.type === "website")?.url || "";

    const handleSave = async () => {
        if (!websiteUrl) return;
        setSaving(true);
        try {
            await savePendingMetaCapi(datasetId.trim(), websiteUrl, project.name, whatsappAccountId.trim());
            toast.success("Meta CAPI guardado");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudo guardar Meta CAPI.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {saving && <LoadingOverlay label="Guardando Meta CAPI..." />}
            <Card className="shadow-card animate-fade-in">
                <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                        Meta CAPI
                        <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                    </CardTitle>
                    <CardDescription>
                        Solo si anuncias en Meta: avisa a Meta cuando un lead agenda o compra. Necesitas el Dataset ID
                        de Conversions API — reutiliza el mismo token de arriba.{" "}
                        <a href="https://www.loom.com/share/84096970899c429e84343a47f8c67c7a" target="_blank" rel="noreferrer" className="underline">Ver video guía</a>
                        {!adsConfigured && " · Guarda primero Meta Ads Insights (el token)."}
                        {!websiteUrl && " · Este proyecto no tiene sitio web registrado en Fuentes."}
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    {configured && (
                        <Alert>
                            <CheckCircle2 className="h-4 w-4" />
                            <AlertTitle>Meta CAPI configurado</AlertTitle>
                        </Alert>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="meta-dataset-id">Dataset ID</Label>
                        <Input id="meta-dataset-id" value={datasetId} onChange={(event) => setDatasetId(event.target.value)} disabled={!websiteUrl || saving} />
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-1.5">
                            <Label htmlFor="meta-waba-id">Cuenta de WhatsApp</Label>
                            <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                            <MetaWhatsAppAttributionInfo />
                        </div>
                        <Input
                            id="meta-waba-id"
                            value={whatsappAccountId}
                            onChange={(event) => setWhatsappAccountId(event.target.value)}
                            placeholder="Ejemplo: 1373881631540826"
                            disabled={!websiteUrl || saving}
                        />
                        <p className="text-xs text-muted-foreground">
                            Si la llenas, Meta puede relacionar cada cita y cada venta con el anuncio del que
                            salió el cliente. La puedes agregar o cambiar después desde Integraciones.
                        </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        event_source_url y system_name se completan automáticamente: {websiteUrl || "sin sitio web"} / {project.name}.
                    </p>
                    <Button size="sm" variant="outline" disabled={!websiteUrl || saving || !datasetId.trim() || !adsConfigured} onClick={handleSave}>
                        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                        Guardar Meta CAPI
                    </Button>
                </CardContent>
            </Card>
        </>
    );
};

const NotificationEmailsCard = ({
    organizationId,
    initial,
    onSaved,
}: {
    organizationId: string | null;
    initial: OrganizationNotificationSettings | null;
    onSaved: () => void;
}) => {
    const [doubts, setDoubts] = useState(initial?.doubtsEmail ?? "");
    const [errorEmail, setErrorEmail] = useState(initial?.errorEmail ?? "");
    const [cancellation, setCancellation] = useState(initial?.cancellationEmail ?? "");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setDoubts(initial?.doubtsEmail ?? "");
        setErrorEmail(initial?.errorEmail ?? "");
        setCancellation(initial?.cancellationEmail ?? "");
    }, [initial]);

    const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
    const canSave = emailOk(doubts) && emailOk(errorEmail) && emailOk(cancellation);

    const handleSave = async () => {
        if (!organizationId) return;
        setSaving(true);
        try {
            await saveNotificationSettings(organizationId, {
                doubtsEmail: doubts.trim() || null,
                errorEmail: errorEmail.trim() || null,
                cancellationEmail: cancellation.trim() || null,
            });
            toast.success("Correos de notificación guardados");
            onSaved();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "No se pudieron guardar los correos.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">Correos de notificación</CardTitle>
                <CardDescription>
                    ¿A qué correo del negocio llega cada aviso del asistente? Puedes usar el mismo para los tres.
                    Los avisos se envían desde el proveedor de correo activo de tu negocio.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="space-y-2">
                    <Label htmlFor="notif-doubts-ob">Leads con dudas / piden asesor</Label>
                    <Input id="notif-doubts-ob" type="email" placeholder="ventas@tunegocio.com" value={doubts} onChange={(e) => setDoubts(e.target.value)} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="notif-error-ob">Errores del asistente</Label>
                    <Input id="notif-error-ob" type="email" placeholder="soporte@tunegocio.com" value={errorEmail} onChange={(e) => setErrorEmail(e.target.value)} disabled={saving} />
                </div>
                <div className="space-y-2">
                    <Label htmlFor="notif-cancel-ob">Cancelaciones de cita/reunión</Label>
                    <Input id="notif-cancel-ob" type="email" placeholder="agenda@tunegocio.com" value={cancellation} onChange={(e) => setCancellation(e.target.value)} disabled={saving} />
                </div>
                <Button size="sm" disabled={saving || !canSave} onClick={handleSave}>
                    {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Guardar correos
                </Button>
            </CardContent>
        </Card>
    );
};

const AccordionStepCard = ({
    label,
    isDone,
    isActive,
    isOptional = false,
    onReopen,
    children,
}: {
    label: string;
    isDone: boolean;
    isActive: boolean;
    /** Opcional: se lista siempre plegada, nunca se abre sola ni bloquea el paso. */
    isOptional?: boolean;
    onReopen: () => void;
    children: ReactNode;
}) => {
    if (isActive) return <>{children}</>;
    // Una obligatoria pendiente no se lista: el acordeón ya la abrió arriba.
    // Una opcional pendiente SÍ, para que el negocio sepa que existe y pueda
    // configurarla ahora si quiere, sin que le estorbe si no anuncia en Meta.
    if (!isDone && !isOptional) return null;
    return (
        <button
            type="button"
            onClick={onReopen}
            className="flex w-full items-center justify-between rounded-lg border bg-muted/30 px-4 py-3 text-sm transition-colors hover:bg-muted/50"
        >
            <span className="flex items-center gap-2 font-medium">
                {isDone
                    ? <CheckCircle2 className="h-4 w-4 text-primary" />
                    : <CirclePlus className="h-4 w-4 text-muted-foreground" />}
                {label}
                {isOptional && !isDone ? (
                    <Badge variant="outline" className="text-[10px] font-normal">Opcional</Badge>
                ) : null}
            </span>
            <span className="text-muted-foreground">{isDone ? "Configurado" : "Configurar"}</span>
        </button>
    );
};

const ConnectStep = ({ project }: { project: OnboardingBreProjectV1 }) => {
    const navigate = useNavigate();
    const { refreshOnboardingStatus, role, organizationId, isAdminViewingAs } = useAuth();
    const queryClient = useQueryClient();
    // Bajo "Entrar como administrador" (view-as) el admin opera sobre la
    // organización del negocio (organizationId ya resuelve a la suya, ver
    // AuthContext), así que debe ver las 4 integraciones reales — no el aviso
    // "se gestiona desde el portal interno" pensado solo para cuando el admin
    // navega directo sin una organización propia.
    const isPlatformAdmin = role === "platform_admin" && !isAdminViewingAs;
    const statusQueryKey = ["onboarding-bre", "integrations-status"];
    const statusQuery = useQuery<OrganizationIntegrationsStatus>({
        queryKey: statusQueryKey,
        queryFn: getIntegrationsStatus,
        // platform_admin no tiene organización propia: su estado no existe y
        // consultarlo solo genera 403 — todo lo suyo se gestiona en /admin.
        enabled: !isPlatformAdmin,
        // Chatwoot lo activa Simplia desde /admin. Un token guardado no basta:
        // seguir sondeando hasta que la sincronización inicial inicie la prueba.
        refetchInterval: (query) => (query.state.data?.dashboardActive ? false : 30000),
    });
    const status = statusQuery.data || null;
    const invalidateStatus = () => queryClient.invalidateQueries({ queryKey: statusQueryKey });

    const [searchParams, setSearchParams] = useSearchParams();
    useEffect(() => {
        const gcalResult = searchParams.get("gcal");
        if (!gcalResult) return;
        if (gcalResult === "connected") {
            toast.success("Google Calendar y Gmail conectados");
            invalidateStatus();
        } else if (gcalResult === "error") {
            toast.error("No se pudo conectar Google Calendar y Gmail. Intenta de nuevo.");
        }
        // Si el paso se había reabierto manualmente antes de ir a Google (para
        // reconectar), soltar el anclaje al volver — si no, el acordeón se
        // queda mostrando este paso ya completado en vez de avanzar solo al
        // siguiente pendiente (ver AccordionStepCard/activeKey más abajo).
        setManualActiveKey(null);
        const next = new URLSearchParams(searchParams);
        next.delete("gcal");
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const microsoftResult = searchParams.get("ms");
        if (!microsoftResult) return;
        if (microsoftResult === "connected") {
            toast.success("Microsoft 365 conectado");
            invalidateStatus();
        } else if (microsoftResult === "error") {
            toast.error("No se pudo conectar Microsoft 365. Intenta de nuevo.");
        }
        setManualActiveKey(null);
        const next = new URLSearchParams(searchParams);
        next.delete("ms");
        setSearchParams(next, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const chatwootConfigured = Boolean(status?.chatwootConfigured);
    // hasOperationalDashboardAccess(accessState) used to be OR'd in here as a
    // fallback, but get_my_access_state() has the same billing-only shortcut
    // as organization_has_operational_access() (see getStatusForOrg's fix):
    // it reports accessAllowed=true for any org with an active/past_due
    // subscription regardless of whether Chatwoot is connected. That silently
    // reintroduced "¡Tu dashboard está activo!" before Simplia had connected
    // anything for orgs whose subscription is active without going through
    // the trial flow. status?.dashboardActive (server, Chatwoot-aware) is the
    // only signal this step should trust.
    const dashboardActive = Boolean(status?.dashboardActive);
    const metaAdsConfigured = Boolean(status?.metaAdsConfigured);
    const metaCapiConfigured = Boolean(status?.metaCapiConfigured);
    const googleCalendarConfigured = Boolean(status?.googleCalendarConfigured);
    const microsoftConfigured = Boolean(status?.microsoftConfigured);
    const emailProvider = status?.emailProvider ?? "google";
    const calendarProvider = status?.calendarProvider ?? "google";
    const objective = project.operationalObjective?.objective ?? null;
    const notifQueryKey = ["onboarding-bre", "notification-emails"];
    const notifQuery = useQuery({
        queryKey: notifQueryKey,
        queryFn: () => fetchNotificationSettings(organizationId as string),
        enabled: !isPlatformAdmin && Boolean(organizationId),
    });
    const notificationsConfigured = Boolean(
        notifQuery.data?.errorEmail && notifQuery.data?.doubtsEmail && notifQuery.data?.cancellationEmail,
    );
    const openaiBotConfigured = Boolean(status?.openaiBotConfigured);
    const requirements = buildConnectStepRequirements(
        {
            metaAdsConfigured,
            metaCapiConfigured,
            googleCalendarConfigured,
            microsoftConfigured,
            emailProvider,
            calendarProvider,
            notificationsConfigured,
            openaiBotConfigured,
        },
        objective,
    );
    // Solo las obligatorias deciden si el paso está completo: Meta Ads y Meta
    // CAPI son opcionales (SL-PMO-014) y se configuran, si el negocio anuncia
    // en Meta, desde /integraciones cuando quiera.
    const progress = connectStepProgress(requirements);
    const clientIntegrationsDone = progress.complete;
    const [manualActiveKey, setManualActiveKey] = useState<string | null>(null);
    // El acordeón avanza solo por las obligatorias; una opcional únicamente se
    // abre si el negocio la pulsa a propósito.
    const activeKey = manualActiveKey
        ?? requirements.find((item) => !item.optional && !item.done)?.key
        ?? null;
    const handleStepSaved = () => {
        invalidateStatus();
        setManualActiveKey(null);
    };

    // El gate central se refresca solo cuando el servidor confirma acceso
    // operativo. Guardar el token no equivale a iniciar la prueba.
    useEffect(() => {
        if (status?.dashboardActive) void refreshOnboardingStatus();
    }, [status?.dashboardActive, refreshOnboardingStatus]);

    // Estado final: el negocio completó sus integraciones → avisar a
    // Simplia (idempotente en el servidor) para la configuración manual.
    const activationRequested = useRef(false);
    useEffect(() => {
        if (isPlatformAdmin) return;
        if (clientIntegrationsDone && !dashboardActive && !activationRequested.current) {
            activationRequested.current = true;
            requestActivation().catch((err) => {
                activationRequested.current = false;
                console.error("No se pudo solicitar la activación:", err);
            });
        }
    }, [clientIntegrationsDone, dashboardActive, isPlatformAdmin]);

    if (isPlatformAdmin) {
        // Vista para Simplia: aquí no hay nada que llenar — las credenciales
        // del negocio se gestionan desde el portal interno.
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Alert>
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Se gestiona desde el portal interno</AlertTitle>
                    <AlertDescription>
                        La conexión de Chatwoot y las integraciones de este negocio se activan desde el portal interno de Simplia.
                    </AlertDescription>
                </Alert>
                <Button asChild>
                    <Link to="/admin">Abrir portal interno</Link>
                </Button>
                <N8nBotWebhookCard project={project} />
            </div>
        );
    }

    if (statusQuery.isLoading) {
        return <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando integraciones...</div>;
    }

    if (statusQuery.error) {
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>No se pudo cargar el estado</AlertTitle>
                    <AlertDescription>{toSpanishError(statusQuery.error.message)}</AlertDescription>
                </Alert>
            </div>
        );
    }

    // Estado final alcanzado: todo lo del cliente está listo. Simplia
    // termina la configuración (Chatwoot) y el dashboard se habilita solo.
    if (clientIntegrationsDone) {
        return (
            <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
                <Card className="shadow-card">
                    <CardHeader>
                        <div className="flex items-center gap-3">
                            <div className="rounded-full bg-primary/10 p-3">
                                {dashboardActive
                                    ? <CheckCircle2 className="h-6 w-6 text-primary" />
                                    : <Sparkles className="h-6 w-6 text-primary" />}
                            </div>
                            <div>
                                <CardTitle className="text-xl">
                                    {dashboardActive ? "¡Tu dashboard está activo!" : "¡Todo listo de tu parte!"}
                                </CardTitle>
                                <CardDescription>
                                    {dashboardActive
                                        ? "El equipo de Simplia terminó de configurar tu plataforma."
                                        : chatwootConfigured
                                            ? "Chatwoot ya está conectado; falta completar la sincronización inicial."
                                            : "Nuestros técnicos están configurando tu dashboard."}
                                </CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {dashboardActive ? (
                            <div className="flex justify-end">
                                <Button onClick={async () => {
                                    await refreshOnboardingStatus();
                                    navigate("/", { replace: true });
                                }}>
                                    Ir al dashboard
                                    <ChevronRight className="ml-2 h-4 w-4" />
                                </Button>
                            </div>
                        ) : (
                            <>
                                <p className="text-sm text-muted-foreground">
                                    Completaste tus {progress.total} integraciones obligatorias
                                    ({requirements.filter((item) => !item.optional).map((item) => item.label).join(", ")})
                                    y ya avisamos a nuestro equipo.
                                    Estamos creando la cuenta de mensajería de tu negocio y conectándola con tu asistente —
                                    te avisaremos por correo cuando tu dashboard esté activo (normalmente en unas horas).
                                    Si anuncias en Meta, podrás conectar Meta Ads y Meta CAPI desde <strong>Integraciones</strong>
                                    {" "}en cuanto tu dashboard esté listo.
                                </p>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                        En configuración por el equipo de Simplia
                                    </span>
                                    <Button type="button" variant="outline" size="sm" disabled={statusQuery.isFetching} onClick={() => void statusQuery.refetch()}>
                                        <RefreshCw className="mr-2 h-4 w-4" />
                                        Actualizar estado
                                    </Button>
                                </div>
                            </>
                        )}
                    </CardContent>
                </Card>
                {isPlatformAdmin && <N8nBotWebhookCard project={project} />}
            </div>
        );
    }

    const missingLabel = progress.missingLabels.length
        ? `Falta completar: ${progress.missingLabels.join(", ")}.`
        : "";
    const handleConnectGoogle = () => {
        if (!status?.googleCalendarClientId || !status.googleCalendarOAuthStateToken) return;
        window.location.assign(buildGoogleCalendarAuthUrl(
            status.googleCalendarClientId,
            status.googleCalendarOAuthRedirectUrl,
            status.googleCalendarOAuthStateToken,
            objective,
        ));
    };
    const handleConnectMicrosoft = () => {
        if (!status?.microsoftTenantId || !status.microsoftClientId || !status.microsoftOAuthStateToken) return;
        window.location.assign(buildMicrosoftAuthUrl(
            status.microsoftTenantId,
            status.microsoftClientId,
            status.microsoftOAuthRedirectUrl,
            status.microsoftOAuthStateToken,
        ));
    };
    const googleIntegrationCard = (
        <SharedGoogleCalendarIntegrationCard
            objective={objective}
            configured={googleCalendarConfigured}
            credentialSaved={Boolean(status?.googleCalendarCredentialSaved)}
            savedClientId={status?.googleCalendarClientId ?? null}
            oauthRedirectUrl={status?.googleCalendarOAuthRedirectUrl ?? ""}
            canConnect={Boolean(status?.googleCalendarClientId && status?.googleCalendarOAuthStateToken)}
            onSave={async (clientId, clientSecret) => {
                await saveGoogleCalendarCredential(clientId, clientSecret);
                handleStepSaved();
            }}
            onConnect={handleConnectGoogle}
        />
    );
    const microsoftIntegrationCard = (
        <MicrosoftIntegrationCard
            objective={objective}
            configured={microsoftConfigured}
            credentialSaved={Boolean(status?.microsoftCredentialSaved)}
            savedClientId={status?.microsoftClientId ?? null}
            savedTenantId={status?.microsoftTenantId ?? null}
            connectedMailbox={status?.microsoftConnectedMailbox ?? null}
            connectedDisplayName={status?.microsoftConnectedDisplayName ?? null}
            oauthRedirectUrl={status?.microsoftOAuthRedirectUrl ?? ""}
            canConnect={Boolean(status?.microsoftTenantId && status?.microsoftClientId && status?.microsoftOAuthStateToken)}
            onSave={async (tenantId, clientId, clientSecret) => {
                await saveMicrosoftCredential(tenantId, clientId, clientSecret);
                handleStepSaved();
            }}
            onConnect={handleConnectMicrosoft}
        />
    );
    const stepBodies: Record<string, ReactNode> = {
        metaAds: <MetaAdsCard configured={metaAdsConfigured} onSaved={handleStepSaved} />,
        metaCapi: <MetaCapiCard project={project} adsConfigured={metaAdsConfigured} configured={metaCapiConfigured} onSaved={handleStepSaved} />,
        emailCalendar: (
            <EmailCalendarSetupPanel
                objective={objective}
                googleConnected={googleCalendarConfigured}
                microsoftConnected={microsoftConfigured}
                emailProvider={emailProvider}
                calendarProvider={calendarProvider}
                googleCard={googleIntegrationCard}
                microsoftCard={microsoftIntegrationCard}
                onChangeProviders={async (providers) => {
                    await setIntegrationProviders(providers);
                    handleStepSaved();
                }}
            />
        ),
        openaiBot: <OpenAiBotKeyCard configured={openaiBotConfigured} onSaved={handleStepSaved} />,
        notifications: (
            <NotificationEmailsCard
                organizationId={organizationId ?? null}
                initial={notifQuery.data ?? null}
                onSaved={() => {
                    queryClient.invalidateQueries({ queryKey: notifQueryKey });
                    handleStepSaved();
                }}
            />
        ),
    };

    return (
        <div className="mx-auto max-w-2xl space-y-6 animate-fade-in">
            <div>
                <h2 className="text-2xl font-bold">Activa tu dashboard</h2>
                <p className="mt-1 text-muted-foreground">
                    Completa tus {progress.total} integraciones obligatorias. Al terminar, nuestro equipo hace la configuración
                    final de tu plataforma y te avisamos por correo cuando el dashboard esté activo.
                </p>
                <div className="mt-3 flex items-center gap-3">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full gradient-primary transition-all duration-500" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
                    <span className="whitespace-nowrap text-sm font-medium text-muted-foreground">{progress.done}/{progress.total}</span>
                </div>
            </div>

            {isPlatformAdmin && <N8nBotWebhookCard project={project} />}

            {requirements.map((item) => (
                <AccordionStepCard
                    key={item.key}
                    label={item.label}
                    isDone={item.done}
                    isActive={activeKey === item.key}
                    isOptional={item.optional}
                    onReopen={() => setManualActiveKey(item.key)}
                >
                    {stepBodies[item.key]}
                </AccordionStepCard>
            ))}

            <p className="text-sm text-muted-foreground">
                Meta Ads Insights y Meta CAPI son opcionales: solo sirven si anuncias en Meta, y puedes configurarlos
                cuando quieras desde <strong>Integraciones</strong> una vez tengas tu dashboard activo.
            </p>

            <div className="flex justify-end">
                <p className="text-sm text-muted-foreground">{missingLabel}</p>
            </div>
        </div>
    );
};

const BackgroundAnalysisBanner = ({ run }: { run: OnboardingBreProjectV1["latestRun"] }) => {
    const [, setClockTick] = useState(0);
    useEffect(() => {
        const interval = window.setInterval(() => setClockTick((current) => current + 1), 1000);
        return () => window.clearInterval(interval);
    }, []);
    return (
        <Alert className="mb-5">
            <Loader2 className="h-4 w-4 animate-spin" />
            <AlertTitle>Análisis en segundo plano</AlertTitle>
            <AlertDescription>
                Puedes seguir usando el resto del onboarding con normalidad. {analysisTimingLabel(run)}
            </AlertDescription>
        </Alert>
    );
};

const ProjectWizard = ({ projectId }: { projectId: string }) => {
    const { role, isAdminViewingAs } = useAuth();
    // Ver GenerateStep/ConnectStep: bajo "Entrar como administrador" el admin
    // recorre el wizard igual que el negocio (sin la pestaña de revisión
    // técnica ni el enrutamiento a "review"), no solo el módulo de conexión.
    const isPlatformAdmin = role === "platform_admin" && !isAdminViewingAs;
    const visibleStages = useMemo(() => isPlatformAdmin ? STAGES : STAGES.filter((item) => item.key !== "review"), [isPlatformAdmin]);
    const [stage, setStage] = useState<WizardStage>("before_start");
    const [stageHydrated, setStageHydrated] = useState(false);
    const queryClient = useQueryClient();
    const projectQuery = useQuery({
        queryKey: projectKey(projectId),
        queryFn: () => onboardingBreApiClient.getProject(projectId),
        refetchInterval: (query) => query.state.data?.status === "scraping" ? 2500 : false,
    });
    const project = projectQuery.data;
    const sourcesReady = project ? areProvidedSourcesReady(project.sources) : false;
    useEffect(() => {
        setStageHydrated(false);
    }, [projectId]);
    useEffect(() => {
        if (!project) return;
        if (!stageHydrated) {
            if (project.sources.length === 0 && project.currentStep === "sources") setStage("before_start");
            else if (project.status === "ready_for_technical_review") setStage(isPlatformAdmin ? "review" : "connect");
            else if (project.status === "generating_bot" || project.currentStep === "generate") setStage("generate");
            else if (project.currentStep === "style") setStage("style");
            else if (project.currentStep === "lead_fields") setStage("lead_fields");
            else if (project.currentStep === "agenda") setStage("agenda");
            else if (project.currentStep === "locations") setStage("locations");
            else if (project.currentStep === "objective") setStage("objective");
            else if (project.status === "base_context_complete") setStage("objective");
            // Catálogo/Preguntas filtro no dependen del scraping (no leen
            // context_fields) — si ya guardó Datos internos, al recargar la
            // página lo devolvemos ahí en vez de a "internal" de nuevo.
            else if (project.status === "scraping") setStage(project.internalData ? "catalog" : "internal");
            else if (project.currentStep === "internal") setStage("internal");
            else if (project.currentStep === "gaps") setStage("gaps");
            else if (["review_context", "collecting_answers"].includes(project.status) && project.contextFields.length > 0) setStage("gaps");
            setStageHydrated(true);
            return;
        }
        if (stage === "processing" && sourcesReady && project.contextFields.length > 0) setStage("gaps");
        else if (stage === "gaps" && project.currentStep === "internal" && project.dynamicQuestions.length === 0) setStage("internal");
    }, [project?.id, project?.status, project?.currentStep, project?.contextFields.length, project?.dynamicQuestions.length, sourcesReady, stage, stageHydrated]);

    // Intenta finalize_base_context en segundo plano en cuanto se cumplen sus
    // condiciones (contexto normalizado sin vacíos pendientes, scraping ya no
    // "scraping", Datos internos ya guardados), sin importar en qué paso esté
    // el usuario parado — antes esto SOLO se intentaba al enviar el formulario
    // de "Datos internos", así que si el usuario ya había avanzado a Catálogo
    // o Preguntas filtro (ahora posible, ver assertBaseCompleted removido de
    // esas dos acciones en onboarding-bre-api), el contexto base se quedaba
    // sin cerrar para siempre y "Objetivo" nunca se desbloqueaba.
    const finalizeBaseContextMutation = useMutation({
        mutationFn: () => onboardingBreApiClient.finalizeBaseContext(projectId),
        onSuccess: (updated) => {
            queryClient.setQueryData(projectKey(projectId), updated);
            queryClient.invalidateQueries({ queryKey: ["onboarding-bre", "projects"] });
        },
    });
    useEffect(() => {
        if (!project) return;
        if (project.completionEvent) return;
        if (project.status === "scraping") return;
        if (project.contextFields.length === 0) return;
        if (project.dynamicQuestions.length > 0) return;
        if (!project.internalData) return;
        if (finalizeBaseContextMutation.isPending) return;
        finalizeBaseContextMutation.mutate();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [project?.id, project?.status, project?.contextFields.length, project?.dynamicQuestions.length, project?.internalData, project?.completionEvent]);

    if (projectQuery.isLoading) return <AppShell><div className="flex items-center justify-center gap-2 py-24 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando onboarding...</div></AppShell>;
    // El projectId de la URL puede ser de OTRO negocio (pestaña vieja de una
    // sesión anterior, link copiado, etc.) — en vez de un callejón sin salida,
    // se autocorrige hacia el proyecto real del usuario que quedó logueado en
    // esta pestaña, igual que ya hace la URL sin id (SingleProjectRedirect /
    // ProjectList, mismo criterio que usa OnboardingBreRoute más abajo).
    if (projectQuery.error || !project) return isPlatformAdmin ? <ProjectList /> : <SingleProjectRedirect />;

    const canVisitStage = (target: WizardStage) => {
        const baseDone = Boolean(project.completionEvent);
        if (target === "before_start") return true;
        if (target === "sources") return true;
        if (target === "processing") return project.sources.length > 0;
        if (target === "gaps") return project.contextFields.length > 0 && project.status !== "scraping";
        if (target === "internal") return baseDone || Boolean(project.internalData) || project.currentStep === "internal" || (project.sources.length > 0 && (project.status === "scraping" || project.dynamicQuestions.length === 0));
        // Catálogo y preguntas filtro no leen context_fields (2026-09-16), así
        // que se abren en cuanto hay Datos internos guardados — no hace falta
        // esperar a que el contexto base esté cerrado.
        if (target === "catalog" || target === "qualifying") return baseDone || Boolean(project.internalData);
        if (target === "objective") return baseDone;
        if (target === "locations") return project.operationalObjective?.objective === "appointments";
        if (target === "agenda") return Boolean(project.operationalObjective);
        if (target === "lead_fields") return Boolean(project.agendaConfig);
        if (target === "style") return project.leadCaptureFields.length > 0;
        if (target === "generate") return Boolean(project.stylePreference);
        if (target === "review") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        if (target === "connect") return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
        return false;
    };

    // Verde/gris real por sección (2026-09-16), no por posición respecto al
    // paso activo — antes "completado" era literalmente `index < active`, así
    // que saltar hacia atrás (ya posible: Catálogo/Preguntas filtro no
    // dependen del scraping) mostraba pasos ya llenados como grises solo por
    // estar "después" del paso activo, y podía mostrar pasos nunca llenados
    // como verdes solo por estar "antes". Cada caso mira el dato real de esa
    // sección específica.
    const isStageFilled = (target: WizardStage): boolean => {
        switch (target) {
            case "before_start": return stage !== "before_start";
            case "sources": return project.sources.length > 0;
            case "processing": return project.status !== "scraping" && project.contextFields.length > 0;
            case "gaps": return project.contextFields.length > 0 && project.dynamicQuestions.length === 0;
            case "internal": return Boolean(project.internalData);
            case "catalog": return (project.catalog?.items.length ?? 0) > 0;
            case "qualifying": return (project.qualifyingTree?.questions.length ?? 0) > 0;
            case "objective": return Boolean(project.operationalObjective);
            case "locations": return project.locations.length > 0;
            case "agenda": return Boolean(project.agendaConfig);
            case "lead_fields": return project.leadCaptureFields.length > 0;
            case "style": return Boolean(project.stylePreference);
            case "generate": return Boolean(project.promptVersion);
            case "review": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
            case "connect": return project.status === "ready_for_technical_review" || Boolean(project.promptVersion);
            default: return false;
        }
    };

    // Se muestra en TODAS las pestañas alcanzables mientras el scraping sigue
    // corriendo (gaps/internal/catalog/qualifying) — antes solo vivía duplicado
    // dentro de InternalStep y ProcessingStep, así que en cualquier otra
    // pestaña el usuario no tenía ninguna señal de que seguía trabajando en
    // segundo plano. "processing"/"sources"/"before_start" quedan fuera:
    // ProcessingStep ya tiene su propia vista detallada por fuente, y las
    // otras dos son anteriores a que exista una corrida.
    const showBackgroundAnalysisBanner = project.status === "scraping"
        && !["processing", "sources", "before_start"].includes(stage);
    return (
        <AppShell projectName={project.name}>
            <div className="mb-5 flex items-center justify-between gap-3"><Button variant="ghost" asChild><Link to={isPlatformAdmin ? "/admin" : ONBOARDING_PATH}><ArrowLeft className="mr-2 h-4 w-4" />Volver</Link></Button><Badge variant={["base_context_complete", "ready_for_technical_review"].includes(project.status) ? "default" : "secondary"}>{STATUS_LABELS[project.status]}</Badge></div>
            <WizardProgress stage={stage} stages={visibleStages} canVisitStage={canVisitStage} isStageFilled={isStageFilled} onSelectStage={setStage} />
            {showBackgroundAnalysisBanner && <BackgroundAnalysisBanner run={project.latestRun} />}
            {stage === "before_start" && <BeforeStartStep onContinue={() => setStage("sources")} />}
            {stage === "sources" && <SourcesStep project={project} onStarted={() => setStage("internal")} />}
            {stage === "processing" && <ProcessingStep project={project} onBack={() => setStage("sources")} onContinue={() => setStage("gaps")} />}
            {stage === "gaps" && <GapsStep project={project} onContinue={() => setStage("internal")} />}
            {stage === "internal" && <InternalStep project={project} onSaved={() => setStage("catalog")} />}
            {stage === "catalog" && <CatalogStep project={project} onSaved={() => setStage("qualifying")} />}
            {stage === "qualifying" && <QualifyingStep project={project} onSaved={() => setStage("objective")} />}
            {stage === "objective" && <ObjectiveStep project={project} onSaved={(savedObjective) => setStage(savedObjective === "meetings" ? "agenda" : "locations")} />}
            {stage === "locations" && (project.operationalObjective?.objective === "appointments" ? <LocationsStep project={project} onSaved={() => setStage("agenda")} /> : <AgendaStep project={project} onSaved={() => setStage("lead_fields")} />)}
            {stage === "agenda" && <AgendaStep project={project} onSaved={() => setStage("lead_fields")} />}
            {stage === "lead_fields" && <LeadFieldsStep project={project} onSaved={() => setStage("style")} />}
            {stage === "style" && <StyleStep project={project} onSaved={() => setStage("generate")} />}
            {stage === "generate" && <GenerateStep project={project} onReady={() => setStage(isPlatformAdmin ? "review" : "connect")} />}
            {stage === "review" && <ReviewStep project={project} onContinue={() => setStage("connect")} />}
            {stage === "connect" && <ConnectStep project={project} />}
        </AppShell>
    );
};

// Un negocio = un proyecto de onboarding, por ahora: la base de datos ya
// soporta varios proyectos por organización (bre.projects.organization_id),
// pero esa gestión multi-proyecto solo se expone hoy a platform_admin
// (Simplia gestionando varios negocios). Para el resto de roles, login entra
// directo al onboarding del negocio, sin lista ni formulario de creación.
const SingleProjectRedirect = () => {
    const navigate = useNavigate();
    const [projectName, setProjectName] = useState("");
    const [createError, setCreateError] = useState("");
    const projectsQuery = useQuery({
        queryKey: ["onboarding-bre", "projects"],
        queryFn: () => onboardingBreApiClient.listProjects(),
    });
    const createMutation = useMutation({
        mutationFn: (name: string) => onboardingBreApiClient.createProject({ name, assignedUserIds: [] }),
        onSuccess: ({ projectId }) => navigate(onboardingProjectPath(projectId), { replace: true }),
        onError: (error) => setCreateError(toSpanishError(error.message)),
    });

    useEffect(() => {
        if (!projectsQuery.data) return;
        const [firstProject] = projectsQuery.data.projects;
        if (firstProject) navigate(onboardingProjectPath(firstProject.id), { replace: true });
    }, [projectsQuery.data, navigate]);

    if (projectsQuery.error) {
        return (
            <AppShell>
                <div className="mx-auto max-w-xl py-16">
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>No se pudo iniciar el onboarding</AlertTitle>
                        <AlertDescription>{toSpanishError(projectsQuery.error?.message || "")}</AlertDescription>
                    </Alert>
                </div>
            </AppShell>
        );
    }

    if (projectsQuery.data && projectsQuery.data.projects.length === 0) {
        return (
            <AppShell>
                <div className="mx-auto max-w-md space-y-6 py-24">
                    <div>
                        <h2 className="text-2xl font-bold">Nombra tu proyecto</h2>
                        <p className="mt-1 text-muted-foreground">Este nombre identifica tu negocio dentro de la plataforma — por ejemplo, el nombre de tu empresa.</p>
                    </div>
                    {createError && (
                        <Alert variant="destructive">
                            <AlertCircle className="h-4 w-4" />
                            <AlertTitle>No se pudo crear el proyecto</AlertTitle>
                            <AlertDescription>{createError}</AlertDescription>
                        </Alert>
                    )}
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (projectName.trim()) createMutation.mutate(projectName.trim());
                        }}
                        className="space-y-4"
                    >
                        <div className="space-y-2">
                            <Label htmlFor="projectName">Nombre del proyecto o Dashboard</Label>
                            <Input
                                id="projectName"
                                value={projectName}
                                onChange={(event) => setProjectName(event.target.value)}
                                placeholder="Ej. Simplia"
                                disabled={createMutation.isPending}
                                required
                            />
                        </div>
                        <Button type="submit" disabled={!projectName.trim() || createMutation.isPending}>
                            {createMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Continuar
                        </Button>
                    </form>
                </div>
            </AppShell>
        );
    }

    return (
        <AppShell>
            <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" /> Preparando tu onboarding...
            </div>
        </AppShell>
    );
};

export const OnboardingBreRoute = () => {
    const { projectId } = useParams();
    const { role } = useAuth();
    if (role === "operator" || role === "viewer" || role === "marketing") return (
        <AppShell>
            <div className="mx-auto max-w-xl py-16"><Alert variant="destructive"><ShieldCheck className="h-4 w-4" /><AlertTitle>Acceso restringido</AlertTitle><AlertDescription>Este rol no puede acceder a la configuración inicial.</AlertDescription></Alert></div>
        </AppShell>
    );
    if (projectId) return <ProjectWizard projectId={projectId} />;
    return role === "platform_admin" ? <ProjectList /> : <SingleProjectRedirect />;
};
