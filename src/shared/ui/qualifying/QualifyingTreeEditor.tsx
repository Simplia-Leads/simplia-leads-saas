import { useState } from "react";
import { ArrowRight, ChevronDown, ChevronRight, Maximize2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { QualifyingMapDiagram } from "./QualifyingMapDiagram";

/**
 * Editor del árbol de preguntas filtro.
 *
 * Deliberadamente aburrido: una lista de tarjetas-pregunta y, en cada opción, un
 * desplegable "¿y después?". El mapa de lectura muestra nodos y flechas, sin
 * imponer arrastrar-y-soltar en el editor. El árbol admite 20 nodos.
 *
 * Presentacional (vive en `shared/ui`): recibe el árbol, los errores ya
 * calculados por el dominio y los intents. Lo comparten el paso del onboarding y
 * el módulo de Ajustes.
 */

/**
 * Las variables que el árbol puede llenar Y QUE ADEMÁS SE GUARDAN. Es la misma
 * lista que `QUALIFYING_PERSISTED_CAPTURES` en el dominio: el editor vive en
 * `shared/ui` y no puede importar de `domain/`, así que se deriva el tipo de
 * aquí y la paridad la comprueba tests/features/qualifyingCapturesParity.test.mjs.
 *
 * Falta `lead_clasificacion` a propósito. La única vía de persistencia es la
 * plantilla de confirmación, que LEE EL CLIENTE, y esa variable es el fit
 * comercial A/B/C que el propio prompt marca "No mostrar al usuario": escribir
 * "Clasificación del lead: C" en la confirmación sería enseñarle al cliente
 * cómo lo puntuamos. Sigue existiendo en el dominio y en el CHECK de la tabla
 * para no romper árboles antiguos, pero ofrecerla aquí era ofrecer una captura
 * que no acaba en ninguna parte.
 */
const CAPTURE_VARIABLES = [
    { value: "producto_interes", label: "Producto de interés" },
    { value: "necesidad_principal", label: "Necesidad principal" },
    { value: "volumen_o_frecuencia", label: "Volumen o frecuencia" },
    { value: "rango_inversion", label: "Rango de inversión" },
] as const;

/**
 * El tipo admite ADEMAS `lead_clasificacion`, que el editor ya no ofrece.
 *
 * No es un descuido: un arbol guardado antes de 2026-08-24 puede tenerla, y el
 * editor tiene que poder cargarlo y guardarlo sin romperse. Lo que se retiro es
 * la posibilidad de ELEGIRLA nueva, no la de sostener la que ya existe. Si el
 * tipo se estrechara, `QualifyingTree` dejaria de ser asignable aqui y el paso
 * entero fallaria al compilar (paso el typecheck la primera vez que se intento).
 */
export type QualifyingCaptureKey =
    | (typeof CAPTURE_VARIABLES)[number]["value"]
    | "lead_clasificacion";

export interface QualifyingEditorOption {
    optionKey: string;
    label: string;
    nextQuestionKey?: string | null;
    outcome: "continue" | "qualify" | "handoff" | "disqualify" | "end_branch";
    captureVariable?: QualifyingCaptureKey | null;
    captureValue?: string | null;
}

export interface QualifyingEditorQuestion {
    nodeKey: string;
    question: string;
    isRoot: boolean;
    isRequired: boolean;
    answerKind: "single_choice" | "multi_choice" | "free_text";
    captureVariable?: QualifyingCaptureKey | null;
    nextQuestionKey?: string | null;
    completionOutcome?: "qualify" | "handoff" | "disqualify" | null;
    fallbackOutcome?: "continue" | "qualify" | "handoff" | "disqualify" | null;
    fallbackQuestionKey?: string | null;
    options: QualifyingEditorOption[];
}

export interface QualifyingEditorValue {
    config: { enabled: boolean; maxQuestionsPerConversation: number; askAllQuestions?: boolean };
    questions: QualifyingEditorQuestion[];
}

const ANSWER_KIND_HELP: Record<QualifyingEditorQuestion["answerKind"], string> = {
    single_choice: "El asistente propone las alternativas de forma natural y el cliente elige una. Cada opción puede llevar a otra pregunta.",
    multi_choice: "El asistente acepta varias respuestas. Si llevan a ramas distintas, pregunta cuál atender primero.",
    free_text: "Sin lista: el cliente escribe con sus palabras. Úsalo cuando no puedas prever las respuestas.",
};

/**
 * Numeración real (P1..Pn) y avisos preventivos, calculados en el dominio
 * (`src/domain/bre/qualifyingWarnings.ts`) y pasados como props porque este
 * archivo vive en `shared/ui` y no puede importar de `domain/`. Los tipos se
 * declaran aquí, estructuralmente iguales a los del dominio — igual que
 * `QualifyingEditorValue` ya replica `QualifyingTree`.
 */
export interface QualifyingEditorNumbering {
    number: number;
    reachable: boolean;
}

export interface QualifyingEditorWarning {
    id: string;
    questionKey?: string;
    message: string;
}

export interface QualifyingEditorRoutePreview {
    id: string;
    steps: Array<{ nodeKey: string; question: string; answer: string }>;
    result: "qualify" | "handoff" | "disqualify";
}

interface QualifyingTreeEditorProps {
    value: QualifyingEditorValue;
    onChange: (value: QualifyingEditorValue) => void;
    /** Nombres del catálogo, para sugerir valores de `producto_interes`. */
    catalogItemNames?: string[];
    /** Numeración real por `nodeKey`. Sin ella, la tarjeta cae a la posición en la lista (comportamiento previo). */
    numbering?: Record<string, QualifyingEditorNumbering>;
    /** Avisos que no impiden guardar; los que traen `questionKey` se muestran dentro de esa tarjeta. */
    warnings?: QualifyingEditorWarning[];
    routePreviews?: { routes: QualifyingEditorRoutePreview[]; truncated: boolean };
    disabled?: boolean;
    /** The onboarding asks this on its own slide before revealing the editor. */
    showEnabledControl?: boolean;
}

/**
 * Opciones del desplegable de captura para un valor ya guardado.
 *
 * Si el arbol viene con una variable que ya no se ofrece (`lead_clasificacion`),
 * hay que seguir listandola o Radix pinta el desplegable EN BLANCO y el negocio
 * no entiende que tiene configurado. Se etiqueta para que se vea que es
 * heredada y que conviene cambiarla.
 */
const captureOptionsFor = (
    current?: QualifyingCaptureKey | null,
): Array<{ value: QualifyingCaptureKey; label: string }> => {
    const offered: Array<{ value: QualifyingCaptureKey; label: string }> =
        CAPTURE_VARIABLES.map((variable) => ({ value: variable.value, label: variable.label }));
    if (current && !offered.some((variable) => variable.value === current)) {
        offered.push({ value: current, label: `${current} (heredada, ya no se guarda)` });
    }
    return offered;
};

const NO_CAPTURE = "__sin_captura__";
const END_BRANCH = "__fin_de_rama__";
const QUALIFY = "__califica__";
const HANDOFF = "__deriva__";
const DISQUALIFY = "__descalifica__";

/**
 * Clave única dentro de su ámbito; el sufijo evita chocar con una existente.
 *
 * Las claves se asignan AL CREAR y no se vuelven a tocar. Antes se derivaban del
 * texto en cada pulsación, y como la tarjeta se renderiza con `key={nodeKey}`,
 * cada letra cambiaba la `key`, React desmontaba la tarjeta entera y el cursor
 * saltaba fuera del input: había que volver a hacer clic por cada carácter. El
 * mismo renombrado silencioso dejaba colgando las aristas `nextQuestionKey` de
 * otras preguntas que ya apuntaban a la vieja clave. La clave es interna —no
 * aparece en el prompt, que numera P1..Pn— así que congelarla no cuesta nada.
 */
const uniqueKey = (base: string, taken: Set<string>): string => {
    let candidate = base;
    let suffix = 2;
    while (taken.has(candidate)) {
        candidate = `${base}_${suffix}`.slice(0, 40);
        suffix += 1;
    }
    return candidate;
};

export const QualifyingTreeEditor = ({ value, onChange, catalogItemNames = [], numbering, warnings, disabled, showEnabledControl = true }: QualifyingTreeEditorProps) => {
    const { config, questions } = value;
    const [expandedKeys, setExpandedKeys] = useState<Set<string>>(
        () => new Set(questions.filter((question) => question.isRoot).map((question) => question.nodeKey)),
    );
    const [mapOpen, setMapOpen] = useState(false);
    const orderedQuestions = questions.map((question, index) => ({ question, index }))
        .sort((left, right) => (numbering?.[left.question.nodeKey]?.number ?? left.index + 1)
            - (numbering?.[right.question.nodeKey]?.number ?? right.index + 1));
    const toggleExpanded = (nodeKey: string) => setExpandedKeys((current) => {
        const next = new Set(current);
        if (next.has(nodeKey)) next.delete(nodeKey);
        else next.add(nodeKey);
        return next;
    });

    const update = (patch: Partial<QualifyingEditorValue>) => onChange({ ...value, ...patch });

    const updateQuestion = (index: number, patch: Partial<QualifyingEditorQuestion>) => {
        update({ questions: questions.map((question, position) => (position === index ? { ...question, ...patch } : question)) });
    };

    const updateOption = (questionIndex: number, optionIndex: number, patch: Partial<QualifyingEditorOption>) => {
        updateQuestion(questionIndex, {
            options: questions[questionIndex].options.map((option, position) =>
                position === optionIndex ? { ...option, ...patch } : option),
        });
    };

    const addQuestion = () => {
        const taken = new Set(questions.map((question) => question.nodeKey));
        const nodeKey = uniqueKey(`pregunta_${questions.length + 1}`, taken);
        setExpandedKeys((current) => new Set([...current, nodeKey]));
        update({
            questions: [...questions, {
                nodeKey,
                question: "",
                // La primera pregunta que se crea es la raíz: sin raíz el árbol
                // no valida, y pedirlo como un paso aparte sobra.
                isRoot: questions.length === 0,
                isRequired: true,
                answerKind: "single_choice",
                options: [
                    { optionKey: "opcion_1", label: "", outcome: "handoff" },
                    { optionKey: "opcion_2", label: "", outcome: "handoff" },
                ],
            }],
        });
    };

    const removeQuestion = (index: number) => {
        const removed = questions[index];
        const remaining = questions.filter((_, position) => position !== index)
            // Un destino borrado deriva para revisión; nunca califica por accidente.
            .map((question) => ({
                ...question,
                nextQuestionKey: question.nextQuestionKey === removed.nodeKey ? null : question.nextQuestionKey,
                fallbackQuestionKey: question.fallbackQuestionKey === removed.nodeKey ? null : question.fallbackQuestionKey,
                fallbackOutcome: question.fallbackQuestionKey === removed.nodeKey ? "handoff" as const : question.fallbackOutcome,
                completionOutcome: question.nextQuestionKey === removed.nodeKey ? "handoff" as const : question.completionOutcome,
                options: question.options.map((option) => option.nextQuestionKey === removed.nodeKey
                    ? { ...option, nextQuestionKey: null, outcome: "handoff" as const }
                    : option),
            }));
        // Si se borró la raíz, la primera que quede toma el relevo.
        if (removed.isRoot && remaining.length && !remaining.some((question) => question.isRoot)) {
            remaining[0] = { ...remaining[0], isRoot: true };
        }
        update({ questions: remaining });
    };

    const setRoot = (index: number) => {
        update({ questions: questions.map((question, position) => ({ ...question, isRoot: position === index })) });
    };

    const destinationValue = (option: QualifyingEditorOption): string => {
        if (option.outcome === "qualify") return QUALIFY;
        if (option.outcome === "handoff") return HANDOFF;
        if (option.outcome === "disqualify") return DISQUALIFY;
        if (option.outcome === "continue" && option.nextQuestionKey) return option.nextQuestionKey;
        return END_BRANCH;
    };

    const applyDestination = (questionIndex: number, optionIndex: number, selected: string) => {
        if (selected === END_BRANCH) {
            updateOption(questionIndex, optionIndex, { outcome: "end_branch", nextQuestionKey: null });
            return;
        }
        if (selected === QUALIFY || selected === HANDOFF) {
            updateOption(questionIndex, optionIndex, { outcome: selected === QUALIFY ? "qualify" : "handoff", nextQuestionKey: null });
            return;
        }
        if (selected === DISQUALIFY) {
            updateOption(questionIndex, optionIndex, { outcome: "disqualify", nextQuestionKey: null });
            return;
        }
        updateOption(questionIndex, optionIndex, { outcome: "continue", nextQuestionKey: selected });
    };

    return (
        <div className="space-y-6">
            {showEnabledControl && <div className="flex items-start justify-between gap-4 rounded-lg border border-[#DFDDED] bg-white p-4">
                <div>
                    <Label className="text-base font-semibold text-[#071D4F]">¿Quieres que el asistente haga preguntas filtro?</Label>
                    <p className="mt-1 text-sm text-[#5F6F8C]">
                        Definen si el lead encaja y cuál es el siguiente paso. El asistente empieza en la primera
                        pregunta y sigue solo las flechas de las respuestas. Nombre, teléfono y correo se configuran
                        en Datos del lead.
                    </p>
                </div>
                <Switch
                    checked={config.enabled}
                    disabled={disabled}
                    onCheckedChange={(enabled) => update({ config: { ...config, enabled } })}
                />
            </div>}

            {config.enabled ? (
                <>
                    <p className="text-sm text-[#5F6F8C]">
                        Las tarjetas conservan el orden P1, P2… en que las creaste. El recorrido del cliente depende
                        de las flechas de cada respuesta: puede saltar de P1 a P3 sin hacer P2. Abre una pregunta con
                        la flecha para editarla y conecta cada pregunta nueva con la rama que corresponda.
                    </p>
                    <div className="space-y-4">
                        {orderedQuestions.map(({ question, index: questionIndex }) => {
                            const entry = numbering?.[question.nodeKey];
                            const questionWarnings = warnings?.filter((warning) => warning.questionKey === question.nodeKey) ?? [];
                            const expanded = expandedKeys.has(question.nodeKey);
                            return (
                            <Card key={question.nodeKey} className="border-[#DFDDED]">
                                <CardContent className="space-y-4 pt-6">
                                    <div className="flex items-center gap-2">
                                        <Button type="button" variant="ghost" size="icon" aria-label={`${expanded ? "Cerrar" : "Abrir"} ${question.question || `pregunta ${entry?.number ?? questionIndex + 1}`}`} aria-expanded={expanded} onClick={() => toggleExpanded(question.nodeKey)}>
                                            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                                        </Button>
                                        <Badge variant={entry && !entry.reachable ? "destructive" : question.isRoot ? "default" : "outline"}>
                                            {question.isRoot
                                                ? "Pregunta 1 · inicio"
                                                : entry
                                                    ? (entry.reachable ? `Pregunta ${entry.number}` : "No alcanzable")
                                                    : `Pregunta ${questionIndex + 1}`}
                                        </Badge>
                                        <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium text-[#071D4F]" onClick={() => toggleExpanded(question.nodeKey)}>
                                            {question.question || "Pregunta sin texto"}
                                        </button>
                                        {!question.isRoot ? (
                                            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setRoot(questionIndex)}>
                                                Hacer que sea la primera
                                            </Button>
                                        ) : null}
                                        <div className="ml-auto">
                                            <Button
                                                type="button" variant="ghost" size="sm" disabled={disabled}
                                                className="text-destructive hover:text-destructive"
                                                aria-label={`Eliminar ${question.question || `pregunta ${entry?.number ?? questionIndex + 1}`}`}
                                                onClick={() => removeQuestion(questionIndex)}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    {expanded && <div className="space-y-4">
                                    {questionWarnings.length > 0 ? (
                                        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                            {questionWarnings.map((warning) => <p key={warning.id}>{warning.message}</p>)}
                                        </div>
                                    ) : null}

                                    <div className="space-y-2">
                                        <Label>Pregunta</Label>
                                            <p className="text-xs text-[#5F6F8C]">Ejemplo: «¿Qué tipo de cobertura necesita?»; evita pedir nombre, correo o teléfono aquí. Puedes usar emojis en la pregunta y en las opciones («🚗 Vehicular»): se quitan solo si en Estilo eliges «No usar emojis», y el cliente puede responder con el texto, el número o el emoji.</p>
                                        <Input
                                            value={question.question}
                                            disabled={disabled}
                                            placeholder="Ej. ¿Qué tipo de seguro estás buscando?"
                                            // Solo el texto: la clave interna se fijó al crear la
                                            // pregunta y no se toca (ver `uniqueKey`).
                                            onChange={(event) => updateQuestion(questionIndex, { question: event.target.value })}
                                        />
                                    </div>

                                    <div className="space-y-4">
                                        {/* Todas las preguntas filtro son previas al agendamiento —para
                                            eso existen—, así que "obligatoria antes de agendar" no
                                            distinguía nada. Lo que de verdad hay que decidir es qué pasa
                                            cuando el cliente responde algo que no encaja. */}
                                        <div className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3">
                                            <div className="flex items-start gap-2">
                                                <Checkbox
                                                    id={`required-${question.nodeKey}`}
                                                    className="mt-0.5"
                                                    checked={question.isRequired}
                                                    disabled={disabled}
                                                    onCheckedChange={(checked) => updateQuestion(questionIndex, {
                                                        isRequired: checked === true,
                                                        fallbackOutcome: checked === true ? null : (question.fallbackOutcome || "handoff"),
                                                    })}
                                                />
                                                <div>
                                                    <Label htmlFor={`required-${question.nodeKey}`} className="text-sm font-medium">
                                                        Bloqueante si no responde ni escoge una de las opciones
                                                    </Label>
                                                    <p className="mt-1 text-xs text-[#5F6F8C]">
                                                        {question.isRequired
                                                            ? "Si no hay respuesta clara, reformula una vez. Un segundo intento fallido deriva a una persona y pausa la agenda."
                                                            : "Si no hay respuesta clara, sigue la salida «sin respuesta» configurada abajo."}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <Label className="text-sm font-normal">Tipo de respuesta</Label>
                                            <Select
                                                value={question.answerKind}
                                                disabled={disabled}
                                                onValueChange={(selected) => updateQuestion(questionIndex, {
                                                    answerKind: selected as QualifyingEditorQuestion["answerKind"],
                                                    // Cambiar de tipo reubica dónde vive la captura y la
                                                    // continuación, así que se limpia lo que ya no aplica.
                                                    options: selected === "free_text" ? [] : (question.options.length ? question.options : [
                                                        { optionKey: "opcion_1", label: "", outcome: "handoff" },
                                                        { optionKey: "opcion_2", label: "", outcome: "handoff" },
                                                    ]),
                                                    captureVariable: selected === "free_text" ? question.captureVariable : null,
                                                    nextQuestionKey: selected === "free_text" ? question.nextQuestionKey : null,
                                                    completionOutcome: selected === "free_text" ? (question.completionOutcome || "handoff") : null,
                                                })}
                                            >
                                                <SelectTrigger className="w-full md:w-80"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="single_choice">Opciones · elige UNA</SelectItem>
                                                    <SelectItem value="multi_choice">Opciones · puede elegir VARIAS</SelectItem>
                                                    <SelectItem value="free_text">Respuesta libre · escribe lo que quiera</SelectItem>
                                                </SelectContent>
                                            </Select>
                                            <p className="text-xs text-[#5F6F8C]">{ANSWER_KIND_HELP[question.answerKind]}</p>
                                        </div>
                                    </div>

                                    {question.answerKind === "free_text" ? (
                                        <div className="grid gap-4 md:grid-cols-2">
                                            <div className="space-y-2">
                                                <Label>Guardar esta respuesta comercial como</Label>
                                                <Select
                                                    value={question.captureVariable || NO_CAPTURE}
                                                    disabled={disabled}
                                                    onValueChange={(selected) => updateQuestion(questionIndex, {
                                                        captureVariable: selected === NO_CAPTURE ? null : (selected as QualifyingCaptureKey),
                                                    })}
                                                >
                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value={NO_CAPTURE}>No guardar en la ficha</SelectItem>
                                                        {captureOptionsFor(question.captureVariable).map((variable) => (
                                                            <SelectItem key={variable.value} value={variable.value}>{variable.label}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-2">
                                                <Label>¿Y después?</Label>
                                                <Select
                                                    value={question.nextQuestionKey || (
                                                        question.completionOutcome === "qualify" ? QUALIFY
                                                            : question.completionOutcome === "disqualify" ? DISQUALIFY : HANDOFF
                                                    )}
                                                    disabled={disabled}
                                                    onValueChange={(selected) => updateQuestion(questionIndex, {
                                                        nextQuestionKey: selected === QUALIFY || selected === HANDOFF || selected === DISQUALIFY ? null : selected,
                                                        completionOutcome: selected === QUALIFY ? "qualify"
                                                            : selected === DISQUALIFY ? "disqualify"
                                                                : selected === HANDOFF ? "handoff" : null,
                                                    })}
                                                >
                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value={QUALIFY}>Puede continuar hacia la agenda</SelectItem>
                                                        <SelectItem value={HANDOFF}>Pasa al equipo humano</SelectItem>
                                                        <SelectItem value={DISQUALIFY}>No aplica</SelectItem>
                                                        {questions.filter((_, position) => position !== questionIndex).map((target) => (
                                                            <SelectItem key={target.nodeKey} value={target.nodeKey}>
                                                                Ir a: {target.question || target.nodeKey}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-3">
                                            <Label>Opciones de respuesta</Label>
                                            {question.options.map((option, optionIndex) => (
                                                // `optionKey` es estable y único dentro de la pregunta;
                                                // con `key={optionIndex}`, quitar una opción intermedia
                                                // reasignaba los valores a la fila equivocada.
                                                <div key={option.optionKey} className="rounded-lg border border-[#DFDDED] p-3">
                                                    <div className="flex items-center gap-2 pb-2 text-xs font-medium text-[#5F6F8C]">
                                                        {/* El número sirve para ordenar el editor, no se muestra al cliente. */}
                                                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#EFECFB] text-[#773AFB]">
                                                            {optionIndex + 1}
                                                        </span>
                                                        <span>El cliente verá la alternativa en lenguaje natural. También se aceptan números si los escribe espontáneamente.</span>
                                                    </div>
                                                    <div className="grid gap-3 md:grid-cols-[1fr,auto,1fr]">
                                                        <Input
                                                            value={option.label}
                                                            disabled={disabled}
                                                            placeholder={`Ej. opción ${optionIndex + 1}`}
                                                            // Igual que la pregunta: `optionKey` se fija al
                                                            // crear la opción. Derivarlo del texto llegó a
                                                            // producir dos opciones con la misma clave
                                                            // («Seguro de vida» / «Seguro de vida grupal»
                                                            // se recortan al mismo slug de 40 caracteres).
                                                            onChange={(event) => updateOption(questionIndex, optionIndex, { label: event.target.value })}
                                                        />
                                                        <ArrowRight className="hidden h-4 w-4 self-center text-[#5F6F8C] md:block" />
                                                        <Select
                                                            value={destinationValue(option)}
                                                            disabled={disabled}
                                                            onValueChange={(selected) => applyDestination(questionIndex, optionIndex, selected)}
                                                        >
                                                            <SelectTrigger><SelectValue /></SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value={QUALIFY}>Puede continuar hacia la agenda</SelectItem>
                                                                <SelectItem value={HANDOFF}>Pasa al equipo humano</SelectItem>
                                                                <SelectItem value={DISQUALIFY}>No aplica: no ofrecer agenda</SelectItem>
                                                                {option.outcome === "end_branch" ? <SelectItem value={END_BRANCH}>Fin antiguo: derivar hasta revisión</SelectItem> : null}
                                                                {questions.filter((_, position) => position !== questionIndex).map((target) => (
                                                                    <SelectItem key={target.nodeKey} value={target.nodeKey}>
                                                                        Ir a: {target.question || target.nodeKey}
                                                                    </SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>

                                                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                                                        <Select
                                                            value={option.captureVariable || NO_CAPTURE}
                                                            disabled={disabled}
                                                            onValueChange={(selected) => updateOption(questionIndex, optionIndex, {
                                                                captureVariable: selected === NO_CAPTURE ? null : (selected as QualifyingCaptureKey),
                                                                captureValue: selected === NO_CAPTURE ? null : (option.captureValue || option.label),
                                                            })}
                                                        >
                                                            <SelectTrigger><SelectValue placeholder="Guardar en…" /></SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value={NO_CAPTURE}>No guardar en la ficha</SelectItem>
                                                                {captureOptionsFor(option.captureVariable).map((variable) => (
                                                                    <SelectItem key={variable.value} value={variable.value}>{variable.label}</SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                        {option.captureVariable ? (
                                                            <Input
                                                                value={option.captureValue || ""}
                                                                disabled={disabled}
                                                                list={`catalogo-${questionIndex}-${optionIndex}`}
                                                                placeholder="Valor exacto a guardar"
                                                                onChange={(event) => updateOption(questionIndex, optionIndex, { captureValue: event.target.value })}
                                                            />
                                                        ) : null}
                                                        {/* Los nombres del catálogo se ofrecen como sugerencia para
                                                            que el valor guardado coincida con lo que el negocio
                                                            realmente vende. */}
                                                        <datalist id={`catalogo-${questionIndex}-${optionIndex}`}>
                                                            {catalogItemNames.map((name) => <option key={name} value={name} />)}
                                                        </datalist>
                                                    </div>

                                                    {question.options.length > 2 ? (
                                                        <div className="mt-2 flex justify-end">
                                                            <Button
                                                                type="button" variant="ghost" size="sm" disabled={disabled}
                                                                className="text-destructive hover:text-destructive"
                                                                onClick={() => updateQuestion(questionIndex, {
                                                                    options: question.options.filter((_, position) => position !== optionIndex),
                                                                })}
                                                            >
                                                                <Trash2 className="mr-2 h-4 w-4" /> Quitar opción
                                                            </Button>
                                                        </div>
                                                    ) : null}
                                                </div>
                                            ))}

                                            {question.options.length < 8 ? (
                                                <Button
                                                    type="button" variant="outline" size="sm" disabled={disabled}
                                                    onClick={() => updateQuestion(questionIndex, {
                                                        options: [...question.options, {
                                                            // Único dentro de la pregunta: tras borrar una
                                                            // opción intermedia, `length + 1` vuelve a dar
                                                            // una clave ya usada.
                                                            optionKey: uniqueKey(
                                                                `opcion_${question.options.length + 1}`,
                                                                new Set(question.options.map((item) => item.optionKey)),
                                                            ),
                                                            label: "",
                                                            outcome: "handoff",
                                                        }],
                                                    })}
                                                >
                                                    <Plus className="mr-2 h-4 w-4" /> Agregar opción
                                                </Button>
                                            ) : null}
                                        </div>
                                    )}
                                    {!question.isRequired ? (
                                        <div className="space-y-2 rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-3">
                                            <Label>Si no hay respuesta clara</Label>
                                            <Select
                                                value={question.fallbackOutcome === "continue"
                                                    ? (question.fallbackQuestionKey || HANDOFF)
                                                    : question.fallbackOutcome === "qualify" ? QUALIFY
                                                        : question.fallbackOutcome === "disqualify" ? DISQUALIFY : HANDOFF}
                                                disabled={disabled}
                                                onValueChange={(selected) => updateQuestion(questionIndex, {
                                                    fallbackOutcome: selected === QUALIFY ? "qualify"
                                                        : selected === DISQUALIFY ? "disqualify"
                                                            : selected === HANDOFF ? "handoff" : "continue",
                                                    fallbackQuestionKey: [QUALIFY, DISQUALIFY, HANDOFF].includes(selected) ? null : selected,
                                                })}
                                            >
                                                <SelectTrigger><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value={HANDOFF}>Pasa al equipo humano</SelectItem>
                                                    <SelectItem value={DISQUALIFY}>No aplica</SelectItem>
                                                    <SelectItem value={QUALIFY}>Puede continuar hacia la agenda</SelectItem>
                                                    {questions.filter((_, position) => position !== questionIndex).map((target) => (
                                                        <SelectItem key={target.nodeKey} value={target.nodeKey}>
                                                            Ir a: {target.question || target.nodeKey}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    ) : null}
                                    </div>}
                                </CardContent>
                            </Card>
                            );
                        })}
                    </div>

                    {questions.length < 20 ? (
                        <Button type="button" variant="outline" disabled={disabled} onClick={addQuestion}>
                            <Plus className="mr-2 h-4 w-4" /> Agregar pregunta
                        </Button>
                    ) : null}

                    {questions.length ? (
                        <div className="space-y-2 rounded-lg border border-[#DFDDED] bg-white p-4">
                            <Label className="text-sm font-semibold text-[#071D4F]">¿Cuándo termina la calificación?</Label>
                            <p className="text-xs text-[#5F6F8C]">
                                Cada salida debe decir si va a otra pregunta, califica, deriva o no aplica.
                                Solo «Califica» permite la agenda automática. Una salida antigua queda en revisión humana.
                                Se hacen todas las preguntas de la rama elegida, sin un corte por cantidad.
                                Hay {questions.length} {questions.length === 1 ? "pregunta configurada" : "preguntas configuradas"} en el árbol, pero cada cliente ve solo su camino.
                            </p>
                        </div>
                    ) : null}

                    {questions.length > 0 && <div className="space-y-3 rounded-lg border border-[#DFDDED] bg-[#F5F5F8] p-4">
                        <Button type="button" variant="outline" onClick={() => setMapOpen(true)} aria-haspopup="dialog">
                            <Maximize2 className="mr-2 h-4 w-4" />Ver mapa de preguntas en grande
                        </Button>
                        <p className="text-xs text-[#5F6F8C]">Abre una vista amplia con todas las preguntas, respuestas y destinos conectados desde P1.</p>
                        <Dialog open={mapOpen} onOpenChange={setMapOpen}>
                            <DialogContent className="flex h-[calc(100vh-1rem)] max-h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-4 sm:p-6">
                                <DialogHeader className="flex-none pr-8">
                                    <DialogTitle>Mapa completo de preguntas y rutas</DialogTitle>
                                    <DialogDescription>Revisa cómo cada respuesta conduce a otra pregunta, a la agenda, al equipo humano o al cierre del flujo.</DialogDescription>
                                </DialogHeader>
                                <div className="min-h-0 flex-1 overflow-hidden">
                                    <QualifyingMapDiagram questions={questions} numbering={numbering} expanded />
                                </div>
                            </DialogContent>
                        </Dialog>
                    </div>}
                </>
            ) : null}
        </div>
    );
};
