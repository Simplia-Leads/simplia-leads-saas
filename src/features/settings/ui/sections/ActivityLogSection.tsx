import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/useAuth';
import { listMyOrganizationActions } from '@/infrastructure/supabase/OrganizationActionLogClient';
import { actionLabel } from '@/domain/audit/organizationActionLabels';

const PAGE_SIZE = 50;

const RESULT_VARIANT: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    success: 'secondary',
    failure: 'destructive',
    denied: 'outline',
};

const RESULT_LABEL: Record<string, string> = {
    success: 'Correcto',
    failure: 'Falló',
    denied: 'Denegado',
};

/** "Mis acciones" (autoservicio) — historial de lo que se hizo dentro de esta organización. */
export const ActivityLogSection = () => {
    const { organizationId } = useAuth();
    const [offset, setOffset] = useState(0);

    const query = useQuery({
        queryKey: ['settings', 'activity-log', organizationId, offset],
        queryFn: () => listMyOrganizationActions(organizationId as string, { limit: PAGE_SIZE, offset }),
        enabled: Boolean(organizationId),
    });

    const events = query.data?.events ?? [];
    const total = query.data?.total ?? 0;

    return (
        <Card>
            <CardHeader>
                <CardTitle>Actividad de tu negocio</CardTitle>
                <CardDescription>
                    Registro de las acciones ejecutadas dentro de tu organización: quién configuró qué, cuándo y con
                    qué resultado. Solo se muestran las acciones ya instrumentadas — más se irán sumando con el tiempo.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {query.isLoading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Cargando...
                    </div>
                )}
                {query.isError && (
                    <p className="text-sm text-destructive">
                        {query.error instanceof Error ? query.error.message : 'No se pudo cargar la actividad.'}
                    </p>
                )}
                {!query.isLoading && !query.isError && (
                    <>
                        <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Acción</TableHead>
                                        <TableHead>Recurso</TableHead>
                                        <TableHead>Resultado</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {events.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                                                Todavía no hay actividad registrada.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                    {events.map((event) => (
                                        <TableRow key={event.id}>
                                            <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                                {new Date(event.created_at).toLocaleString('es-EC')}
                                            </TableCell>
                                            <TableCell className="text-sm">{actionLabel(event.action)}</TableCell>
                                            <TableCell className="text-xs text-muted-foreground">
                                                {event.resource_type
                                                    ? `${event.resource_type}${event.resource_id ? ` · ${event.resource_id}` : ''}`
                                                    : '—'}
                                            </TableCell>
                                            <TableCell>
                                                <Badge variant={RESULT_VARIANT[event.result] ?? 'outline'} className="text-[10px]">
                                                    {RESULT_LABEL[event.result] ?? event.result}
                                                </Badge>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                            <span>{total} eventos en total</span>
                            <div className="flex gap-2">
                                <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                                    Anterior
                                </Button>
                                <Button size="sm" variant="outline" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>
                                    Siguiente
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </CardContent>
        </Card>
    );
};
