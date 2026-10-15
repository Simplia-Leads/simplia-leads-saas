import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, FileText, Loader2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/useAuth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { type BreLeadCaptureFieldV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { DEFAULT_LEAD_FIELDS, OPERATIONAL_INFO_SEALS, enforceMeetingRequiredLeadFields, isMeetingRequiredLeadField, normalizeLeadCaptureFieldLabel, normalizeLeadCaptureFieldsForUi, validateLeadCaptureFields } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, staggerDelay, LoadingOverlay, toSpanishError, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";

export const LeadFieldsStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const { role, isAdminViewingAs } = useAuth();
    const showInternalKey = role === "platform_admin" && !isAdminViewingAs;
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
            <div><h2 className="text-2xl font-bold">Datos que pedirá el asistente al lead</h2><p className="mt-1 text-muted-foreground">Elige qué datos pedir antes de confirmar la cita o reunión. Solo el nombre completo y la identificación pueden pedirse al inicio. Los demás se piden al avanzar hacia la agenda si son obligatorios.</p></div>
            <Alert><FileText className="h-4 w-4" /><AlertTitle>Orden del diálogo</AlertTitle><AlertDescription>Una duda concreta sobre productos se responde primero. Los datos «Al inicio» se piden después, uno por uno; solo «Bloquear flujo» pausa el avance comercial, sin impedir respuestas informativas. Si el lead pide cotización, asesoría o agenda, recorre la rama de preguntas filtro. Los datos «Cuando vaya a agendar» se solicitan antes de reservar. Un dato ya recibido no se repite.</AlertDescription></Alert>
            <Alert><FileText className="h-4 w-4" /><AlertTitle>Regla por canal</AlertTitle><AlertDescription>Si el lead viene de WhatsApp, el asistente no pedirá teléfono salvo que lo marques estrictamente obligatorio.</AlertDescription></Alert>
            <Card className="shadow-card animate-fade-in"><CardHeader><div className="flex items-start justify-between"><div><CardTitle>Campos de captura</CardTitle><CardDescription>Activa campos, define si son obligatorios y cuándo deben bloquear el flujo.</CardDescription></div><InfoSeal info={OPERATIONAL_INFO_SEALS.leadFields} /></div></CardHeader><CardContent className="space-y-3">{fields.map((field, index) => {
                const isCustom = field.fieldKey === "custom";
                const isLocked = isMeetingRequiredLeadField(field.fieldKey, objective);
                const showTiming = field.enabled && ["full_name", "national_id"].includes(field.fieldKey);
                const asksAtStart = field.captureTiming === "conversation_start";
                return (
                    <div key={`${field.fieldKey}-${index}`} className="grid animate-fade-in gap-3 rounded-lg border p-3 shadow-card transition-all duration-300 hover:shadow-card-hover md:grid-cols-[1fr_120px_140px]" style={staggerDelay(index)}>
                        {isCustom ? <div className="md:col-span-3 space-y-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor={`lead-label-${index}`}>Nombre del dato que verá el cliente</Label>
                                <Input id={`lead-label-${index}`} value={field.label}
                                    placeholder="Ej. profesión o cantidad de vehículos"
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
                                        onChange={(event) => updateField(index, {
                                            customKey: event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40),
                                        })} />
                                    <p>Se genera automáticamente y el cliente no la ve. Evita cambiarla después de usar el campo.</p>
                                </div>
                            </details>}
                            <Button type="button" variant="ghost" onClick={() => setFields((current) => current.filter((_, position) => position !== index))}>Quitar dato</Button>
                        </div> : <Input value={field.label} readOnly disabled aria-label={field.label} />}
                        <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.enabled} disabled={isLocked || (field.valueType === "file" && !field.enabled)} onCheckedChange={(checked) => updateField(index, { enabled: Boolean(checked), required: checked ? field.required : false })} />Activo</label>
                        <label className="flex items-center gap-2 text-sm"><Checkbox checked={field.required} disabled={!field.enabled || isLocked} onCheckedChange={(checked) => updateField(index, { required: Boolean(checked) })} />Obligatorio</label>
                        <p className="md:col-span-3 text-xs text-muted-foreground">{field.reason}{isLocked && " Obligatorio para reuniones: no se puede desactivar."}</p>
                        {field.enabled && !showTiming && <p className="md:col-span-3 text-xs text-muted-foreground">Momento de captura fijo: al avanzar hacia la agenda. Si es opcional, no se solicitará automáticamente.</p>}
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
            })}<Button type="button" variant="outline" onClick={() => setFields((current) => {
                const taken = new Set(current.map((field) => field.customKey));
                let number = 1;
                while (taken.has(`dato_${number}`)) number += 1;
                return [...current, {
                    fieldKey: "custom", customKey: `dato_${number}`,
                    label: "", enabled: true, required: false, captureTiming: "when_scheduling", blocksEarlyFlow: false,
                    valueType: "text", choiceOptions: [], isSensitive: false,
                }];
            })}><Plus className="mr-2 h-4 w-4" />Agregar dato personalizado</Button></CardContent></Card>
            {errors.length > 0 && <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>Revisa los campos</AlertTitle><AlertDescription>{errors.join(" ")}</AlertDescription></Alert>}
            <div className="flex justify-end"><Button size="lg" disabled={mutation.isPending} onClick={submit}>{mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Guardar datos del lead</Button></div>
        </div>
    );
};
