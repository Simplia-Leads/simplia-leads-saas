import { ChevronDown, ChevronRight, Route, Trash2 } from "lucide-react";
import { hasLeadFieldCondition } from "@/domain/bre/leadFieldConditions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LeadCaptureField, LeadFieldObjective } from "@/domain/bre/leadCaptureFields";
import { isMeetingRequiredLeadField } from "@/domain/bre/leadCaptureFields";


export const STANDARD_FIELD_KEYS = ["full_name", "phone", "email", "national_id", "age", "city"] as const;

/**
 * Un dato del lead: si se pide, si es obligatorio y en qué momento. Lo usan el
 * paso «Datos que pedirá» (sin preguntas filtro) y la hoja de «Datos
 * generales» dentro de «Qué preguntar antes», para que ambos editen igual.
 *
 * Ya no ofrece «¿Cuándo debe pedir este dato?» (siempre / según respuesta):
 * desde 2026-10-26 un dato que depende de una respuesta se elige EN esa
 * respuesta, dentro del editor de preguntas.
 */
export const LeadFieldCard = ({
    field,
    index,
    objective,
    showAdminOnlyFields,
    showInternalKey,
    expanded,
    onToggleExpanded,
    onRemove,
    onChange,
    onMakeGeneral,
}: {
    field: LeadCaptureField;
    index: number;
    objective: LeadFieldObjective | null | undefined;
    showAdminOnlyFields: boolean;
    showInternalKey: boolean;
    /** Solo datos propios: si la tarjeta está abierta. */
    expanded: boolean;
    onToggleExpanded: () => void;
    onRemove: () => void;
    onChange: (patch: Partial<LeadCaptureField>) => void;
    /** Un dato que hoy se pide solo en algunas rutas puede pasar a pedirse siempre. */
    onMakeGeneral?: () => void;
}) => {
    const objectiveWord = objective === "meetings" ? "reunión" : "cita";
    const isCustom = field.fieldKey === "custom";
    const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
    const routeOnly = field.enabled && hasLeadFieldCondition(field);
    // Nombre completo e Identificación son los únicos datos que se pueden
    // pedir "al inicio de la conversación"; el resto siempre se pide al agendar.
    const canAskAtStart = ["full_name", "national_id"].includes(field.fieldKey);
    // Correo y Ciudad quedan fijos en reuniones (`isMeetingRequiredLeadField`);
    // los datos propios los define el negocio, así que deciden si son obligatorios.
    const canConfigureRequired = isCustom || canAskAtStart || (!isLocked && ["email", "city"].includes(field.fieldKey));
    const showRequiredControl = canConfigureRequired || showAdminOnlyFields;
    const showEnabledControl = !isLocked || showAdminOnlyFields;
    const showTiming = field.enabled && canAskAtStart && !routeOnly;
    const asksAtStart = field.captureTiming === "conversation_start";
    const standardPosition = STANDARD_FIELD_KEYS.indexOf(field.fieldKey as (typeof STANDARD_FIELD_KEYS)[number]);

    if (routeOnly) {
        return (
            <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-dashed border-primary/30 bg-primary/[0.03] p-4">
                <Route className="mt-0.5 h-5 w-5 flex-none text-primary" aria-hidden />
                <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#071D4F]">{field.label || "Dato sin nombre"}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        Se pide solo cuando el cliente llega a la agenda por ciertas respuestas. Lo cambias en cada respuesta de tus preguntas.
                    </p>
                </div>
                {onMakeGeneral && (
                    <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={onMakeGeneral}>Pedirlo siempre</Button>
                )}
            </div>
        );
    }

    return (
        <div className="grid animate-fade-in gap-4 rounded-2xl border p-4 shadow-card transition-all duration-300 hover:shadow-card-hover sm:p-5 md:grid-cols-2" style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}>
            {isCustom && (
                <div className="flex items-center gap-2 md:col-span-2">
                    <Button type="button" variant="ghost" size="icon" aria-label={`${expanded ? "Cerrar" : "Abrir"} ${field.label || "dato propio"}`} aria-expanded={expanded} onClick={onToggleExpanded}>
                        {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </Button>
                    <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium text-[#071D4F]" onClick={onToggleExpanded}>
                        {field.label || "Dato sin nombre"}
                    </button>
                    <Button
                        type="button" variant="ghost" size="sm"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Eliminar ${field.label || "dato propio"}`}
                        onClick={onRemove}
                    >
                        <Trash2 className="h-4 w-4" />
                    </Button>
                </div>
            )}
            {(!isCustom || expanded) && <>
                {isCustom ? <div className="space-y-3 md:col-span-2">
                    <div className="grid gap-1.5">
                        <Label htmlFor={`lead-label-${index}`}>Nombre del dato que verá el cliente</Label>
                        <Input id={`lead-label-${index}`} value={field.label}
                            placeholder="Ej. profesión o cantidad de vehículos"
                            onChange={(event) => onChange({ label: event.target.value })} />
                        <p className="text-xs text-muted-foreground">Escribe solo el dato que quieres conocer; el asistente formulará la pregunta.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[minmax(220px,360px)_1fr]">
                        <div className="grid gap-1.5">
                            <Label>Tipo de respuesta</Label>
                            <Select value={field.valueType || "text"} onValueChange={(value) => onChange({
                                valueType: value as LeadCaptureField["valueType"],
                                choiceOptions: value === "choice" ? (field.choiceOptions || []) : [],
                            })}>
                                <SelectTrigger aria-label="Tipo de respuesta"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="text">Texto libre</SelectItem><SelectItem value="number">Número</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <p className="self-end text-xs text-muted-foreground">
                            {field.valueType === "number" ? "Para cantidades, como número de vehículos o personas. No lo uses para teléfonos o identificaciones."
                                : "Para respuestas abiertas, como profesión o motivo de consulta."}
                        </p>
                    </div>
                    {showInternalKey && <details className="text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Identificador interno (avanzado)</summary>
                        <div className="mt-2 grid gap-1.5">
                            <Label htmlFor={`lead-key-${index}`}>Clave para guardar el dato</Label>
                            <Input id={`lead-key-${index}`} value={field.customKey || ""} placeholder="dato_1"
                                onChange={(event) => onChange({
                                    customKey: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40),
                                })} />
                            <p>Se genera automáticamente y el cliente no la ve. Evita cambiarla después de usar el campo.</p>
                        </div>
                    </details>}
                </div> : <div className="space-y-2 md:col-span-2">
                    {standardPosition >= 0 && <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">Dato {standardPosition + 1} de {STANDARD_FIELD_KEYS.length}</p>}
                    <h2 className="font-display text-xl font-bold text-[#071D4F]">{field.label}</h2>
                    <p className="text-sm leading-6 text-muted-foreground">{field.reason}</p>
                    {isLocked && <p className="text-xs font-medium text-primary">Este dato es necesario para enviar la invitación de una reunión y no puede desactivarse.</p>}
                </div>}
                {showEnabledControl && (
                    <label className="flex min-h-14 items-start gap-3 rounded-xl border bg-white p-3 text-sm">
                        <Checkbox className="mt-0.5" checked={field.enabled} disabled={isLocked || (field.valueType === "file" && !field.enabled)} onCheckedChange={(checked) => onChange({ enabled: Boolean(checked), required: checked ? field.required : false })} />
                        <span><span className="block font-semibold text-[#071D4F]">¿Quieres pedir este dato?</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{canAskAtStart ? "Actívalo para que el asistente lo solicite durante el recorrido." : `Actívalo para que el asistente lo solicite cuando vaya a agendar la ${objectiveWord}.`}</span></span>
                    </label>
                )}
                {showRequiredControl && (
                    <label className="flex min-h-14 items-start gap-3 rounded-xl border bg-white p-3 text-sm">
                        <Checkbox className="mt-0.5" checked={field.required} disabled={!field.enabled || isLocked} onCheckedChange={(checked) => onChange({ required: Boolean(checked) })} />
                        <span><span className="block font-semibold text-[#071D4F]">¿Es obligatorio para reservar la {objectiveWord}?</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">Si es opcional, se pedirá igualmente para agendar la {objectiveWord}, pero el cliente podrá continuar sin compartirlo.</span></span>
                    </label>
                )}
                {field.enabled && !showTiming && <div className="rounded-xl bg-muted/35 p-3 md:col-span-2"><p className="text-sm font-semibold text-[#071D4F]">En qué momento lo pide</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Cuando el cliente vaya a agendar la {objectiveWord}.</p></div>}
                {showTiming && (
                    <div className="grid animate-fade-in gap-3 rounded-xl bg-muted/35 p-3 md:col-span-2 md:grid-cols-[minmax(240px,360px)_1fr]">
                        <div className="space-y-1">
                            <Label>¿En qué momento lo pide?</Label>
                            <Select value={field.captureTiming || "when_scheduling"} onValueChange={(value) => onChange({ captureTiming: value as LeadCaptureField["captureTiming"] })}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="when_scheduling">Cuando vaya a agendar</SelectItem>
                                    <SelectItem value="conversation_start">Al inicio de la conversación</SelectItem>
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-muted-foreground">Al inicio se pide en la bienvenida, antes de las preguntas filtro. Si se pide al agendar, llega después de las preguntas y solo bloquea la confirmación cuando es obligatorio.</p>
                        </div>
                        {asksAtStart && field.required ? (
                            <div className="rounded-lg border bg-background p-3">
                                <label className="flex items-start gap-2 text-sm">
                                    <Checkbox checked={Boolean(field.blocksEarlyFlow)} onCheckedChange={(checked) => onChange({ blocksEarlyFlow: Boolean(checked) })} />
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
                                Este dato se solicitará al agendar, pero el cliente podrá omitirlo y continuar el flujo normalmente.
                            </div>
                        ) : (
                            <div className="rounded-lg border bg-background p-3 text-sm text-muted-foreground">
                                Este dato será obligatorio al momento de agendar. No se convertirá en filtro bloqueante de bienvenida.
                            </div>
                        )}
                    </div>
                )}
            </>}
        </div>
    );
};
