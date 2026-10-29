import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarCheck2, MailWarning, X } from 'lucide-react';
import { useAuth } from '@/context/useAuth';
import { canManageOrganization } from '@/domain/auth/permissions';
import { resolveSchedulingMode, type SchedulingMode } from '@/domain/scheduling/schedulingMode';
import { getIntegrationsStatus } from '@/infrastructure/supabase/OrganizationIntegrationsClient';
import { Button } from '@/components/ui/button';

const LAST_MODE_KEY = (organizationId: string) => `sl-scheduling-mode:${organizationId}`;

const readLastMode = (organizationId: string): SchedulingMode | null => {
    try {
        const value = window.localStorage.getItem(LAST_MODE_KEY(organizationId));
        return value === 'real' || value === 'no_email' || value === 'demo' ? value : null;
    } catch {
        return null;
    }
};

const writeLastMode = (organizationId: string, mode: SchedulingMode) => {
    try {
        window.localStorage.setItem(LAST_MODE_KEY(organizationId), mode);
    } catch {
        // Solo sirve para mostrar una vez «Agendamiento real activo»; sin
        // almacenamiento el aviso simplemente no aparece.
    }
};

/**
 * Aviso fijo del modo de agendamiento (2026-10-26) para quien administra el
 * negocio. Sin correo conectado el asistente agenda igual, pero sin evento ni
 * correos: el negocio tiene que saber qué se está perdiendo. En prueba avisa
 * que el agendamiento es de demostración. Cuando pasa a `real` después de haber
 * estado sin correo, avisa una vez que ya es real.
 */
export const SchedulingModeBanner = () => {
    const { role, isAdminViewingAs, planTier, organizationId } = useAuth();
    const canManage = canManageOrganization(role) || isAdminViewingAs;
    const query = useQuery({
        queryKey: ['integrations', 'email-calendar-status'],
        queryFn: getIntegrationsStatus,
        enabled: canManage && Boolean(organizationId),
        staleTime: 60_000,
    });
    const status = query.data ?? null;
    const mode: SchedulingMode | null = status
        ? resolveSchedulingMode(planTier, {
            googleCalendarConfigured: Boolean(status.googleCalendarConfigured),
            microsoftConfigured: Boolean(status.microsoftConfigured),
            emailProvider: status.emailProvider ?? 'google',
            calendarProvider: status.calendarProvider ?? 'google',
        }, status.operationalObjective)
        : null;
    const [justBecameReal, setJustBecameReal] = useState(false);

    useEffect(() => {
        if (!mode || !organizationId) return;
        const previous = readLastMode(organizationId);
        if (mode === 'real' && previous === 'no_email') setJustBecameReal(true);
        writeLastMode(organizationId, mode);
    }, [mode, organizationId]);

    if (!canManage || !status || !mode) return null;
    const objective = status.operationalObjective;
    const booking = objective === 'meetings' ? 'reuniones' : 'citas';

    if (mode === 'no_email') {
        return (
            <div className="flex flex-col gap-3 border-b border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="flex items-start gap-2">
                    <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
                    <span>
                        <strong>Sin correo conectado:</strong> tus {booking} se guardan en el dashboard, pero no se crea el evento
                        {objective === 'meetings' ? ' ni el enlace de la reunión' : ''} ni se envían correos (confirmación al cliente,
                        avisos de nuevas {booking}, pedidos de asesor y cancelaciones).
                    </span>
                </p>
                <Button asChild size="sm" className="shrink-0">
                    <Link to="/integraciones?tab=correo">Conectar correo</Link>
                </Button>
            </div>
        );
    }
    if (mode === 'demo') {
        return (
            <div className="flex items-start gap-2 border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-950 sm:px-6">
                <CalendarCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden />
                <span>
                    <strong>Modo demostración:</strong> en la prueba tu asistente registra el interés, pero no agenda de verdad
                    (no crea eventos ni envía correos). Disponible al elegir un plan.
                </span>
            </div>
        );
    }
    // El calendario falló al crear un evento (2026-10-28): la reserva se guardó, pero el enlace no se pudo crear.
    // Por correo no se puede avisar (es justo lo que falló); el aviso vive aquí hasta reconectar o desconectar.
    if (mode === 'real' && status.calendarFailure) {
        const provider = status.calendarFailure.provider === 'microsoft' ? 'Outlook y Teams' : 'Google Calendar y Gmail';
        return (
            <div className="flex flex-col gap-3 border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="flex items-start gap-2">
                    <MailWarning className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden />
                    <span>
                        <strong>Tu cuenta de {provider} falló:</strong> el {new Date(status.calendarFailure.at).toLocaleString('es-EC')} no se pudo crear
                        el evento de una {objective === 'meetings' ? 'reunión' : 'cita'}. Se guardó en el dashboard, pero un asesor tiene que compartir el
                        enlace con el cliente. Reconecta tu cuenta o desconéctala.
                    </span>
                </p>
                <Button asChild size="sm" className="shrink-0">
                    <Link to="/integraciones?tab=correo">Revisar conexión</Link>
                </Button>
            </div>
        );
    }
    if (justBecameReal) {
        return (
            <div className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-950 sm:px-6">
                <p className="flex items-center gap-2">
                    <CalendarCheck2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
                    <span><strong>Agendamiento real activo:</strong> tus {booking} ya crean el evento y envían los correos.</span>
                </p>
                <Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label="Cerrar aviso" onClick={() => setJustBecameReal(false)}>
                    <X className="h-4 w-4" />
                </Button>
            </div>
        );
    }
    return null;
};
