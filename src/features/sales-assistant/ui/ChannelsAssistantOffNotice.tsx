import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/useAuth';
import { listChannels } from '@/infrastructure/supabase/OrganizationIntegrationsClient';
import { describeChannelsWithAssistantOff } from '../domain/botSettings';

/**
 * «Asistente activo» no basta: cada canal tiene su propio interruptor (Integraciones → Canales). Este aviso lista los
 * canales donde está apagado, para que nadie lo dé por respondiendo (Metrovalores, 2026-12-08). Lee los canales una
 * vez al abrir la pestaña (`list_channels`), nunca en un refresco periódico: cada lectura pregunta a Chatwoot.
 */
export const ChannelsAssistantOffNotice = ({ botEnabled }: { botEnabled: boolean }) => {
    const { organizationId } = useAuth();
    const { data } = useQuery({
        queryKey: ['sales-assistant-channels-bot', organizationId],
        queryFn: listChannels,
        enabled: botEnabled && Boolean(organizationId),
        staleTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: false,
    });
    // Apagado en general ya lo dice la tarjeta de arriba; si Chatwoot no respondió, no se adivina.
    const notice = botEnabled && data && !data.failure ? describeChannelsWithAssistantOff(data.channels) : null;
    if (!notice) return null;

    return (
        <Alert className="border-amber-300 bg-amber-50 text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <AlertTitle>{notice.title}</AlertTitle>
            <AlertDescription className="space-y-2">
                <p>{notice.detail}</p>
                <Button asChild size="sm" variant="outline" className="bg-background">
                    <Link to="/integraciones?tab=canales">Revisar canales</Link>
                </Button>
            </AlertDescription>
        </Alert>
    );
};
