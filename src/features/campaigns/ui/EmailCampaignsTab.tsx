import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CircleAlert, Gauge, Loader2, Mail, Plus, ShieldOff, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/leadDisplay';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import {
    canCreateEmailCampaigns,
    EMAIL_BLOCK_REASON_LABELS,
    EMAIL_PROVIDER_LABELS,
    type EmailCampaignReadiness,
    emailCampaignRequirements,
    MAILBOX_TIER_LABELS,
} from '@/domain/campaigns/emailCampaignQuota';
import { useCampaignSuppressions } from '../hooks/useCampaigns';
import type { EmailCampaignActions } from '../hooks/useEmailCampaigns';

/**
 * Correo → «Campañas» (/campanas?tab=correo): qué hace falta para usarlas,
 * cuánto se puede enviar hoy y por qué, y los correos que nunca reciben
 * campañas. La lista de campañas la pone CampaignsPage (misma tarjeta que WhatsApp).
 * Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §1 y §2.
 */

const INTEGRATIONS_EMAIL_TAB = '/integraciones?tab=correo';
const EMAIL_TEMPLATES_TAB = '/campanas?tab=plantillas-correo';

const RequirementsCard = ({ readiness }: { readiness: EmailCampaignReadiness }) => {
    const requirements = emailCampaignRequirements(readiness);
    const ready = canCreateEmailCampaigns(readiness);
    const needsConnection = !readiness.connected
        || readiness.blockReason === 'email_auth_failed'
        || readiness.blockReason === 'email_blocked'
        || !readiness.mailbox;
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                    <Mail className="h-4 w-4" /> {ready ? 'Todo listo para enviar campañas por correo' : 'Para usar esto primero…'}
                </CardTitle>
                <CardDescription>
                    Los correos salen desde el Gmail o Microsoft 365 de tu negocio, el mismo que usa tu asistente para confirmar citas.
                    Si ya lo conectaste, no tienes que hacer nada más.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <ul className="space-y-2">
                    {requirements.map((requirement) => (
                        <li key={requirement.key} className="flex items-start gap-2 text-sm">
                            {requirement.ok
                                ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                : <CircleAlert className={`mt-0.5 h-4 w-4 shrink-0 ${requirement.blocking ? 'text-destructive' : 'text-amber-600'}`} />}
                            <span>
                                <span className="font-medium text-[#071D4F]">{requirement.title}.</span>{' '}
                                <span className="text-[#5F6F8C]">{requirement.detail}</span>
                            </span>
                        </li>
                    ))}
                </ul>
                {needsConnection && readiness.planTier === 'paid' && (
                    <Button asChild size="sm" variant={readiness.connected ? 'outline' : 'default'}>
                        <Link to={INTEGRATIONS_EMAIL_TAB}>{readiness.connected ? 'Volver a conectar mi correo' : 'Conectar mi correo'}</Link>
                    </Button>
                )}
            </CardContent>
        </Card>
    );
};

const Stat = ({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) => (
    <div className="rounded-xl border border-border p-3">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold text-[#071D4F]">{value}</p>
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
);

/** Barra de las últimas 24 h: campañas, asistente y lo que queda apartado para el asistente. */
const UsageBar = ({ readiness }: { readiness: EmailCampaignReadiness }) => {
    const cap = Math.max(1, readiness.dailyCap);
    const pct = (value: number) => `${Math.min(100, Math.max(0, (value / cap) * 100))}%`;
    const assistantSpent = Math.min(readiness.assistantUsed, readiness.assistantHeld);
    const assistantSpare = Math.max(0, readiness.assistantHeld - assistantSpent);
    return (
        <div className="space-y-2" aria-label="Uso del cupo diario del correo">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#F5F5F8] ring-1 ring-[#DFDDED]">
                <div className="bg-[#773AFB]" style={{ width: pct(readiness.sentLast24h) }} title="Campañas" />
                <div className="bg-[#071D4F]" style={{ width: pct(assistantSpent) }} title="Asistente" />
                <div className="bg-[#DFDDED]" style={{ width: pct(assistantSpare) }} title="Apartado para el asistente" />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5F6F8C]">
                <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#773AFB]" />Campañas: <strong>{readiness.sentLast24h.toLocaleString('es')}</strong></span>
                <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#071D4F]" />Asistente: <strong>{assistantSpent.toLocaleString('es')}</strong> de {readiness.assistantReserve.toLocaleString('es')} reservados</span>
                <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#DFDDED]" />Apartado sin usar: <strong>{assistantSpare.toLocaleString('es')}</strong></span>
            </div>
        </div>
    );
};

/** «Límites de tu correo»: el cupo del buzón que comparten el asistente y las campañas, calentamiento y costo. */
const QuotaCard = ({ readiness }: { readiness: EmailCampaignReadiness }) => {
    const warming = readiness.warmupCap !== null;
    const lastWarmupDay = readiness.warmupSchedule.length;
    const assistantOverReserve = readiness.assistantUsed > readiness.assistantReserve;
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><Gauge className="h-4 w-4" /> Límites de tu correo</CardTitle>
                <CardDescription>
                    {EMAIL_PROVIDER_LABELS[readiness.provider]} · {MAILBOX_TIER_LABELS[readiness.tier]}
                    {readiness.mailbox ? ` · ${readiness.mailbox}` : ''}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat label="Quedan hoy para campañas" value={readiness.remainingToday.toLocaleString('es')}
                        hint={`Ya descontado lo apartado para el asistente (${readiness.assistantHeld.toLocaleString('es')})`} />
                    <Stat label="Cupo diario del correo" value={readiness.dailyCap.toLocaleString('es')}
                        hint={warming ? `Calentamiento: día ${readiness.warmupDay} de ${lastWarmupDay}` : `Tu proveedor permite ${readiness.providerDailyLimit.toLocaleString('es')}`} />
                    <Stat label="Ritmo" value={`${readiness.perMinute}/min`} hint="Un buzón no aguanta ráfagas" />
                    <Stat label="Costo por envío" value="$0" hint="Incluido en tu plan de Google o Microsoft" />
                </div>
                <UsageBar readiness={readiness} />
                {readiness.blockedUntil && readiness.blockReason && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        {EMAIL_BLOCK_REASON_LABELS[readiness.blockReason]}
                        {readiness.blockReason === 'rate_limited' || readiness.blockReason === 'daily_limit'
                            ? ` Vuelve a enviar desde ${formatDateTime(readiness.blockedUntil)}.`
                            : ''}
                    </p>
                )}
                <div className="space-y-3 text-sm text-[#5F6F8C]">
                    <div className="space-y-1.5 rounded-xl border border-[#DFDDED] bg-[#F5F5F8] p-3">
                        <p className="font-medium text-[#071D4F]">Un solo correo para el asistente y las campañas</p>
                        <p>
                            Las campañas salen del mismo Gmail o Outlook que conectaste en Integraciones → Correo, y ese mismo correo es el que
                            usa tu asistente para confirmar las reservas (un correo al cliente y un aviso a tu negocio por cada una).
                        </p>
                        <ul className="list-disc space-y-0.5 pl-5">
                            <li>
                                <strong>Si tu negocio agenda citas:</strong> el asistente puede agendar sin correo, pero entonces no manda
                                confirmaciones. Para enviar campañas por correo, y para que el asistente confirme por correo, conecta aquí tu Gmail
                                o tu Outlook. Es una sola conexión para las dos cosas.
                            </li>
                            <li>
                                <strong>Si tu negocio agenda reuniones:</strong> ya lo tienes conectado, porque el asistente lo necesita para
                                crear la reunión y enviar el enlace. Las campañas usan ese mismo correo, así que se reparten el cupo del día.
                            </li>
                        </ul>
                    </div>
                    <div className="space-y-1.5">
                        <p className="font-medium text-[#071D4F]">Cómo se reparte el cupo de hoy</p>
                        <p>
                            Del cupo de {readiness.dailyCap.toLocaleString('es')} correos, apartamos <strong>{readiness.assistantReserve.toLocaleString('es')}</strong> solo
                            para tu asistente: las campañas no los pueden usar. En las últimas 24 h el asistente guardó{' '}
                            <strong>{readiness.assistantBookings24h.toLocaleString('es')}</strong> {readiness.assistantBookings24h === 1 ? 'reserva' : 'reservas'}
                            {' '}(unos <strong>{readiness.assistantUsed.toLocaleString('es')}</strong> correos, es una estimación porque no se registra cada envío)
                            {assistantOverReserve
                                ? ' y ya pasó su reserva: lo que gasta de más se descuenta del cupo de las campañas.'
                                : readiness.assistantUsed === 0
                                    ? ': todavía no ha usado su reserva.'
                                    : ', dentro de su reserva.'}
                            {' '}Las campañas llevan <strong>{readiness.sentLast24h.toLocaleString('es')}</strong> enviados y pueden enviar{' '}
                            <strong>{readiness.remainingToday.toLocaleString('es')}</strong> más.
                        </p>
                    </div>
                    <div className="space-y-1.5">
                        <p className="font-medium text-[#071D4F]">Si el cupo de hoy se acaba</p>
                        <ul className="list-disc space-y-0.5 pl-5">
                            <li>
                                <strong>Las campañas se pausan solas</strong> y lo que no salió continúa mañana, sin que hagas nada.
                            </li>
                            <li>
                                <strong>Tu asistente no se detiene:</strong> no tiene un tope propio, la reserva se guarda igual y el correo de
                                confirmación sigue saliendo mientras tu proveedor (Gmail u Outlook) lo permita. Dejamos tu cupo por debajo del tope
                                de {readiness.providerDailyLimit.toLocaleString('es')} correos al día de tu proveedor justamente para que haya margen. Si aun así tu
                                proveedor rechazara un correo, la reserva igual queda guardada, pero esa confirmación por correo puede no
                                llegar ese día.
                            </li>
                        </ul>
                    </div>
                    {warming && (
                        <p>
                            Calentamiento: un correo nuevo que de golpe envía cientos de mensajes termina en spam. Por eso el cupo sube de a poco
                            ({readiness.warmupSchedule.join(', ')} por día) desde tu primera campaña, y después queda en {readiness.tierDailyCap.toLocaleString('es')}.
                        </p>
                    )}
                    {readiness.tier === 'gmail_consumer' && (
                        <p className="text-amber-900">
                            Un Gmail gratuito (@gmail.com) tiene el cupo más bajo y es más fácil que termine en spam. Para campañas, mejor un
                            correo con tu dominio (Google Workspace o Microsoft 365).
                        </p>
                    )}
                    <p className="font-medium text-[#071D4F]">Para llegar a la bandeja de entrada:</p>
                    <ul className="list-disc space-y-0.5 pl-5">
                        <li>Usa un correo con tu propio dominio, con SPF, DKIM y DMARC configurados.</li>
                        <li>Escribe solo a quien te escribió o aceptó recibir tus correos.</li>
                        <li>No armes correos que sean solo una imagen, y pon tu dirección y teléfono en la firma.</li>
                        <li>Cada correo lleva un enlace para darse de baja; quien lo usa no vuelve a recibir campañas tuyas.</li>
                    </ul>
                </div>
            </CardContent>
        </Card>
    );
};

const EmailSuppressionsCard = ({ organizationId, actions, locked }: { organizationId: string; actions: EmailCampaignActions; locked: boolean }) => {
    const suppressions = useCampaignSuppressions(organizationId);
    const [email, setEmail] = useState('');
    const [reason, setReason] = useState('');
    const rows = (suppressions.data ?? []).filter((item) => item.email);
    // Crece con cada baja: 20 por página (docs/architecture/PAGINACION_DE_LISTAS.md).
    const [page, setPage] = useState(1);
    const pageState = buildWindowedListState(rows, page);
    const add = async () => {
        await actions.addSuppression.mutateAsync({ email, reason });
        setEmail('');
        setReason('');
    };
    const reasonLabel = (value: string) =>
        value === 'unsubscribed' ? 'Se dio de baja' : value === 'invalid_address' ? 'Su proveedor rechazó el correo' : value;
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><ShieldOff className="h-4 w-4" /> No contactar por correo</CardTitle>
                <CardDescription>
                    Estos correos nunca reciben campañas, aunque estén en un Excel o cumplan los filtros. Aquí aparecen también quienes se
                    dieron de baja desde un correo.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                    <Input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="correo@ejemplo.com" inputMode="email" disabled={locked} />
                    <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo (opcional)" disabled={locked} />
                    <Button type="button" disabled={locked || !email.trim() || actions.addSuppression.isPending} onClick={() => void add()}>Agregar</Button>
                </div>
                {rows.length > 0 && (
                    <ul className="divide-y divide-border rounded-xl border border-border">
                        {pageState.visibleItems.map((item) => (
                            <li key={item.email} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                                <span className="min-w-0 truncate">
                                    <span className="font-medium">{item.email}</span>
                                    {item.reason && <span className="text-muted-foreground"> · {reasonLabel(item.reason)}</span>}
                                </span>
                                <Button type="button" size="icon" variant="ghost" disabled={locked} aria-label="Quitar"
                                    onClick={() => item.email && actions.removeSuppression.mutate(item.email)}>
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
                <TablePaginationControls pageState={pageState} onPageChange={setPage} />
            </CardContent>
        </Card>
    );
};

interface EmailCampaignsTabProps {
    organizationId: string;
    readiness: EmailCampaignReadiness | undefined;
    readinessLoading: boolean;
    locked: boolean;
    hasTemplates: boolean;
    actions: EmailCampaignActions;
    onNewCampaign: () => void;
    /** La lista de campañas por correo en curso (CampaignList). */
    children: ReactNode;
}

export const EmailCampaignsTab = ({
    organizationId,
    readiness,
    readinessLoading,
    locked,
    hasTemplates,
    actions,
    onNewCampaign,
    children,
}: EmailCampaignsTabProps) => {
    if (readinessLoading || !readiness) {
        return (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Revisando el correo de tu negocio…
            </p>
        );
    }
    const ready = canCreateEmailCampaigns(readiness);
    return (
        <div className="space-y-4">
            <RequirementsCard readiness={readiness} />
            {readiness.connected && <QuotaCard readiness={readiness} />}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-2xl text-sm text-muted-foreground">
                    Escríbele por correo a los leads del dashboard que dejaron su correo, o a una lista de Excel. Cada campaña usa una de tus
                    plantillas de correo.
                </p>
                <Button type="button" disabled={locked || !ready || !hasTemplates} onClick={onNewCampaign}>
                    <Plus className="mr-2 h-4 w-4" /> Nueva campaña de correo
                </Button>
            </div>
            {ready && !hasTemplates && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    Primero crea una plantilla de correo.{' '}
                    <Link to={EMAIL_TEMPLATES_TAB} className="font-medium underline underline-offset-2">Ir a Plantillas</Link>
                </p>
            )}
            {children}
            <EmailSuppressionsCard organizationId={organizationId} actions={actions} locked={locked} />
        </div>
    );
};
