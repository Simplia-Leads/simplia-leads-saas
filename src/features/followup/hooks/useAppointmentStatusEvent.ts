import { useCallback, useState } from "react";
import { toast } from "sonner";
import { onboardingBreApiClient } from "@/features/onboarding-bre/infrastructure/OnboardingBreApiClient";
import { friendlyErrorMessage } from "@/lib/displayCopy";

export type AppointmentStatusMark = "completed" | "no_show";

/**
 * "Citas Agendadas" ya sabe cuándo se agenda o se cancela una cita (lo
 * escribe el bot en n8n). Si el cliente realmente llegó, nadie lo sabe salvo
 * el asesor — por eso esto es un botón manual, no una detección automática.
 */
export const useAppointmentStatusEvent = () => {
    const [markingLeadId, setMarkingLeadId] = useState<number | null>(null);

    const markAppointmentStatus = useCallback(async (leadId: number, status: AppointmentStatusMark) => {
        setMarkingLeadId(leadId);
        try {
            await onboardingBreApiClient.recordAppointmentStatusEvent(leadId, status);
            toast.success(status === "completed" ? "Cita marcada como completada." : "Cita marcada como no presentado.");
        } catch (markError) {
            console.error("markAppointmentStatus failed:", markError);
            toast.error(friendlyErrorMessage("markAppointmentStatus"));
            throw markError;
        } finally {
            setMarkingLeadId(null);
        }
    }, []);

    return { markingLeadId, markAppointmentStatus };
};
