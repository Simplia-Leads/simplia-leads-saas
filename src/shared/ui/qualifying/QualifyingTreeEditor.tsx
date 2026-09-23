import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

/**
 * Editor del árbol de preguntas filtro.
 *
 * Deliberadamente aburrido: una lista de tarjetas-pregunta y, en cada opción, un
 * desplegable "¿y después?". Sin lienzo ni arrastrar-y-soltar — un editor de
 * grafos es mucho más caro de construir y de usar, y el árbol tiene un tope de
 * 5 niveles y 20 nodos justamente para que no haga falta.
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
    outcome: "continue" | "end_branch" | "disqualify";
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
    options: QualifyingEditorOption[];
}

export interface QualifyingEditorValue {
    config: { enabled: boolean; maxQuestionsPerConversation: number; askAllQuestions?: boolean };
    questions: QualifyingEditorQuestion[];
}

/** Sentinela del desplegable de tope: "todas" no es un número. */
const ASK_ALL = "__todas__";

const ANSWER_KIND_HELP: Record<QualifyingEditorQuestion["answerKind"], string> = {
    single_choice: "El asistente muestra la lista numerada y el cliente elige UNA. Sirve para bifurcar: cada opción puede llevar a otra pregunta distinta.",
    multi_choice: "El asistente avisa al cliente de que puede escoger VARIAS y acepta más de una en el mismo mensaje. Úsalo para sumar intereses; si varias llevan a preguntas distintas, se sigue la primera de la lista.",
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

interface QualifyingTreeEditorProps {
    value: QualifyingEditorValue;
    onChange: (value: QualifyingEditorValue) => void;
    /** Nombres del catálogo, para sugerir valores de `producto_interes`. */
    catalogItemNames?: string[];
    /** Numeración real por `nodeKey`. Sin ella, la tarjeta cae a la posición en la lista (comportamiento previo). */
    numbering?: Record<string, QualifyingEditorNumbering>;
    /** Avisos que no impiden guardar; los que traen `questionKey` se muestran dentro de esa tarjeta. */
    warnings?: QualifyingEditorWarning[];
    disabled?: boolean;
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

export const QualifyingTreeEditor = ({ value, onChange, catalogItemNames = [], numbering, warnings, disabled }: QualifyingTreeEditorProps) => {
    const { config, questions } = value;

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
        update({
            questions: [...questions, {
                nodeKey,
                question: "",
                // La primera pregunta que se crea es la raíz: sin raíz el árbol
                // no valida, y pedirlo como un paso aparte sobra.
                isRoot: questions.length === 0,
                isRequired: false,
                answerKind: "single_choice",
                options: [
                    { optionKey: "opcion_1", label: "", outcome: "end_branch" },
                    { optionKey: "opcion_2", label: "", outcome: "end_branch" },
                ],
            }],
        });
    };

    const removeQuestion = (index: number) => {
        const removed = questions[index];
        const remaining = questions.filter((_, position) => position !== index)
            // Las aristas que apuntaban a la pregunta borrada pasan a fin de rama,
            // en vez de quedar apuntando a la nada.
            .map((question) => ({
                ...question,
                nextQuestionKey: question.nextQuestionKey === removed.nodeKey ? null : question.nextQuestionKey,
                options: question.options.map((option) => option.nextQuestionKey === removed.nodeKey
                    ? { ...option, nextQuestionKey: null, outcome: "end_branch" as const }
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
        if (option.outcome === "disqualify") return DISQUALIFY;
        if (option.outcome === "continue" && option.nextQuestionKey) return option.nextQuestionKey;
        return END_BRANCH;
    };

    const applyDestination = (questionIndex: number, optionIndex: number, selected: string) => {
        if (selected === END_BRANCH) {
            updateOption(questionIndex, optionIndex, { outcome: "end_branch", nextQuestionKey: null });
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
            <div className="flex items-start justify-between gap-4 rounded-lg border border-[#DFDDED] bg-white p-4">
                <div>
                    <Label className="text-base font-semibold text-[#071D4F]">¿Quieres que el asistente haga preguntas filtro?</Label>
                    <p className="mt-1 text-sm text-[#5F6F8C]">
                        Son preguntas de calificación antes de agendar: sirven para saber qué busca el cliente y
                        guardar esa intención. Si no las activas, el asistente agenda directamente.
                    </p>
                </div>
                <Switch
                    checked={config.enabled}
                    disabled={disabled}
                    onCheckedChange={(enabled) => update({ config: { ...config, enabled } })}
                />
            </div>

            {config.enabled ? (
                <>
                    <div className="space-y-4">
                        {questions.map((question, questionIndex) => {
                            const entry = numbering?.[question.nodeKey];
                            const questionWarnings = warnings?.filter((warning) => warning.questionKey === question.nodeKey) ?? [];
                            return (
                            <Card key={question.nodeKey} className="border-[#DFDDED]">
                                <CardContent className="space-y-4 pt-6">
                                    <div className="flex items-center gap-2">
                                        <Badge variant={entry && !entry.reachable ? "destructive" : question.isRoot ? "default" : "outline"}>
                                            {question.isRoot
                                                ? "Primera pregunta"
                                                : entry
                                                    ? (entry.reachable ? `Pregunta ${entry.number}` : "No alcanzable")
                                                    : `Pregunta ${questionIndex + 1}`}
                                        </Badge>
                                        {!question.isRoot ? (
                                            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => setRoot(questionIndex)}>
                                                Hacer que sea la primera
                                            </Button>
                                        ) : null}
                                        <div className="ml-auto">
                                            <Button
                                                type="button" variant="ghost" size="sm" disabled={disabled}
                                                className="text-destructive hover:text-destructive"
                                                onClick={() => removeQuestion(questionIndex)}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </div>
                                    </div>

                                    {questionWarnings.length > 0 ? (
                                        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                            {questionWarnings.map((warning) => <p key={warning.id}>{warning.message}</p>)}
                                        </div>
                                    ) : null}

                                    <div className="space-y-2">
                                        <Label>Pregunta</Label>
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
                                                    onCheckedChange={(checked) => updateQuestion(questionIndex, { isRequired: checked === true })}
                                                />
                                                <div>
                                                    <Label htmlFor={`required-${question.nodeKey}`} className="text-sm font-medium">
                                                        Bloqueante si no responde ni escoge una de las opciones
                                                    </Label>
                                                    <p className="mt-1 text-xs text-[#5F6F8C]">
                                                        {question.isRequired
                                                            ? "Activado: si el cliente contesta otra cosa, el asistente reformula y repite las opciones. Solo al SEGUNDO intento fallido responde con la plantilla de «no aplica» y no agenda hasta ahí — nunca se traba para siempre. Eso sí: si el tope de preguntas (más abajo) no deja llegar a esta pregunta, deja de bloquear igual."
                                                            : "Desactivado: si el cliente contesta otra cosa, el asistente da la pregunta por perdida y continúa con el agendamiento, sin volver a preguntarla."}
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
                                                        { optionKey: "opcion_1", label: "", outcome: "end_branch" },
                                                        { optionKey: "opcion_2", label: "", outcome: "end_branch" },
                                                    ]),
                                                    captureVariable: selected === "free_text" ? question.captureVariable : null,
                                                    nextQuestionKey: selected === "free_text" ? question.nextQuestionKey : null,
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
                                                <Label>Guardar la respuesta en</Label>
                                                <Select
                                                    value={question.captureVariable || NO_CAPTURE}
                                                    disabled={disabled}
                                                    onValueChange={(selected) => updateQuestion(questionIndex, {
                                                        captureVariable: selected === NO_CAPTURE ? null : (selected as QualifyingCaptureKey),
                                                    })}
                                                >
                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value={NO_CAPTURE}>No guardar</SelectItem>
                                                        {captureOptionsFor(question.captureVariable).map((variable) => (
                                                            <SelectItem key={variable.value} value={variable.value}>{variable.label}</SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="space-y-2">
                                                <Label>¿Y después?</Label>
                                                <Select
                                                    value={question.nextQuestionKey || END_BRANCH}
                                                    disabled={disabled}
                                                    onValueChange={(selected) => updateQuestion(questionIndex, {
                                                        nextQuestionKey: selected === END_BRANCH ? null : selected,
                                                    })}
                                                >
                                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value={END_BRANCH}>Continuar con el agendamiento</SelectItem>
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
                                                        {/* El número es el que verá el cliente en el chat:
                                                            el prompt numera las opciones en este mismo orden. */}
                                                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#EFECFB] text-[#773AFB]">
                                                            {optionIndex + 1}
                                                        </span>
                                                        <span>El cliente podrá responder «{optionIndex + 1}» o el texto de la opción.</span>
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
                                                                <SelectItem value={END_BRANCH}>Continuar con el agendamiento</SelectItem>
                                                                <SelectItem value={DISQUALIFY}>No aplica: no ofrecer agenda</SelectItem>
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
                                                                <SelectItem value={NO_CAPTURE}>No guardar</SelectItem>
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
                                                            outcome: "end_branch",
                                                        }],
                                                    })}
                                                >
                                                    <Plus className="mr-2 h-4 w-4" /> Agregar opción
                                                </Button>
                                            ) : null}
                                        </div>
                                    )}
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

                    {/* El tope va AL FINAL, no arriba: sus opciones dependen de
                        cuántas preguntas existan, así que arriba se elegía sobre
                        un árbol que todavía no estaba armado. */}
                    {questions.length ? (
                        <div className="space-y-2 rounded-lg border border-[#DFDDED] bg-white p-4">
                            <Label className="text-sm font-semibold text-[#071D4F]">¿Cuántas preguntas, como máximo, le hace a UN cliente en UNA conversación?</Label>
                            <p className="text-xs text-[#5F6F8C]">
                                Tienes {questions.length} {questions.length === 1 ? "pregunta configurada" : "preguntas configuradas"} en total, pero no todas se le hacen a cada
                                cliente — el asistente sigue el árbol según lo que va respondiendo. Este número es el tope: la cantidad máxima de esas
                                preguntas que le hace a una misma persona antes de continuar con el agendamiento, así falten preguntas del árbol por hacer.
                            </p>
                            <Select
                                value={config.askAllQuestions ? ASK_ALL : String(Math.min(config.maxQuestionsPerConversation, questions.length))}
                                disabled={disabled}
                                onValueChange={(selected) => update({
                                    config: selected === ASK_ALL
                                        ? { ...config, askAllQuestions: true }
                                        : { ...config, askAllQuestions: false, maxQuestionsPerConversation: Number(selected) },
                                })}
                            >
                                <SelectTrigger className="w-full md:w-80"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ASK_ALL}>Responder todas ({questions.length})</SelectItem>
                                    {Array.from({ length: questions.length }, (_, index) => index + 1).map((option) => (
                                        <SelectItem key={option} value={String(option)}>
                                            {option === 1 ? "Solo 1 pregunta" : `Hasta ${option} preguntas`}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <p className="text-xs text-[#5F6F8C]">
                                {config.askAllQuestions
                                    ? "Sin límite: el asistente hace todas las preguntas que le correspondan según el camino del árbol, sin detenerse antes. Si agregas más preguntas después, el tope sube solo — no hay que volver a configurarlo."
                                    : "El asistente se detiene en ese número y sigue con el agendamiento, aunque el árbol tuviera más preguntas por hacer. Evita que la conversación se sienta como un interrogatorio. Importante: si una pregunta marcada como \"bloqueante\" queda fuera de este tope (no le alcanzó tiempo de hacerla), esa pregunta deja de bloquear — el cliente nunca se queda trabado sin poder agendar por un tope bajo."}
                            </p>
                        </div>
                    ) : null}
                </>
            ) : null}
        </div>
    );
};
