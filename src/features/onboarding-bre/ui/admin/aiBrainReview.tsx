import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bot, CheckCircle2, ChevronRight, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { SectionCard } from "@/shared/ui/dashboard/SectionCard";
import { type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { projectKey, staggerDelay, LoadingOverlay, toSpanishError, getProjectContextText, isEcuadorProject } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { dataProtectionRecommendationForProject } from "@/features/onboarding-bre/ui/shared/dataProtectionRecommendations";

export type AiBrainFilterPreview = {
    rule_key: string;
    question: string;
    gate_type: "blocking" | "non_blocking";
    placement: string;
    reason: string;
};

export type PromptTemplatePreview = {
    name: string;
    content: string;
    group: "universal" | "objective" | "faq" | "other";
};

export const promptBlock = (project: OnboardingBreProjectV1, key: string) => project.promptVersion?.blocks.find((block) => block.blockKey === key);

export const metadataArray = <T,>(value: unknown): T[] => Array.isArray(value) ? value as T[] : [];

export const metadataRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

export const groupedMetadataArray = (value: unknown, key: string) => metadataArray<string>(metadataRecord(value)[key]);

export const isResponseTemplateName = (name: string) => /^PLANTILLA_[A-Z0-9_]+$/.test(String(name || "").trim());

export const templateEntriesFromMetadata = (value: unknown, group: PromptTemplatePreview["group"]): PromptTemplatePreview[] => metadataArray<Record<string, unknown>>(value)
    .map((entry) => ({
        name: String(entry.name || "").trim(),
        content: String(entry.content || "").trim(),
        group,
    }))
    .filter((entry) => isResponseTemplateName(entry.name));

export const uniqueTemplateNames = (items: Array<{ name: string }>) => Array.from(new Set(items.map((item) => item.name).filter(isResponseTemplateName)));

export const matcherTemplateNames = (matcherConfig: Record<string, unknown>) => {
    const names = new Set<string>();
    Object.values(matcherConfig || {}).forEach((entries) => {
        metadataArray<Record<string, unknown>>(entries).forEach((entry) => {
            const template = String(entry.template || "").trim();
            if (isResponseTemplateName(template)) names.add(template);
        });
    });
    return Array.from(names);
};

export const defaultBrainFilters = (project: OnboardingBreProjectV1): AiBrainFilterPreview[] => {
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

export const buildAiBrainReview = (project: OnboardingBreProjectV1) => {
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

export const ReviewPillList = ({ items }: { items: string[] }) => (
    <div className="mt-2 flex max-h-36 flex-wrap gap-1 overflow-auto pr-1">
        {items.map((item) => (
            <Badge key={item} variant="outline" className="max-w-full break-all font-mono text-[11px]">
                {item}
            </Badge>
        ))}
    </div>
);

export const ReviewMetricCard = ({ title, value, helper, style }: { title: string; value: string; helper: string; style?: React.CSSProperties }) => (
    <div className="animate-fade-in rounded-2xl border bg-background p-4 shadow-card transition-shadow duration-300 hover:shadow-card-hover" style={style}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
        <p className="mt-2 font-display text-xl font-bold tracking-tight text-foreground animate-number-count">{value}</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{helper}</p>
    </div>
);

export const ReviewInfoBox = ({ title, children }: { title: string; children: ReactNode }) => (
    <div className="rounded-xl border bg-muted/20 p-4">
        <p className="font-semibold">{title}</p>
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
);

export const ReviewAccordionItem = ({ value, title, description, children }: { value: string; title: string; description: string; children: ReactNode }) => (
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

export const AiBrainDecisionPanel = ({ project }: { project: OnboardingBreProjectV1 }) => {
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

export const N8nBotWebhookCard = ({ project }: { project: OnboardingBreProjectV1 }) => {
    const objectiveLabel = project.operationalObjective?.objective === "meetings" ? "reuniones" : "citas";
    return (
        <Card className="shadow-card animate-fade-in">
            <CardHeader>
                <CardTitle className="text-lg">Webhook del bot (n8n)</CardTitle>
                <CardDescription>
                    Se crea automáticamente en la bandeja de conversaciones del negocio, según el objetivo elegido ({objectiveLabel}) — no requiere ningún dato manual.
                    Si la bandeja aún no está conectada, se crea en cuanto se conecte.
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

export const ReviewStep = ({ project, onContinue }: { project: OnboardingBreProjectV1; onContinue: () => void }) => {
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
