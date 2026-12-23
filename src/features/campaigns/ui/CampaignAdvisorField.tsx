import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useOrganizationMembers } from '@/hooks/useOrganizationMembers';

/** El valor de «Nadie»: Radix Select no admite un `SelectItem` con valor vacío. */
const NO_ADVISOR = '__none__';

type CampaignAdvisorFieldProps = {
    idPrefix: string;
    /** El asesor elegido; `null` = campaña normal (las respuestas las atiende el asistente). */
    value: string | null;
    onChange: (userId: string | null) => void;
    /** WhatsApp o correo: solo cambia el texto de ayuda. */
    channelNoun: 'chat' | 'correo';
};

/**
 * «Campaña de asesor»: quien arma la campaña elige a qué asesor le llegan las respuestas. Los destinatarios que
 * responden pasan a «Leads por atender» de esa persona (docs/operacion/BANDEJAS_Y_APROBACIONES.md §5). Sin elegir a
 * nadie, la campaña funciona como siempre. Las opciones salen del equipo (`useOrganizationMembers`): cada persona por
 * su grupo, administradores primero.
 */
export const CampaignAdvisorField = ({ idPrefix, value, onChange, channelNoun }: CampaignAdvisorFieldProps) => {
    const { responsableOptions, loading } = useOrganizationMembers();
    const selectId = `${idPrefix}-advisor`;
    return (
        <div className="space-y-1.5" data-testid="campaign-advisor-field">
            <Label htmlFor={selectId}>¿Para qué asesor es esta campaña? (opcional)</Label>
            <Select value={value ?? NO_ADVISOR} onValueChange={(next) => onChange(next === NO_ADVISOR ? null : next)} disabled={loading}>
                <SelectTrigger id={selectId} aria-label="Asesor de la campaña" className="bg-background">
                    <SelectValue placeholder="Sin asesor" />
                </SelectTrigger>
                <SelectContent className="max-w-[28rem]">
                    <SelectItem value={NO_ADVISOR}>Sin asesor: las respuestas las atiende el asistente</SelectItem>
                    {responsableOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
                {value
                    ? `Quien responda por ${channelNoun === 'correo' ? 'correo' : 'este chat'} pasa a «Leads por atender» de ese asesor, con la etiqueta de gestión humana. Si ya lo atiende otro asesor, no se le quita.`
                    : 'Si eliges un asesor, quienes respondan pasan a sus «Leads por atender» en lugar de seguir con el asistente.'}
            </p>
            {channelNoun === 'correo' && value && (
                <p className="text-xs text-muted-foreground">
                    Solo se ven las respuestas que entran por la bandeja de Chatwoot del negocio: lo que llegue solo a tu buzón de correo no se puede detectar.
                </p>
            )}
        </div>
    );
};
