import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/context/useAuth';
import { ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY } from '@/hooks/useAdvisorAssignmentNotice';
import {
    fetchAdvisorAssignmentNotice,
    saveAdvisorAssignmentNotice,
} from '@/infrastructure/supabase/OrganizationSettingsClient';

/**
 * Ajustes → Notificaciones → «Aviso al asesor cuando le envían un lead» (2026-12-26). Decide si la casilla
 * «Avisarle por correo» viene marcada en «Enviar a un asesor», «Enviar a otro asesor», «Asignar» de la Cola y el
 * reparto de una ausencia. Quien envía la cambia cada vez. Se guarda al moverlo y queda en Actividad
 * (`set_advisor_assignment_notice`). Doc: docs/operacion/BANDEJAS_Y_APROBACIONES.md §«Avisarle por correo».
 */
export const AdvisorAssignmentNoticeCard = () => {
    const { organizationId } = useAuth();
    const queryClient = useQueryClient();
    const query = useQuery({
        queryKey: [ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY, organizationId],
        queryFn: () => fetchAdvisorAssignmentNotice(organizationId as string),
        enabled: Boolean(organizationId),
    });
    const [checked, setChecked] = useState(true);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    useEffect(() => {
        if (typeof query.data === 'boolean') setChecked(query.data);
    }, [query.data]);

    const handleChange = async (next: boolean) => {
        if (!organizationId) return;
        const previous = checked;
        setChecked(next);
        setSaving(true);
        setMessage(null);
        try {
            await saveAdvisorAssignmentNotice(organizationId, next);
            await queryClient.invalidateQueries({ queryKey: [ADVISOR_ASSIGNMENT_NOTICE_QUERY_KEY] });
            setMessage({
                type: 'success',
                text: next ? 'La casilla vendrá marcada.' : 'La casilla vendrá desmarcada.',
            });
        } catch (err) {
            setChecked(previous);
            setMessage({
                type: 'error',
                text: err instanceof Error ? err.message : 'No se pudo guardar el ajuste.',
            });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Aviso al asesor cuando le envían un lead</CardTitle>
                <CardDescription>
                    Al enviar un lead a un asesor, o al repartir los de alguien que se ausenta, la ventana trae la
                    casilla «Avisarle por correo». Aquí eliges si viene marcada; quien envía el lead la puede cambiar
                    cada vez. Si el asesor pide un lead él mismo, no hay correo: ya lo sabe.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
                {query.isLoading ? (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Cargando...
                    </div>
                ) : (
                    <div className="flex items-start justify-between gap-4 rounded-lg border p-3">
                        <div className="space-y-1">
                            <Label htmlFor="advisor-assignment-notice">Marcar «Avisarle por correo» de entrada</Label>
                            <p className="text-xs text-muted-foreground">
                                El correo le llega solo al asesor que recibe el lead, con un botón que abre su bandeja.
                                El punto verde de «Leads por atender» sale siempre, con o sin correo.
                            </p>
                        </div>
                        <Switch
                            id="advisor-assignment-notice"
                            checked={checked}
                            disabled={saving}
                            onCheckedChange={(next) => void handleChange(next)}
                        />
                    </div>
                )}
                {message && (
                    <p className={`text-sm ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
                        {message.text}
                    </p>
                )}
            </CardContent>
        </Card>
    );
};
