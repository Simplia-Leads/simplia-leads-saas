import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    FOLLOW_UP_STATUS_LABELS,
    FOLLOW_UP_STEP_LABELS,
    type FollowUpDelivery,
    type FollowUpDeliveryStatus,
} from '@/domain/campaigns/followUpCampaign';

interface FollowUpHistoryTableProps {
    deliveries: FollowUpDelivery[];
}

const STATUS_VARIANT: Record<FollowUpDeliveryStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
    sent: 'default',
    skipped: 'secondary',
    failed: 'destructive',
    claimed: 'outline',
};

// Sin esto el negocio activa la campaña y se queda a ciegas. La spec del módulo
// Outbound (docs/outbound/, "auditoría completa") pide poder reconstruir qué se
// envió, a quién y con qué resultado; la bitácora ya existe, esto la enseña.
export const FollowUpHistoryTable = ({ deliveries }: FollowUpHistoryTableProps) => {
    const formatDate = (value: string) => {
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? '—'
            : date.toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">Últimos envíos</CardTitle>
                <CardDescription>
                    Qué hizo la campaña y con qué resultado. «Omitido» significa que el lead dejó de ser elegible
                    entre que se programó el recordatorio y el momento de enviarlo — por ejemplo porque alguien de
                    tu equipo ya lo estaba atendiendo.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {deliveries.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        Todavía no se ha enviado ningún recordatorio. Aparecerán aquí en cuanto la campaña actúe.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Conversación</TableHead>
                                    <TableHead>Paso</TableHead>
                                    <TableHead>Canal</TableHead>
                                    <TableHead>Resultado</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {deliveries.map((delivery) => (
                                    <TableRow key={delivery.id}>
                                        <TableCell className="whitespace-nowrap text-sm">
                                            {formatDate(delivery.sentAt)}
                                        </TableCell>
                                        <TableCell className="text-sm">#{delivery.conversationId}</TableCell>
                                        <TableCell className="text-sm">
                                            {FOLLOW_UP_STEP_LABELS[delivery.stepKey]}
                                        </TableCell>
                                        <TableCell className="text-sm capitalize">{delivery.channel ?? '—'}</TableCell>
                                        <TableCell>
                                            <div className="flex flex-col gap-1">
                                                <Badge variant={STATUS_VARIANT[delivery.status]} className="w-fit">
                                                    {FOLLOW_UP_STATUS_LABELS[delivery.status]}
                                                </Badge>
                                                {(delivery.skipReason || delivery.errorMessage) && (
                                                    <span className="text-xs text-muted-foreground">
                                                        {delivery.skipReason ?? delivery.errorMessage}
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </CardContent>
        </Card>
    );
};
