import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { supportClient } from '@/infrastructure/supabase/SupportClient';
import type { SqlObjection } from '@/domain/support/types';

const when = (iso: string) => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
};

/**
 * Objeciones de SQL calificado (SL-LEGAL-002 §9, decisión del dueño 2026-12-22).
 *
 * Una ida y una vuelta: aquí se responde **una sola vez** cada objeción, y el motivo que se escribe es exactamente lo
 * que el negocio lee en su Facturación, así que no es una nota interna. **«Objetar» quita el SQL del cobro** y deja su
 * decisión en `objected` para que la medición no lo vuelva a crear; «No objetar» no toca nada. Respondida, la fila
 * desaparece de esta lista.
 */
const ObjectionCard = ({ item, onResolved }: { item: SqlObjection; onResolved: () => void }) => {
    const [note, setNote] = useState('');
    const { toast } = useToast();
    const mutation = useMutation({
        mutationFn: (accept: boolean) => supportClient.resolveSqlObjection(item.id, accept, note.trim()),
        onSuccess: (_data, accept) => {
            toast({
                title: accept ? 'Objeción aceptada' : 'Objeción no aceptada',
                description: accept
                    ? 'Ese SQL salió de «SQLs calificados» y ya no se le cobra.'
                    : 'El negocio verá tu respuesta en su Facturación.',
            });
            setNote('');
            onResolved();
        },
        onError: (error: Error) => {
            toast({ title: 'No se pudo responder', description: error.message, variant: 'destructive' });
        },
    });

    const tooShort = note.trim().length < 10;

    return (
        <div className="space-y-3 rounded-lg border border-[#DFDDED] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <p className="font-medium text-foreground">{item.organizationName}</p>
                    <p className="text-xs text-muted-foreground">
                        SQL #{item.qualifiedLeadId} · {item.leadName ?? `Conversación ${item.conversationId}`} ·{' '}
                        {when(item.qualifiedAt)}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Badge variant="outline">
                        {item.ruleSource === 'bot_booking' ? 'Cita del asistente' : 'Preguntas filtro'}
                    </Badge>
                    {item.ticketNumber && <Badge variant="secondary">{item.ticketNumber}</Badge>}
                </div>
            </div>
            <p className="rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
                «{item.reason}»
                <span className="mt-1 block text-[11px]">Enviada el {when(item.createdAt)}</span>
            </p>
            <Textarea
                className="min-h-[80px]"
                placeholder="Tu respuesta, que el negocio leerá tal cual en su Facturación."
                value={note}
                onChange={(event) => setNote(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
                <Button
                    type="button"
                    size="sm"
                    className="gap-1.5"
                    disabled={tooShort || mutation.isPending}
                    onClick={() => mutation.mutate(true)}
                >
                    {mutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    Objetar: quitar este SQL del cobro
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={tooShort || mutation.isPending}
                    onClick={() => mutation.mutate(false)}
                >
                    <X className="h-3.5 w-3.5" />
                    No objetar: el SQL sí cuenta
                </Button>
                {tooShort && (
                    <span className="self-center text-xs text-muted-foreground">
                        Escribe el motivo (al menos 10 caracteres): es lo que verá el negocio.
                    </span>
                )}
            </div>
        </div>
    );
};

export const SqlObjectionsPanel = () => {
    const queryClient = useQueryClient();
    const query = useQuery({ queryKey: ['admin-sql-objections'], queryFn: () => supportClient.listSqlObjections() });
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['admin-sql-objections'] }); };

    return (
        <Card>
            <CardHeader className="pb-3">
                <CardTitle className="text-base">Objeciones de SQL calificado</CardTitle>
                <p className="text-sm text-muted-foreground">
                    Un negocio pidió revisar un SQL que se le cobró. Se responde una sola vez: aceptarla lo quita de
                    «SQLs calificados» y actualiza su facturación; no aceptarla le explica por qué sí cuenta.
                </p>
            </CardHeader>
            <CardContent className="space-y-3">
                {query.isLoading && (
                    <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" />Cargando objeciones...
                    </div>
                )}
                {query.isError && (
                    <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>No se pudieron cargar</AlertTitle>
                        <AlertDescription>{query.error.message}</AlertDescription>
                    </Alert>
                )}
                {query.data?.length === 0 && (
                    <p className="py-4 text-sm text-muted-foreground">No hay objeciones pendientes.</p>
                )}
                {(query.data ?? []).map((item) => (
                    <ObjectionCard key={item.id} item={item} onResolved={refresh} />
                ))}
            </CardContent>
        </Card>
    );
};
