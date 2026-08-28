import { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/shared/ui/dashboard/DateRangePicker";

interface AdminDateRangeFilterProps {
    value: DateRange | undefined;
    onChange: (range: DateRange | undefined) => void;
    label?: string;
}

export const AdminDateRangeFilter = ({
    value,
    onChange,
    label = "Rango de fechas",
}: AdminDateRangeFilterProps) => (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <DateRangePicker value={value} onChange={onChange} className="w-full sm:w-auto" />
        {(value?.from || value?.to) && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(undefined)}>
                Limpiar
            </Button>
        )}
    </div>
);

export const toAdminDateParams = (range: DateRange | undefined) => ({
    dateFrom: range?.from ? range.from.toISOString() : undefined,
    dateTo: range?.to ? new Date(new Date(range.to).setHours(23, 59, 59, 999)).toISOString() : undefined,
});
