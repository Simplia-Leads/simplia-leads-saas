import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, MessageSquareText, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/leadDisplay';
import { CAMPAIGN_CHANNEL_RULES, isCampaignChannelKind } from '@/domain/campaigns/channelWindows';
import { AUDIENCE_PAGE_SIZE, type CampaignAudienceFilters } from '@/infrastructure/supabase/CampaignsClient';
import { useAudienceCandidates } from '../hooks/useCampaigns';

/**
 * Lista de «Leads que ya escribieron» que cumplen los filtros, para revisarla y
 * desmarcar a quien no debe recibir la campaña. Lo desmarcado se guarda en
 * `audience_filters.excludeConversationIds` y lo respeta
 * `public.campaign_conversation_candidates`: contador, costo estimado,
 * cobertura de variables y lanzamiento. Doc: CAMPANAS_PUNTUALES_Y_PLANTILLAS_WHATSAPP.md §4.2
 */

interface CampaignAudiencePickerProps {
    open: boolean;
    organizationId: string;
    mode: 'open' | 'closed';
    filters: CampaignAudienceFilters;
    onOpenChange: (open: boolean) => void;
    onApply: (excludedConversationIds: number[]) => void;
}

export const CampaignAudiencePicker = ({ open, organizationId, mode, filters, onOpenChange, onApply }: CampaignAudiencePickerProps) => {
    const [excluded, setExcluded] = useState<Set<number>>(() => new Set(filters.excludeConversationIds));
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(0);
    const candidates = useAudienceCandidates(organizationId, { mode, filters, search, page }, open);
    const rows = candidates.data?.rows ?? [];
    const total = candidates.data?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / AUDIENCE_PAGE_SIZE));

    const setIncluded = (conversationIds: number[], include: boolean) => setExcluded((current) => {
        const next = new Set(current);
        for (const id of conversationIds) {
            if (include) next.delete(id);
            else next.add(id);
        }
        return next;
    });
    const pageIds = rows.map((row) => row.conversationId);
    const allPageIncluded = pageIds.length > 0 && pageIds.every((id) => !excluded.has(id));

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92dvh] max-w-5xl flex-col">
                <DialogHeader>
                    <DialogTitle>Leads de esta campaña</DialogTitle>
                    <DialogDescription>
                        Son los que cumplen tus filtros ahora. Desmarca a quien no quieras escribirle. Al lanzar se vuelve a tomar la
                        lista con estos mismos filtros, sin los que desmarcaste.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-[220px] flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input className="pl-9" value={search} placeholder="Buscar por nombre o celular"
                            onChange={(event) => {
                                setSearch(event.target.value);
                                setPage(0);
                            }} />
                    </div>
                    <Button type="button" size="sm" variant="outline" disabled={pageIds.length === 0}
                        onClick={() => setIncluded(pageIds, !allPageIncluded)}>
                        {allPageIncluded ? 'Desmarcar esta página' : 'Marcar esta página'}
                    </Button>
                    {excluded.size > 0 && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => setExcluded(new Set())}>
                            Volver a incluir a todos
                        </Button>
                    )}
                </div>

                <p className="text-sm text-[#071D4F]">
                    {candidates.isLoading ? 'Cargando…' : (
                        <>
                            <strong>{Math.max(0, total - excluded.size)}</strong> de {total} incluidos
                            {excluded.size > 0 ? ` · ${excluded.size} quitados a mano` : ''}.
                            <span className="text-muted-foreground">
                                {' '}Si un número tiene varias conversaciones, recibe un solo mensaje. El número de conversación la abre
                                en el dashboard (Conversaciones): guarda antes el borrador para no perder lo que llevas.
                            </span>
                        </>
                    )}
                </p>

                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-10" />
                                <TableHead>Lead</TableHead>
                                <TableHead>Canal</TableHead>
                                <TableHead>Etiquetas</TableHead>
                                <TableHead>Último mensaje suyo</TableHead>
                                <TableHead>Conversación</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {candidates.isLoading && (
                                <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Cargando…
                                </TableCell></TableRow>
                            )}
                            {!candidates.isLoading && rows.length === 0 && (
                                <TableRow><TableCell colSpan={6} className="text-center text-sm text-muted-foreground">
                                    Ningún lead cumple los filtros{search ? ' ni la búsqueda' : ''}.
                                </TableCell></TableRow>
                            )}
                            {rows.map((row) => {
                                const included = !excluded.has(row.conversationId);
                                return (
                                    <TableRow key={row.conversationId} className={included ? '' : 'opacity-60'}>
                                        <TableCell>
                                            <Checkbox checked={included} aria-label={`Incluir a ${row.name || row.phoneE164 || row.conversationId}`}
                                                onCheckedChange={(checked) => setIncluded([row.conversationId], checked === true)} />
                                        </TableCell>
                                        <TableCell>
                                            <p className="font-medium">{row.name || 'Sin nombre'}</p>
                                            <p className="text-xs text-muted-foreground">{row.phoneE164 ?? 'Sin celular'}</p>
                                        </TableCell>
                                        <TableCell className="text-sm">
                                            {isCampaignChannelKind(row.channel) ? CAMPAIGN_CHANNEL_RULES[row.channel].label : row.channel}
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex max-w-[220px] flex-wrap gap-1">
                                                {row.labels.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
                                                {row.labels.map((label) => (
                                                    <span key={label} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">{label}</span>
                                                ))}
                                            </div>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">
                                            {formatDateTime(row.lastIncomingAt)}
                                            {mode === 'open' && row.windowExpiresAt && (
                                                <p className="text-xs text-muted-foreground">Ventana hasta {formatDateTime(row.windowExpiresAt)}</p>
                                            )}
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-sm">
                                            {/* Dashboard → Conversaciones, en la misma pestaña: una pestaña nueva
                                                perdería «Entrar como administrador», que vive solo en memoria. */}
                                            <Link to={`/?tab=chats&conversation=${row.conversationId}`}
                                                className="inline-flex items-center gap-1 text-primary hover:underline">
                                                #{row.conversationId} <MessageSquareText className="h-3 w-3" />
                                            </Link>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>

                <DialogFooter className="flex-wrap items-center gap-2 sm:justify-between">
                    <div className="flex items-center gap-2 text-sm">
                        <Button type="button" size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((current) => current - 1)}>Anterior</Button>
                        <span>{page + 1} / {totalPages}</span>
                        <Button type="button" size="sm" variant="outline" disabled={page + 1 >= totalPages} onClick={() => setPage((current) => current + 1)}>Siguiente</Button>
                    </div>
                    <div className="flex gap-2">
                        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
                        <Button type="button" onClick={() => {
                            onApply([...excluded]);
                            onOpenChange(false);
                        }}>
                            Aplicar
                        </Button>
                    </div>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
