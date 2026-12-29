import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NotifyByEmailCheckbox } from "@/shared/ui/team/NotifyByEmailCheckbox";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import {
    REDISTRIBUTION_MODE_LABEL,
    buildRedistributionPlan,
    describeRedistributionCandidate,
    formatRedistributionPreview,
    splitEvenly,
    validateRedistributionPlan,
    type RedistributionCandidate,
    type RedistributionMode,
    type RedistributionPlan,
} from "@/domain/assignment/redistribution";

const MODES: RedistributionMode[] = ["one", "even", "manual", "random"];

type RedistributeLeadsDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    advisorName: string;
    departingUserId: string;
    /** Cuántos «Leads por atender» tiene el asesor que se va. */
    total: number;
    /** Ya ordenados por recomendación (`lead_redistribution_preview`). */
    candidates: RedistributionCandidate[];
    /** El motivo que escribió el asesor, si lo pidió él. */
    requestNote?: string | null;
    loading: boolean;
    busy: boolean;
    error?: string | null;
    approveLabel?: string;
    /** «Avisarles por correo» (2026-12-26): marcada o no según Ajustes → Notificaciones. */
    notifyDefault?: boolean;
    onApprove: (plan: RedistributionPlan, note: string, notifyByEmail: boolean) => void;
    /** Solo para una solicitud del asesor; desde Equipo no hay nada que rechazar. */
    onReject?: (note: string) => void;
};

/**
 * Repartir los leads por atender de un asesor que deja de recibir leads (decisión del dueño, 2026-12-01). Lo usan
 * la revisión de una solicitud (Conversaciones) y Ajustes → Equipo al apagar a alguien.
 *
 * Presentacional: la vista previa sale de `src/domain/assignment/redistribution.ts` y el servidor vuelve a validar.
 */
export const RedistributeLeadsDialog = ({
    open,
    onOpenChange,
    advisorName,
    departingUserId,
    total,
    candidates,
    requestNote,
    loading,
    busy,
    error,
    approveLabel = "Aprobar y repartir",
    notifyDefault = true,
    onApprove,
    onReject,
}: RedistributeLeadsDialogProps) => {
    const [notify, setNotify] = useState(notifyDefault);
    useEffect(() => {
        if (open) setNotify(notifyDefault);
    }, [open, notifyDefault]);
    const [mode, setMode] = useState<RedistributionMode>("one");
    const [selected, setSelected] = useState<string[]>([]);
    const [manualCounts, setManualCounts] = useState<Record<string, number>>({});
    const [note, setNote] = useState("");

    // Arranca recomendando: todo al asesor más parecido al que se va.
    useEffect(() => {
        if (!open) return;
        setMode("one");
        setSelected(candidates.length ? [candidates[0].userId] : []);
        setManualCounts(candidates.length ? { [candidates[0].userId]: total } : {});
        setNote("");
    }, [open, candidates, total]);

    // `selected` en el orden de la recomendación: el resto del reparto parejo va a los primeros.
    const orderedSelected = useMemo(
        () => candidates.map((candidate) => candidate.userId).filter((userId) => selected.includes(userId)),
        [candidates, selected],
    );
    const plan = useMemo(
        () => buildRedistributionPlan(mode, total, orderedSelected, manualCounts),
        [mode, total, orderedSelected, manualCounts],
    );
    const validation = validateRedistributionPlan(plan, total, departingUserId);
    const nameOf = (userId: string) => candidates.find((candidate) => candidate.userId === userId)?.name ?? "Asesor";
    const noCandidates = total > 0 && candidates.length === 0;

    const toggle = (userId: string, checked: boolean) => {
        if (mode === "one") {
            setSelected(checked ? [userId] : []);
            return;
        }
        setSelected((current) => (checked ? [...current, userId] : current.filter((id) => id !== userId)));
        if (mode === "manual" && checked && manualCounts[userId] === undefined) {
            setManualCounts((current) => ({ ...current, [userId]: 0 }));
        }
    };

    const changeMode = (next: RedistributionMode) => {
        setMode(next);
        if (next === "one") setSelected((current) => current.slice(0, 1));
        if (next === "manual") {
            // Punto de partida razonable: lo parejo entre los ya elegidos, para que solo haya que ajustar.
            const base = splitEvenly(total, orderedSelected.length ? orderedSelected : candidates.slice(0, 1).map((c) => c.userId));
            setSelected(base.map((target) => target.userId));
            setManualCounts(Object.fromEntries(base.map((target) => [target.userId, target.count])));
        }
    };

    const randomPool = orderedSelected.length || candidates.length;
    const preview = mode === "random"
        ? `Al azar, parejo, entre ${randomPool} ${randomPool === 1 ? "asesor" : "asesores"}.`
        : formatRedistributionPreview(plan.targets, nameOf);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:w-full">
                <DialogHeader className="shrink-0 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
                    <DialogTitle>Repartir los leads de {advisorName}</DialogTitle>
                    <DialogDescription>
                        {total === 0
                            ? `${advisorName} no tiene leads por atender: solo quedará como No disponible.`
                            : `${advisorName} tiene ${total} ${total === 1 ? "lead" : "leads"} por atender. Elige a quién pasan: desde ese momento ellos son los responsables y ${advisorName} queda como No disponible.`}
                    </DialogDescription>
                    {requestNote ? <p className="pt-1 text-sm"><span className="font-medium">Motivo:</span> {requestNote}</p> : null}
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
                    {loading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Preparando el reparto…
                        </div>
                    ) : total > 0 ? (
                        <>
                            <div role="radiogroup" aria-label="Cómo repartir" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {MODES.map((option) => (
                                    <button
                                        key={option}
                                        type="button"
                                        role="radio"
                                        aria-checked={mode === option}
                                        onClick={() => changeMode(option)}
                                        className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${mode === option ? "border-[#773AFB] bg-[#773AFB]/10 text-[#071D4F]" : "border-[#DFDDED] text-muted-foreground hover:text-foreground"}`}
                                    >
                                        {REDISTRIBUTION_MODE_LABEL[option]}
                                    </button>
                                ))}
                            </div>

                            {noCandidates ? (
                                <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                                    No hay otro asesor disponible para recibir estos leads. Prende a alguien en Ajustes → Equipo o invita a otro asesor.
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    <p className="text-xs text-muted-foreground">
                                        {mode === "random"
                                            ? "Si no eliges a nadie, se reparte al azar entre todos los asesores disponibles."
                                            : mode === "one"
                                                ? "Elige a quién pasan todos."
                                                : "Elige a varios. Arriba están los que más se parecen a quien se va: atienden los mismos productos."}
                                    </p>
                                    <ul className="divide-y rounded-lg border">
                                        {candidates.map((candidate, index) => {
                                            const checked = selected.includes(candidate.userId);
                                            return (
                                                <li key={candidate.userId} className="flex flex-wrap items-center gap-3 px-3 py-2">
                                                    <Checkbox
                                                        id={`redistribute-${candidate.userId}`}
                                                        checked={checked}
                                                        onCheckedChange={(value) => toggle(candidate.userId, value === true)}
                                                    />
                                                    <Label htmlFor={`redistribute-${candidate.userId}`} className="flex-1 cursor-pointer">
                                                        <span className="font-medium text-foreground">{candidate.name}</span>
                                                        {index === 0 && (
                                                            <Badge variant="outline" className="ml-2 gap-1 border-[#8F64F4] text-[10px] text-[#773AFB]">
                                                                <Sparkles className="h-3 w-3" />
                                                                Recomendado
                                                            </Badge>
                                                        )}
                                                        <span className="block text-xs font-normal text-muted-foreground">
                                                            {describeRedistributionCandidate(candidate)}
                                                        </span>
                                                    </Label>
                                                    {mode === "manual" && checked && (
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            max={total}
                                                            step={1}
                                                            value={manualCounts[candidate.userId] ?? 0}
                                                            onChange={(event) => setManualCounts((current) => ({
                                                                ...current,
                                                                [candidate.userId]: Math.max(0, Math.floor(Number(event.target.value) || 0)),
                                                            }))}
                                                            aria-label={`Leads para ${candidate.name}`}
                                                            className="h-8 w-20"
                                                        />
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}

                            {!noCandidates && (
                                <div className="rounded-lg border border-[#DFDDED] bg-[#F5F5F8] px-3 py-2 text-sm">
                                    <span className="font-medium text-[#071D4F]">Quedaría así: </span>
                                    {validation ? <span className="text-destructive">{validation}</span> : <span>{preview}</span>}
                                </div>
                            )}
                        </>
                    ) : null}

                    <div className="space-y-1">
                        <Label htmlFor="redistribute-note">Nota (opcional)</Label>
                        <Textarea id="redistribute-note" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
                    </div>
                    <NotifyByEmailCheckbox id="redistribute-notify" checked={notify} onCheckedChange={setNotify} disabled={busy} plural />
                    {error ? <p className="text-sm text-destructive">{error}</p> : null}
                </div>

                <DialogFooter className="shrink-0 flex-row flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-6">
                    {onReject && (
                        <Button type="button" variant="outline" className="mr-auto" disabled={busy} onClick={() => onReject(note.trim())}>
                            No aprobar
                        </Button>
                    )}
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancelar</Button>
                    <Button
                        type="button"
                        disabled={busy || loading || noCandidates || Boolean(validation)}
                        onClick={() => onApprove(plan, note.trim(), notify)}
                    >
                        {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                        {approveLabel}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
