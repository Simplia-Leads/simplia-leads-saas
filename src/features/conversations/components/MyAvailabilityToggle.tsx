import { Loader2 } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useMyLeadAvailability } from '@/hooks/useMyLeadAvailability';

/**
 * «Disponible para recibir leads», del propio asesor. Ausente = no le llega ningún lead nuevo (vacaciones,
 * enfermedad); los que ya tiene siguen siendo suyos. Solo se pinta para quien de verdad recibe leads.
 */
export const MyAvailabilityToggle = ({ isAdvisor }: { isAdvisor: boolean }) => {
    const { available, loading, saving, error, setAvailable } = useMyLeadAvailability(isAdvisor);
    if (!isAdvisor) return null;

    return (
        <div
            className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${available ? 'border-[#DFDDED]' : 'border-amber-300 bg-amber-50'}`}
            title={available
                ? 'Te llegan leads nuevos según tus productos, tu turno y tu peso.'
                : 'Ausente: no te llega ningún lead nuevo. Los que ya tienes siguen siendo tuyos.'}
        >
            <Switch
                id="my-lead-availability"
                checked={available}
                disabled={loading || saving}
                onCheckedChange={setAvailable}
            />
            <Label htmlFor="my-lead-availability" className="cursor-pointer text-sm">
                {available ? 'Disponible para recibir leads' : 'Ausente: no recibo leads nuevos'}
            </Label>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
            {error ? <span className="text-xs text-destructive">{error}</span> : null}
        </div>
    );
};
