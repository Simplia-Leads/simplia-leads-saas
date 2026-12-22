import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, MapPin, Save } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type BreAgendaConfigV1, type OnboardingBreProjectV1 } from "@/features/onboarding-bre/domain/types";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { OPERATIONAL_INFO_SEALS, WEEKDAY_LABELS, emptyAgendaConfig, inferIanaTimezoneFromContext, validateAgendaConfig } from "@/features/onboarding-bre/model/onboardingBreModel";
import { projectKey, LoadingOverlay, toSpanishError, CAPACITY_OPTIONS, MEETING_DURATION_OPTIONS, InfoSeal } from "@/features/onboarding-bre/ui/shared/wizardShared";
import { useStepDraft } from "@/features/onboarding-bre/ui/shared/useStepDraft";
import { useSubStep } from "@/features/onboarding-bre/ui/shared/useSubStep";
import { AGENDA_SUB_STEPS, AgendaRulesEditor } from "@/shared/ui/onboarding/AgendaRulesEditor";
import { StepFrame, draftStateOf } from "@/features/onboarding-bre/ui/shared/StepFrame";
import { AgendaDayPreview } from "@/shared/ui/onboarding/examples/AgendaDayPreview";
import { SubStepNav } from "@/shared/ui/onboarding/SubStepNav";
import { WeeklyScheduleEditor } from "@/shared/ui/forms/WeeklyScheduleEditor";

const MEETING_SUB_STEPS = AGENDA_SUB_STEPS;

export const AgendaStep = ({ project, onSaved }: { project: OnboardingBreProjectV1; onSaved: () => void }) => {
    const queryClient = useQueryClient();
    const isAppointments = project.operationalObjective?.objective === "appointments";
    const inferredTimezone = useMemo(() => inferIanaTimezoneFromContext(project.contextFields), [project.contextFields]);
    const draft = useStepDraft<BreAgendaConfigV1>(project.id, "agenda", {
        ...emptyAgendaConfig(),
        timezone: inferredTimezone,
        ...(project.agendaConfig || {}),
    });
    const agenda = draft.value;
    const setAgenda = draft.setValue;
    const sub = useSubStep(MEETING_SUB_STEPS);
    const [errors, setErrors] = useState<string[]>([]);
    useEffect(() => {
        if (!project.agendaConfig && !isAppointments && !agenda.timezone) {
            setAgenda((current) => ({ ...current, timezone: inferredTimezone }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inferredTimezone, isAppointments, project.agendaConfig]);

    // Same normalization as before the redesign: appointments take their hours
    // from each location, so duration and weekly hours are not theirs to save.
    const agendaToSave = (): BreAgendaConfigV1 => isAppointments
        ? { ...agenda, timezone: agenda.timezone || inferredTimezone, durationMinutes: 0, weeklyHours: emptyAgendaConfig().weeklyHours }
        : { ...agenda, timezone: agenda.timezone.trim() };

    const mutation = useMutation({
        mutationFn: () => onboardingBreApiClient.saveAgendaConfig({ projectId: project.id, agenda: agendaToSave() }),
        onSuccess: (updated) => {
            draft.markSaved();
            queryClient.setQueryData(projectKey(project.id), updated);
            toast.success("Reglas de tiempo guardadas");
            onSaved();
        },
        onError: (error) => toast.error(toSpanishError(error.message)),
    });
    const submit = () => {
        const nextErrors = validateAgendaConfig(agendaToSave(), project.operationalObjective?.objective);
        setErrors(nextErrors);
        if (!nextErrors.length) mutation.mutate();
    };

    return (
        <StepFrame
            draft={draftStateOf(draft)}
            copy={isAppointments ? undefined : {
                title: "¿Cuándo puedes tener reuniones?",
                purpose: "Elige tus días y horas, cuánto dura cada reunión y cada cuánto puede empezar una, para que tu asistente solo ofrezca horas en las que de verdad puedes atender.",
                example: "Lunes a viernes de 9:00 a 17:00, reuniones de 30 minutos que empiezan cada 30 minutos, zona horaria America/Guayaquil.",
            }}
        >
            {mutation.isPending && <LoadingOverlay />}
            <AgendaRulesEditor
                agenda={agenda}
                onChange={setAgenda}
                isAppointments={isAppointments}
                weekdayLabels={WEEKDAY_LABELS}
                infoSeal={OPERATIONAL_INFO_SEALS.agenda}
                errors={errors}
                sub={sub.current}
                onSubChange={sub.go}
                saving={mutation.isPending}
                onSubmit={submit}
                saveLabel="Guardar mis reglas de tiempo"
            />
        </StepFrame>
    );
};
