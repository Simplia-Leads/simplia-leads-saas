import type { FlowDestination } from "@/domain/bre/qualifyingFlow";
import { DISQUALIFY_LABEL, QUALIFY_BLOCKED_SUFFIX } from "@/domain/bre/qualifyingEditor";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";

export type DestinationChoice = FlowDestination | { kind: "create" };

export type DestinationQuestionOption = {
    key: string;
    /** «Pregunta 2 — ¿Por qué valor…?» */
    label: string;
    disabled?: boolean;
    reason?: string;
};

const QUALIFY = "__agenda__";
const HANDOFF = "__humano__";
const DISQUALIFY = "__no_aplica__";
const END_BRANCH = "__fin_antiguo__";
const CREATE = "__crear__";
const QUESTION_PREFIX = "q:";

const toValue = (destination: FlowDestination): string => {
    if (destination.kind === "question") return `${QUESTION_PREFIX}${destination.questionKey}`;
    if (destination.kind === "qualify") return QUALIFY;
    if (destination.kind === "disqualify") return DISQUALIFY;
    if (destination.kind === "end_branch") return END_BRANCH;
    return HANDOFF;
};

const fromValue = (value: string): DestinationChoice => {
    if (value === CREATE) return { kind: "create" };
    if (value.startsWith(QUESTION_PREFIX)) return { kind: "question", questionKey: value.slice(QUESTION_PREFIX.length) };
    if (value === QUALIFY) return { kind: "qualify" };
    if (value === DISQUALIFY) return { kind: "disqualify" };
    if (value === END_BRANCH) return { kind: "end_branch" };
    return { kind: "handoff" };
};

/**
 * «¿Qué pasa después?» con «Crear nueva pregunta» SIEMPRE visible: antes solo
 * se listaban preguntas existentes, así que mientras se armaba la Pregunta 1
 * nadie descubría que una respuesta podía llevar a otra pregunta.
 *
 * Con un máximo de 20 preguntas basta un Select de Radix (escribir salta a la
 * opción); no hace falta un buscador aparte.
 */
export const DestinationSelect = ({
    value,
    questions,
    onChange,
    ariaLabel,
    disabled,
    objective,
    qualifyBlocked,
    describedBy,
    triggerId,
}: {
    value: FlowDestination;
    questions: DestinationQuestionOption[];
    onChange: (choice: DestinationChoice) => void;
    ariaLabel: string;
    disabled?: boolean;
    objective?: "appointments" | "meetings" | null;
    /** En citas, «Puede continuar hacia la cita» no se ofrece mientras el cliente no pase por una sede. */
    qualifyBlocked?: boolean;
    /** Id del texto que explica por qué una opción no está disponible. */
    describedBy?: string;
    triggerId?: string;
}) => {
    const booking = objective === "meetings" ? "la reunión" : objective === "appointments" ? "la cita" : "la agenda";
    return (
        <Select value={toValue(value)} onValueChange={(next) => onChange(fromValue(next))} disabled={disabled}>
            <SelectTrigger id={triggerId} aria-label={ariaLabel} aria-describedby={describedBy} className="min-h-11"><SelectValue /></SelectTrigger>
            <SelectContent>
                <SelectGroup>
                    <SelectLabel>Termina aquí</SelectLabel>
                    <SelectItem value={QUALIFY} disabled={Boolean(qualifyBlocked) && value.kind !== "qualify"}>
                        Puede continuar hacia {booking}{qualifyBlocked && value.kind !== "qualify" ? QUALIFY_BLOCKED_SUFFIX : ""}
                    </SelectItem>
                    <SelectItem value={HANDOFF}>Pasa al equipo humano</SelectItem>
                    <SelectItem value={DISQUALIFY}>{DISQUALIFY_LABEL}</SelectItem>
                    {value.kind === "end_branch" && <SelectItem value={END_BRANCH}>Fin antiguo (revisar)</SelectItem>}
                </SelectGroup>
                <SelectSeparator />
                <SelectGroup>
                    <SelectLabel>Sigue preguntando</SelectLabel>
                    <SelectItem value={CREATE}>＋ Crear nueva pregunta</SelectItem>
                    {questions.map((question) => (
                        <SelectItem key={question.key} value={`${QUESTION_PREFIX}${question.key}`} disabled={question.disabled}>
                            {question.label}{question.disabled && question.reason ? ` (${question.reason})` : ""}
                        </SelectItem>
                    ))}
                </SelectGroup>
            </SelectContent>
        </Select>
    );
};

export const destinationText = (destination: FlowDestination, questionLabel: (key: string) => string, objective?: "appointments" | "meetings" | null): string => {
    if (destination.kind === "question") return `Sigue con ${questionLabel(destination.questionKey)}`;
    if (destination.kind === "qualify") return objective === "meetings" ? "Puede continuar hacia la reunión" : objective === "appointments" ? "Puede continuar hacia la cita" : "Puede continuar hacia la agenda";
    if (destination.kind === "disqualify") return DISQUALIFY_LABEL;
    if (destination.kind === "end_branch") return "Fin antiguo: revisa a dónde va";
    return "Pasa al equipo humano";
};
