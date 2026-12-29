import { useEffect, useState } from 'react';
import { Clock, Loader2, Radio, ShieldOff, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/shared/ui/brand';
import { formatDateTime } from '@/lib/leadDisplay';
import { buildWindowedListState } from '@/lib/windowedList';
import { TablePaginationControls } from '@/shared/ui/dashboard/TablePaginationControls';
import {
    CAMPAIGN_CHANNEL_RULES,
    formatWindowCountdown,
    isCampaignChannelKind,
} from '@/domain/campaigns/channelWindows';
import { DEFAULT_AUDIENCE_FILTERS } from '@/infrastructure/supabase/CampaignsClient';
import { type CampaignActions, useCampaignSuppressions, useWindowAudience } from '../hooks/useCampaigns';

const channelLabel = (channel: string) => (isCampaignChannelKind(channel) ? CAMPAIGN_CHANNEL_RULES[channel].label : channel);

/** Reloj de un segundo para las cuentas regresivas, sin volver a pedir datos. */
const useNow = (intervalMs = 1000) => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const id = window.setInterval(() => setNow(Date.now()), intervalMs);
        return () => window.clearInterval(id);
    }, [intervalMs]);
    return now;
};

interface LiveWindowPanelProps {
    organizationId: string;
}

/**
 * «Ventana abierta» en vivo: cuántos leads se pueden escribir ahora sin
 * plantilla y cuánto le queda a cada uno. Se recalcula en el servidor cada
 * 30 s; la cuenta regresiva corre cada segundo en el navegador.
 */
export const LiveWindowPanel = ({ organizationId }: LiveWindowPanelProps) => {
    const audience = useWindowAudience(organizationId, DEFAULT_AUDIENCE_FILTERS);
    const now = useNow();
    const data = audience.data;
    const remaining = (expiresAt: string | null) => (expiresAt ? new Date(expiresAt).getTime() - now : null);
    const rows = (data?.rows ?? []).filter((row) => {
        const ms = remaining(row.windowExpiresAt);
        return ms === null || ms > 0;
    });

    return (
        <Card>
            <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                        <Radio className="h-4 w-4 text-emerald-600" /> En ventana ahora
                    </CardTitle>
                    <span className="text-xs text-muted-foreground">
                        {audience.isFetching ? 'Actualizando…' : data?.generatedAt ? `Actualizado ${formatDateTime(data.generatedAt)}` : ''}
                    </span>
                </div>
                <CardDescription>
                    Personas cuyo último mensaje todavía no cumple 24 horas (48 en TikTok; Telegram no vence). A ellas les
                    puedes escribir un mensaje normal, sin plantilla.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {audience.isLoading ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Contando…</p>
                ) : audience.isError ? (
                    <p className="text-sm text-destructive">No se pudo calcular quién está en ventana.</p>
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-xl border border-border p-3">
                                <p className="text-xs text-muted-foreground">En ventana</p>
                                <p className="text-3xl font-bold text-[#071D4F]">{data?.total ?? 0}</p>
                            </div>
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                                <p className="text-xs text-amber-900">Vencen en menos de 1 hora</p>
                                <p className="text-3xl font-bold text-amber-900">{data?.expiring1h ?? 0}</p>
                            </div>
                            <div className="rounded-xl border border-border p-3">
                                <p className="text-xs text-muted-foreground">Vencen en menos de 6 horas</p>
                                <p className="text-3xl font-bold text-[#071D4F]">{data?.expiring6h ?? 0}</p>
                            </div>
                        </div>
                        {(data?.byChannel.length ?? 0) > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {data?.byChannel.map((entry) => (
                                    <StatusBadge key={entry.channel} tone="brand">{channelLabel(entry.channel)}: {entry.total}</StatusBadge>
                                ))}
                            </div>
                        )}
                        {rows.length > 0 && (
                            <div className="max-h-80 overflow-auto rounded-xl border border-border">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Lead</TableHead>
                                            <TableHead>Canal</TableHead>
                                            <TableHead>Último mensaje</TableHead>
                                            <TableHead className="text-right">Le queda</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {rows.map((row) => {
                                            const ms = remaining(row.windowExpiresAt);
                                            const urgent = ms !== null && ms < 3_600_000;
                                            return (
                                                <TableRow key={row.conversationId}>
                                                    <TableCell>
                                                        <p className="font-medium">{row.name || `Conversación #${row.conversationId}`}</p>
                                                        {row.labels.length > 0 && <p className="text-xs text-muted-foreground">{row.labels.join(', ')}</p>}
                                                    </TableCell>
                                                    <TableCell className="text-sm">{channelLabel(row.channel)}</TableCell>
                                                    <TableCell className="text-sm">{formatDateTime(row.lastIncomingAt)}</TableCell>
                                                    <TableCell className={`text-right font-mono text-sm ${urgent ? 'font-bold text-amber-700' : ''}`}>
                                                        <span className="inline-flex items-center gap-1">
                                                            <Clock className="h-3.5 w-3.5" />
                                                            {ms === null ? 'Sin límite' : formatWindowCountdown(ms)}
                                                        </span>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                        {(data?.total ?? 0) > rows.length && rows.length > 0 && (
                            <p className="text-xs text-muted-foreground">Se muestran los {rows.length} que vencen primero.</p>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
};

interface SuppressionsCardProps {
    organizationId: string;
    actions: CampaignActions;
    locked: boolean;
}

/** Números que nunca reciben campañas (pidieron no ser contactados, por ejemplo). */
export const SuppressionsCard = ({ organizationId, actions, locked }: SuppressionsCardProps) => {
    const suppressions = useCampaignSuppressions(organizationId);
    // Solo celulares: los correos tienen su propia lista en Correo → Campañas.
    const phoneRows = (suppressions.data ?? []).filter((item): item is typeof item & { phoneE164: string } => Boolean(item.phoneE164));
    // Crece con cada baja: 20 por página (docs/architecture/PAGINACION_DE_LISTAS.md).
    const [page, setPage] = useState(1);
    const pageState = buildWindowedListState(phoneRows, page);
    const [phone, setPhone] = useState('');
    const [reason, setReason] = useState('');
    const add = async () => {
        await actions.addSuppression.mutateAsync({ phone, reason });
        setPhone('');
        setReason('');
    };
    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base"><ShieldOff className="h-4 w-4" /> No contactar</CardTitle>
                <CardDescription>
                    Estos números nunca reciben campañas, aunque estén en un Excel o cumplan los filtros. Los leads con la etiqueta
                    «desinteresado» también se excluyen por defecto.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row">
                    <Input value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+593987654321" disabled={locked} />
                    <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo (opcional)" disabled={locked} />
                    <Button type="button" disabled={locked || !phone.trim() || actions.addSuppression.isPending} onClick={() => void add()}>
                        Agregar
                    </Button>
                </div>
                {phoneRows.length > 0 && (
                    <ul className="divide-y divide-border rounded-xl border border-border">
                        {pageState.visibleItems.map((item) => (
                            <li key={item.phoneE164} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                                <span>
                                    <span className="font-medium">{item.phoneE164}</span>
                                    {item.reason && <span className="text-muted-foreground"> · {item.reason}</span>}
                                </span>
                                <Button type="button" size="icon" variant="ghost" disabled={locked} aria-label="Quitar"
                                    onClick={() => actions.removeSuppression.mutate(item.phoneE164)}>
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
