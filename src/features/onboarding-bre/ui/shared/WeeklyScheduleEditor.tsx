import { CalendarDays, Check, Copy, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type BreWeeklyHourV1 } from "@/features/onboarding-bre/domain/types";
import { WEEKDAY_LABELS } from "@/features/onboarding-bre/model/onboardingBreModel";
import { cn } from "@/lib/utils";

type DayPreset = "weekdays" | "all" | "weekend";

const enabledForPreset = (preset: DayPreset, day: BreWeeklyHourV1["day"]) => {
    if (preset === "all") return true;
    const weekend = day === "saturday" || day === "sunday";
    return preset === "weekend" ? weekend : !weekend;
};
export const WeeklyScheduleEditor = ({
    value,
    onChange,
    idPrefix,
    title = "Selecciona tus días y horarios",
    description = "Activa los días de atención y define desde qué hora hasta qué hora estás disponible.",
}: {
    value: BreWeeklyHourV1[];
    onChange: (value: BreWeeklyHourV1[]) => void;
    idPrefix: string;
    title?: string;
    description?: string;
}) => {
    const updateDay = (index: number, patch: Partial<BreWeeklyHourV1>) => {
        onChange(value.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
    };
    const applyPreset = (preset: DayPreset) => {
        onChange(value.map((item) => ({ ...item, enabled: enabledForPreset(preset, item.day) })));
    };
    const copyFirstOpenDay = () => {
        const first = value.find((item) => item.enabled);
        if (!first) return;
        onChange(value.map((item) => item.enabled
            ? { ...item, startTime: first.startTime, endTime: first.endTime }
            : item));
    };
    const enabledCount = value.filter((item) => item.enabled).length;

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-primary/15 bg-primary/[0.035] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-xl bg-primary/10 text-primary">
                        <CalendarDays className="h-5 w-5" aria-hidden />
                    </span>
                    <div>
                        <p className="font-semibold text-[#071D4F]">{title}</p>
                        <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
                    </div>
                </div>
                <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#071D4F] shadow-sm" aria-live="polite">
                    {enabledCount} {enabledCount === 1 ? "día activo" : "días activos"}
                </span>
            </div>

            <div className="flex flex-wrap items-center gap-2" aria-label="Selecciones rápidas de días">
                <span className="mr-1 text-xs font-medium text-muted-foreground">Selección rápida:</span>
                <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => applyPreset("weekdays")}>Lunes a viernes</Button>
                <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => applyPreset("all")}>Todos los días</Button>
                <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => applyPreset("weekend")}>Fin de semana</Button>
            </div>

            <div className="grid gap-2 lg:grid-cols-2">
                {value.map((item, index) => {
                    const label = WEEKDAY_LABELS[item.day];
                    const checkboxId = `${idPrefix}-${item.day}-enabled`;
                    return (
                        <div
                            key={item.day}
                            className={cn(
                                "rounded-xl border p-3 transition-colors",
                                item.enabled ? "border-primary/25 bg-primary/[0.045]" : "border-border bg-muted/20",
                            )}
                        >
                            <div className="flex min-h-9 items-center justify-between gap-3">
                                <div className="flex items-center gap-2">
                                    <Checkbox id={checkboxId} checked={item.enabled} onCheckedChange={(checked) => updateDay(index, { enabled: Boolean(checked) })} />
                                    <Label htmlFor={checkboxId} className="cursor-pointer font-semibold text-[#071D4F]">{label}</Label>
                                </div>
                                <span className={cn("flex items-center gap-1 text-xs font-medium", item.enabled ? "text-primary" : "text-muted-foreground")}>
                                    {item.enabled ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Minus className="h-3.5 w-3.5" aria-hidden />}
                                    {item.enabled ? "Atiende" : "Cerrado"}
                                </span>
                            </div>
                            {item.enabled && (
                                <div className="mt-3 grid grid-cols-2 gap-3 animate-fade-in">
                                    <div className="space-y-1.5">
                                        <Label htmlFor={`${idPrefix}-${item.day}-start`} className="text-xs text-muted-foreground">Desde</Label>
                                        <Input id={`${idPrefix}-${item.day}-start`} type="time" value={item.startTime} onChange={(event) => updateDay(index, { startTime: event.target.value })} />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor={`${idPrefix}-${item.day}-end`} className="text-xs text-muted-foreground">Hasta</Label>
                                        <Input id={`${idPrefix}-${item.day}-end`} type="time" value={item.endTime} onChange={(event) => updateDay(index, { endTime: event.target.value })} />
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {enabledCount > 1 && (
                <Button type="button" variant="ghost" size="sm" className="min-h-10 text-primary" onClick={copyFirstOpenDay}>
                    <Copy className="mr-2 h-4 w-4" aria-hidden />Usar el primer horario en todos los días activos
                </Button>
            )}
        </div>
    );
};
