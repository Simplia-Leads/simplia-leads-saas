import { useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Eye, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
    MARKETING_TEMPLATE_VARIABLES,
    detectUsedVariables,
    findUnknownPlaceholders,
    interpolateMarketingTemplate,
    sampleMarketingContact,
    variableToken,
} from "@/domain/marketing/templateVariables";
import { createTemplate, updateTemplate, type TemplateRow } from "@/infrastructure/supabase/MarketingClient";

interface TemplateEditorDialogProps {
    template: TemplateRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSaved: () => void;
}

/**
 * Editor de plantillas de Marketing.
 *
 * Sustituye al diálogo anterior, que tenía dos problemas reales:
 * (1) un campo de texto libre "Variables disponibles" que no afectaba al
 * envío en absoluto — la sustitución siempre fueron cuatro tokens fijos, así
 * que escribir `nombre` ahí daba una falsa sensación de haber configurado
 * algo; y (2) ninguna forma de ver el correo antes de mandarlo, con lo que un
 * `{{ firstName }}` con espacios (que NO se sustituye) solo se descubría
 * cuando ya había salido al cliente.
 *
 * Ahora las variables son un catálogo cerrado que se inserta con un clic en
 * la posición del cursor, la lista guardada se DERIVA del contenido, y
 * cualquier `{{...}}` que el motor no vaya a sustituir se avisa antes de
 * guardar.
 */
export const TemplateEditorDialog = ({ template, open, onOpenChange, onSaved }: TemplateEditorDialogProps) => {
    const isEdit = template !== null;
    const [name, setName] = useState(template?.name ?? "");
    const [subject, setSubject] = useState(template?.subject ?? "");
    const [htmlBody, setHtmlBody] = useState(template?.html_body ?? "");
    const [isActive, setIsActive] = useState(template?.is_active ?? true);
    const [tab, setTab] = useState<"edit" | "preview">("edit");

    const subjectRef = useRef<HTMLInputElement>(null);
    const bodyRef = useRef<HTMLTextAreaElement>(null);
    // Cuál de los dos campos tocó el usuario por última vez: es lo que decide
    // dónde cae la variable al pulsar su chip. Sin esto habría que duplicar
    // los botones para asunto y cuerpo.
    const [lastFocused, setLastFocused] = useState<"subject" | "body">("body");

    const sampleContact = useMemo(() => sampleMarketingContact(), []);
    const unknownPlaceholders = useMemo(
        () => findUnknownPlaceholders(`${subject}\n${htmlBody}`),
        [subject, htmlBody],
    );
    const usedVariables = useMemo(() => detectUsedVariables(subject, htmlBody), [subject, htmlBody]);
    const previewSubject = useMemo(() => interpolateMarketingTemplate(subject, sampleContact), [subject, sampleContact]);
    const previewHtml = useMemo(() => interpolateMarketingTemplate(htmlBody, sampleContact), [htmlBody, sampleContact]);

    const insertVariable = (key: string) => {
        const token = variableToken(key);
        if (lastFocused === "subject") {
            const element = subjectRef.current;
            const start = element?.selectionStart ?? subject.length;
            const end = element?.selectionEnd ?? subject.length;
            setSubject(`${subject.slice(0, start)}${token}${subject.slice(end)}`);
            requestAnimationFrame(() => {
                element?.focus();
                element?.setSelectionRange(start + token.length, start + token.length);
            });
            return;
        }
        const element = bodyRef.current;
        const start = element?.selectionStart ?? htmlBody.length;
        const end = element?.selectionEnd ?? htmlBody.length;
        setHtmlBody(`${htmlBody.slice(0, start)}${token}${htmlBody.slice(end)}`);
        requestAnimationFrame(() => {
            element?.focus();
            element?.setSelectionRange(start + token.length, start + token.length);
        });
    };

    const mutation = useMutation({
        mutationFn: (): Promise<unknown> => (isEdit
            ? updateTemplate(template.id, { name, subject, htmlBody, isActive })
            : createTemplate({ name, subject, htmlBody })),
        onSuccess: () => {
            toast.success(isEdit ? "Plantilla actualizada" : "Plantilla creada");
            onOpenChange(false);
            onSaved();
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "No se pudo guardar la plantilla."),
    });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!mutation.isPending) onOpenChange(next); }}>
            <DialogContent className="flex max-h-[92dvh] flex-col sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{isEdit ? "Editar plantilla" : "Nueva plantilla"}</DialogTitle>
                    <DialogDescription>
                        Escribe el correo y pulsa una variable para insertarla donde tengas el cursor. Se reemplaza por el dato de cada contacto al enviar.
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
                    <div className="space-y-2">
                        <Label htmlFor="template-name">Nombre interno</Label>
                        <Input
                            id="template-name"
                            value={name}
                            placeholder="Boletín de septiembre"
                            onChange={(event) => setName(event.target.value)}
                            disabled={mutation.isPending}
                        />
                        <p className="text-xs text-muted-foreground">Solo lo ves tú en esta lista. El cliente nunca lo lee.</p>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/40 p-3">
                        <p className="mb-2 text-xs font-medium">Variables de personalización</p>
                        <div className="flex flex-wrap gap-2">
                            {MARKETING_TEMPLATE_VARIABLES.map((variable) => (
                                <Button
                                    key={variable.key}
                                    type="button"
                                    size="sm"
                                    variant={usedVariables.includes(variable.key) ? "default" : "outline"}
                                    className="h-7 font-mono text-[11px]"
                                    disabled={mutation.isPending}
                                    title={`${variable.label} — ${variable.emptyBehaviour}`}
                                    onClick={() => insertVariable(variable.key)}
                                >
                                    {variableToken(variable.key)}
                                </Button>
                            ))}
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                            Se insertan en {lastFocused === "subject" ? "el asunto" : "el cuerpo"} (el último campo donde escribiste).
                            El nombre va tal cual, sin espacios y respetando mayúsculas: <span className="font-mono">{"{{firstName}}"}</span> funciona,{" "}
                            <span className="font-mono">{"{{ firstName }}"}</span> no.
                        </p>
                    </div>

                    {unknownPlaceholders.length > 0 && (
                        <Alert variant="destructive">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertTitle>Hay variables que no existen</AlertTitle>
                            <AlertDescription>
                                <p className="mb-1">Esto se enviaría tal cual, con las llaves visibles, al cliente:</p>
                                <div className="flex flex-wrap gap-1">
                                    {unknownPlaceholders.map((placeholder) => (
                                        <Badge key={placeholder} variant="outline" className="font-mono text-[10px]">{`{{${placeholder}}}`}</Badge>
                                    ))}
                                </div>
                            </AlertDescription>
                        </Alert>
                    )}

                    <Tabs value={tab} onValueChange={(value) => setTab(value as "edit" | "preview")}>
                        <TabsList className="h-auto">
                            <TabsTrigger value="edit"><Pencil className="mr-1.5 h-3.5 w-3.5" />Editar</TabsTrigger>
                            <TabsTrigger value="preview"><Eye className="mr-1.5 h-3.5 w-3.5" />Previsualizar</TabsTrigger>
                        </TabsList>

                        <TabsContent value="edit" className="space-y-3 pt-3">
                            <div className="space-y-2">
                                <Label htmlFor="template-subject">Asunto</Label>
                                <Input
                                    id="template-subject"
                                    ref={subjectRef}
                                    value={subject}
                                    placeholder="{{firstName}}, una novedad de SimpliaLeads"
                                    onFocus={() => setLastFocused("subject")}
                                    onChange={(event) => setSubject(event.target.value)}
                                    disabled={mutation.isPending}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="template-html">Cuerpo (HTML)</Label>
                                <Textarea
                                    id="template-html"
                                    ref={bodyRef}
                                    rows={14}
                                    className="font-mono text-xs"
                                    value={htmlBody}
                                    onFocus={() => setLastFocused("body")}
                                    onChange={(event) => setHtmlBody(event.target.value)}
                                    disabled={mutation.isPending}
                                />
                            </div>
                        </TabsContent>

                        <TabsContent value="preview" className="space-y-3 pt-3">
                            <div className="rounded-lg border border-border">
                                <div className="border-b border-border bg-muted/40 px-4 py-2.5">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Asunto</p>
                                    <p className="text-sm font-medium">{previewSubject || <span className="text-muted-foreground">(vacío)</span>}</p>
                                </div>
                                {/* En un iframe con sandbox: el HTML de la plantilla es
                                    contenido arbitrario y no debe poder tocar el DOM
                                    de /admin ni ejecutar scripts en su origen. */}
                                <iframe
                                    title="Previsualización del correo"
                                    sandbox=""
                                    className="h-[320px] w-full rounded-b-lg bg-white"
                                    srcDoc={previewHtml}
                                />
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Datos de ejemplo: {MARKETING_TEMPLATE_VARIABLES.map((variable) => `${variableToken(variable.key)} → ${variable.sample}`).join(" · ")}.
                                Cada contacto recibe los suyos; si le falta el dato, esa variable queda vacía.
                            </p>
                        </TabsContent>
                    </Tabs>

                    {isEdit && (
                        <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                            <div>
                                <Label htmlFor="template-active">Activa</Label>
                                <p className="text-xs text-muted-foreground">Una plantilla inactiva no se puede usar en campañas nuevas.</p>
                            </div>
                            <Switch id="template-active" checked={isActive} onCheckedChange={setIsActive} disabled={mutation.isPending} />
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button variant="outline" disabled={mutation.isPending} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button
                        disabled={!name.trim() || !subject.trim() || !htmlBody.trim() || mutation.isPending}
                        onClick={() => mutation.mutate()}
                    >
                        {mutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        Guardar
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default TemplateEditorDialog;
