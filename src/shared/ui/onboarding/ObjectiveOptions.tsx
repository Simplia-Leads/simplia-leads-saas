import { CalendarDays, MapPin } from "lucide-react";
import { SelectableOptionCard } from "@/shared/ui/onboarding/OptionCards";

export type ObjectiveChoice = "appointments" | "meetings";

/**
 * Las dos opciones de «Qué quieres lograr», con el texto que ve el negocio. Meetings funciona con Google Meet o
 * Microsoft Teams desde 2026-09-18 (el texto del modelo de onboarding todavía dice solo Meet).
 */
export const OBJECTIVE_CHOICES: ReadonlyArray<{ value: ObjectiveChoice; label: string; description: string; next: string }> = [
    {
        value: "appointments",
        label: "Citas presenciales",
        description: "El cliente agenda y va a tu local, sede, oficina o punto de atención.",
        next: "Después defines tus horarios y, en tus preguntas, cuáles respuestas son sedes.",
    },
    {
        value: "meetings",
        label: "Reuniones online",
        description: "El cliente agenda una videollamada contigo, por Google Meet o Microsoft Teams.",
        next: "Después configuras tu horario y la duración de cada reunión.",
    },
];

/** Las dos tarjetas del objetivo: mismo componente en el onboarding y en Ajustes del asistente. */
export const ObjectiveOptionCards = ({ value, onSelect }: { value: ObjectiveChoice; onSelect: (next: ObjectiveChoice) => void }) => (
    <div className="grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Qué quieres lograr">
        {OBJECTIVE_CHOICES.map((option) => (
            <SelectableOptionCard
                key={option.value}
                selected={value === option.value}
                icon={option.value === "meetings" ? CalendarDays : MapPin}
                label={option.label}
                description={option.description}
                onClick={() => onSelect(option.value)}
            />
        ))}
    </div>
);
